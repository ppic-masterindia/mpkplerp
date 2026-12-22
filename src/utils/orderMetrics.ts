import {
  FgConfirmation,
  PlannedOrder,
  ProductionOrder,
  SalesOrder,
} from '../types/inventory';

export type ProdOrderStatus = 'RELEASED' | 'PARTIAL' | 'COMPLETED' | 'SHORT_CLOSED';
export type PlanOrderStatus =
  | 'OPEN'
  | 'PARTIAL_RELEASED'
  | 'FULLY_RELEASED'
  | 'COMPLETED'
  | 'SHORT_CLOSED';
export type SalesOrderStatus = 'OPEN' | 'PLANNED' | 'IN_PRODUCTION' | 'PARTIAL' | 'COMPLETED';

export interface ProductionOrderMetrics {
  completedQty: number;
  scrapQty: number;
  pendingQty: number;
  shortClosedQty: number;
  isShortClosed: boolean;
  completionPct: number;
  entryCount: number;
  status: ProdOrderStatus;
  confirmations: FgConfirmation[];
}

export interface PlannedOrderMetrics {
  releasedQty: number;
  pendingReleaseQty: number;
  fgCompletedQty: number;
  fgScrapQty: number;
  fgPendingQty: number;
  shortClosedQty: number;
  isShortClosed: boolean;
  releasePct: number;
  completionPct: number;
  linkedProdOrders: ProductionOrder[];
  status: PlanOrderStatus;
}

export interface SalesOrderMetrics {
  plannedQty: number;
  releasedQty: number;
  pendingPlanReleaseQty: number;
  fgCompletedQty: number;
  fgScrapQty: number;
  pendingFgQty: number;
  shortClosedQty: number;
  completionPct: number;
  linkedPlanOrders: PlannedOrder[];
  linkedProdOrders: ProductionOrder[];
  status: SalesOrderStatus;
}

export interface OrderMetricsIndex {
  prodMetricsById: Map<string, ProductionOrderMetrics>;
  planMetricsById: Map<string, PlannedOrderMetrics>;
  salesMetricsById: Map<string, SalesOrderMetrics>;
}

function roundQty(val: number): number {
  return Number(val.toFixed(2));
}

function computeProductionOrderMetricsFromList(
  prodOrder: ProductionOrder,
  confirmations: FgConfirmation[]
): ProductionOrderMetrics {
  let completedRaw = 0;
  let scrapRaw = 0;
  for (let i = 0; i < confirmations.length; i += 1) {
    const c = confirmations[i];
    completedRaw += c.yieldQty || 0;
    scrapRaw += c.scrapQty || 0;
  }
  const completedQty = roundQty(completedRaw);
  const scrapQty = roundQty(scrapRaw);
  const isShortClosed = Boolean(prodOrder.shortClosed);
  const rawRemaining = roundQty(Math.max(0, prodOrder.orderQty - completedQty));
  const shortClosedQty = isShortClosed ? rawRemaining : 0;
  const pendingQty = isShortClosed ? 0 : rawRemaining;
  const completionPct =
    prodOrder.orderQty > 0
      ? Math.min(100, Math.round((completedQty / prodOrder.orderQty) * 100))
      : 0;

  let status: ProdOrderStatus = 'RELEASED';
  if (isShortClosed) {
    status = 'SHORT_CLOSED';
  } else if (completedQty >= prodOrder.orderQty && prodOrder.orderQty > 0) {
    status = 'COMPLETED';
  } else if (completedQty > 0) {
    status = 'PARTIAL';
  }

  return {
    completedQty,
    scrapQty,
    pendingQty,
    shortClosedQty,
    isShortClosed,
    completionPct,
    entryCount: confirmations.length,
    status,
    confirmations,
  };
}

function computePlannedOrderMetricsFromIndexed(
  planOrder: PlannedOrder,
  linkedProdOrders: ProductionOrder[],
  prodMetricsById: Map<string, ProductionOrderMetrics>
): PlannedOrderMetrics {
  let releasedRaw = 0;
  let fgCompletedRaw = 0;
  let fgScrapRaw = 0;
  let prdShortClosedRaw = 0;
  let hasAnyShortClosedPrd = false;
  let allLinkedPrdsClosed = linkedProdOrders.length > 0;

  for (let i = 0; i < linkedProdOrders.length; i += 1) {
    const po = linkedProdOrders[i];
    const m = prodMetricsById.get(po.id);
    releasedRaw += po.orderQty || 0;
    if (m) {
      fgCompletedRaw += m.completedQty;
      fgScrapRaw += m.scrapQty;
      prdShortClosedRaw += m.shortClosedQty;
      if (m.isShortClosed) hasAnyShortClosedPrd = true;
      if (m.status !== 'COMPLETED' && m.status !== 'SHORT_CLOSED') {
        allLinkedPrdsClosed = false;
      }
    } else {
      allLinkedPrdsClosed = false;
    }
  }

  const releasedQty = roundQty(releasedRaw);
  const rawPendingRelease = roundQty(Math.max(0, planOrder.plannedQty - releasedQty));
  const isShortClosed =
    Boolean(planOrder.shortClosed) ||
    (rawPendingRelease <= 0.0001 && allLinkedPrdsClosed && hasAnyShortClosedPrd);

  const pendingReleaseQty = isShortClosed ? 0 : rawPendingRelease;
  const fgCompletedQty = roundQty(fgCompletedRaw);
  const fgScrapQty = roundQty(fgScrapRaw);
  const rawFgPending = roundQty(Math.max(0, planOrder.plannedQty - fgCompletedQty));
  const prdShortClosedSum = roundQty(prdShortClosedRaw);
  const shortClosedQty = isShortClosed ? rawFgPending : prdShortClosedSum;
  const fgPendingQty = isShortClosed
    ? 0
    : roundQty(Math.max(0, rawFgPending - prdShortClosedSum));

  const releasePct =
    planOrder.plannedQty > 0
      ? Math.min(100, Math.round((releasedQty / planOrder.plannedQty) * 100))
      : 0;
  const completionPct =
    planOrder.plannedQty > 0
      ? Math.min(100, Math.round((fgCompletedQty / planOrder.plannedQty) * 100))
      : 0;

  let status: PlanOrderStatus = 'OPEN';
  if (fgCompletedQty >= planOrder.plannedQty && planOrder.plannedQty > 0) {
    status = 'COMPLETED';
  } else if (isShortClosed) {
    status = 'SHORT_CLOSED';
  } else if (releasedQty >= planOrder.plannedQty && planOrder.plannedQty > 0) {
    status = 'FULLY_RELEASED';
  } else if (releasedQty > 0) {
    status = 'PARTIAL_RELEASED';
  }

  return {
    releasedQty,
    pendingReleaseQty,
    fgCompletedQty,
    fgScrapQty,
    fgPendingQty,
    shortClosedQty,
    isShortClosed,
    releasePct,
    completionPct,
    linkedProdOrders,
    status,
  };
}

/**
 * O(SO + PLO + PRD + CNF) single-pass metrics builder.
 * Eliminates quadratic/cubic rescanning in dashboards, order monitors, badges, and tables.
 */
export function buildOrderMetricsIndex(
  salesOrders: SalesOrder[],
  plannedOrders: PlannedOrder[],
  productionOrders: ProductionOrder[],
  fgConfirmations: FgConfirmation[]
): OrderMetricsIndex {
  const confsByProdId = new Map<string, FgConfirmation[]>();
  const confsBySalesIdDirect = new Map<string, FgConfirmation[]>();

  for (let i = 0; i < fgConfirmations.length; i += 1) {
    const c = fgConfirmations[i];
    if (c.productionOrderId) {
      const list = confsByProdId.get(c.productionOrderId);
      if (list) list.push(c);
      else confsByProdId.set(c.productionOrderId, [c]);
    }
    if (c.salesOrderId) {
      const list = confsBySalesIdDirect.get(c.salesOrderId);
      if (list) list.push(c);
      else confsBySalesIdDirect.set(c.salesOrderId, [c]);
    }
  }

  const prodMetricsById = new Map<string, ProductionOrderMetrics>();
  const prodsByPlanId = new Map<string, ProductionOrder[]>();
  const prodsBySalesIdDirect = new Map<string, ProductionOrder[]>();

  for (let i = 0; i < productionOrders.length; i += 1) {
    const po = productionOrders[i];
    const confs = confsByProdId.get(po.id) || [];
    prodMetricsById.set(po.id, computeProductionOrderMetricsFromList(po, confs));

    if (po.plannedOrderId) {
      const list = prodsByPlanId.get(po.plannedOrderId);
      if (list) list.push(po);
      else prodsByPlanId.set(po.plannedOrderId, [po]);
    }
    if (po.salesOrderId) {
      const list = prodsBySalesIdDirect.get(po.salesOrderId);
      if (list) list.push(po);
      else prodsBySalesIdDirect.set(po.salesOrderId, [po]);
    }
  }

  const planMetricsById = new Map<string, PlannedOrderMetrics>();
  const plansBySalesId = new Map<string, PlannedOrder[]>();

  for (let i = 0; i < plannedOrders.length; i += 1) {
    const plan = plannedOrders[i];
    const linkedProds = prodsByPlanId.get(plan.id) || [];
    planMetricsById.set(
      plan.id,
      computePlannedOrderMetricsFromIndexed(plan, linkedProds, prodMetricsById)
    );
    if (plan.salesOrderId) {
      const list = plansBySalesId.get(plan.salesOrderId);
      if (list) list.push(plan);
      else plansBySalesId.set(plan.salesOrderId, [plan]);
    }
  }

  const salesMetricsById = new Map<string, SalesOrderMetrics>();

  for (let i = 0; i < salesOrders.length; i += 1) {
    const so = salesOrders[i];
    const linkedPlanOrders = plansBySalesId.get(so.id) || [];

    // Union of production orders linked directly by salesOrderId OR via linked plannedOrders
    const prodIdSeen = new Set<string>();
    const linkedProdOrders: ProductionOrder[] = [];
    const directProds = prodsBySalesIdDirect.get(so.id);
    if (directProds) {
      for (let j = 0; j < directProds.length; j += 1) {
        const po = directProds[j];
        if (!prodIdSeen.has(po.id)) {
          prodIdSeen.add(po.id);
          linkedProdOrders.push(po);
        }
      }
    }
    for (let j = 0; j < linkedPlanOrders.length; j += 1) {
      const planProds = prodsByPlanId.get(linkedPlanOrders[j].id);
      if (!planProds) continue;
      for (let k = 0; k < planProds.length; k += 1) {
        const po = planProds[k];
        if (!prodIdSeen.has(po.id)) {
          prodIdSeen.add(po.id);
          linkedProdOrders.push(po);
        }
      }
    }

    let plannedRaw = 0;
    let pendingPlanReleaseRaw = 0;
    for (let j = 0; j < linkedPlanOrders.length; j += 1) {
      const p = linkedPlanOrders[j];
      plannedRaw += p.plannedQty || 0;
      const pm = planMetricsById.get(p.id);
      if (pm) pendingPlanReleaseRaw += pm.pendingReleaseQty;
    }

    let releasedRaw = 0;
    let shortClosedRaw = 0;
    let fgCompletedRaw = 0;
    let fgScrapRaw = 0;
    const seenConfIds = new Set<string>();

    for (let j = 0; j < linkedProdOrders.length; j += 1) {
      const po = linkedProdOrders[j];
      releasedRaw += po.orderQty || 0;
      const pm = prodMetricsById.get(po.id);
      if (pm) {
        shortClosedRaw += pm.shortClosedQty;
        for (let k = 0; k < pm.confirmations.length; k += 1) {
          const c = pm.confirmations[k];
          if (!seenConfIds.has(c.id)) {
            seenConfIds.add(c.id);
            fgCompletedRaw += c.yieldQty || 0;
            fgScrapRaw += c.scrapQty || 0;
          }
        }
      }
    }

    // Include any confirmations attached directly to salesOrderId without a linked prodOrder
    const directConfs = confsBySalesIdDirect.get(so.id);
    if (directConfs) {
      for (let j = 0; j < directConfs.length; j += 1) {
        const c = directConfs[j];
        if (!seenConfIds.has(c.id)) {
          seenConfIds.add(c.id);
          fgCompletedRaw += c.yieldQty || 0;
          fgScrapRaw += c.scrapQty || 0;
        }
      }
    }

    const plannedQty = roundQty(plannedRaw);
    const releasedQty = roundQty(releasedRaw);
    const pendingPlanReleaseQty = roundQty(pendingPlanReleaseRaw);
    const shortClosedQty = roundQty(shortClosedRaw);
    const fgCompletedQty = roundQty(fgCompletedRaw);
    const fgScrapQty = roundQty(fgScrapRaw);
    const pendingFgQty = roundQty(Math.max(0, so.orderedQty - fgCompletedQty));
    const completionPct =
      so.orderedQty > 0
        ? Math.min(100, Math.round((fgCompletedQty / so.orderedQty) * 100))
        : 0;

    let status: SalesOrderStatus = 'OPEN';
    if (fgCompletedQty >= so.orderedQty && so.orderedQty > 0) {
      status = 'COMPLETED';
    } else if (fgCompletedQty > 0) {
      status = 'PARTIAL';
    } else if (releasedQty > 0) {
      status = 'IN_PRODUCTION';
    } else if (plannedQty > 0) {
      status = 'PLANNED';
    }

    salesMetricsById.set(so.id, {
      plannedQty,
      releasedQty,
      pendingPlanReleaseQty,
      fgCompletedQty,
      fgScrapQty,
      pendingFgQty,
      shortClosedQty,
      completionPct,
      linkedPlanOrders,
      linkedProdOrders,
      status,
    });
  }

  return { prodMetricsById, planMetricsById, salesMetricsById };
}

export function computeProductionOrderMetrics(
  prodOrder: ProductionOrder,
  fgConfirmations: FgConfirmation[]
): ProductionOrderMetrics {
  const confirmations: FgConfirmation[] = [];
  for (let i = 0; i < fgConfirmations.length; i += 1) {
    if (fgConfirmations[i].productionOrderId === prodOrder.id) {
      confirmations.push(fgConfirmations[i]);
    }
  }
  return computeProductionOrderMetricsFromList(prodOrder, confirmations);
}

export function computePlannedOrderMetrics(
  planOrder: PlannedOrder,
  productionOrders: ProductionOrder[],
  fgConfirmations: FgConfirmation[]
): PlannedOrderMetrics {
  const linkedProdOrders = productionOrders.filter(
    (po) => po.plannedOrderId === planOrder.id
  );
  const prodIds = new Set(linkedProdOrders.map((po) => po.id));
  const confsByProdId = new Map<string, FgConfirmation[]>();
  for (let i = 0; i < fgConfirmations.length; i += 1) {
    const c = fgConfirmations[i];
    if (prodIds.has(c.productionOrderId)) {
      const list = confsByProdId.get(c.productionOrderId);
      if (list) list.push(c);
      else confsByProdId.set(c.productionOrderId, [c]);
    }
  }
  const prodMetricsById = new Map<string, ProductionOrderMetrics>();
  for (let i = 0; i < linkedProdOrders.length; i += 1) {
    const po = linkedProdOrders[i];
    prodMetricsById.set(
      po.id,
      computeProductionOrderMetricsFromList(po, confsByProdId.get(po.id) || [])
    );
  }
  return computePlannedOrderMetricsFromIndexed(planOrder, linkedProdOrders, prodMetricsById);
}

export function computeSalesOrderMetrics(
  salesOrder: SalesOrder,
  plannedOrders: PlannedOrder[],
  productionOrders: ProductionOrder[],
  fgConfirmations: FgConfirmation[]
): SalesOrderMetrics {
  const idx = buildOrderMetricsIndex(
    [salesOrder],
    plannedOrders.filter((p) => p.salesOrderId === salesOrder.id),
    productionOrders,
    fgConfirmations
  );
  return idx.salesMetricsById.get(salesOrder.id)!;
}

export function suggestPlanDateFromDelivery(deliveryDate: string, leadDays = 3): string {
  if (!deliveryDate) return new Date().toISOString().slice(0, 10);
  const parsed = new Date(`${deliveryDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return deliveryDate;
  parsed.setDate(parsed.getDate() - leadDays);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const finalDate = parsed < today ? today : parsed;
  return finalDate.toISOString().slice(0, 10);
}

let cachedTodayStr = '';
let cachedTodayExpiresAt = 0;

function getTodayIsoDate(): string {
  const now = Date.now();
  if (now >= cachedTodayExpiresAt || !cachedTodayStr) {
    cachedTodayStr = new Date(now).toISOString().slice(0, 10);
    cachedTodayExpiresAt = now + 60_000;
  }
  return cachedTodayStr;
}

export function isDateOverdue(dateStr: string, isCompleted: boolean): boolean {
  if (isCompleted || !dateStr) return false;
  return dateStr < getTodayIsoDate();
}
