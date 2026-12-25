import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import {
  authorizeStateUpdate,
  filterReadableState,
  isAllowedSetupIp,
  normalizeIp,
  persistedStateMatches,
  prepareStateUpdate,
  revisionMatches,
  validExpectedRevision,
} from './server/statePolicy.js';
import {
  authenticateAccount,
  readSessionToken,
  requireSession,
  SessionRegistry,
} from './server/authSecurity.js';

const { Pool } = pg;
const port = Number(process.env.PORT || 3000);
const databaseUrl = process.env.DATABASE_URL;
const initialAdminSetupAllowedIps = (process.env.INITIAL_ADMIN_SETUP_ALLOWED_IP || '')
  .split(',')
  .map((ip) => normalizeIp(ip.trim()))
  .filter((ip) => isIP(ip) !== 0);

if (!databaseUrl) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const pool = new Pool({
  connectionString: databaseUrl,
  max: Number(process.env.DB_POOL_MAX || 8),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

const sessions = new SessionRegistry();
const requireAuthenticatedSession = requireSession(sessions);
const loginFailures = new Map<string, { count: number; retryAt: number }>();

async function migrate(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_app_state (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      state_json JSONB NOT NULL,
      revision BIGINT NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS erp_auth_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      role TEXT NOT NULL,
      roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      name TEXT NOT NULL,
      employee_code TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS erp_audit_log (
      id BIGSERIAL PRIMARY KEY,
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      user_id TEXT,
      username TEXT,
      action TEXT NOT NULL,
      details JSONB NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE TABLE IF NOT EXISTS erp_setup_state (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      initial_admin_id TEXT NOT NULL
    );
  `);
  await pool.query(
    'CREATE INDEX IF NOT EXISTS erp_audit_log_occurred_idx ON erp_audit_log (occurred_at DESC)'
  );
  console.log('PostgreSQL migration complete');
}

if (process.argv.includes('--migrate')) {
  migrate()
    .finally(() => pool.end())
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
} else {
  void migrate().then(startServer).catch((error) => {
    console.error('Failed to initialize PostgreSQL:', error);
    process.exit(1);
  });
}

function startServer(): void {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '25mb', strict: true }));
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, database: 'postgresql', timestamp: new Date().toISOString() });
  });

  app.get('/api/bootstrap', async (_request, response, next) => {
    try {
      const setup = await pool.query('SELECT 1 FROM erp_setup_state WHERE id = 1');
      const state = await pool.query('SELECT 1 FROM erp_app_state WHERE id = 1');
      if (setup.rowCount === 0) {
        response.json({ initialized: state.rows.length > 0, setupRequired: true });
        return;
      }
      response.json({ initialized: state.rows.length > 0, setupRequired: false });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/setup/initial-admin', async (request, response, next) => {
    if (initialAdminSetupAllowedIps.length === 0) {
      response.status(503).json({ error: 'Administrator IP access has not been configured.' });
      return;
    }
      if (!isAllowedSetupIp(request.ip || '', initialAdminSetupAllowedIps)) {
      response.status(403).json({
        error: 'Initial setup is restricted to the administrator’s configured network.',
      });
      return;
    }
    if (
      process.env.ALLOWED_ORIGIN &&
      request.headers.origin &&
      request.headers.origin !== process.env.ALLOWED_ORIGIN
    ) {
      response.status(403).json({ error: 'Origin not allowed' });
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [73621904]);
      const setup = await client.query('SELECT 1 FROM erp_setup_state WHERE id = 1');
      if (setup.rowCount !== 0) {
        await client.query('ROLLBACK');
        response.status(409).json({ error: 'Initial administrator setup is already complete.' });
        return;
      }
      const name = String(request.body?.name || '').trim();
      const username = String(request.body?.username || '').trim();
      const password = String(request.body?.password || '');
      if (name.length < 2 || name.length > 100) {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'Enter the administrator’s name (2–100 characters).' });
        return;
      }
      if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
        await client.query('ROLLBACK');
        response.status(400).json({
          error: 'Username must be 3–50 characters using letters, numbers, dot, underscore, or hyphen.',
        });
        return;
      }
      if (password.length < 12 || password.length > 128) {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'Administrator password must be 12–128 characters.' });
        return;
      }

      const existingState = await client.query(
        'SELECT state_json FROM erp_app_state WHERE id = 1 FOR UPDATE'
      );
      const submittedState = request.body?.state;
      const sourceState = existingState.rowCount
        ? existingState.rows[0].state_json
        : submittedState;
      if (!sourceState || typeof sourceState !== 'object') {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'ERP data is missing. Refresh and retry setup.' });
        return;
      }
      const collision = await client.query(
        'SELECT id FROM erp_auth_users WHERE lower(username) = lower($1)',
        [username]
      );
      if (collision.rowCount) {
        await client.query('ROLLBACK');
        response.status(409).json({ error: 'That username is already in use. Choose another.' });
        return;
      }

      const state = sourceState as Record<string, unknown>;
      const existingUsers = Array.isArray(state.users) ? state.users : [];
      const adminId = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const admin = {
        id: adminId,
        username,
        password: '',
        name,
        employeeCode: 'ADMIN-001',
        position: 'System Administrator',
        role: 'admin',
        roles: ['admin'],
        department: 'Administration',
        isActive: true,
        createdAt,
      };
      const initialUsers = existingUsers
        .filter((user: unknown) => {
          if (!user || typeof user !== 'object') return false;
          return (
            String((user as Record<string, unknown>).username || '').toLowerCase() !==
            username.toLowerCase()
          );
        })
        .map((user: unknown) => {
          const existingUser = user as Record<string, unknown>;
          return { ...existingUser, isActive: false, password: '' };
        });
      const initializedState = sanitizeStatePasswords({
        ...state,
        users: [admin, ...initialUsers],
        activeRole: null,
        activeUserId: null,
      });
      const stateSave = await client.query(
        `INSERT INTO erp_app_state (id, state_json, revision)
         VALUES (1, $1::jsonb, 1)
         ON CONFLICT (id) DO UPDATE SET
           state_json = EXCLUDED.state_json,
           revision = erp_app_state.revision + 1,
           updated_at = NOW()
         RETURNING revision`,
        [JSON.stringify(initializedState)]
      );
      await syncAuthUsers(client, initializedState.users as unknown[]);
      await client.query(
        'UPDATE erp_auth_users SET password_hash = $1 WHERE id = $2',
        [await bcrypt.hash(password, 12), adminId]
      );
      await client.query(
        'INSERT INTO erp_setup_state (id, initial_admin_id) VALUES (1, $1)',
        [adminId]
      );
      await client.query('COMMIT');
      const { token: sessionToken } = sessions.create({
        userId: adminId,
        username,
        name,
        role: 'admin',
        roles: ['admin'],
      });
      writeSessionCookie(response, request, sessionToken);
      await addAudit(adminId, username, 'INITIAL_ADMIN_CREATED', {});
      response.json({
        ok: true,
        user: { ...admin, roles: ['admin'] },
        state: initializedState,
        revision: String(stateSave.rows[0].revision),
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  app.post('/api/auth/login', async (request, response, next) => {
    let client: pg.PoolClient | null = null;
    let transactionOpen = false;
    let issuedToken: string | null = null;
    try {
      const username = String(request.body?.username || '').trim();
      const password = String(request.body?.password || '');
      if (!username || !password) {
        response.status(400).json({ error: 'Username and password are required' });
        return;
      }
      const failureKey = `${request.ip}:${username.toLowerCase()}`;
      const failure = loginFailures.get(failureKey);
      if (failure && failure.retryAt > Date.now()) {
        response.status(429).json({ error: 'Too many login attempts. Try again later.' });
        return;
      }
      if (failure && failure.retryAt <= Date.now()) {
        loginFailures.delete(failureKey);
      }
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;
      const auth = await client.query(
        `SELECT id, username, password_hash, is_active, role, roles, name,
                employee_code, position, department
         FROM erp_auth_users WHERE lower(username) = lower($1) FOR UPDATE`,
        [username]
      );
      if (auth.rowCount === 0) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        recordLoginFailure(request, username);
        await addAudit(null, username, 'LOGIN_FAILED', { reason: 'unknown_user' });
        response.status(401).json({ error: 'Invalid username or password' });
        return;
      }
      const row = auth.rows[0];
      const credentialResult = await authenticateAccount(row, password);
      if (credentialResult === 'disabled') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        recordLoginFailure(request, username);
        response.status(403).json({ error: 'Account is disabled' });
        return;
      }
      if (credentialResult !== 'valid') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        recordLoginFailure(request, username);
        await addAudit(row.id, row.username, 'LOGIN_FAILED', { reason: 'bad_password' });
        response.status(401).json({ error: 'Invalid username or password' });
        return;
      }
      const roles = Array.isArray(row.roles) ? row.roles : [];
      const { token } = sessions.create({
        userId: row.id,
        username: row.username,
        name: row.name,
        role: row.role,
        roles: roles.length > 0 ? roles : [row.role],
      });
      issuedToken = token;
      await client.query('COMMIT');
      transactionOpen = false;
      sessions.revoke(readSessionToken(request));
      loginFailures.delete(`${request.ip}:${username.toLowerCase()}`);
      writeSessionCookie(response, request, token);
      await addAudit(row.id, row.username, 'LOGIN_SUCCESS', {});
      response.json({
        ok: true,
        user: {
          id: row.id,
          username: row.username,
          name: row.name,
          employeeCode: row.employee_code,
          position: row.position,
          role: row.role,
          roles: roles.length > 0 ? roles : [row.role],
          department: row.department,
          isActive: true,
        },
      });
    } catch (error) {
      if (transactionOpen && client) await client.query('ROLLBACK');
      if (issuedToken) sessions.revoke(issuedToken);
      next(error);
    } finally {
      client?.release();
    }
  });

  app.post('/api/auth/logout', requireAuthenticatedSession, (request, response) => {
    sessions.revoke(readSessionToken(request));
    writeSessionCookie(response, request, null);
    response.json({ ok: true });
  });

  app.get('/api/session/heartbeat', requireAuthenticatedSession, async (_request, response, next) => {
    try {
      await pool.query('SELECT 1');
      response.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/password', async (request, response, next) => {
    let client: pg.PoolClient | null = null;
    let transactionOpen = false;
    let replacementToken: string | null = null;
    try {
      const session = sessions.getFromRequest(request);
      const username = String(request.body?.username || '').trim();
      const currentPassword = String(request.body?.currentPassword || '');
      const newPassword = String(request.body?.newPassword || '');
      if (newPassword.length < 8 || newPassword.length > 128) {
        response.status(400).json({ error: 'New password must be 8–128 characters.' });
        return;
      }
      if (currentPassword === newPassword) {
        response.status(400).json({ error: 'New password must be different.' });
        return;
      }
      if (session && username && username.toLowerCase() !== session.username.toLowerCase()) {
        response.status(403).json({ error: 'You can only change the password for your own account.' });
        return;
      }
      if (!session && !username) {
        response.status(400).json({ error: 'Username is required.' });
        return;
      }
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;
      const auth = await client.query(
        `SELECT id, username, password_hash, is_active
         FROM erp_auth_users
         WHERE ${session ? 'id = $1' : 'lower(username) = lower($1)'} FOR UPDATE`,
        [session ? session.userId : username]
      );
      if (auth.rowCount === 0) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        response.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (!auth.rows[0].is_active) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        response.status(403).json({ error: 'This account is disabled.' });
        return;
      }
      if (session && !sessions.getFromRequest(request)) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        response.status(401).json({ error: 'Authentication required' });
        return;
      }
      const credentialResult = await authenticateAccount(auth.rows[0], currentPassword);
      if (credentialResult !== 'valid') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        response.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await client.query(
        'UPDATE erp_auth_users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
        [await bcrypt.hash(newPassword, 12), auth.rows[0].id]
      );
      const rotatedSession = sessions.rotateUserSessions(
        auth.rows[0].id,
        session?.userId === auth.rows[0].id ? session : null
      );
      replacementToken = rotatedSession?.token || null;
      await client.query('COMMIT');
      transactionOpen = false;
      writeSessionCookie(response, request, replacementToken);
      await addAudit(auth.rows[0].id, auth.rows[0].username, 'PASSWORD_CHANGED', {});
      response.json({ ok: true });
    } catch (error) {
      if (transactionOpen && client) await client.query('ROLLBACK');
      if (replacementToken) sessions.revoke(replacementToken);
      next(error);
    } finally {
      client?.release();
    }
  });

  app.get('/api/state', requireAuthenticatedSession, async (request, response, next) => {
    try {
      const result = await pool.query(
        'SELECT state_json, revision, updated_at FROM erp_app_state WHERE id = 1'
      );
      if (result.rowCount === 0) {
        response.status(404).json({ error: 'ERP state not initialized' });
        return;
      }
      const session = sessions.getFromRequest(request);
      if (!session) {
        response.status(401).json({ error: 'Authentication required' });
        return;
      }
      response.json({
        state: filterReadableState(
          sanitizeStatePasswords(result.rows[0].state_json),
          {
            userId: session.userId,
            username: session.username,
            name: session.name,
            role: session.role,
            roles: session.roles,
          }
        ),
        session: { userId: session.userId },
        revision: String(result.rows[0].revision),
        updatedAt: result.rows[0].updated_at,
      });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/state', requireAuthenticatedSession, async (request, response, next) => {
    const client = await pool.connect();
    try {
      const state = request.body?.state;
      if (!state || typeof state !== 'object' || Array.isArray(state)) {
        response.status(400).json({ error: 'Valid state object is required' });
        return;
      }
      const expectedRevision = request.body?.expectedRevision;
      if (!validExpectedRevision(expectedRevision)) {
        response.status(400).json({ error: 'A valid expectedRevision is required.' });
        return;
      }
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT state_json, revision FROM erp_app_state WHERE id = 1 FOR UPDATE'
      );
      if (current.rowCount === 0) {
        await client.query('ROLLBACK');
        response.status(404).json({ error: 'ERP state not initialized' });
        return;
      }
      const session = sessions.getFromRequest(request);
      if (!session) {
        await client.query('ROLLBACK');
        response.status(401).json({ error: 'Authentication required' });
        return;
      }
      const actor = {
        userId: session.userId,
        username: session.username,
        name: session.name,
        role: session.role,
        roles: session.roles,
      };
      const preparedState = prepareStateUpdate(
        current.rows[0].state_json,
        state,
        actor
      );
      if (!preparedState.allowed || !preparedState.state) {
        await client.query('ROLLBACK');
        response.status(403).json({
          error: preparedState.error || 'This update is not authorized.',
        });
        return;
      }
      const authorizedState = preparedState.state;
      const authorizedUsers = Array.isArray(authorizedState.users)
        ? authorizedState.users
        : [];
      const stateForDb = sanitizeStatePasswords(authorizedState);
      const currentRevision = String(current.rows[0].revision);
      if (!revisionMatches(expectedRevision, currentRevision)) {
        await client.query('ROLLBACK');
        response.status(409).json({
          error: 'Another user saved newer ERP data. Your changes were not saved; reload and reapply them.',
          currentRevision,
        });
        return;
      }
      const authorization = authorizeStateUpdate(current.rows[0].state_json, authorizedState, {
        ...actor,
      });
      if (!authorization.allowed) {
        await client.query('ROLLBACK');
        response.status(403).json({ error: authorization.error || 'This update is not authorized.' });
        return;
      }
      if (persistedStateMatches(current.rows[0].state_json, stateForDb)) {
        const usersChanged = !persistedStateMatches(
          current.rows[0].state_json.users,
          authorizedState.users
        );
        const invalidatedUserIds = usersChanged
          ? await syncAuthUsers(client, authorizedUsers)
          : new Set<string>();
        await client.query('COMMIT');
        if (usersChanged) {
          sessions.reconcileUsers(authorizedUsers, invalidatedUserIds);
        }
        response.json({ ok: true, revision: currentRevision });
        return;
      }
      const result = await client.query(
        `UPDATE erp_app_state
         SET state_json = $1::jsonb, revision = revision + 1, updated_at = NOW()
         WHERE id = 1 AND revision = $2::bigint RETURNING revision`,
        [JSON.stringify(stateForDb), expectedRevision]
      );
      if (result.rowCount === 0) {
        await client.query('ROLLBACK');
        response.status(409).json({
          error: 'Another user saved newer ERP data. Your changes were not saved; reload and reapply them.',
        });
        return;
      }
      const invalidatedUserIds = await syncAuthUsers(client, authorizedUsers);
      await client.query('COMMIT');
      sessions.reconcileUsers(authorizedUsers, invalidatedUserIds);
      const savedRevision = String(result.rows[0].revision);
      await addAudit(session.userId, session.username, 'STATE_SAVED', {
        revision: savedRevision,
      });
      response.json({ ok: true, revision: savedRevision });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_request, response) => response.sendFile(path.join(distDir, 'index.html')));
  }

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    console.error(error);
    response.status(500).json({ error: 'Internal server error' });
  });
  app.listen(port, '0.0.0.0', () => {
    console.log(`ERP server listening on 0.0.0.0:${port}`);
  });
}

function recordLoginFailure(request: Request, username: string): void {
  const key = `${request.ip}:${username.toLowerCase()}`;
  const previous = loginFailures.get(key);
  const count = (previous?.count || 0) + 1;
  loginFailures.set(key, {
    count,
    retryAt: count >= 5 ? Date.now() + 15 * 60 * 1000 : Date.now() + 60 * 1000,
  });
}

function writeSessionCookie(
  response: Response,
  request: Request,
  token: string | null
): void {
  const secureCookie =
    String(process.env.ALLOWED_ORIGIN || '').startsWith('https://') ||
    request.headers['x-forwarded-proto'] === 'https';
  response.setHeader(
    'Set-Cookie',
    `erp_session=${token ? encodeURIComponent(token) : ''}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? 12 * 60 * 60 : 0}${secureCookie ? '; Secure' : ''}`
  );
}

function sanitizeStatePasswords(state: Record<string, unknown>): Record<string, unknown> {
  return {
    ...state,
    ...(Array.isArray(state.users)
      ? {
          users: state.users.map((rawUser) => {
            if (!rawUser || typeof rawUser !== 'object') return rawUser;
            const user = rawUser as Record<string, unknown>;
            return { ...user, password: '' };
          }),
        }
      : {}),
    activeRole: null,
    activeUserId: null,
  };
}

async function syncAuthUsers(
  client: pg.PoolClient,
  users: unknown[]
): Promise<Set<string>> {
  const savedUserIds: string[] = [];
  const invalidatedUserIds = new Set<string>();
  for (const rawUser of users) {
    if (!rawUser || typeof rawUser !== 'object') continue;
    const user = rawUser as Record<string, unknown>;
    const id = String(user.id || '');
    const username = String(user.username || '').trim();
    if (!id || !username) continue;
    savedUserIds.push(id);
    const plainPassword = String(user.password || '');
    const passwordHash = plainPassword
      ? plainPassword.startsWith('$2')
        ? plainPassword
        : await bcrypt.hash(plainPassword, 12)
      : null;
    if (plainPassword) invalidatedUserIds.add(id);

    if (!passwordHash) {
      const existing = await client.query('SELECT id FROM erp_auth_users WHERE id = $1', [id]);
      if (existing.rowCount === 0) {
        await client.query(
          `INSERT INTO erp_auth_users
           (id, username, password_hash, is_active, role, roles, name, employee_code, position, department)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)`,
          [
            id,
            username,
            await bcrypt.hash(crypto.randomBytes(18).toString('base64url'), 12),
            Boolean(user.isActive),
            String(user.role || 'viewer'),
            JSON.stringify(Array.isArray(user.roles) ? user.roles : []),
            String(user.name || username),
            String(user.employeeCode || ''),
            String(user.position || ''),
            String(user.department || ''),
          ]
        );
      } else {
        await client.query(
          `UPDATE erp_auth_users SET
           username = $2, is_active = $3, role = $4, roles = $5::jsonb,
           name = $6, employee_code = $7, position = $8, department = $9, updated_at = NOW()
           WHERE id = $1`,
          [
            id,
            username,
            Boolean(user.isActive),
            String(user.role || 'viewer'),
            JSON.stringify(Array.isArray(user.roles) ? user.roles : []),
            String(user.name || username),
            String(user.employeeCode || ''),
            String(user.position || ''),
            String(user.department || ''),
          ]
        );
      }
      continue;
    }

    await client.query(
      `INSERT INTO erp_auth_users
       (id, username, password_hash, is_active, role, roles, name, employee_code, position, department)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)
       ON CONFLICT (id) DO UPDATE SET
         username = EXCLUDED.username, is_active = EXCLUDED.is_active,
         role = EXCLUDED.role, roles = EXCLUDED.roles, name = EXCLUDED.name,
         employee_code = EXCLUDED.employee_code, position = EXCLUDED.position,
         department = EXCLUDED.department,
         password_hash = EXCLUDED.password_hash,
         updated_at = NOW()`,
      [
        id,
        username,
        passwordHash,
        Boolean(user.isActive),
        String(user.role || 'viewer'),
        JSON.stringify(Array.isArray(user.roles) ? user.roles : []),
        String(user.name || username),
        String(user.employeeCode || ''),
        String(user.position || ''),
        String(user.department || ''),
      ]
    );
  }
  await client.query('UPDATE erp_auth_users SET is_active = FALSE WHERE NOT (id = ANY($1::text[]))', [
    savedUserIds,
  ]);
  return invalidatedUserIds;
}

async function addAudit(
  userId: string | null,
  username: string | null,
  action: string,
  details: Record<string, unknown>
): Promise<void> {
  try {
    await pool.query(
      'INSERT INTO erp_audit_log (user_id, username, action, details) VALUES ($1,$2,$3,$4::jsonb)',
      [userId, username, action, JSON.stringify(details)]
    );
  } catch (error) {
    console.error('Audit log write failed:', error);
  }
}
