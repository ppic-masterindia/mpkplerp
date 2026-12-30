import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTransactionMovementMeta } from '../src/utils/movementCodes.ts';

test('101 movement metadata distinguishes direct warehouse vendor receipts', () => {
  const warehouseInward = resolveTransactionMovementMeta({
    type: 'INWARD',
    movementCode: '101',
    factoryLocation: 'MPKW',
    toLocation: 'MPKW / UNRESTRICTED',
    reference: 'INV-1',
    batchOrLot: '',
    previousStock: 0,
    resultingStock: 5,
  });
  const storeInward = resolveTransactionMovementMeta({
    type: 'INWARD',
    movementCode: '101',
    factoryLocation: 'MPKS',
    toLocation: 'MPKS / QUAL INS',
    reference: 'INV-2',
    batchOrLot: '',
    previousStock: 0,
    resultingStock: 5,
  });

  assert.equal(warehouseInward.shortLabel, 'Vendor Inward → MPKW');
  assert.match(warehouseInward.description, /MPKW \/ UNRESTRICTED/);
  assert.equal(storeInward.shortLabel, 'Inward → MPKS/QI');
});
