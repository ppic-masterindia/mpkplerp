import assert from 'node:assert/strict';
import test from 'node:test';
import { Transaction } from '../src/types/inventory.js';
import {
  buildLatestInwardPriceMap,
  getEffectiveUnitPrice,
} from '../src/utils/valuation.js';

function inwardTransaction(
  id: string,
  timestamp: string,
  unitPrice: number,
  poUnitPrice?: number
): Transaction {
  return {
    id,
    timestamp,
    type: 'INWARD',
    materialId: 'material-1',
    sku: 'RM-1',
    materialName: 'Raw material',
    quantity: 1,
    unit: 'Kg',
    previousStock: 0,
    resultingStock: 0,
    unitPrice,
    poUnitPrice,
    reference: '',
    counterparty: '',
    batchOrLot: '',
    remarks: '',
    operatorName: '',
    operatorRole: 'store',
  };
}

test('valuation falls back to the latest inward rate when the material has no master rate', () => {
  const inwardPrices = buildLatestInwardPriceMap([
    inwardTransaction('old', '2025-01-01T00:00:00.000Z', 12),
    inwardTransaction('new', '2025-02-01T00:00:00.000Z', 18),
  ]);
  const price = getEffectiveUnitPrice(
    { id: 'material-1', sku: 'RM-1', materialCategory: 'RM', unitPrice: 0 },
    undefined,
    inwardPrices
  );

  assert.equal(price.unitPrice, 18);
  assert.equal(price.source, 'INWARD');
});

test('valuation prefers the master rate and uses PO price when an inward rate is missing', () => {
  const inwardPrices = buildLatestInwardPriceMap([
    inwardTransaction('inward-without-rate', '2025-02-01T00:00:00.000Z', 0, 15),
  ]);
  const material = {
    id: 'material-1',
    sku: 'RM-1',
    materialCategory: 'RM' as const,
    unitPrice: 20,
  };

  assert.equal(getEffectiveUnitPrice(material, undefined, inwardPrices).unitPrice, 20);
  assert.equal(
    getEffectiveUnitPrice({ ...material, unitPrice: 0 }, undefined, inwardPrices).unitPrice,
    15
  );
});
