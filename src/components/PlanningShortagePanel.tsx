import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Factory,
  Lock,
  PackageCheck,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BomItem,
  FgConfirmation,
  PlannedOrder,
  ProductionOrder,
  PurchaseOrder,
  RawMaterial,
  Role,
  SfgBomItem,
} from '../types/inventory';
import { isFinishedGood, isPureFinishedGoodCode } from '../utils/locations';
import { hasExplicitSfgMaster } from '../utils/sfgBom';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import { buildOrderMetricsIndex } from '../utils/orderMetrics';
import { downloadExcelWorkbook, formatNumber } from '../utils/storage';
import { sortRows, useTableSort } from '../utils/tableSort';
import { PaginationBar } from './PaginationBar';
import { SortableTh } from './SortableTh';

export interface DirectProductionOrderPayload {
  materialId: string;
  orderQty: number;
  releaseDate: string;
  dueDate: string;
  productionLine: string;
  remarks: string;
}

interface PlanningShortagePanelProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  bomItems: BomItem[];
  sfgBomItems?: SfgBomItem[];
  plannedOrders?: PlannedOrder[];
  productionOrders: ProductionOrder[];
  fgConfirmations: FgConfirmation[];
  purchaseOrders: PurchaseOrder[];
  onDirectReleaseProductionOrder: (
    payload: DirectProductionOrderPayload
  ) => { ok: boolean; error?: string; prodOrderNumber?: string; planOrderNumber?: string };
  onOpenInPlannedOrders?: (query: string) => void;
  onOpenInFgEntry?: (prodOrderNumber: string) => void;
  onOpenInOrderMonitor?: (query: string) => void;
}

type StockBasis = 'store_free' | 'store_plus_mpkp_free';
type ModelTypeFilter = 'fg' | 'sfg' | 'all';
type ReadinessFilter = 'all' | 'complete_kit' | 'least_shortages' | 'high_shortages' | 'no_bom';
type SortMode = 'least_shortages' | 'max_kit_desc' | 'most_shortages' | 'sku_asc';

type PlanningFgSortKey =
  | 'fg'
  | 'planQty'
  | 'bom'
  | 'shortages'
  | 'readiness'
  | 'maxFullKit'
  | 'pendingPlanQty'
  | 'prodOrderQty';

type PlanningBomSortKey =
  | 'rmCode'
  | 'rmDescription'
  | 'qtyPerUnit'
  | 'requiredQty'
  | 'storeStock'
  | 'storeReserved'
  | 'mpkpFree'
  | 'netAvailable'
  | 'shortageQty'
  | 'qualityInspectionQty'
  | 'poPendingQty'
  | 'status';

interface PendingPoRmSummary {
  poNumber: string;
  supplier: string;
  pendingQty: number;
  dueDate: string;
  awaitingAdmin: boolean;
}

interface EvaluatedBomLine {
  rmMaterialId: string;
  rmCode: string;
  rmDescription: string;
  unit: string;
  qtyPerUnit: number;
  requiredQty: number;
  storeStock: number;
  storeReserved: number;
  mpkpFree: number;
  netAvailable: number;
  shortageQty: number;
  qualityInspectionQty: number;
  poPendingQty: number;
  pendingPos: PendingPoRmSummary[];
  isShort: boolean;
  maxPossibleFgQty: number;
  isMissingMaster: boolean;
}

interface OpenProdOrderSummary {
  prodOrderNumber: string;
  pendingQty: number;
  orderQty: number;
}

interface PendingPlanOrderSummary {
  planOrderNumber: string;
  pendingReleaseQty: number;
  plannedQty: number;
  soNumber?: string;
}

interface EvaluatedFgRow {
  fg: RawMaterial;
  modelType: 'FG' | 'SFG';
  planQty: number;
  bomLines: EvaluatedBomLine[];
  shortageLines: EvaluatedBomLine[];
  totalBomItems: number;
  shortageCount: number;
  availableCount: number;
  readinessPct: number;
  isFullKit: boolean;
  hasBom: boolean;
  maxBuildableQty: number;
  totalShortageQtySum: number;
  pendingPlanOrderQty: number;
  pendingPlanOrders: PendingPlanOrderSummary[];
  openProdOrderQty: number;
  openProdOrders: OpenProdOrderSummary[];
}

function round4(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(4));
}

function round2(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

function parseCodeList(raw: string): string[] {
  return raw
    .split(/[\n,;\t]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

function parseQtyList(raw: string): number[] {
  return raw
    .split(/[\n,;\t]+/)
    .map((token) => Number(token.replace(/,/g, '').trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export const PlanningShortagePanel: React.FC<PlanningShortagePanelProps> = ({
  role,
  roles,
  materials,
  bomItems,
  sfgBomItems = [],
  plannedOrders = [],
  productionOrders,
  fgConfirmations,
  purchaseOrders,
  onDirectReleaseProductionOrder,
  onOpenInPlannedOrders,
  onOpenInFgEntry,
  onOpenInOrderMonitor,
}) => {
  const canAccessPlanning = hasRoleOrAdmin(resolveRoles(role, roles), 'director', 'planning');
  const canReleaseProdOrder = canAccessPlanning;

  // Unified Compact Search / Multi-Search Inputs
  const [searchInput, setSearchInput] = useState('');
  const [planQtyInput, setPlanQtyInput] = useState('100');

  // Committed Active Search State
  const [searchMode, setSearchMode] = useState<'model' | 'batch'>('model');
  const [appliedModelQuery, setAppliedModelQuery] = useState('');
  const [appliedModelPlanQty, setAppliedModelPlanQty] = useState<number>(100);
  const [appliedBatchEntries, setAppliedBatchEntries] = useState<
    Array<{ code: string; planQty: number }>
  >([]);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  // Stock basis, model type (FG = 5+ chars, SFG = <5 chars), filters & sorting
  const [modelTypeFilter, setModelTypeFilter] = useState<ModelTypeFilter>('fg');
  const [stockBasis, setStockBasis] = useState<StockBasis>('store_free');
  const [readinessFilter, setReadinessFilter] = useState<ReadinessFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('least_shortages');
  const { sort: fgColSort, onSort: handleFgColSort, setSort: setFgColSort } =
    useTableSort<PlanningFgSortKey>(null);
  const { sort: bomColSort, onSort: handleBomColSort } =
    useTableSort<PlanningBomSortKey>(null);

  // Expanded FG details & pagination
  const [expandedFgIds, setExpandedFgIds] = useState<Set<string>>(() => new Set());
  const [expandedShowAllMap, setExpandedShowAllMap] = useState<Record<string, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Direct "Give Production Order" Modal state
  const [releaseTarget, setReleaseTarget] = useState<EvaluatedFgRow | null>(null);
  const [releaseQtyInput, setReleaseQtyInput] = useState('');
  const [releaseDate, setReleaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [productionLine, setProductionLine] = useState('');
  const [releaseRemarks, setReleaseRemarks] = useState('');
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [lastReleasedInfo, setLastReleasedInfo] = useState<{
    prodOrderNumber: string;
    planOrderNumber?: string;
    fgSku: string;
    qty: number;
    unit: string;
  } | null>(null);

  // Once explicit SFG BOMs or SFG materials exist, retire the old 3-digit SFG heuristic
  // so 3-digit FG codes are treated as normal FG models.
  const explicitSfgExists = useMemo(
    () => hasExplicitSfgMaster(sfgBomItems, materials),
    [sfgBomItems, materials]
  );

  // Indexes for fast O(1) lookup across large catalogs
  const allFgCatalog = useMemo(
    () => materials.filter((m) => isFinishedGood(m)),
    [materials]
  );

  const { fgCatalogCount, sfgCatalogCount } = useMemo(() => {
    if (explicitSfgExists) {
      return { fgCatalogCount: allFgCatalog.length, sfgCatalogCount: 0 };
    }
    let fg = 0;
    let sfg = 0;
    for (const m of allFgCatalog) {
      if (isPureFinishedGoodCode(m.sku)) fg += 1;
      else sfg += 1;
    }
    return { fgCatalogCount: fg, sfgCatalogCount: sfg };
  }, [allFgCatalog, explicitSfgExists]);

  const fgMaterials = useMemo(() => {
    if (explicitSfgExists) {
      return modelTypeFilter === 'sfg' ? [] : allFgCatalog;
    }
    if (modelTypeFilter === 'fg') {
      return allFgCatalog.filter((m) => isPureFinishedGoodCode(m.sku));
    }
    if (modelTypeFilter === 'sfg') {
      return allFgCatalog.filter((m) => !isPureFinishedGoodCode(m.sku));
    }
    return allFgCatalog;
  }, [allFgCatalog, modelTypeFilter, explicitSfgExists]);

  const matById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const matBySkuUpper = useMemo(
    () => new Map(materials.map((m) => [m.sku.trim().toUpperCase(), m])),
    [materials]
  );

  // Group BOM items by FG (matching either fgMaterialId or uppercase fgCode)
  const bomByFgKey = useMemo(() => {
    const byId = new Map<string, BomItem[]>();
    const byCode = new Map<string, BomItem[]>();
    for (const b of bomItems) {
      if (Number(b.qtyPerUnit) <= 0) continue;
      if (b.fgMaterialId) {
        const list = byId.get(b.fgMaterialId) || [];
        list.push(b);
        byId.set(b.fgMaterialId, list);
      }
      const code = (b.fgCode || '').trim().toUpperCase();
      if (code) {
        const list = byCode.get(code) || [];
        list.push(b);
        byCode.set(code, list);
      }
    }
    return { byId, byCode };
  }, [bomItems]);

  // Single-pass O(N) index for both Open Production Orders AND Planned Orders Pending to Issue per FG
  const { openProdByFgKey, pendingPlanByFgKey } = useMemo(() => {
    const prodById = new Map<string, { totalPendingQty: number; orders: OpenProdOrderSummary[] }>();
    const prodByCode = new Map<string, { totalPendingQty: number; orders: OpenProdOrderSummary[] }>();
    const planById = new Map<string, { totalPendingQty: number; orders: PendingPlanOrderSummary[] }>();
    const planByCode = new Map<string, { totalPendingQty: number; orders: PendingPlanOrderSummary[] }>();

    const addProdEntry = (
      map: Map<string, { totalPendingQty: number; orders: OpenProdOrderSummary[] }>,
      key: string,
      entry: OpenProdOrderSummary
    ) => {
      if (!key) return;
      const existing = map.get(key) || { totalPendingQty: 0, orders: [] };
      existing.totalPendingQty = round2(existing.totalPendingQty + entry.pendingQty);
      existing.orders.push(entry);
      map.set(key, existing);
    };

    const addPlanEntry = (
      map: Map<string, { totalPendingQty: number; orders: PendingPlanOrderSummary[] }>,
      key: string,
      entry: PendingPlanOrderSummary
    ) => {
      if (!key) return;
      const existing = map.get(key) || { totalPendingQty: 0, orders: [] };
      existing.totalPendingQty = round2(existing.totalPendingQty + entry.pendingReleaseQty);
      existing.orders.push(entry);
      map.set(key, existing);
    };

    const idx = buildOrderMetricsIndex([], plannedOrders, productionOrders, fgConfirmations);

    for (const po of productionOrders) {
      const metrics = idx.prodMetricsById.get(po.id)!;
      if (metrics.pendingQty <= 0.0001) continue;
      const entry: OpenProdOrderSummary = {
        prodOrderNumber: po.prodOrderNumber,
        pendingQty: round2(metrics.pendingQty),
        orderQty: round2(po.orderQty),
      };
      if (po.materialId) {
        addProdEntry(prodById, po.materialId, entry);
      }
      const skuKey = (po.sku || '').trim().toUpperCase();
      if (skuKey) {
        addProdEntry(prodByCode, skuKey, entry);
      }
    }

    for (const plan of plannedOrders) {
      const metrics = idx.planMetricsById.get(plan.id)!;
      if (
        metrics.status === 'COMPLETED' ||
        metrics.status === 'SHORT_CLOSED' ||
        metrics.pendingReleaseQty <= 0.0001
      ) {
        continue;
      }
      const entry: PendingPlanOrderSummary = {
        planOrderNumber: plan.planOrderNumber,
        pendingReleaseQty: round2(metrics.pendingReleaseQty),
        plannedQty: round2(plan.plannedQty),
        soNumber: plan.soNumber,
      };
      if (plan.materialId) {
        addPlanEntry(planById, plan.materialId, entry);
      }
      const skuKey = (plan.sku || '').trim().toUpperCase();
      if (skuKey) {
        addPlanEntry(planByCode, skuKey, entry);
      }
    }

    return {
      openProdByFgKey: { byId: prodById, byCode: prodByCode },
      pendingPlanByFgKey: { byId: planById, byCode: planByCode },
    };
  }, [plannedOrders, productionOrders, fgConfirmations]);

  // Index pending ("Still to Deliver") Purchase Order qty per Raw Material (across all open/partial POs)
  const pendingPoByRmKey = useMemo(() => {
    const map = new Map<string, { totalPendingQty: number; orders: PendingPoRmSummary[] }>();

    for (const po of purchaseOrders) {
      if (po.status === 'RECEIVED') continue;
      for (const item of po.items || []) {
        const orderedQty = Number(item.orderedQty || 0);
        const receivedQty = Number(item.receivedQty || 0);
        const pendingQty = Math.max(0, round4(orderedQty - receivedQty));
        if (pendingQty <= 0.0001) continue;

        const skuUpper = (item.sku || '').trim().toUpperCase();
        const mat = matById.get(item.materialId) || (skuUpper ? matBySkuUpper.get(skuUpper) : undefined);
        const canonicalKey = mat ? mat.id : skuUpper ? `SKU:${skuUpper}` : item.materialId;
        if (!canonicalKey) continue;

        const existing = map.get(canonicalKey) || { totalPendingQty: 0, orders: [] };
        existing.totalPendingQty = round4(existing.totalPendingQty + pendingQty);

        const dueDate = item.dueDate || po.expectedDate || po.orderDate || '';
        const existingPoEntry = existing.orders.find((o) => o.poNumber === po.poNumber);
        if (existingPoEntry) {
          existingPoEntry.pendingQty = round4(existingPoEntry.pendingQty + pendingQty);
        } else {
          existing.orders.push({
            poNumber: po.poNumber,
            supplier: po.supplier || '—',
            pendingQty,
            dueDate,
            awaitingAdmin: po.approvalStatus === 'PENDING_ADMIN',
          });
        }
        map.set(canonicalKey, existing);
      }
    }

    return map;
  }, [purchaseOrders, matById, matBySkuUpper]);

  // Evaluate an FG at a given Plan Qty using current Store & Reserved stock
  const evaluateFg = (fg: RawMaterial, planQty: number): EvaluatedFgRow => {
    const skuUpper = fg.sku.trim().toUpperCase();
    const rawLines = bomByFgKey.byId.get(fg.id) || bomByFgKey.byCode.get(skuUpper) || [];

    // Aggregate duplicate RM codes within the same FG BOM
    const aggMap = new Map<
      string,
      {
        rmMaterialId: string;
        rmCode: string;
        rmDescription: string;
        qtyPerUnit: number;
        mat?: RawMaterial;
      }
    >();

    for (const item of rawLines) {
      const mat =
        matById.get(item.rmMaterialId) || matBySkuUpper.get(item.rmCode.trim().toUpperCase());
      const key = mat ? mat.id : `SKU:${item.rmCode.trim().toUpperCase()}`;
      const prev = aggMap.get(key);
      if (prev) {
        prev.qtyPerUnit = round4(prev.qtyPerUnit + Number(item.qtyPerUnit));
      } else {
        aggMap.set(key, {
          rmMaterialId: mat?.id || item.rmMaterialId || key,
          rmCode: mat?.sku || item.rmCode,
          rmDescription: mat?.name || item.rmDescription,
          qtyPerUnit: round4(Number(item.qtyPerUnit)),
          mat,
        });
      }
    }

    const evaluatedLines: EvaluatedBomLine[] = [];
    aggMap.forEach((entry) => {
      const mat = entry.mat;
      // Mutually exclusive buckets to prevent any duplicated quantity:
      // 1) storeStock = MPKS Unrestricted (QC-approved)
      // 2) qualityInspectionQty = MPKS Quality Inspection (101 inwarded, awaiting 321 approval; already deducted from PO pending)
      // 3) poPendingQty = Open PO balance not yet inwarded (ordered - received)
      const storeStock = round4(mat?.currentStock || 0);
      const storeReserved = round4(mat?.mpksReserveQty || 0);
      const qualityInspectionQty = Math.max(0, round4(mat?.qualityInspectionQty || 0));
      const storeFree = Math.max(0, round4(storeStock - storeReserved));
      const mpkpFree = mat
        ? Math.max(0, round4((mat.mpkpUnrestrictedQty || 0) - (mat.mpkpReserveQty || 0)))
        : 0;
      const netAvailable =
        stockBasis === 'store_plus_mpkp_free' ? round4(storeFree + mpkpFree) : storeFree;
      const requiredQty = round4(entry.qtyPerUnit * planQty);
      const shortageQty = Math.max(0, round4(requiredQty - netAvailable));
      const isShort = shortageQty > 0.0001;
      const maxPossibleFgQty =
        entry.qtyPerUnit > 0 ? Math.floor((netAvailable + 1e-9) / entry.qtyPerUnit) : 0;
      const rmCanonicalKey = mat ? mat.id : `SKU:${entry.rmCode.trim().toUpperCase()}`;
      const pendingPoInfo = pendingPoByRmKey.get(rmCanonicalKey);

      evaluatedLines.push({
        rmMaterialId: entry.rmMaterialId,
        rmCode: entry.rmCode,
        rmDescription: entry.rmDescription,
        unit: mat?.unit || 'Nos',
        qtyPerUnit: entry.qtyPerUnit,
        requiredQty,
        storeStock,
        storeReserved,
        mpkpFree,
        netAvailable,
        shortageQty,
        qualityInspectionQty,
        poPendingQty: pendingPoInfo?.totalPendingQty || 0,
        pendingPos: pendingPoInfo?.orders || [],
        isShort,
        maxPossibleFgQty,
        isMissingMaster: !mat,
      });
    });

    // Sort BOM lines: shortages first (largest shortage first), then available lines by code
    evaluatedLines.sort((a, b) => {
      if (a.isShort !== b.isShort) return a.isShort ? -1 : 1;
      if (a.isShort && b.isShort) return b.shortageQty - a.shortageQty;
      return a.rmCode.localeCompare(b.rmCode);
    });

    const shortageLines = evaluatedLines.filter((l) => l.isShort);
    const totalBomItems = evaluatedLines.length;
    const shortageCount = shortageLines.length;
    const availableCount = totalBomItems - shortageCount;
    const hasBom = totalBomItems > 0;
    const readinessPct = hasBom ? Math.round((availableCount / totalBomItems) * 100) : 0;
    const isFullKit = hasBom && shortageCount === 0;
    const maxBuildableQty = hasBom
      ? Math.min(...evaluatedLines.map((l) => l.maxPossibleFgQty))
      : 0;
    const totalShortageQtySum = round2(
      shortageLines.reduce((sum, l) => sum + l.shortageQty, 0)
    );

    const openProdInfo = openProdByFgKey.byId.get(fg.id) || openProdByFgKey.byCode.get(skuUpper);
    const pendingPlanInfo =
      pendingPlanByFgKey.byId.get(fg.id) || pendingPlanByFgKey.byCode.get(skuUpper);

    return {
      fg,
      modelType: explicitSfgExists || isPureFinishedGoodCode(fg.sku) ? 'FG' : 'SFG',
      planQty,
      bomLines: evaluatedLines,
      shortageLines,
      totalBomItems,
      shortageCount,
      availableCount,
      readinessPct,
      isFullKit,
      hasBom,
      maxBuildableQty,
      totalShortageQtySum,
      pendingPlanOrderQty: pendingPlanInfo?.totalPendingQty || 0,
      pendingPlanOrders: pendingPlanInfo?.orders || [],
      openProdOrderQty: openProdInfo?.totalPendingQty || 0,
      openProdOrders: openProdInfo?.orders || [],
    };
  };

  // Evaluate target FGs according to active search mode (Model Search vs Multi-FG Batch Search)
  const { evaluatedRows, unmatchedBatchCodes } = useMemo(() => {
    const unmatched: string[] = [];

    if (searchMode === 'batch' && appliedBatchEntries.length > 0) {
      const seenIds = new Set<string>();
      const rows: EvaluatedFgRow[] = [];

      appliedBatchEntries.forEach(({ code, planQty }) => {
        const cleanUpper = code.trim().toUpperCase();
        if (!cleanUpper) return;
        const directSkuHit = matBySkuUpper.get(cleanUpper);
        const exactFg =
          (directSkuHit && isFinishedGood(directSkuHit) ? directSkuHit : undefined) ||
          allFgCatalog.find((m) => m.name.trim().toUpperCase() === cleanUpper) ||
          allFgCatalog.find(
            (m) =>
              m.sku.trim().toUpperCase().includes(cleanUpper) ||
              m.name.trim().toUpperCase().includes(cleanUpper)
          );
        if (!exactFg) {
          unmatched.push(code);
          return;
        }
        if (seenIds.has(exactFg.id)) return;
        seenIds.add(exactFg.id);
        rows.push(evaluateFg(exactFg, planQty));
      });

      return { evaluatedRows: rows, unmatchedBatchCodes: unmatched };
    }

    // Model / Customised Search mode
    const q = appliedModelQuery.trim().toLowerCase();
    const targetFgs = q
      ? fgMaterials.filter(
          (m) =>
            m.sku.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            (m.grade || '').toLowerCase().includes(q)
        )
      : fgMaterials;

    const safeQty = appliedModelPlanQty > 0 ? appliedModelPlanQty : 1;
    const rows = targetFgs.map((fg) => evaluateFg(fg, safeQty));
    return { evaluatedRows: rows, unmatchedBatchCodes: unmatched };
  }, [
    searchMode,
    appliedBatchEntries,
    appliedModelQuery,
    appliedModelPlanQty,
    allFgCatalog,
    fgMaterials,
    bomByFgKey,
    openProdByFgKey,
    pendingPlanByFgKey,
    pendingPoByRmKey,
    matById,
    matBySkuUpper,
    stockBasis,
  ]);

  // Summary KPIs across evaluated FGs
  const kpis = useMemo(() => {
    let completeKit = 0;
    let leastShortages = 0;
    let highShortages = 0;
    let noBom = 0;
    evaluatedRows.forEach((r) => {
      if (!r.hasBom) {
        noBom += 1;
      } else if (r.shortageCount === 0) {
        completeKit += 1;
      } else if (r.shortageCount <= 3) {
        leastShortages += 1;
      } else {
        highShortages += 1;
      }
    });
    return {
      total: evaluatedRows.length,
      completeKit,
      leastShortages,
      highShortages,
      noBom,
    };
  }, [evaluatedRows]);

  // Apply filter chip + sorting
  const visibleRows = useMemo(() => {
    const filtered = evaluatedRows.filter((r) => {
      if (readinessFilter === 'complete_kit') return r.isFullKit;
      if (readinessFilter === 'least_shortages') return r.hasBom && r.shortageCount >= 1 && r.shortageCount <= 3;
      if (readinessFilter === 'high_shortages') return r.hasBom && r.shortageCount >= 4;
      if (readinessFilter === 'no_bom') return !r.hasBom;
      return true;
    });

    if (fgColSort) {
      return sortRows(filtered, fgColSort, {
        fg: (r) => r.fg.sku,
        planQty: (r) => r.planQty,
        bom: (r) => r.totalBomItems,
        shortages: (r) => (r.hasBom ? r.shortageCount : Number.POSITIVE_INFINITY),
        readiness: (r) => (r.hasBom ? r.readinessPct : -1),
        maxFullKit: (r) => r.maxBuildableQty,
        pendingPlanQty: (r) => r.pendingPlanOrderQty,
        prodOrderQty: (r) => r.openProdOrderQty,
      });
    }

    return [...filtered].sort((a, b) => {
      // Always push FGs without BOM to bottom unless sorting by SKU
      if (sortMode !== 'sku_asc' && a.hasBom !== b.hasBom) {
        return a.hasBom ? -1 : 1;
      }
      if (sortMode === 'least_shortages') {
        if (a.shortageCount !== b.shortageCount) return a.shortageCount - b.shortageCount;
        if (b.readinessPct !== a.readinessPct) return b.readinessPct - a.readinessPct;
        if (b.maxBuildableQty !== a.maxBuildableQty) return b.maxBuildableQty - a.maxBuildableQty;
        return a.fg.sku.localeCompare(b.fg.sku);
      }
      if (sortMode === 'max_kit_desc') {
        if (b.maxBuildableQty !== a.maxBuildableQty) return b.maxBuildableQty - a.maxBuildableQty;
        if (a.shortageCount !== b.shortageCount) return a.shortageCount - b.shortageCount;
        return a.fg.sku.localeCompare(b.fg.sku);
      }
      if (sortMode === 'most_shortages') {
        if (b.shortageCount !== a.shortageCount) return b.shortageCount - a.shortageCount;
        return a.fg.sku.localeCompare(b.fg.sku);
      }
      return a.fg.sku.localeCompare(b.fg.sku);
    });
  }, [evaluatedRows, readinessFilter, sortMode, fgColSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchMode,
    appliedModelQuery,
    appliedBatchEntries,
    modelTypeFilter,
    readinessFilter,
    sortMode,
    fgColSort,
    pageSize,
  ]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return visibleRows.slice(start, start + pageSize);
  }, [visibleRows, currentPage, pageSize]);

  // Unified Search / Multi-Search Handler: handles All FGs, single/customised model, or comma-separated Multi-FG batch
  const handleUnifiedSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const qtys = parseQtyList(planQtyInput);
    if (qtys.length === 0) {
      setSearchNotice('Enter a valid Plan Qty (single qty for all, or comma-separated qtys per FG).');
      return;
    }

    const trimmedQuery = searchInput.trim();
    const isMultiInput = /[\n,;\t]/.test(trimmedQuery);

    if (isMultiInput) {
      const codes = parseCodeList(trimmedQuery);
      if (codes.length === 0) {
        setSearchMode('model');
        setAppliedModelQuery('');
        setAppliedModelPlanQty(round2(qtys[0]));
        setAppliedBatchEntries([]);
        setSearchNotice(null);
        return;
      }
      const entries = codes.map((code, idx) => ({
        code,
        planQty: round2(qtys.length === 1 ? qtys[0] : (qtys[idx] ?? qtys[qtys.length - 1])),
      }));
      setSearchMode('batch');
      setAppliedBatchEntries(entries);
      setReadinessFilter('all');
      setSearchNotice(null);
      return;
    }

    setSearchMode('model');
    setAppliedModelQuery(trimmedQuery);
    setAppliedModelPlanQty(round2(qtys[0]));
    setAppliedBatchEntries([]);
    setSearchNotice(null);
  };

  const handleResetAll = () => {
    setSearchMode('model');
    setModelTypeFilter('fg');
    setSearchInput('');
    setPlanQtyInput('100');
    setAppliedModelQuery('');
    setAppliedModelPlanQty(100);
    setAppliedBatchEntries([]);
    setReadinessFilter('all');
    setSortMode('least_shortages');
    setSearchNotice(null);
  };

  const hasActiveSearchFilter =
    searchMode === 'batch' || appliedModelQuery.trim().length > 0 || readinessFilter !== 'all';

  const toggleExpandFg = (fgId: string) => {
    setExpandedFgIds((prev) => {
      const next = new Set(prev);
      if (next.has(fgId)) next.delete(fgId);
      else next.add(fgId);
      return next;
    });
  };

  const openReleaseModal = (row: EvaluatedFgRow, presetQty?: number) => {
    setReleaseTarget(row);
    const chosenQty = presetQty && presetQty > 0 ? presetQty : row.planQty;
    setReleaseQtyInput(String(chosenQty));
    setProductionLine('');
    setReleaseRemarks(
      row.isFullKit
        ? `Released from Planning · Full Complete Kit (${row.totalBomItems}/${row.totalBomItems} RMs ready)`
        : `Released from Planning · ${row.shortageCount} RM shortage(s) noted at release`
    );
    setReleaseError(null);
  };

  const handleConfirmDirectRelease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTarget) return;
    const qty = Number(releaseQtyInput);
    if (!Number.isFinite(qty) || qty <= 0) {
      setReleaseError('Production Order quantity must be greater than zero.');
      return;
    }
    if (!releaseDate) {
      setReleaseError('Select a release date.');
      return;
    }
    const res = onDirectReleaseProductionOrder({
      materialId: releaseTarget.fg.id,
      orderQty: round2(qty),
      releaseDate,
      dueDate: dueDate || releaseDate,
      productionLine: productionLine.trim(),
      remarks: releaseRemarks.trim(),
    });
    if (!res.ok) {
      setReleaseError(res.error || 'Unable to release Production Order.');
      return;
    }
    setLastReleasedInfo({
      prodOrderNumber: res.prodOrderNumber || 'PRD',
      planOrderNumber: res.planOrderNumber,
      fgSku: releaseTarget.fg.sku,
      qty: round2(qty),
      unit: releaseTarget.fg.unit,
    });
    setReleaseTarget(null);
  };

  const handleExportExcel = () => {
    const summaryHeaders = [
      'Rank',
      'FG / SFG Code',
      'Model Type',
      'Description',
      'Plan Qty',
      'Unit',
      'Total BOM Items',
      'Available RMs',
      'Shortage Count',
      'Kit Readiness (%)',
      'Kit Status',
      'Max Complete Kit Qty',
      'Planned Orders Pending to Issue',
      'Pending Planned Order Nos',
      'Production Order Status',
      'Open Prod. Order Qty (Excl. FG Entry)',
      'Open Prod. Order Nos',
      'Shortage RM Details',
    ];
    const summaryRows = visibleRows.map((r, idx) => [
      idx + 1,
      r.fg.sku,
      r.modelType,
      r.fg.name,
      r.planQty,
      r.fg.unit,
      r.totalBomItems,
      r.availableCount,
      r.shortageCount,
      r.readinessPct,
      !r.hasBom ? 'NO BOM' : r.isFullKit ? 'FULL COMPLETE KIT' : `${r.shortageCount} SHORTAGE(S)`,
      r.maxBuildableQty,
      r.pendingPlanOrderQty,
      r.pendingPlanOrders.length > 0
        ? r.pendingPlanOrders
            .map((p) => `${p.planOrderNumber} (${formatNumber(p.pendingReleaseQty)})`)
            .join(', ')
        : '0',
      r.openProdOrderQty > 0 ? 'GIVEN' : 'NOT GIVEN',
      r.openProdOrderQty,
      r.openProdOrders.length > 0
        ? r.openProdOrders.map((o) => `${o.prodOrderNumber} (${formatNumber(o.pendingQty)})`).join(', ')
        : '—',
      r.shortageLines.length === 0
        ? r.hasBom
          ? 'All BOM RMs Available'
          : 'No BOM Mapped'
        : r.shortageLines
            .map((l) => `${l.rmCode}: Short ${formatNumber(l.shortageQty)} ${l.unit}`)
            .join('; '),
    ]);

    const detailHeaders = [
      'FG / SFG Code',
      'Model Type',
      'Description',
      'Plan Qty',
      'RM Code',
      'RM Description',
      'Qty Per FG',
      'Required Qty',
      'Store Stock (MPKS)',
      'Reserved (MPKS)',
      'Net Free Available',
      'Shortage Qty',
      'Quality Inspection (MPKS)',
      'Still to Deliver (PO)',
      'Pending PO Nos',
      'Unit',
      'Status',
    ];
    const detailRows: Array<Array<string | number>> = [];
    visibleRows.forEach((r) => {
      r.shortageLines.forEach((l) => {
        detailRows.push([
          r.fg.sku,
          r.modelType,
          r.fg.name,
          r.planQty,
          l.rmCode,
          l.rmDescription,
          l.qtyPerUnit,
          l.requiredQty,
          l.storeStock,
          l.storeReserved,
          l.netAvailable,
          l.shortageQty,
          l.qualityInspectionQty,
          l.poPendingQty,
          l.pendingPos.length > 0
            ? l.pendingPos.map((p) => `${p.poNumber} (${formatNumber(p.pendingQty)})`).join(', ')
            : '—',
          l.unit,
          'SHORTAGE',
        ]);
      });
    });

    downloadExcelWorkbook(
      `mpee-planning-fg-shortages-${new Date().toISOString().slice(0, 10)}.xlsx`,
      [
        { name: 'FG Kit Readiness', headers: summaryHeaders, rows: summaryRows },
        {
          name: 'RM Shortages Detail',
          headers: detailHeaders,
          rows:
            detailRows.length > 0
              ? detailRows
              : [['—', '', 'No RM shortages found for current filter', 0, '', '', 0, 0, 0, 0, 0, 0, 0, 0, '—', '', 'OK']],
        },
      ]
    );
  };

  if (!canAccessPlanning) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-slate-600" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Admin, Director, or Planning Clearance Required · Planning (CO09)
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              FG Kit Readiness, RM Shortage Evaluation, and Direct Production Order release in
              Planning (CO09) are restricted to Plant Admin, Managing Director, and Planning
              accounts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Recently Released Production Order Banner */}
      {lastReleasedInfo && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Released{' '}
              <strong className="font-mono">{lastReleasedInfo.prodOrderNumber}</strong> for{' '}
              <strong className="font-mono">{lastReleasedInfo.fgSku}</strong> (
              <strong className="font-mono tabular-nums">
                {formatNumber(lastReleasedInfo.qty)} {lastReleasedInfo.unit}
              </strong>
              ) &amp; reserved BOM RM stock in Store.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {onOpenInOrderMonitor && (
              <button
                type="button"
                onClick={() => onOpenInOrderMonitor(lastReleasedInfo.prodOrderNumber)}
                className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-100 rounded"
              >
                COOIS
              </button>
            )}
            {onOpenInFgEntry && (
              <button
                type="button"
                onClick={() => onOpenInFgEntry(lastReleasedInfo.prodOrderNumber)}
                className="px-2 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
              >
                FG Entry
              </button>
            )}
            <button
              type="button"
              onClick={() => setLastReleasedInfo(null)}
              className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* SLEEK UNIFIED PLANNING COMMAND BAR + RESULTS TABLE */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {/* Row 1: Compact Header + Stock Basis + Export */}
        <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-[#0070F2]/10 border border-[#0070F2]/20 flex items-center justify-center text-[#0070F2] shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-display font-bold text-slate-900 truncate">
              Planning · Kit &amp; Shortage Readiness
            </h2>
            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#0070F2] bg-[#0070F2]/10 border border-[#0070F2]/20 rounded">
              CO09
            </span>
            <span className="hidden md:inline-block text-[11px] text-slate-500 truncate">
              {searchMode === 'batch'
                ? `· Batch: ${appliedBatchEntries.length} FG code(s)`
                : appliedModelQuery
                  ? `· Model "${appliedModelQuery}" · Qty ${formatNumber(appliedModelPlanQty)}`
                  : `· All FGs · Qty ${formatNumber(appliedModelPlanQty)}`}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* FG (5+ chars) vs SFG (<5 chars) Selector */}
            <div
              className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]"
              title="FG: item codes with 5 or more characters · SFG: item codes with fewer than 5 characters"
            >
              <button
                type="button"
                onClick={() => setModelTypeFilter('fg')}
                className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                  modelTypeFilter === 'fg'
                    ? 'bg-white text-[#005CC8] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                FG <span className="font-mono text-[10px] opacity-80">({fgCatalogCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setModelTypeFilter('sfg')}
                className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                  modelTypeFilter === 'sfg'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                SFG <span className="font-mono text-[10px] opacity-80">({sfgCatalogCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setModelTypeFilter('all')}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  modelTypeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
            </div>

            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setStockBasis('store_free')}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  stockBasis === 'store_free'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Net Free = Store (MPKS Unrestricted) − Store Reserved (MPKS Reserve)"
              >
                Store − Reserved
              </button>
              <button
                type="button"
                onClick={() => setStockBasis('store_plus_mpkp_free')}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  stockBasis === 'store_plus_mpkp_free'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Net Free = (MPKS Store − Reserve) + (MPKP Shop Floor − Reserve)"
              >
                Store + MPKP
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Row 2: Single Compact Unified Search / Multi-Search Bar */}
        <form
          onSubmit={handleUnifiedSearch}
          className="px-3.5 py-2.5 bg-slate-50/70 border-b border-slate-200"
        >
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                FG Code(s) / Model{' '}
                <span className="font-normal text-slate-400">
                  (single model, comma-separated FG codes, or blank for all)
                </span>
              </label>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="e.g. 10113  or  10113, 10114, FG-PC-5L  (blank = All FGs)"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
            </div>

            <div className="sm:w-44 shrink-0">
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                Plan Qty{' '}
                <span className="font-normal text-slate-400">(1 or per FG)</span>
              </label>
              <input
                type="text"
                value={planQtyInput}
                onChange={(e) => setPlanQtyInput(e.target.value)}
                placeholder="100 or 100, 200"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#005CC8] rounded-md shadow-xs transition-colors whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search / Multi-Search</span>
              </button>
              {hasActiveSearchFilter && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors"
                  title="Reset search and show all FG models"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Reset</span>
                </button>
              )}
            </div>
          </div>

          {searchNotice && (
            <div className="mt-2 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{searchNotice}</span>
            </div>
          )}

          {unmatchedBatchCodes.length > 0 && (
            <div className="mt-2 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                <strong>{unmatchedBatchCodes.length} FG code(s) not found:</strong>{' '}
                <span className="font-mono">{unmatchedBatchCodes.join(', ')}</span>
              </span>
            </div>
          )}
        </form>

        {/* Row 3: Compact Inline KPI Filter Strip + Rank Selector */}
        <div className="px-3.5 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setReadinessFilter('all')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                readinessFilter === 'all'
                  ? 'bg-[#0070F2] text-white border-[#0070F2]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>
                {modelTypeFilter === 'sfg'
                  ? 'All SFGs'
                  : modelTypeFilter === 'all'
                    ? 'All FG / SFG'
                    : 'All FGs'}
              </span>
              <span className="font-mono tabular-nums opacity-90">{kpis.total}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setReadinessFilter((prev) => (prev === 'complete_kit' ? 'all' : 'complete_kit'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                readinessFilter === 'complete_kit'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Full Complete Kits</span>
              <span className="font-mono tabular-nums">{kpis.completeKit}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setReadinessFilter((prev) =>
                  prev === 'least_shortages' ? 'all' : 'least_shortages'
                )
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                readinessFilter === 'least_shortages'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100/70'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>1–3 Shortages</span>
              <span className="font-mono tabular-nums">{kpis.leastShortages}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setReadinessFilter((prev) => (prev === 'high_shortages' ? 'all' : 'high_shortages'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                readinessFilter === 'high_shortages'
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-rose-50/70 text-rose-800 border-rose-200 hover:bg-rose-100/70'
              }`}
            >
              <span>4+ Shortages</span>
              <span className="font-mono tabular-nums">{kpis.highShortages}</span>
            </button>

            {kpis.noBom > 0 && (
              <button
                type="button"
                onClick={() =>
                  setReadinessFilter((prev) => (prev === 'no_bom' ? 'all' : 'no_bom'))
                }
                className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                  readinessFilter === 'no_bom'
                    ? 'bg-slate-700 text-white border-slate-700'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>No BOM</span>
                <span className="font-mono tabular-nums">{kpis.noBom}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
              Rank:
            </label>
            <select
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as SortMode);
                setFgColSort(null);
              }}
              className="px-2 py-1 text-[11px] border border-slate-300 rounded-md bg-white text-slate-800 focus:outline-none focus:border-[#0070F2]"
            >
              <option value="least_shortages">Least Shortages First (Full Kits Top)</option>
              <option value="max_kit_desc">Max Full Kit Qty (High → Low)</option>
              <option value="most_shortages">Most Shortages First</option>
              <option value="sku_asc">FG Code (A → Z)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2 px-2.5 w-7" />
                <SortableTh
                  sortKey="fg"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  defaultDirection="asc"
                  className="py-2 px-2.5 min-w-[200px]"
                >
                  {modelTypeFilter === 'sfg'
                    ? 'SFG Model'
                    : modelTypeFilter === 'all'
                      ? 'FG / SFG Model'
                      : 'FG Model'}
                </SortableTh>
                <SortableTh
                  sortKey="planQty"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  align="right"
                  className="py-2 px-2.5 text-right whitespace-nowrap"
                >
                  Plan Qty
                </SortableTh>
                <SortableTh
                  sortKey="bom"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  align="center"
                  className="py-2 px-2.5 text-center whitespace-nowrap"
                >
                  BOM
                </SortableTh>
                <SortableTh
                  sortKey="shortages"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  defaultDirection="asc"
                  align="center"
                  className="py-2 px-2.5 text-center whitespace-nowrap"
                >
                  Shortages
                </SortableTh>
                <SortableTh
                  sortKey="readiness"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  className="py-2 px-2.5 min-w-[115px]"
                >
                  Readiness
                </SortableTh>
                <SortableTh
                  sortKey="maxFullKit"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  align="right"
                  className="py-2 px-2.5 text-right whitespace-nowrap"
                >
                  Max Full Kit
                </SortableTh>
                <SortableTh
                  sortKey="pendingPlanQty"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  className="py-2 px-2.5 min-w-[155px] whitespace-nowrap"
                >
                  Planned Pending
                </SortableTh>
                <SortableTh
                  sortKey="prodOrderQty"
                  sort={fgColSort}
                  onSort={handleFgColSort}
                  className="py-2 px-2.5 min-w-[175px] whitespace-nowrap"
                >
                  Production Order
                </SortableTh>
                {canReleaseProdOrder && (
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canReleaseProdOrder ? 10 : 9}
                    className="py-12 px-4 text-center text-slate-500"
                  >
                    <div className="text-sm font-medium text-slate-700">
                      No Finished Good models match this filter.
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Adjust your Plan Qty, switch filter to All, or search a different FG code.
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const isExpanded = expandedFgIds.has(row.fg.id);
                  const showAllLines =
                    expandedShowAllMap[row.fg.id] ?? (row.shortageCount === 0);
                  const rawDetailLines = showAllLines ? row.bomLines : row.shortageLines;
                  const detailLines = isExpanded
                    ? sortRows(rawDetailLines, bomColSort, {
                        rmCode: (l) => l.rmCode,
                        rmDescription: (l) => l.rmDescription,
                        qtyPerUnit: (l) => l.qtyPerUnit,
                        requiredQty: (l) => l.requiredQty,
                        storeStock: (l) => l.storeStock,
                        storeReserved: (l) => l.storeReserved,
                        mpkpFree: (l) => l.mpkpFree,
                        netAvailable: (l) => l.netAvailable,
                        shortageQty: (l) => l.shortageQty,
                        qualityInspectionQty: (l) => l.qualityInspectionQty,
                        poPendingQty: (l) => l.poPendingQty,
                        status: (l) => (l.isShort ? 1 : 0),
                      })
                    : [];

                  return (
                    <React.Fragment key={row.fg.id}>
                      <tr
                        onClick={() => toggleExpandFg(row.fg.id)}
                        className={`cursor-pointer transition-colors ${
                          row.isFullKit
                            ? 'bg-emerald-50/25 hover:bg-emerald-50/60'
                            : row.hasBom && row.shortageCount <= 3
                              ? 'hover:bg-amber-50/40'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-2.5 text-slate-500 align-top">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[#0070F2]" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>

                        <td className="py-2 px-2.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-slate-900">
                              {row.fg.sku}
                            </span>
                            <span
                              className={`px-1 py-0.5 text-[9.5px] font-semibold rounded border leading-none ${
                                row.modelType === 'SFG'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-sky-50 text-[#005CC8] border-sky-200'
                              }`}
                              title={
                                row.modelType === 'SFG'
                                  ? 'Semi-Finished Good (code under 5 characters)'
                                  : 'Finished Good (code 5+ characters)'
                              }
                            >
                              {row.modelType}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                            {row.fg.name}
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap align-top">
                          {formatNumber(row.planQty)}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            {row.fg.unit}
                          </span>
                        </td>

                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-700 align-top">
                          {row.totalBomItems}
                        </td>

                        <td className="py-2 px-2.5 text-center whitespace-nowrap align-top">
                          {!row.hasBom ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-100 text-slate-600 border border-slate-200">
                              No BOM
                            </span>
                          ) : row.isFullKit ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              0 · Complete Kit
                            </span>
                          ) : row.shortageCount <= 3 ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-amber-100 text-amber-900 border border-amber-200">
                              {row.shortageCount} Short
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-rose-100 text-rose-800 border border-rose-200">
                              {row.shortageCount} Short
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2.5 align-top">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="font-semibold text-slate-800">
                              {row.readinessPct}%
                            </span>
                            <span className="text-slate-500">
                              {row.availableCount}/{row.totalBomItems}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                row.isFullKit
                                  ? 'bg-emerald-600'
                                  : row.readinessPct >= 75
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{ width: `${row.readinessPct}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                          <div
                            className={`font-semibold ${
                              row.maxBuildableQty >= row.planQty && row.hasBom
                                ? 'text-emerald-700'
                                : row.maxBuildableQty > 0
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {formatNumber(row.maxBuildableQty)}
                          </div>
                          <div className="text-[10px] text-slate-400">{row.fg.unit} ready</div>
                        </td>

                        <td className="py-2 px-2.5 align-top">
                          {row.pendingPlanOrderQty > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                  Pending
                                </span>
                                <span className="font-mono font-bold tabular-nums text-indigo-950">
                                  {formatNumber(row.pendingPlanOrderQty)}{' '}
                                  <span className="text-[10px] font-normal text-slate-500">
                                    {row.fg.unit}
                                  </span>
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {row.pendingPlanOrders.slice(0, 2).map((pld) => (
                                  <button
                                    key={pld.planOrderNumber}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onOpenInPlannedOrders) {
                                        onOpenInPlannedOrders(pld.planOrderNumber);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 rounded transition-colors"
                                    title={`Open ${pld.planOrderNumber} in Planned Orders (MD04) · Pending to Issue: ${formatNumber(pld.pendingReleaseQty)} ${row.fg.unit}`}
                                  >
                                    <span className="font-semibold">{pld.planOrderNumber}</span>
                                    <span className="tabular-nums">
                                      ({formatNumber(pld.pendingReleaseQty)})
                                    </span>
                                  </button>
                                ))}
                                {row.pendingPlanOrders.length > 2 && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 bg-indigo-50 rounded">
                                    +{row.pendingPlanOrders.length - 2} more
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span
                              className="inline-flex items-center font-mono font-semibold tabular-nums text-xs text-slate-400"
                              title="No Planned Orders pending to issue for this FG"
                            >
                              0
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2.5 align-top">
                          {row.openProdOrderQty > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-semibold rounded bg-[#0070F2]/10 text-[#005CC8] border border-[#0070F2]/25">
                                  Given
                                </span>
                                <span className="font-mono font-bold tabular-nums text-slate-900">
                                  {formatNumber(row.openProdOrderQty)}{' '}
                                  <span className="text-[10px] font-normal text-slate-500">
                                    {row.fg.unit}
                                  </span>
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {row.openProdOrders.slice(0, 2).map((po) => (
                                  <button
                                    key={po.prodOrderNumber}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onOpenInOrderMonitor) {
                                        onOpenInOrderMonitor(po.prodOrderNumber);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors"
                                    title={`Open ${po.prodOrderNumber} in Order Monitor · Pending Qty: ${formatNumber(po.pendingQty)} ${row.fg.unit} (excl. FG Entry done)`}
                                  >
                                    <span className="font-semibold text-slate-700">
                                      {po.prodOrderNumber}
                                    </span>
                                    <span className="tabular-nums">
                                      ({formatNumber(po.pendingQty)})
                                    </span>
                                  </button>
                                ))}
                                {row.openProdOrders.length > 2 && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-slate-500 bg-slate-100 rounded">
                                    +{row.openProdOrders.length - 2} more
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 text-[10.5px] font-medium rounded bg-slate-100 text-slate-500 border border-slate-200">
                              Not Given
                            </span>
                          )}
                        </td>

                        {canReleaseProdOrder && (
                          <td
                            className="py-2 px-2.5 text-right whitespace-nowrap align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={!row.hasBom}
                              onClick={() => openReleaseModal(row)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                                !row.hasBom
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : row.isFullKit
                                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                                    : 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
                              }`}
                              title={
                                row.isFullKit
                                  ? `Release Production Order for ${formatNumber(row.planQty)} ${row.fg.unit} (Full Complete Kit)`
                                  : 'Give Production Order for this FG'
                              }
                            >
                              <Factory className="w-3.5 h-3.5" />
                              <span>Give Prod. Order</span>
                            </button>
                          </td>
                        )}
                      </tr>

                      {/* EXPANDED BOM SHORTAGE BREAKDOWN */}
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={canReleaseProdOrder ? 10 : 9} className="p-3.5">
                            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800">
                                  <span>
                                    BOM Availability Breakdown ·{' '}
                                    <span className="font-mono text-[#0070F2]">{row.fg.sku}</span> (
                                    Plan Qty: {formatNumber(row.planQty)} {row.fg.unit})
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] border ${
                                      row.pendingPlanOrderQty > 0
                                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                        : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    Planned Pending to Issue:{' '}
                                    <strong>
                                      {row.pendingPlanOrderQty > 0
                                        ? `${formatNumber(row.pendingPlanOrderQty)} ${row.fg.unit}`
                                        : '0'}
                                    </strong>
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                  {row.shortageCount > 0 && (
                                    <div className="inline-flex items-center bg-slate-200/70 p-0.5 rounded-md text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedShowAllMap((prev) => ({
                                            ...prev,
                                            [row.fg.id]: false,
                                          }))
                                        }
                                        className={`px-2 py-0.5 rounded font-medium ${
                                          !showAllLines
                                            ? 'bg-white text-rose-700 shadow-xs'
                                            : 'text-slate-600'
                                        }`}
                                      >
                                        Shortages Only ({row.shortageCount})
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedShowAllMap((prev) => ({
                                            ...prev,
                                            [row.fg.id]: true,
                                          }))
                                        }
                                        className={`px-2 py-0.5 rounded font-medium ${
                                          showAllLines
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'text-slate-600'
                                        }`}
                                      >
                                        All BOM RMs ({row.totalBomItems})
                                      </button>
                                    </div>
                                  )}

                                  {canReleaseProdOrder &&
                                    row.hasBom &&
                                    row.shortageCount > 0 &&
                                    row.maxBuildableQty > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openReleaseModal(row, row.maxBuildableQty)
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-md"
                                      >
                                        <Factory className="w-3 h-3" />
                                        <span>
                                          Release Full Kit ({formatNumber(row.maxBuildableQty)}{' '}
                                          {row.fg.unit})
                                        </span>
                                      </button>
                                    )}
                                </div>
                              </div>

                              {!row.hasBom ? (
                                <div className="p-4 text-xs text-slate-500 text-center">
                                  No BOM items are linked to {row.fg.sku}. Add its BOM in Bill of
                                  Material (CS03) to calculate shortages.
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-200 text-[10.5px] font-semibold text-slate-500 uppercase bg-white">
                                        <SortableTh
                                          sortKey="rmCode"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          defaultDirection="asc"
                                          className="py-2 px-3"
                                        >
                                          RM Code
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="rmDescription"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          defaultDirection="asc"
                                          className="py-2 px-3"
                                        >
                                          Component Description
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="qtyPerUnit"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Qty / FG
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="requiredQty"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Required
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="storeStock"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Store (MPKS)
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="storeReserved"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Reserved
                                        </SortableTh>
                                        {stockBasis === 'store_plus_mpkp_free' && (
                                          <SortableTh
                                            sortKey="mpkpFree"
                                            sort={bomColSort}
                                            onSort={handleBomColSort}
                                            align="right"
                                            className="py-2 px-3 text-right"
                                          >
                                            MPKP Free
                                          </SortableTh>
                                        )}
                                        <SortableTh
                                          sortKey="netAvailable"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Net Free
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="shortageQty"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right"
                                        >
                                          Shortage Qty
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="qualityInspectionQty"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right whitespace-nowrap"
                                        >
                                          Qual. Inspection
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="poPendingQty"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="right"
                                          className="py-2 px-3 text-right whitespace-nowrap"
                                        >
                                          Still to Deliver (PO)
                                        </SortableTh>
                                        <SortableTh
                                          sortKey="status"
                                          sort={bomColSort}
                                          onSort={handleBomColSort}
                                          align="center"
                                          className="py-2 px-3 text-center"
                                        >
                                          Status
                                        </SortableTh>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                                      {detailLines.map((line) => (
                                        <tr
                                          key={line.rmMaterialId}
                                          className={line.isShort ? 'bg-rose-50/40' : ''}
                                        >
                                          <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                                            {line.rmCode}
                                          </td>
                                          <td className="py-2 px-3 font-sans text-slate-700 min-w-[180px]">
                                            {line.rmDescription}
                                            {line.isMissingMaster && (
                                              <span className="ml-1.5 text-[10px] font-mono text-rose-700">
                                                (Not in Master)
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-right text-slate-600 whitespace-nowrap">
                                            {formatNumber(line.qtyPerUnit)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                                            {formatNumber(line.requiredQty)}{' '}
                                            <span className="text-[10px] text-slate-400">
                                              {line.unit}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right text-slate-700 whitespace-nowrap">
                                            {formatNumber(line.storeStock)}
                                          </td>
                                          <td className="py-2 px-3 text-right text-amber-700 whitespace-nowrap">
                                            {formatNumber(line.storeReserved)}
                                          </td>
                                          {stockBasis === 'store_plus_mpkp_free' && (
                                            <td className="py-2 px-3 text-right text-sky-700 whitespace-nowrap">
                                              {formatNumber(line.mpkpFree)}
                                            </td>
                                          )}
                                          <td className="py-2 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                                            {formatNumber(line.netAvailable)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-bold whitespace-nowrap">
                                            {line.isShort ? (
                                              <span className="text-rose-700">
                                                -{formatNumber(line.shortageQty)} {line.unit}
                                              </span>
                                            ) : (
                                              <span className="text-emerald-700">0</span>
                                            )}
                                          </td>
                                          <td
                                            className="py-2 px-3 text-right whitespace-nowrap"
                                            title={
                                              line.qualityInspectionQty > 0
                                                ? `${formatNumber(line.qualityInspectionQty)} ${line.unit} inwarded (101) in MPKS Quality Inspection awaiting QC approval (321) — not included in Store Unrestricted or Pending PO`
                                                : 'No stock currently in Quality Inspection'
                                            }
                                          >
                                            {line.qualityInspectionQty > 0 ? (
                                              <span className="font-semibold text-violet-700">
                                                {formatNumber(line.qualityInspectionQty)}{' '}
                                                <span className="text-[10px] font-normal text-slate-400">
                                                  {line.unit}
                                                </span>
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">0</span>
                                            )}
                                          </td>
                                          <td
                                            className="py-2 px-3 text-right whitespace-nowrap"
                                            title={
                                              line.pendingPos.length > 0
                                                ? line.pendingPos
                                                    .map(
                                                      (p) =>
                                                        `${p.poNumber} (${p.supplier}): ${formatNumber(p.pendingQty)} ${line.unit}${p.dueDate ? ` · Due ${p.dueDate}` : ''}${p.awaitingAdmin ? ' · Awaiting Admin Approval' : ''}`
                                                    )
                                                    .join('\n')
                                                : 'No pending Purchase Orders for this raw material'
                                            }
                                          >
                                            {line.poPendingQty > 0 ? (
                                              <div>
                                                <span className="font-semibold text-[#005CC8]">
                                                  {formatNumber(line.poPendingQty)}{' '}
                                                  <span className="text-[10px] font-normal text-slate-400">
                                                    {line.unit}
                                                  </span>
                                                </span>
                                                <div className="text-[10px] font-mono text-slate-500">
                                                  {line.pendingPos.length === 1
                                                    ? line.pendingPos[0].poNumber
                                                    : `${line.pendingPos.length} POs`}
                                                </div>
                                              </div>
                                            ) : (
                                              <span className="text-slate-400">0</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center font-sans whitespace-nowrap">
                                            {line.isShort ? (
                                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-rose-100 text-rose-800 rounded">
                                                SHORT
                                              </span>
                                            ) : (
                                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                                                OK
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          totalItems={visibleRows.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="FG models"
        />
      </div>

      {/* DIRECT GIVE PRODUCTION ORDER MODAL */}
      {releaseTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="planning-release-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3
                  id="planning-release-modal-title"
                  className="text-base font-display font-bold text-slate-900"
                >
                  Give Production Order · {releaseTarget.fg.sku}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{releaseTarget.fg.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReleaseTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDirectRelease} className="mt-4 space-y-3.5">
              {releaseError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  {releaseError}
                </div>
              )}

              <div
                className={`p-3 rounded-lg border text-xs ${
                  releaseTarget.isFullKit
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-semibold">
                  {releaseTarget.isFullKit
                    ? `Full Complete Kit Ready · All ${releaseTarget.totalBomItems} BOM items available`
                    : `${releaseTarget.shortageCount} RM shortage(s) at ${formatNumber(releaseTarget.planQty)} ${releaseTarget.fg.unit} · Max Complete Kit right now: ${formatNumber(releaseTarget.maxBuildableQty)} ${releaseTarget.fg.unit}`}
                </div>
                <div className="text-[11px] opacity-85 mt-0.5">
                  Releasing creates a linked Planned Order &amp; Production Order and automatically reserves BOM RM stock in Master Inventory.
                </div>
              </div>

              {releaseTarget.openProdOrderQty > 0 && (
                <div className="p-2.5 rounded-lg border border-[#0070F2]/25 bg-[#0070F2]/5 text-xs text-slate-800">
                  Already given in open Production Order:{' '}
                  <strong className="font-mono tabular-nums text-[#005CC8]">
                    {formatNumber(releaseTarget.openProdOrderQty)} {releaseTarget.fg.unit}
                  </strong>{' '}
                  <span className="text-[11px] text-slate-500">
                    (
                    {releaseTarget.openProdOrders
                      .map((o) => `${o.prodOrderNumber}: ${formatNumber(o.pendingQty)}`)
                      .join(', ')}
                    {' · excl. FG Entry done'})
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Production Qty ({releaseTarget.fg.unit})
                    </label>
                    {releaseTarget.maxBuildableQty > 0 &&
                      releaseTarget.maxBuildableQty !== Number(releaseQtyInput) && (
                        <button
                          type="button"
                          onClick={() => setReleaseQtyInput(String(releaseTarget.maxBuildableQty))}
                          className="text-[10.5px] font-semibold text-[#0070F2] hover:underline"
                        >
                          Use Full Kit ({formatNumber(releaseTarget.maxBuildableQty)})
                        </button>
                      )}
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={releaseQtyInput}
                    onChange={(e) => setReleaseQtyInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Production Line (Optional)
                  </label>
                  <input
                    type="text"
                    value={productionLine}
                    onChange={(e) => setProductionLine(e.target.value)}
                    placeholder="e.g. Assembly Line 1"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Release Date
                  </label>
                  <input
                    type="date"
                    value={releaseDate}
                    onChange={(e) => setReleaseDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={releaseRemarks}
                  onChange={(e) => setReleaseRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReleaseTarget(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs"
                >
                  <Factory className="w-3.5 h-3.5" />
                  <span>Release Production Order</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
