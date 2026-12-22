import {
  BomItem,
  OrderBomItem,
  ProductionOrder,
  ProductionRmReservation,
  RawMaterial,
} from '../types/inventory';

function round4(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(4));
}

export function sumRmReservations(list?: ProductionRmReservation[]): number {
  if (!Array.isArray(list) || list.length === 0) return 0;
  return round4(list.reduce((sum, r) => sum + (Number(r.qty) > 0 ? Number(r.qty) : 0), 0));
}

export function getRmReservationsAtLocation(
  mat: RawMaterial,
  location: 'MPKS' | 'MPKP'
): ProductionRmReservation[] {
  const raw = location === 'MPKS' ? mat.mpksReservations : mat.mpkpReservations;
  if (!Array.isArray(raw)) return [];
  return raw.filter((r) => Number(r.qty) > 0.0001);
}

export function resolveProductionOrderBomLines(
  prodOrder: Pick<ProductionOrder, 'materialId' | 'sku' | 'customBom'>,
  masterBomItems: BomItem[]
): Array<{ rmMaterialId: string; rmCode: string; rmDescription: string; qtyPerUnit: number }> {
  if (Array.isArray(prodOrder.customBom)) {
    return prodOrder.customBom
      .filter((item: OrderBomItem) => Number(item.qtyPerUnit) > 0)
      .map((item) => ({
        rmMaterialId: item.rmMaterialId,
        rmCode: item.rmCode,
        rmDescription: item.rmDescription,
        qtyPerUnit: Number(item.qtyPerUnit),
      }));
  }
  const fgSkuUpper = (prodOrder.sku || '').trim().toUpperCase();
  return masterBomItems
    .filter(
      (b) =>
        (b.fgMaterialId === prodOrder.materialId ||
          b.fgCode.trim().toUpperCase() === fgSkuUpper) &&
        Number(b.qtyPerUnit) > 0
    )
    .map((b) => ({
      rmMaterialId: b.rmMaterialId,
      rmCode: b.rmCode,
      rmDescription: b.rmDescription,
      qtyPerUnit: Number(b.qtyPerUnit),
    }));
}

/**
 * Reserves BOM Raw Materials across MPKP (Production) and MPKS (Store) when a Planned Order
 * is released to a Production Order.
 * - Uses free unreserved stock at MPKP first so shop-floor stock already issued is earmarked.
 * - Places the remaining required RM qty into MPKS (Store) Reserve so Store knows what must be held & issued.
 */
export function reserveRmForProductionOrder(
  materials: RawMaterial[],
  prodOrder: ProductionOrder,
  masterBomItems: BomItem[],
  operatorName: string,
  timestamp: string,
  createId: (prefix: string) => string
): {
  materials: RawMaterial[];
  reservedRmCount: number;
  mpksReservedCount: number;
  mpkpReservedCount: number;
} {
  const bomLines = resolveProductionOrderBomLines(prodOrder, masterBomItems);
  if (bomLines.length === 0 || prodOrder.orderQty <= 0) {
    return {
      materials,
      reservedRmCount: 0,
      mpksReservedCount: 0,
      mpkpReservedCount: 0,
    };
  }

  // Aggregate required qty per RM material (matched by ID or uppercase SKU)
  const reqByMatId = new Map<string, { totalQty: number; qtyPerUnit: number }>();
  const matById = new Map(materials.map((m) => [m.id, m]));
  const matBySku = new Map(materials.map((m) => [m.sku.trim().toUpperCase(), m]));

  for (let i = 0; i < bomLines.length; i += 1) {
    const line = bomLines[i];
    const target =
      matById.get(line.rmMaterialId) || matBySku.get(line.rmCode.trim().toUpperCase());
    if (!target) continue;
    const reqQty = round4(line.qtyPerUnit * prodOrder.orderQty);
    if (reqQty <= 0) continue;
    const prev = reqByMatId.get(target.id);
    reqByMatId.set(target.id, {
      totalQty: round4((prev?.totalQty || 0) + reqQty),
      qtyPerUnit: round4((prev?.qtyPerUnit || 0) + line.qtyPerUnit),
    });
  }

  if (reqByMatId.size === 0) {
    return {
      materials,
      reservedRmCount: 0,
      mpksReservedCount: 0,
      mpkpReservedCount: 0,
    };
  }

  let reservedRmCount = 0;
  let mpksReservedCount = 0;
  let mpkpReservedCount = 0;

  const nextMaterials = materials.map((mat) => {
    const req = reqByMatId.get(mat.id);
    if (!req || req.totalQty <= 0) return mat;

    reservedRmCount += 1;
    const existingMpks = getRmReservationsAtLocation(mat, 'MPKS');
    const existingMpkp = getRmReservationsAtLocation(mat, 'MPKP');
    const currentMpkpReserved = sumRmReservations(existingMpkp);
    const mpkpFree = Math.max(0, round4((mat.mpkpUnrestrictedQty || 0) - currentMpkpReserved));

    const mpkpAlloc = round4(Math.min(req.totalQty, mpkpFree));
    const mpksAlloc = round4(Math.max(0, req.totalQty - mpkpAlloc));

    const nextMpkpList = [...existingMpkp];
    const nextMpksList = [...existingMpks];

    if (mpkpAlloc > 0.0001) {
      mpkpReservedCount += 1;
      nextMpkpList.push({
        id: createId('RMR'),
        productionOrderId: prodOrder.id,
        prodOrderNumber: prodOrder.prodOrderNumber,
        planOrderNumber: prodOrder.planOrderNumber,
        soNumber: prodOrder.soNumber,
        fgMaterialId: prodOrder.materialId,
        fgSku: prodOrder.sku,
        fgName: prodOrder.materialName,
        fgOrderQty: prodOrder.orderQty,
        qtyPerFgUnit: req.qtyPerUnit,
        qty: mpkpAlloc,
        location: 'MPKP',
        remarks: `Auto-reserved on ${prodOrder.prodOrderNumber} release (${prodOrder.sku})`,
        reservedBy: operatorName,
        reservedAt: timestamp,
      });
    }

    if (mpksAlloc > 0.0001) {
      mpksReservedCount += 1;
      nextMpksList.push({
        id: createId('RMR'),
        productionOrderId: prodOrder.id,
        prodOrderNumber: prodOrder.prodOrderNumber,
        planOrderNumber: prodOrder.planOrderNumber,
        soNumber: prodOrder.soNumber,
        fgMaterialId: prodOrder.materialId,
        fgSku: prodOrder.sku,
        fgName: prodOrder.materialName,
        fgOrderQty: prodOrder.orderQty,
        qtyPerFgUnit: req.qtyPerUnit,
        qty: mpksAlloc,
        location: 'MPKS',
        remarks: `Auto-reserved on ${prodOrder.prodOrderNumber} release (${prodOrder.sku})`,
        reservedBy: operatorName,
        reservedAt: timestamp,
      });
    }

    return {
      ...mat,
      mpksReservations: nextMpksList,
      mpksReserveQty: sumRmReservations(nextMpksList),
      mpkpReservations: nextMpkpList,
      mpkpReserveQty: sumRmReservations(nextMpkpList),
      lastUpdatedBy: operatorName,
      lastUpdatedAt: timestamp,
    };
  });

  return {
    materials: nextMaterials,
    reservedRmCount,
    mpksReservedCount,
    mpkpReservedCount,
  };
}

/**
 * When Store posts a 261 Issue (MPKS -> MPKP) for a raw material, automatically shifts
 * matching RM reservations from MPKS Reserve to MPKP Reserve (FIFO by reservedAt).
 */
export function shiftRmReserveOn261Issue(
  mat: RawMaterial,
  issuedQty: number,
  operatorName: string,
  timestamp: string,
  createId: (prefix: string) => string,
  preferredProdOrderId?: string
): Pick<RawMaterial, 'mpksReservations' | 'mpksReserveQty' | 'mpkpReservations' | 'mpkpReserveQty'> {
  const existingMpks = getRmReservationsAtLocation(mat, 'MPKS');
  const existingMpkp = getRmReservationsAtLocation(mat, 'MPKP');
  if (issuedQty <= 0.0001 || existingMpks.length === 0) {
    return {
      mpksReservations: existingMpks,
      mpksReserveQty: sumRmReservations(existingMpks),
      mpkpReservations: existingMpkp,
      mpkpReserveQty: sumRmReservations(existingMpkp),
    };
  }

  // If a specific Production Order was specified on 261 Issue, shift that order's MPKS reserve first,
  // then fall back to remaining MPKS reserves in FIFO order.
  const orderedMpks = preferredProdOrderId
    ? [
        ...existingMpks.filter((e) => e.productionOrderId === preferredProdOrderId),
        ...existingMpks.filter((e) => e.productionOrderId !== preferredProdOrderId),
      ]
    : existingMpks;

  let remainingShift = round4(issuedQty);
  const nextMpks: ProductionRmReservation[] = [];
  const nextMpkp: ProductionRmReservation[] = existingMpkp.map((e) => ({ ...e }));

  for (let i = 0; i < orderedMpks.length; i += 1) {
    const entry = orderedMpks[i];
    if (remainingShift <= 0.0001) {
      nextMpks.push(entry);
      continue;
    }
    const moveQty = round4(Math.min(entry.qty, remainingShift));
    const leftInMpks = round4(entry.qty - moveQty);
    remainingShift = round4(remainingShift - moveQty);

    if (leftInMpks > 0.0001) {
      nextMpks.push({
        ...entry,
        qty: leftInMpks,
        updatedBy: operatorName,
        updatedAt: timestamp,
      });
    }

    if (moveQty > 0.0001) {
      const existingProdMpkpIdx = nextMpkp.findIndex(
        (p) => p.productionOrderId === entry.productionOrderId
      );
      if (existingProdMpkpIdx >= 0) {
        nextMpkp[existingProdMpkpIdx] = {
          ...nextMpkp[existingProdMpkpIdx],
          qty: round4(nextMpkp[existingProdMpkpIdx].qty + moveQty),
          updatedBy: operatorName,
          updatedAt: timestamp,
        };
      } else {
        nextMpkp.push({
          ...entry,
          id: createId('RMR'),
          location: 'MPKP',
          qty: moveQty,
          updatedBy: operatorName,
          updatedAt: timestamp,
        });
      }
    }
  }

  return {
    mpksReservations: nextMpks,
    mpksReserveQty: sumRmReservations(nextMpks),
    mpkpReservations: nextMpkp,
    mpkpReserveQty: sumRmReservations(nextMpkp),
  };
}

/**
 * Reduces RM reservations linked to a specific Production Order when CO11N FG Entry is posted.
 * Deducts from MPKP Reserve first, then any remainder from MPKS Reserve.
 * If the Production Order reaches 0 pending FG qty, clears any residual reservation for that order.
 */
export function reduceRmReserveForFgEntry(
  mat: RawMaterial,
  prodOrderId: string,
  fgConfirmedQty: number,
  explicitRmDeductedQty: number | undefined,
  isProdOrderFullyCompleted: boolean,
  operatorName: string,
  timestamp: string
): Pick<RawMaterial, 'mpksReservations' | 'mpksReserveQty' | 'mpkpReservations' | 'mpkpReserveQty'> | null {
  const existingMpkp = getRmReservationsAtLocation(mat, 'MPKP');
  const existingMpks = getRmReservationsAtLocation(mat, 'MPKS');

  const hasMatchingMpkp = existingMpkp.some((r) => r.productionOrderId === prodOrderId);
  const hasMatchingMpks = existingMpks.some((r) => r.productionOrderId === prodOrderId);

  if (!hasMatchingMpkp && !hasMatchingMpks) {
    return null;
  }

  if (isProdOrderFullyCompleted) {
    const nextMpkp = existingMpkp.filter((r) => r.productionOrderId !== prodOrderId);
    const nextMpks = existingMpks.filter((r) => r.productionOrderId !== prodOrderId);
    return {
      mpksReservations: nextMpks,
      mpksReserveQty: sumRmReservations(nextMpks),
      mpkpReservations: nextMpkp,
      mpkpReserveQty: sumRmReservations(nextMpkp),
    };
  }

  // Determine exact reduction amount: use explicit BOM consumption qty if provided,
  // otherwise calculate from qtyPerFgUnit * fgConfirmedQty
  const sampleEntry =
    existingMpkp.find((r) => r.productionOrderId === prodOrderId) ||
    existingMpks.find((r) => r.productionOrderId === prodOrderId);
  const fallbackReduction = sampleEntry
    ? round4(sampleEntry.qtyPerFgUnit * fgConfirmedQty)
    : 0;
  let remainingReduction = round4(
    typeof explicitRmDeductedQty === 'number' && explicitRmDeductedQty > 0
      ? explicitRmDeductedQty
      : fallbackReduction
  );

  if (remainingReduction <= 0.0001) return null;

  const reduceList = (list: ProductionRmReservation[]): ProductionRmReservation[] => {
    const next: ProductionRmReservation[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      if (entry.productionOrderId !== prodOrderId || remainingReduction <= 0.0001) {
        next.push(entry);
        continue;
      }
      const cut = round4(Math.min(entry.qty, remainingReduction));
      const nextQty = round4(entry.qty - cut);
      remainingReduction = round4(remainingReduction - cut);
      if (nextQty > 0.0001) {
        next.push({
          ...entry,
          qty: nextQty,
          updatedBy: operatorName,
          updatedAt: timestamp,
        });
      }
    }
    return next;
  };

  // Reduce MPKP (Production) first, then MPKS (Store)
  const nextMpkp = reduceList(existingMpkp);
  const nextMpks = reduceList(existingMpks);

  return {
    mpksReservations: nextMpks,
    mpksReserveQty: sumRmReservations(nextMpks),
    mpkpReservations: nextMpkp,
    mpkpReserveQty: sumRmReservations(nextMpkp),
  };
}

/**
 * Syncs or removes RM reservations when a Production Order is edited or deleted from MD04.
 */
export function syncRmReserveForProdOrderChange(
  materials: RawMaterial[],
  prodOrderId: string,
  nextPendingFgQty: number,
  removed: boolean,
  operatorName: string,
  timestamp: string
): RawMaterial[] {
  return materials.map((mat) => {
    const existingMpkp = getRmReservationsAtLocation(mat, 'MPKP');
    const existingMpks = getRmReservationsAtLocation(mat, 'MPKS');
    const hasMatch =
      existingMpkp.some((r) => r.productionOrderId === prodOrderId) ||
      existingMpks.some((r) => r.productionOrderId === prodOrderId);
    if (!hasMatch) return mat;

    if (removed || nextPendingFgQty <= 0.0001) {
      const nextMpkp = existingMpkp.filter((r) => r.productionOrderId !== prodOrderId);
      const nextMpks = existingMpks.filter((r) => r.productionOrderId !== prodOrderId);
      return {
        ...mat,
        mpksReservations: nextMpks,
        mpksReserveQty: sumRmReservations(nextMpks),
        mpkpReservations: nextMpkp,
        mpkpReserveQty: sumRmReservations(nextMpkp),
        lastUpdatedBy: operatorName,
        lastUpdatedAt: timestamp,
      };
    }

    const sample =
      existingMpkp.find((r) => r.productionOrderId === prodOrderId) ||
      existingMpks.find((r) => r.productionOrderId === prodOrderId);
    if (!sample) return mat;

    const targetTotal = round4(sample.qtyPerFgUnit * nextPendingFgQty);
    const currentMpkpForOrder = sumRmReservations(
      existingMpkp.filter((r) => r.productionOrderId === prodOrderId)
    );
    const targetMpkp = round4(Math.min(currentMpkpForOrder, targetTotal));
    const targetMpks = round4(Math.max(0, targetTotal - targetMpkp));

    const nextMpkp = existingMpkp.flatMap((r) => {
      if (r.productionOrderId !== prodOrderId) return [r];
      if (targetMpkp <= 0.0001) return [];
      return [{ ...r, qty: targetMpkp, updatedBy: operatorName, updatedAt: timestamp }];
    });

    const hasMpksEntry = existingMpks.some((r) => r.productionOrderId === prodOrderId);
    let nextMpks = existingMpks.flatMap((r) => {
      if (r.productionOrderId !== prodOrderId) return [r];
      if (targetMpks <= 0.0001) return [];
      return [{ ...r, qty: targetMpks, updatedBy: operatorName, updatedAt: timestamp }];
    });
    if (!hasMpksEntry && targetMpks > 0.0001) {
      nextMpks = [
        ...nextMpks,
        {
          ...sample,
          id: `${sample.id}-S`,
          location: 'MPKS',
          qty: targetMpks,
          updatedBy: operatorName,
          updatedAt: timestamp,
        },
      ];
    }

    return {
      ...mat,
      mpksReservations: nextMpks,
      mpksReserveQty: sumRmReservations(nextMpks),
      mpkpReservations: nextMpkp,
      mpkpReserveQty: sumRmReservations(nextMpkp),
      lastUpdatedBy: operatorName,
      lastUpdatedAt: timestamp,
    };
  });
}
