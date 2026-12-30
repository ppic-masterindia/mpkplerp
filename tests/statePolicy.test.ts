import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorizeStateUpdate,
  isAllowedSetupIp,
  revisionMatches,
  validExpectedRevision,
} from '../server/statePolicy.js';

const admin = { userId: 'admin-1', name: 'Admin User', roles: ['admin'] };
const store = { userId: 'store-1', name: 'Store User', roles: ['store'] };
const warehouse = { userId: 'warehouse-1', name: 'Warehouse User', roles: ['warehouse'] };

interface TestState extends Record<string, unknown> {
  users: Array<{ id: string; username: string; password: string; isActive: boolean }>;
  materials: Array<
    Record<string, unknown> & {
      id: string;
      sku: string;
      currentStock: number;
      qualityInspectionQty: number;
      unitPrice: number;
    }
  >;
  transactions: Array<Record<string, unknown> & { id: string }>;
  notifications: Array<Record<string, unknown> & { id: string }>;
}

function state(): TestState {
  return {
    users: [{ id: 'u1', username: 'operator', password: '', isActive: true }],
    materials: [
      {
        id: 'm1',
        sku: 'RM-1',
        currentStock: 10,
        qualityInspectionQty: 0,
        unitPrice: 12,
        lastUpdatedBy: 'Admin User',
      },
    ],
    transactions: [],
    notifications: [],
    purchaseOrders: [],
    salesOrders: [],
    plannedOrders: [],
    productionOrders: [],
    fgConfirmations: [],
    sfgConfirmations: [],
    customerProfiles: [],
    supplierProfiles: [],
    bomItems: [],
    sfgBomItems: [],
    activeRole: null,
    activeUserId: null,
  };
}

test('only admins may add users or alter a submitted user password', () => {
  const current = state();
  const userAdded = structuredClone(current);
  userAdded.users.push({ id: 'u2', username: 'new', password: '', isActive: true });
  assert.equal(authorizeStateUpdate(current, userAdded, store).allowed, false);

  const passwordChanged = structuredClone(current);
  passwordChanged.users[0].password = 'injected-password';
  assert.equal(authorizeStateUpdate(current, passwordChanged, store).allowed, false);

  assert.equal(authorizeStateUpdate(current, userAdded, admin).allowed, true);
});

test('viewer cannot change business collections', () => {
  const current = state();
  current.salesOrders = [{ id: 'so1', status: 'OPEN' }];
  const next = structuredClone(current);
  next.salesOrders = [{ id: 'so1', status: 'CLOSED' }];
  assert.equal(
    authorizeStateUpdate(current, next, { userId: 'viewer-1', name: 'Viewer', roles: ['viewer'] })
      .allowed,
    false
  );
});

test('only admins may change FG or SFG BOM collections', () => {
  const current = state();
  const planning = { userId: 'planning-1', name: 'Planner', roles: ['planning'] };
  const director = { userId: 'director-1', name: 'Director', roles: ['director'] };

  for (const section of ['bomItems', 'sfgBomItems'] as const) {
    const next = structuredClone(current);
    next[section] = [{ id: `${section}-1` }];
    assert.equal(authorizeStateUpdate(current, next, planning).allowed, false);
    assert.equal(authorizeStateUpdate(current, next, director).allowed, false);
    assert.equal(authorizeStateUpdate(current, next, admin).allowed, true);
  }
});

test('store updates require allowed material fields and an attributable movement', () => {
  const current = state();
  const next = structuredClone(current);
  next.materials[0].currentStock = 8;
  next.transactions = [
    {
      id: 't1',
      materialId: 'm1',
      movementCode: '261',
      operatorName: 'Store User',
      operatorRole: 'store',
    },
  ];
  assert.equal(authorizeStateUpdate(current, next, store).allowed, true);

  const masterEdit = structuredClone(next);
  masterEdit.materials[0].sku = 'CHANGED';
  assert.equal(authorizeStateUpdate(current, masterEdit, store).allowed, false);

  const unattributed = structuredClone(next);
  unattributed.transactions[0].operatorName = 'Someone Else';
  assert.equal(authorizeStateUpdate(current, unattributed, store).allowed, false);
});

test('warehouse vendor inward can add custom FG material directly to MPKW unrestricted', () => {
  const current = state();
  const next = structuredClone(current);
  next.materials.push({
    id: 'custom-1',
    sku: 'FG-CUSTOM',
    name: 'Custom Dispatch Item',
    grade: 'Custom FG (Vendor Inward)',
    materialCategory: 'FG',
    currentStock: 0,
    qualityInspectionQty: 0,
    blocLocQty: 0,
    mpkpUnrestrictedQty: 0,
    mpkpQualInsQty: 0,
    mpkpBlocLocQty: 0,
    mpkwUnrestrictedQty: 6,
    mpkwReserveQty: 0,
    mpkwBlocLocQty: 0,
    mpkwReturnQty: 0,
    mpkwReworkQty: 0,
    unit: 'Pcs',
    minReorderLevel: 0,
    binLocation: 'MPKW',
    unitPrice: 125,
    lastUpdatedBy: warehouse.name,
    lastUpdatedAt: '2026-12-30T00:00:00.000Z',
  });
  next.transactions.push({
    id: 'vendor-inward-1',
    type: 'INWARD',
    movementCode: '101',
    factoryLocation: 'MPKW',
    fromLocation: 'VENDOR',
    toLocation: 'MPKW / UNRESTRICTED',
    materialId: 'custom-1',
    quantity: 6,
    previousStock: 0,
    resultingStock: 6,
    unitPrice: 125,
    operatorName: warehouse.name,
    operatorRole: 'warehouse',
  });

  assert.equal(authorizeStateUpdate(current, next, warehouse).allowed, true);

  const wrongDestination = structuredClone(next);
  wrongDestination.transactions[0].toLocation = 'MPKS / QUAL INS';
  assert.equal(authorizeStateUpdate(current, wrongDestination, warehouse).allowed, false);
});

test('warehouse vendor inward may update an existing item rate with its MPKW movement', () => {
  const current = state();
  current.materials[0].mpkwUnrestrictedQty = 2;
  const next = structuredClone(current);
  next.materials[0].mpkwUnrestrictedQty = 5;
  next.materials[0].unitPrice = 18;
  next.transactions = [
    {
      id: 'warehouse-inward-existing',
      type: 'INWARD',
      movementCode: '101',
      factoryLocation: 'MPKW',
      fromLocation: 'VENDOR',
      toLocation: 'MPKW / UNRESTRICTED',
      materialId: 'm1',
      quantity: 3,
      previousStock: 2,
      resultingStock: 5,
      unitPrice: 18,
      operatorName: warehouse.name,
      operatorRole: 'warehouse',
    },
  ];

  assert.equal(authorizeStateUpdate(current, next, warehouse).allowed, true);
});

test('non-admin users cannot post direct physical-count stock overrides', () => {
  const current = state();
  const next = structuredClone(current);
  next.materials[0].mpkpUnrestrictedQty = 8;
  next.transactions = [
    {
      id: 'override-1',
      materialId: 'm1',
      movementCode: '701',
      type: 'OVERRIDE',
      operatorName: 'Store User',
      operatorRole: 'store',
    },
  ];

  assert.equal(authorizeStateUpdate(current, next, store).allowed, false);
  assert.equal(authorizeStateUpdate(current, next, admin).allowed, true);
});

test('a non-admin cannot append a movement without changing the related stock balance', () => {
  const current = state();
  const next = structuredClone(current);
  next.transactions = [
    {
      id: 't1',
      materialId: 'm1',
      movementCode: '261',
      operatorName: 'Store User',
      operatorRole: 'store',
    },
  ];
  assert.equal(authorizeStateUpdate(current, next, store).allowed, false);
});

test('ledger history is append-only for non-admin users', () => {
  const current = state();
  current.transactions = [{ id: 'old', movementCode: '101' }];
  const next = structuredClone(current);
  next.transactions[0].movementCode = '601';
  assert.equal(authorizeStateUpdate(current, next, store).allowed, false);
});

test('users can update only their own notification read and dismissal state', () => {
  const current = state();
  current.notifications = [
    { id: 'n1', userId: 'admin-1', userName: 'Admin User', readByUserIds: [], read: false },
  ];
  const ownRead = structuredClone(current);
  ownRead.notifications[0].readByUserIds = ['store-1'];
  assert.equal(authorizeStateUpdate(current, ownRead, store).allowed, true);

  const forgedRead = structuredClone(current);
  forgedRead.notifications[0].readByUserIds = ['admin-1'];
  assert.equal(authorizeStateUpdate(current, forgedRead, store).allowed, false);
});

test('optimistic revision checks allow only one concurrent write at the same revision', async () => {
  let stateRevision = '7';
  let stock = 10;
  const transactions: string[] = [];
  let lock = Promise.resolve();

  const postMovement = async (transactionId: string) => {
    const previous = lock;
    let unlock = () => {};
    lock = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    await previous;
    try {
      if (!revisionMatches('7', stateRevision)) return 'conflict';
      stock -= 1;
      transactions.push(transactionId);
      stateRevision = String(BigInt(stateRevision) + 1n);
      return 'saved';
    } finally {
      unlock();
    }
  };

  const results = await Promise.all([postMovement('first'), postMovement('second')]);
  assert.deepEqual(results.sort(), ['conflict', 'saved']);
  assert.equal(stateRevision, '8');
  assert.equal(stock, 9);
  assert.equal(transactions.length, 1);
});

test('revision validation and mapped IPv4 allowlist normalization are strict', () => {
  assert.equal(validExpectedRevision('12'), true);
  assert.equal(validExpectedRevision('0'), false);
  assert.equal(validExpectedRevision('1.5'), false);
  assert.equal(isAllowedSetupIp('::ffff:203.0.113.8', ['203.0.113.8']), true);
  assert.equal(isAllowedSetupIp('203.0.113.9', ['203.0.113.8']), false);
});
