import assert from 'node:assert/strict';
import test from 'node:test';
import type { PersistedStoreState, RawMaterial, Transaction } from '../src/types/inventory';
import { mergeConcurrentStoreStates } from '../src/utils/stateMerge';

function material(): RawMaterial {
  return {
    id: 'm1',
    sku: 'RM-1',
    name: 'Raw material',
    grade: 'Standard',
    materialCategory: 'RM',
    currentStock: 10,
    qualityInspectionQty: 0,
    blocLocQty: 0,
    mpkwUnrestrictedQty: 100,
    mpkwReserveQty: 0,
    mpkwBlocLocQty: 0,
    mpkwReturnQty: 0,
    mpkwReworkQty: 0,
    unit: 'Pcs',
    binLocation: 'MPKW',
    unitPrice: 12,
    lastUpdatedBy: 'Warehouse',
    lastUpdatedAt: '2026-12-30T00:00:00.000Z',
  };
}

function transaction(
  id: string,
  quantity: number,
  previousStock: number,
  resultingStock: number
): Transaction {
  return {
    id,
    timestamp: `2026-12-30T00:00:0${id.slice(-1)}.000Z`,
    type: 'WAREHOUSE_MOVEMENT',
    movementCode: '601',
    factoryLocation: 'MPKW',
    fromLocation: 'MPKW / UNRESTRICTED',
    toLocation: 'CUSTOMER',
    materialId: 'm1',
    sku: 'RM-1',
    materialName: 'Raw material',
    quantity,
    unit: 'Pcs',
    previousStock,
    resultingStock,
    reference: id,
    counterparty: 'Customer',
    batchOrLot: 'LOT-1',
    remarks: 'Dispatch',
    operatorName: 'Warehouse',
    operatorRole: 'warehouse',
  };
}

function state(stock = 100, transactions: Transaction[] = []): PersistedStoreState {
  return {
    materials: [{ ...material(), mpkwUnrestrictedQty: stock }],
    transactions,
    users: [],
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
    activeRole: 'warehouse',
    activeUserId: 'warehouse-1',
  };
}

test('merges concurrent warehouse dispatches and fixes the local ledger balance', () => {
  const base = state();
  const localTxn = transaction('txn-1', 10, 100, 90);
  const remoteTxn = transaction('txn-2', 5, 100, 95);
  const local = state(90, [localTxn]);
  const remote = state(95, [remoteTxn]);

  const result = mergeConcurrentStoreStates(base, local, remote);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.materials[0].mpkwUnrestrictedQty, 85);
  assert.deepEqual(result.state.transactions.map((item) => item.id), ['txn-2', 'txn-1']);
  const mergedLocalTxn = result.state.transactions.find((item) => item.id === 'txn-1');
  assert.equal(mergedLocalTxn?.previousStock, 95);
  assert.equal(mergedLocalTxn?.resultingStock, 85);
});

test('does not merge concurrent movements when combined stock would go negative', () => {
  const base = state(5);
  const local = state(0, [transaction('txn-1', 5, 5, 0)]);
  const remote = state(3, [transaction('txn-2', 2, 5, 3)]);

  const result = mergeConcurrentStoreStates(base, local, remote);

  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /mpkwUnrestrictedQty/);
});

test('preserves independent edits from the latest ERP state', () => {
  const base = state();
  const local = state(100);
  local.materials[0].lastUpdatedBy = 'Local operator';
  const remote = state(100);
  remote.materials[0].unitPrice = 18;

  const result = mergeConcurrentStoreStates(base, local, remote);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.materials[0].lastUpdatedBy, 'Local operator');
  assert.equal(result.state.materials[0].unitPrice, 18);
});
