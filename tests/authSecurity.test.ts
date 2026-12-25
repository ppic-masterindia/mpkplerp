import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import bcrypt from 'bcryptjs';
import test from 'node:test';
import {
  authenticateAccount,
  readSessionToken,
  requireSession,
  SessionRegistry,
} from '../server/authSecurity.js';
import {
  authorizeStateUpdate,
  filterReadableState,
  prepareStateUpdate,
} from '../server/statePolicy.js';
import {
  checkCloudSession,
  initStoreStateAsync,
  refreshStoreStateAsync,
} from '../src/utils/storage.js';

test('cloud heartbeat distinguishes connected, expired, and unreachable sessions', async () => {
  const originalFetch = globalThis.fetch;
  let responseStatus = 200;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/session/heartbeat');
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: responseStatus,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    assert.deepEqual(await checkCloudSession(), { ok: true, authenticated: true });

    responseStatus = 401;
    assert.deepEqual(await checkCloudSession(), {
      ok: false,
      authenticated: false,
      error: 'Authentication required',
    });

    globalThis.fetch = async () => {
      throw new Error('ERP cloud unavailable');
    };
    assert.deepEqual(await checkCloudSession(), {
      ok: false,
      authenticated: true,
      error: 'ERP cloud unavailable',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function testState(): Record<string, unknown> {
  return {
    users: [
      { id: 'operator-a', username: 'operator.a', name: 'Operator A', role: 'quality', isActive: true },
      { id: 'operator-b', username: 'operator.b', name: 'Operator B', role: 'production', isActive: true },
      { id: 'admin-1', username: 'admin', name: 'Administrator', role: 'admin', isActive: true },
    ],
    materials: [],
    transactions: [],
    notifications: [
      { id: 'admin-notification', type: 'PO_DELETE_APPROVAL', userId: 'admin-1' },
    ],
    purchaseOrders: [{ id: 'po-1' }],
    salesOrders: [{ id: 'so-1' }],
    plannedOrders: [],
    productionOrders: [],
    fgConfirmations: [],
    sfgConfirmations: [],
    customerProfiles: [{ id: 'customer-1' }],
    supplierProfiles: [{ id: 'supplier-1' }],
    bomItems: [],
    sfgBomItems: [],
    activeRole: null,
    activeUserId: null,
    poRetentionMonths: 12,
    poAutoDeleteEnabled: true,
  };
}

test('invalid passwords and disabled accounts cannot authenticate', async () => {
  const passwordHash = await bcrypt.hash('correct horse battery staple', 4);
  const activeAccount = { is_active: true, password_hash: passwordHash };

  assert.equal(await authenticateAccount(activeAccount, 'wrong password'), 'invalid');
  assert.equal(
    await authenticateAccount(
      { is_active: false, password_hash: passwordHash },
      'correct horse battery staple'
    ),
    'disabled'
  );
  assert.equal(
    await authenticateAccount(activeAccount, 'correct horse battery staple'),
    'valid'
  );
  assert.equal(
    await authenticateAccount({ is_active: true, password_hash: 'plaintext-password' }, 'plaintext-password'),
    'invalid'
  );
});

test('password reset and account disablement revoke every existing session', () => {
  const sessions = new SessionRegistry();
  const identity = {
    userId: 'operator-a',
    username: 'operator.a',
    name: 'Operator A',
    role: 'quality',
    roles: ['quality'],
  };
  const first = sessions.create(identity);
  const second = sessions.create(identity);
  const replacement = sessions.rotateUserSessions('operator-a', first.session);

  assert.equal(sessions.get(first.token), null);
  assert.equal(sessions.get(second.token), null);
  assert.equal(replacement?.session.userId, 'operator-a');
  assert.equal(sessions.get(replacement?.token || null)?.userId, 'operator-a');

  sessions.reconcileUsers([{ id: 'operator-a', isActive: false }]);
  assert.equal(sessions.get(replacement?.token || null), null);
});

test('server outage does not restore a cached browser identity', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const cachedState = JSON.stringify({
    users: [
      {
        id: 'cached-admin',
        username: 'old.admin',
        name: 'Old Administrator',
        role: 'admin',
        isActive: true,
        password: 'old-password',
      },
    ],
    activeRole: 'admin',
    activeUserId: 'cached-admin',
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => (key === 'apex_cookware_rms_v1' ? cachedState : null),
        setItem: () => undefined,
        removeItem: () => undefined,
      },
    },
  });
  globalThis.fetch = async () => {
    throw new Error('ERP server unavailable');
  };
  console.error = () => undefined;

  try {
    const state = await initStoreStateAsync();
    assert.equal(state.activeRole, null);
    assert.equal(state.activeUserId, null);
    assert.deepEqual(state.users, []);
    assert.deepEqual(state.materials, []);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('authenticated session identity is restored when loading server state', async () => {
  const originalFetch = globalThis.fetch;
  const user = {
    id: 'operator-a',
    username: 'operator.a',
    name: 'Operator A',
    role: 'quality',
    roles: ['quality'],
    isActive: true,
  };
  const state = {
    ...testState(),
    users: [user],
    activeRole: null,
    activeUserId: null,
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === '/api/bootstrap') {
      return new Response(JSON.stringify({ initialized: true, setupRequired: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/state') {
      return new Response(
        JSON.stringify({
          state,
          session: { userId: user.id },
          revision: '1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const loaded = await initStoreStateAsync();
    assert.equal(loaded.activeUserId, user.id);
    assert.equal(loaded.activeRole, user.role);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('in-app refresh retains its active user when older servers omit session metadata', async () => {
  const originalFetch = globalThis.fetch;
  const user = {
    id: 'operator-a',
    username: 'operator.a',
    name: 'Operator A',
    role: 'quality',
    roles: ['quality'],
    isActive: true,
  };
  const state = {
    ...testState(),
    users: [user],
    activeRole: null,
    activeUserId: null,
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    const body =
      url === '/api/bootstrap'
        ? { initialized: true, setupRequired: false }
        : url === '/api/state'
          ? { state, revision: '1' }
          : null;
    if (!body) throw new Error(`Unexpected request: ${url}`);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const loaded = await initStoreStateAsync(user.id);
    assert.equal(loaded.activeUserId, user.id);
    assert.equal(loaded.activeRole, user.role);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('refresh reads the latest server state without submitting a stale snapshot', async () => {
  const originalFetch = globalThis.fetch;
  const user = {
    id: 'operator-a',
    username: 'operator.a',
    name: 'Operator A',
    role: 'quality',
    isActive: true,
  };
  const requests: string[] = [];
  const state = {
    ...testState(),
    users: [user],
    materials: [{ id: 'material-updated-by-another-user' }],
  };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    requests.push(`${init?.method || 'GET'} ${url}`);
    const body =
      url === '/api/bootstrap'
        ? { initialized: true, setupRequired: false }
        : url === '/api/state'
          ? { state, session: { userId: user.id }, revision: '2' }
          : null;
    if (!body) throw new Error(`Unexpected request: ${url}`);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const result = await refreshStoreStateAsync(user.id);
    assert.equal(result.ok, true);
    assert.equal(result.state?.materials[0]?.id, 'material-updated-by-another-user');
    assert.deepEqual(requests, ['GET /api/bootstrap', 'GET /api/state']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('state reads respect order visibility while retaining shared ERP workflows', () => {
  const state = testState();
  state.materials = [{ id: 'material-1' }];
  state.transactions = [{ id: 'transaction-1' }];
  state.salesOrders = [{ id: 'sales-order-1' }];
  state.plannedOrders = [{ id: 'planned-order-1' }];
  state.productionOrders = [{ id: 'production-order-1' }];
  state.bomItems = [{ id: 'bom-1' }];

  const qualityView = filterReadableState(state, {
    userId: 'quality-1',
    name: 'Quality Operator',
    role: 'quality',
    roles: ['quality'],
  });
  assert.deepEqual(qualityView.salesOrders, []);
  assert.deepEqual(qualityView.plannedOrders, []);
  assert.deepEqual(qualityView.productionOrders, state.productionOrders);
  assert.deepEqual(qualityView.materials, state.materials);
  assert.deepEqual(qualityView.transactions, state.transactions);
  assert.deepEqual(qualityView.bomItems, state.bomItems);

  const storeView = filterReadableState(state, {
    userId: 'store-1',
    name: 'Store Operator',
    role: 'store',
    roles: ['store'],
  });
  assert.deepEqual(storeView.salesOrders, []);
  assert.deepEqual(storeView.plannedOrders, state.plannedOrders);

  const warehouseView = filterReadableState(state, {
    userId: 'warehouse-1',
    name: 'Warehouse Operator',
    role: 'warehouse',
    roles: ['warehouse'],
  });
  assert.deepEqual(warehouseView.salesOrders, state.salesOrders);
  assert.deepEqual(warehouseView.plannedOrders, []);
});

test('protected state APIs reject direct requests without a server session', async (t) => {
  const sessions = new SessionRegistry();
  let state = testState();
  const app = express();
  app.use(express.json());
  app.get('/api/state', requireSession(sessions), (request, response) => {
    const actor = sessions.getFromRequest(request);
    response.json({ state: filterReadableState(state, actor!) });
  });
  app.put('/api/state', requireSession(sessions), (request, response) => {
    const actor = sessions.getFromRequest(request)!;
    const prepared = prepareStateUpdate(state, request.body.state, actor);
    if (!prepared.allowed || !prepared.state) {
      response.status(403).json({ error: prepared.error });
      return;
    }
    const authorization = authorizeStateUpdate(state, prepared.state, actor);
    if (!authorization.allowed) {
      response.status(403).json({ error: authorization.error });
      return;
    }
    state = prepared.state;
    response.json({ ok: true });
  });
  app.post('/api/auth/logout', requireSession(sessions), (request, response) => {
    sessions.revoke(readSessionToken(request));
    response.json({ ok: true });
  });
  app.post('/api/session/identity', requireSession(sessions), (request, response) => {
    response.json({ session: sessions.getFromRequest(request) });
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  );

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const unauthenticatedGet = await fetch(`${baseUrl}/api/state`);
  const unauthenticatedPut = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: testState() }),
  });
  assert.equal(unauthenticatedGet.status, 401);
  assert.equal(unauthenticatedPut.status, 401);

  const { token } = sessions.create({
    userId: 'operator-a',
    username: 'operator.a',
    name: 'Operator A',
    role: 'quality',
    roles: ['quality'],
  });
  const cookie = `erp_session=${token}`;
  const authenticatedGet = await fetch(`${baseUrl}/api/state`, {
    headers: { Cookie: cookie },
  });
  const authenticatedBody = await authenticatedGet.json();
  assert.equal(authenticatedGet.status, 200);
  assert.deepEqual(
    authenticatedBody.state.users.map((user: { id: string }) => user.id),
    ['operator-a']
  );
  assert.deepEqual(authenticatedBody.state.purchaseOrders, []);
  assert.deepEqual(authenticatedBody.state.customerProfiles, []);
  assert.deepEqual(authenticatedBody.state.supplierProfiles, []);
  assert.deepEqual(authenticatedBody.state.notifications, []);
  assert.equal('poRetentionMonths' in authenticatedBody.state, false);
  assert.equal(authenticatedBody.state.poAutoDeleteEnabled, false);
  assert.equal(authenticatedBody.state.txnAutoDeleteEnabled, false);

  const noOpState = {
    ...authenticatedBody.state,
    activeRole: 'quality',
    activeUserId: 'operator-a',
  };
  const noOpUpdate = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: noOpState }),
  });
  assert.equal(noOpUpdate.status, 200);
  assert.deepEqual(state.purchaseOrders, [{ id: 'po-1' }]);
  assert.deepEqual((state.users as Array<{ id: string }>).map((user) => user.id), [
    'operator-a',
    'operator-b',
    'admin-1',
  ]);

  const forgedUserState = {
    ...noOpState,
    users: [
      ...authenticatedBody.state.users,
      { id: 'admin-1', username: 'admin', name: 'Administrator', role: 'admin', isActive: true },
    ],
  };
  const forgedUserUpdate = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: forgedUserState }),
  });
  assert.equal(forgedUserUpdate.status, 403);

  const forgedPurchaseOrderState = {
    ...noOpState,
    purchaseOrders: [{ id: 'unauthorized-po' }],
  };
  const forgedPurchaseOrderUpdate = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: forgedPurchaseOrderState }),
  });
  assert.equal(forgedPurchaseOrderUpdate.status, 403);

  for (const forgedUser of [
    { userId: 'operator-b', roles: ['production'] },
    { userId: 'admin-1', roles: ['admin'] },
  ]) {
    const forgedIdentity = await fetch(`${baseUrl}/api/session/identity`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(forgedUser),
    });
    const identityBody = await forgedIdentity.json();
    assert.equal(identityBody.session.userId, 'operator-a');
    assert.deepEqual(identityBody.session.roles, ['quality']);
  }

  const logout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  assert.equal(logout.status, 200);
  const afterLogout = await fetch(`${baseUrl}/api/state`, {
    headers: { Cookie: cookie },
  });
  assert.equal(afterLogout.status, 401);
});
