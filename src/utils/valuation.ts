import { RawMaterial, SalesOrder, Transaction } from '../types/inventory';
import { isFinishedGood } from './locations';

export interface FgSalesPriceInfo {
  unitPrice: number;
  soNumber: string;
  customer: string;
  orderDate: string;
}

export interface EffectivePriceResult {
  unitPrice: number;
  source: 'SALES_ORDER' | 'MASTER' | 'INWARD';
  soNumber?: string;
  customer?: string;
  orderDate?: string;
}

export function buildLatestInwardPriceMap(
  transactions: Transaction[] = []
): Map<string, number> {
  const map = new Map<string, number>();
  const sorted = [...transactions]
    .filter((transaction) => transaction.type === 'INWARD')
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

  for (const transaction of sorted) {
    const price = Number(transaction.unitPrice);
    const poPrice = Number(transaction.poUnitPrice);
    const effectivePrice =
      Number.isFinite(price) && price > 0
        ? price
        : Number.isFinite(poPrice) && poPrice > 0
          ? poPrice
          : 0;
    if (effectivePrice <= 0) continue;

    if (transaction.materialId && !map.has(transaction.materialId)) {
      map.set(transaction.materialId, Number(effectivePrice.toFixed(2)));
    }
    const sku = (transaction.sku || '').trim().toUpperCase();
    if (sku && !map.has(sku)) map.set(sku, Number(effectivePrice.toFixed(2)));
  }
  return map;
}

/**
 * Indexes the latest Sales Order unit price for each Finished Good (FG) SKU.
 * Sorted newest-first by orderDate then createdAt, keyed by both materialId and upper-case SKU.
 */
export function buildLatestFgSalesPriceMap(
  salesOrders: SalesOrder[] = []
): Map<string, FgSalesPriceInfo> {
  const map = new Map<string, FgSalesPriceInfo>();
  if (!salesOrders || salesOrders.length === 0) return map;

  const sorted = [...salesOrders].sort((a, b) => {
    const dateCmp = (b.orderDate || '').localeCompare(a.orderDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  for (let i = 0; i < sorted.length; i += 1) {
    const so = sorted[i];
    const price = Number(so.unitPrice);
    if (!Number.isFinite(price) || price <= 0) continue;
    const info: FgSalesPriceInfo = {
      unitPrice: Number(price.toFixed(2)),
      soNumber: so.soNumber,
      customer: so.customer,
      orderDate: so.orderDate,
    };
    if (so.materialId && !map.has(so.materialId)) {
      map.set(so.materialId, info);
    }
    const skuKey = (so.sku || '').trim().toUpperCase();
    if (skuKey && !map.has(skuKey)) {
      map.set(skuKey, info);
    }
  }

  return map;
}

/**
 * Resolves the effective unit price for valuation:
 * - For Finished Goods (FG): uses the latest Sales Order price when available, falling back to master unitPrice.
 * - For Raw Materials (RM): uses master unitPrice.
 */
export function getEffectiveUnitPrice(
  mat: Pick<RawMaterial, 'id' | 'sku' | 'materialCategory' | 'unitPrice'>,
  salesPriceMap?: Map<string, FgSalesPriceInfo>,
  inwardPriceMap?: Map<string, number>
): EffectivePriceResult {
  if (isFinishedGood(mat) && salesPriceMap && salesPriceMap.size > 0) {
    const byId = salesPriceMap.get(mat.id);
    const bySku = salesPriceMap.get((mat.sku || '').trim().toUpperCase());
    const match = byId || bySku;
    if (match && match.unitPrice > 0) {
      return {
        unitPrice: match.unitPrice,
        source: 'SALES_ORDER',
        soNumber: match.soNumber,
        customer: match.customer,
        orderDate: match.orderDate,
      };
    }
  }
  const fallback = Number(mat.unitPrice);
  if (Number.isFinite(fallback) && fallback > 0) {
    return {
      unitPrice: fallback,
      source: 'MASTER',
    };
  }
  const inwardPrice =
    inwardPriceMap?.get(mat.id) ??
    inwardPriceMap?.get((mat.sku || '').trim().toUpperCase());
  if (typeof inwardPrice === 'number' && Number.isFinite(inwardPrice) && inwardPrice > 0) {
    return {
      unitPrice: inwardPrice,
      source: 'INWARD',
    };
  }
  return {
    unitPrice: 0,
    source: 'MASTER',
  };
}

export function resolveMaterialUnitPrice(
  mat: Pick<RawMaterial, 'id' | 'sku' | 'materialCategory' | 'unitPrice'>,
  salesPriceMap?: Map<string, FgSalesPriceInfo>,
  inwardPriceMap?: Map<string, number>
): number {
  return getEffectiveUnitPrice(mat, salesPriceMap, inwardPriceMap).unitPrice;
}
