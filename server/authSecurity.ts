import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Request, RequestHandler } from 'express';

export interface AuthSession {
  userId: string;
  username: string;
  name: string;
  role: string;
  roles: string[];
  createdAt: number;
}

export interface AuthAccount {
  is_active: boolean;
  password_hash: string;
}

export class SessionRegistry {
  private readonly sessions = new Map<string, AuthSession>();

  create(session: Omit<AuthSession, 'createdAt'>): { token: string; session: AuthSession } {
    const token = crypto.randomBytes(32).toString('base64url');
    const createdSession = { ...session, createdAt: Date.now() };
    this.sessions.set(token, createdSession);
    return { token, session: createdSession };
  }

  get(token: string | null): AuthSession | null {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (Date.now() - session.createdAt > 12 * 60 * 60 * 1000) {
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  getFromRequest(request: Request): AuthSession | null {
    return this.get(readSessionToken(request));
  }

  revoke(token: string | null): void {
    if (token) this.sessions.delete(token);
  }

  revokeUser(userId: string): void {
    for (const [token, session] of this.sessions) {
      if (session.userId === userId) this.sessions.delete(token);
    }
  }

  rotateUserSessions(
    userId: string,
    currentSession: AuthSession | null
  ): { token: string; session: AuthSession } | null {
    this.revokeUser(userId);
    if (!currentSession) return null;
    return this.create({
      userId: currentSession.userId,
      username: currentSession.username,
      name: currentSession.name,
      role: currentSession.role,
      roles: [...currentSession.roles],
    });
  }

  reconcileUsers(users: unknown[], invalidatedUserIds: ReadonlySet<string> = new Set()): void {
    const usersById = new Map<string, Record<string, unknown>>();
    for (const rawUser of users) {
      if (!rawUser || typeof rawUser !== 'object') continue;
      const user = rawUser as Record<string, unknown>;
      const id = String(user.id || '');
      if (id) usersById.set(id, user);
    }

    for (const [token, session] of this.sessions) {
      const user = usersById.get(session.userId);
      if (!user || user.isActive !== true || invalidatedUserIds.has(session.userId)) {
        this.sessions.delete(token);
        continue;
      }
      session.username = String(user.username || session.username);
      session.name = String(user.name || session.name);
      session.role = String(user.role || 'viewer');
      session.roles =
        Array.isArray(user.roles) && user.roles.length > 0
          ? user.roles.map(String)
          : [session.role];
    }
  }
}

export function readSessionToken(request: Request): string | null {
  const cookie = request.headers.cookie || '';
  const value = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('erp_session='))
    ?.slice('erp_session='.length);
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function requireSession(sessions: SessionRegistry): RequestHandler {
  return (request, response, next) => {
    if (!sessions.getFromRequest(request)) {
      response.status(401).json({ error: 'Authentication required' });
      return;
    }
    next();
  };
}

export async function authenticateAccount(
  account: AuthAccount | null,
  password: string
): Promise<'valid' | 'disabled' | 'invalid'> {
  if (!account) return 'invalid';
  if (!account.is_active) return 'disabled';
  if (!/^\$2[aby]\$\d{2}\$/.test(account.password_hash)) return 'invalid';
  return (await bcrypt.compare(password, account.password_hash)) ? 'valid' : 'invalid';
}
