import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Factory,
  GitBranch,
  Lock,
  PackageCheck,
  Search,
} from 'lucide-react';
import {
  BomConsumptionLine,
  BomItem,
  FgConfirmation,
  ProductionOrder,
  RawMaterial,
  Role,
  SfgBomItem,
  SfgConfirmation,
  ShiftCode,
} from '../types/inventory';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import {
  buildOrderMetricsIndex,
  isDateOverdue,
  ProdOrderStatus,
} from '../utils/orderMetrics';
import { formatNumber } from '../utils/storage';
import { sortRows, useTableSort } from '../utils/tableSort';
import { FgBomCheckModal, FgBomDraft } from './FgBomCheckModal';
import {
  PostSfgConfirmationPayload,
  SfgProductionEntryView,
} from './SfgProductionEntryView';
import {
  ShortCloseProdOrderModal,
  ShortCloseProductionOrderPayload,
} from './ShortCloseProdOrderModal';
import { SortableTh } from './SortableTh';
import { SuggestionInput, SuggestionOption } from './SuggestionInput';

export interface PostFgConfirmationPayload {
  productionOrderId: string;
  yieldQty: number;
  scrapQty: number;
  entryDate: string;
  shift: ShiftCode;
  batchOrLot: string;
  remarks: string;
  bomLines?: BomConsumptionLine[];
  syncMasterBom?: boolean;
}

interface FgProductionEntryPanelProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  bomItems: BomItem[];
  sfgBomItems: SfgBomItem[];
  productionOrders: ProductionOrder[];
  fgConfirmations: FgConfirmation[];
  sfgConfirmations: SfgConfirmation[];
  initialProdOrderNumber?: string;
  onPostFgConfirmation: (
    payload: PostFgConfirmationPayload
  ) => { ok: boolean; error?: string; confirmationNumber?: string };
  onPostSfgConfirmation: (
    payload: PostSfgConfirmationPayload
  ) => { ok: boolean; error?: string; confirmationNumber?: string; confirmationNumbers?: string[] };
  onShortCloseProductionOrder?: (
    payload: ShortCloseProductionOrderPayload
  ) => { ok: boolean; error?: string };
  onOpenInMonitor: (query: string) => void;
  onOpenSfgBomTab?: () => void;
}

function buildSuggestedBatchCode(sku: string, shift: ShiftCode): string {
  const shortSku = sku
    .replace(/^FG-PC-/i, '')
    .replace(/[^A-Z0-9]/gi, '')
    .slice(0, 5)
    .toUpperCase();
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const shiftLetter = shift ? shift.slice(-1) : '';
  return `FG-${shortSku || 'PC'}-${dd}${mm}${shiftLetter}`;
}

export const FgProductionEntryPanel: React.FC<FgProductionEntryPanelProps> = ({
  role,
  roles,
  materials,
  bomItems,
  sfgBomItems,
  productionOrders,
  fgConfirmations,
  sfgConfirmations,
  initialProdOrderNumber,
  onPostFgConfirmation,
  onPostSfgConfirmation,
  onShortCloseProductionOrder,
  onOpenInMonitor,
  onOpenSfgBomTab,
}) => {
  const userRoles = resolveRoles(role, roles);
  const canConfirm = hasRoleOrAdmin(userRoles, 'production');
  const canSyncMasterBom = hasRoleOrAdmin(userRoles, 'planning', 'director');
  const canShortClose = hasRoleOrAdmin(userRoles, 'planning', 'production', 'director');

  const [entryMode, setEntryMode] = useState<'fg' | 'sfg'>('fg');

  const fgCodesWithSfgBom = useMemo(() => {
    const set = new Set<string>();
    sfgBomItems.forEach((row) => set.add(row.fgCode.trim().toUpperCase()));
    return set;
  }, [sfgBomItems]);

  const enrichedOrders = useMemo(() => {
    const idx = buildOrderMetricsIndex([], [], productionOrders, fgConfirmations);
    return productionOrders.map((po) => ({
      order: po,
      metrics: idx.prodMetricsById.get(po.id)!,
    }));
  }, [productionOrders, fgConfirmations]);

  const pendingOrders = useMemo(() => {
    return enrichedOrders.filter(
      ({ metrics }) =>
        metrics.pendingQty > 0 &&
        metrics.status !== 'COMPLETED' &&
        metrics.status !== 'SHORT_CLOSED'
    );
  }, [enrichedOrders]);

  const closedOrderCount = enrichedOrders.length - pendingOrders.length;

  const [prodOrderQuery, setProdOrderQuery] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.prodOrderNumber;
    }
    return '';
  });
  const [fgCodeQuery, setFgCodeQuery] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.sku;
    }
    return '';
  });
  const [selectedProdId, setSelectedProdId] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.id;
    }
    return '';
  });

  useEffect(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) {
        setSelectedProdId(exact.order.id);
        setProdOrderQuery(exact.order.prodOrderNumber);
        setFgCodeQuery(exact.order.sku);
      }
    }
  }, [initialProdOrderNumber, pendingOrders]);

  const activeEntry = useMemo(
    () => pendingOrders.find((e) => e.order.id === selectedProdId) || null,
    [pendingOrders, selectedProdId]
  );

  const prodOrderSuggestions = useMemo<SuggestionOption[]>(() => {
    const fgTrimmed = fgCodeQuery.trim().toLowerCase();
    const list =
      fgTrimmed && !selectedProdId
        ? pendingOrders.filter((e) => e.order.sku.toLowerCase().includes(fgTrimmed))
        : pendingOrders;
    const source = list.length > 0 ? list : pendingOrders;
    return source.map(({ order, metrics }) => ({
      value: order.prodOrderNumber,
      label: `${order.prodOrderNumber} · ${order.sku}`,
      meta: `${order.materialName} · Pending ${formatNumber(metrics.pendingQty)}/${formatNumber(order.orderQty)} ${order.unit}${order.soNumber ? ` · ${order.soNumber}` : ''}`,
    }));
  }, [pendingOrders, fgCodeQuery, selectedProdId]);

  const fgCodeSuggestions = useMemo<SuggestionOption[]>(() => {
    const bySku = new Map<
      string,
      {
        sku: string;
        materialName: string;
        unit: string;
        primaryPrd: string;
        totalPending: number;
        orderCount: number;
      }
    >();

    pendingOrders.forEach(({ order, metrics }) => {
      const key = order.sku.toUpperCase();
      const existing = bySku.get(key);
      if (existing) {
        existing.totalPending += metrics.pendingQty;
        existing.orderCount += 1;
      } else {
        bySku.set(key, {
          sku: order.sku,
          materialName: order.materialName,
          unit: order.unit,
          primaryPrd: order.prodOrderNumber,
          totalPending: metrics.pendingQty,
          orderCount: 1,
        });
      }
    });

    return Array.from(bySku.values()).map((item) => ({
      value: item.sku,
      label: `${item.sku} · ${item.materialName}`,
      meta: `PRD: ${item.primaryPrd} · Pending ${formatNumber(item.totalPending)} ${item.unit}${
        item.orderCount > 1 ? ` (${item.orderCount} orders)` : ''
      }`,
    }));
  }, [pendingOrders]);

  const [yieldQty, setYieldQty] = useState('');
  const [scrapQty, setScrapQty] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shift, setShift] = useState<ShiftCode>('');
  const [batchOrLot, setBatchOrLot] = useState('');
  const [remarks, setRemarks] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [bomDraft, setBomDraft] = useState<FgBomDraft | null>(null);
  const [lastPosted, setLastPosted] = useState<{
    confirmationNumber: string;
    prodOrderNumber: string;
    sku: string;
    yieldQty: number;
    unit: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [shortCloseOrder, setShortCloseOrder] = useState<ProductionOrder | null>(null);

  const batchSuggestions = useMemo(() => {
    if (!activeEntry) return [];
    const base = buildSuggestedBatchCode(activeEntry.order.sku, shift);
    return [base, `${base}-01`, `${base}-02`];
  }, [activeEntry, shift]);

  const kpis = useMemo(() => {
    let totalOrderQty = 0;
    let totalCompleted = 0;
    let totalPending = 0;
    let totalScrap = 0;

    pendingOrders.forEach(({ order, metrics }) => {
      totalOrderQty += order.orderQty;
      totalCompleted += metrics.completedQty;
      totalPending += metrics.pendingQty;
      totalScrap += metrics.scrapQty;
    });

    return {
      pendingOrderCount: pendingOrders.length,
      closedOrderCount,
      totalOrderQty,
      totalCompleted,
      totalPending,
      totalScrap,
    };
  }, [pendingOrders, closedOrderCount]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pendingOrders.filter(({ order }) => {
      if (!q) return true;
      return (
        order.prodOrderNumber.toLowerCase().includes(q) ||
        order.planOrderNumber.toLowerCase().includes(q) ||
        (order.soNumber || '').toLowerCase().includes(q) ||
        (order.customer || '').toLowerCase().includes(q) ||
        order.sku.toLowerCase().includes(q) ||
        order.materialName.toLowerCase().includes(q) ||
        order.productionLine.toLowerCase().includes(q)
      );
    });
  }, [pendingOrders, searchQuery]);

  const { sort: prodSort, onSort: handleProdSort } = useTableSort<
    | 'prodOrderNumber'
    | 'planSo'
    | 'sku'
    | 'releaseDate'
    | 'productionLine'
    | 'orderQty'
    | 'completedQty'
    | 'pendingQty'
    | 'status'
  >(null);

  const sortedOrders = useMemo(() => {
    return sortRows(filteredOrders, prodSort, {
      prodOrderNumber: ({ order }) => order.prodOrderNumber,
      planSo: ({ order }) => `${order.planOrderNumber} ${order.soNumber || ''}`,
      sku: ({ order }) => order.sku,
      releaseDate: ({ order }) => order.dueDate || order.releaseDate,
      productionLine: ({ order }) => order.productionLine,
      orderQty: ({ order }) => order.orderQty,
      completedQty: ({ metrics }) => metrics.completedQty,
      pendingQty: ({ metrics }) => metrics.pendingQty,
      status: ({ metrics }) => metrics.completionPct,
    });
  }, [filteredOrders, prodSort]);

  const findOrderByFgCode = (fgSku: string) => {
    const trimmed = fgSku.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      pendingOrders.find((e) => e.order.sku.toLowerCase() === trimmed) || null
    );
  };

  const handleProdQueryChange = (val: string) => {
    setProdOrderQuery(val);
    setFormError(null);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) {
      setSelectedProdId('');
      setFgCodeQuery('');
      return;
    }
    const exact = pendingOrders.find(
      (e) => e.order.prodOrderNumber.toLowerCase() === trimmed
    );
    if (exact) {
      setSelectedProdId(exact.order.id);
      setFgCodeQuery(exact.order.sku);
    } else {
      setSelectedProdId('');
    }
  };

  const handleFgCodeQueryChange = (val: string) => {
    setFgCodeQuery(val);
    setFormError(null);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) {
      setSelectedProdId('');
      setProdOrderQuery('');
      return;
    }
    const matchedEntry = findOrderByFgCode(val);
    if (matchedEntry) {
      setSelectedProdId(matchedEntry.order.id);
      setProdOrderQuery(matchedEntry.order.prodOrderNumber);
      setFgCodeQuery(matchedEntry.order.sku);
    } else {
      setSelectedProdId('');
      setProdOrderQuery('');
    }
  };

  const handleSelectProdOrder = (orderId: string, prodNum: string, sku?: string) => {
    const matched = productionOrders.find((p) => p.id === orderId);
    setSelectedProdId(orderId);
    setProdOrderQuery(prodNum);
    setFgCodeQuery(sku || matched?.sku || '');
    setYieldQty('');
    setScrapQty('');
    setBatchOrLot('');
    setRemarks('');
    setFormError(null);
  };

  const handleClearForm = () => {
    setProdOrderQuery('');
    setFgCodeQuery('');
    setSelectedProdId('');
    setYieldQty('');
    setScrapQty('');
    setShift('');
    setBatchOrLot('');
    setRemarks('');
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!activeEntry) {
      setFormError('Select a valid Production Order first.');
      return;
    }

    const goodQty = Number(yieldQty);
    const badQty = scrapQty.trim() === '' ? 0 : Number(scrapQty);

    if (!Number.isFinite(goodQty) || goodQty <= 0) {
      setFormError('Good FG Yield Qty must be greater than zero.');
      return;
    }
    if (goodQty > activeEntry.metrics.pendingQty) {
      setFormError(
        `Yield Qty (${goodQty}) exceeds pending balance (${activeEntry.metrics.pendingQty} ${activeEntry.order.unit}).`
      );
      return;
    }
    if (!Number.isFinite(badQty) || badQty < 0) {
      setFormError('Scrap Qty cannot be negative.');
      return;
    }

    setBomDraft({
      prodOrder: activeEntry.order,
      yieldQty: Number(goodQty.toFixed(2)),
      scrapQty: Number(badQty.toFixed(2)),
      entryDate,
      shift,
      batchOrLot: batchOrLot.trim().toUpperCase(),
      remarks: remarks.trim(),
    });
  };

  const handleConfirmBomAndPost = ({
    bomLines,
    syncMasterBom,
  }: {
    bomLines: BomConsumptionLine[];
    syncMasterBom: boolean;
  }): { ok: boolean; error?: string } => {
    if (!bomDraft) {
      return { ok: false, error: 'Missing FG entry draft.' };
    }

    const res = onPostFgConfirmation({
      productionOrderId: bomDraft.prodOrder.id,
      yieldQty: bomDraft.yieldQty,
      scrapQty: bomDraft.scrapQty,
      entryDate: bomDraft.entryDate,
      shift: bomDraft.shift,
      batchOrLot: bomDraft.batchOrLot,
      remarks: bomDraft.remarks,
      bomLines,
      syncMasterBom,
    });

    if (!res.ok) {
      return { ok: false, error: res.error || 'Unable to post FG confirmation.' };
    }

    setLastPosted({
      confirmationNumber: res.confirmationNumber || 'CNF',
      prodOrderNumber: bomDraft.prodOrder.prodOrderNumber,
      sku: bomDraft.prodOrder.sku,
      yieldQty: bomDraft.yieldQty,
      unit: bomDraft.prodOrder.unit,
    });

    setBomDraft(null);
    setProdOrderQuery('');
    setFgCodeQuery('');
    setSelectedProdId('');
    setYieldQty('');
    setScrapQty('');
    setShift('');
    setBatchOrLot('');
    setRemarks('');
    return { ok: true };
  };

  const renderStatusText = (status: ProdOrderStatus) => {
    switch (status) {
      case 'COMPLETED':
        return <span className="font-mono text-[11px] font-semibold text-emerald-700">COMPLETED</span>;
      case 'SHORT_CLOSED':
        return (
          <span className="font-mono text-[11px] font-semibold text-amber-800">SHORT CLOSED</span>
        );
      case 'PARTIAL':
        return <span className="font-mono text-[11px] font-semibold text-red-700">PARTIAL</span>;
      default:
        return <span className="font-mono text-[11px] font-semibold text-amber-700">RELEASED</span>;
    }
  };

  return (
    <div className="space-y-4">
      {/* 2-Interface Switcher: FG Entry vs SFG Entry */}
      <div className="bg-white border border-slate-200 rounded-md p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEntryMode('fg')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded transition-colors ${
              entryMode === 'fg'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <PackageCheck className="w-4 h-4" />
            <span>FG Entry (Final FG · Production Order)</span>
          </button>
          <button
            type="button"
            onClick={() => setEntryMode('sfg')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded transition-colors ${
              entryMode === 'sfg'
                ? 'bg-violet-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            <span>SFG Entry (Pressed &amp; Polished · Production Order)</span>
            {fgCodesWithSfgBom.size > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                  entryMode === 'sfg'
                    ? 'bg-violet-900/60 text-violet-100'
                    : 'bg-violet-100 text-violet-800'
                }`}
              >
                {fgCodesWithSfgBom.size} FG
              </span>
            )}
          </button>
        </div>

        <div className="text-[11px] font-mono text-slate-500 px-2">
          Flow: Circle RM → Pressed SFG → Polished SFG → Final FG
        </div>
      </div>

      {entryMode === 'sfg' ? (
        <SfgProductionEntryView
          role={role}
          roles={roles}
          materials={materials}
          sfgBomItems={sfgBomItems}
          productionOrders={productionOrders}
          fgConfirmations={fgConfirmations}
          sfgConfirmations={sfgConfirmations}
          initialProdOrderNumber={initialProdOrderNumber}
          onPostSfgConfirmation={onPostSfgConfirmation}
          onOpenSfgBomTab={onOpenSfgBomTab}
        />
      ) : (
        <>
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Pending Orders</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.pendingOrderCount}
            </div>
          </div>
          <span className="text-[11px] font-mono text-amber-700 tabular-nums">
            open for entry
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Open Order Qty</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {formatNumber(kpis.totalOrderQty)}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">Pcs</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Partial FG Done</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
              {formatNumber(kpis.totalCompleted)}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            {kpis.totalOrderQty > 0
              ? `${Math.round((kpis.totalCompleted / kpis.totalOrderQty) * 100)}%`
              : '0%'}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Pending FG</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-700">
              {formatNumber(kpis.totalPending)}
            </div>
          </div>
          <span className="text-[11px] font-mono text-red-600 tabular-nums">
            {formatNumber(kpis.totalScrap)} scrap
          </span>
        </div>
      </div>

      {/* Compact Confirmation Banner */}
      {lastPosted && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Posted <strong className="font-mono">{lastPosted.confirmationNumber}</strong> · +
              {formatNumber(lastPosted.yieldQty)} {lastPosted.unit}{' '}
              <strong className="font-mono">{lastPosted.sku}</strong> →{' '}
              <span className="font-mono">MPKP / QUAL INS (131)</span> ({lastPosted.prodOrderNumber})
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenInMonitor(lastPosted.prodOrderNumber)}
              className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
            >
              COOIS
            </button>
            <button
              type="button"
              onClick={() => setLastPosted(null)}
              className="px-2 py-1 text-[11px] text-emerald-800 hover:bg-emerald-100 rounded whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* CO11N Confirmation Entry Form (Uniform Compact Layout) */}
      <div className="bg-white border border-slate-200 rounded-md">
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <PackageCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              CO11N · FG Production Confirmation (131 Receipt · 263 BOM Consumption)
            </h2>
          </div>
          {!canConfirm && (
            <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
              View-Only ({userRoles.map((r) => r.toUpperCase()).join(' + ')})
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          {formError && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {formError}
            </div>
          )}

          {/* 5-Column Compact Header Row with Bidirectional PRD # <-> FG Code */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Production Order # <span className="text-red-600">*</span>
              </label>
              <SuggestionInput
                value={prodOrderQuery}
                onChange={handleProdQueryChange}
                suggestions={prodOrderSuggestions}
                onSelectOption={(opt) => {
                  const found = productionOrders.find((p) => p.prodOrderNumber === opt.value);
                  if (found) handleSelectProdOrder(found.id, found.prodOrderNumber, found.sku);
                }}
                placeholder="Type PRD #, SO #, or SKU"
                mono
                disabled={!canConfirm}
                required
                ariaLabel="Production Order Number"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                FG Code / SKU <span className="text-red-600">*</span>
              </label>
              <SuggestionInput
                value={fgCodeQuery}
                onChange={handleFgCodeQueryChange}
                suggestions={fgCodeSuggestions}
                onSelectOption={(opt) => {
                  const matchedEntry = findOrderByFgCode(opt.value);
                  if (matchedEntry) {
                    handleSelectProdOrder(
                      matchedEntry.order.id,
                      matchedEntry.order.prodOrderNumber,
                      matchedEntry.order.sku
                    );
                  }
                }}
                placeholder="Enter FG Code (e.g. FG-PC-5L-IND)"
                mono
                disabled={!canConfirm}
                required
                ariaLabel="Finished Good Code"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Confirmation Date <span className="text-red-600">*</span>
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                disabled={!canConfirm}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Shift (Optional)
              </label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as ShiftCode)}
                disabled={!canConfirm}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
              >
                <option value="">Optional (Not specified)</option>
                <option value="Shift A">Shift A (06:00–14:00)</option>
                <option value="Shift B">Shift B (14:00–22:00)</option>
                <option value="Shift C">Shift C (22:00–06:00)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Remarks (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                disabled={!canConfirm}
                placeholder="Hydrostatic / QC remarks"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Compact Entry Strip Table */}
          <div className="border border-slate-200 rounded-md overflow-visible">
            <div className="hidden lg:grid lg:grid-cols-[minmax(220px,1.5fr)_110px_110px_110px_110px_140px] gap-2.5 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 rounded-t-md">
              <div>SKU · Order Chain</div>
              <div className="text-right">Pending</div>
              <div className="text-right">
                Good FG Qty <span className="text-red-600">*</span>
              </div>
              <div className="text-right">Scrap Qty</div>
              <div>Line</div>
              <div>Batch / Lot # (Optional)</div>
            </div>

            <div className="px-3 py-2 grid grid-cols-1 lg:grid-cols-[minmax(220px,1.5fr)_110px_110px_110px_110px_140px] gap-2.5 lg:items-center">
              <div className="min-w-0">
                {activeEntry ? (
                  <>
                    <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {activeEntry.order.sku} · {activeEntry.order.materialName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      {activeEntry.order.planOrderNumber}
                      {activeEntry.order.soNumber ? ` ← ${activeEntry.order.soNumber}` : ' · MTS'}
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">
                    Type PRD # or FG Code above, or select from queue below
                  </span>
                )}
              </div>

              <div className="lg:text-right font-mono text-xs tabular-nums">
                {activeEntry ? (
                  <span
                    className={`font-semibold ${
                      activeEntry.metrics.pendingQty > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatNumber(activeEntry.metrics.pendingQty)}/{formatNumber(activeEntry.order.orderQty)}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>

              <div>
                <input
                  type="number"
                  min="1"
                  max={activeEntry ? activeEntry.metrics.pendingQty : undefined}
                  step="1"
                  value={yieldQty}
                  onChange={(e) => setYieldQty(e.target.value)}
                  disabled={!canConfirm || !activeEntry || activeEntry.metrics.pendingQty <= 0}
                  placeholder={activeEntry ? `Max ${activeEntry.metrics.pendingQty}` : 'Qty'}
                  className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                  required
                />
              </div>

              <div>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={scrapQty}
                  onChange={(e) => setScrapQty(e.target.value)}
                  disabled={!canConfirm || !activeEntry || activeEntry.metrics.pendingQty <= 0}
                  placeholder="0"
                  className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                />
              </div>

              <div className="text-xs text-slate-700 truncate">
                {activeEntry ? activeEntry.order.productionLine || '—' : '—'}
              </div>

              <div>
                <SuggestionInput
                  value={batchOrLot}
                  onChange={setBatchOrLot}
                  suggestions={batchSuggestions}
                  placeholder={
                    activeEntry
                      ? `Optional (${buildSuggestedBatchCode(activeEntry.order.sku, shift)})`
                      : 'Optional Batch #'
                  }
                  mono
                  disabled={!canConfirm || !activeEntry || activeEntry.metrics.pendingQty <= 0}
                  ariaLabel="FG Batch or Lot Number"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs font-mono text-slate-500 tabular-nums">
              {activeEntry
                ? `Completed: ${formatNumber(activeEntry.metrics.completedQty)} / ${formatNumber(activeEntry.order.orderQty)} ${activeEntry.order.unit}`
                : 'No order selected'}
            </div>
            {canConfirm && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearForm}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
                >
                  Clear
                </button>
                <button
                  type="submit"
                  disabled={!activeEntry || activeEntry.metrics.pendingQty <= 0}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md whitespace-nowrap"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Check BOM (263) &amp; Post (131)</span>
                </button>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Pending Production Orders Queue */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-slate-700 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Pending Production Orders ({filteredOrders.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PRD #, SO #, SKU..."
                className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md w-52 focus:outline-none focus:border-[#0070F2]"
              />
            </div>
            {closedOrderCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenInMonitor('')}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap transition-colors"
                title="View completed and short-closed production orders in Order Monitor (COOIS)"
              >
                {closedOrderCount} Completed / Closed in Order Monitor →
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <SortableTh
                  sortKey="prodOrderNumber"
                  sort={prodSort}
                  onSort={handleProdSort}
                  defaultDirection="asc"
                  className="py-2 px-3 whitespace-nowrap"
                >
                  Prod Order #
                </SortableTh>
                <SortableTh
                  sortKey="planSo"
                  sort={prodSort}
                  onSort={handleProdSort}
                  defaultDirection="asc"
                  className="py-2 px-3 whitespace-nowrap"
                >
                  Plan / SO #
                </SortableTh>
                <SortableTh
                  sortKey="sku"
                  sort={prodSort}
                  onSort={handleProdSort}
                  defaultDirection="asc"
                  className="py-2 px-3"
                >
                  SKU
                </SortableTh>
                <SortableTh
                  sortKey="releaseDate"
                  sort={prodSort}
                  onSort={handleProdSort}
                  className="py-2 px-3 whitespace-nowrap"
                >
                  Release / Due
                </SortableTh>
                <SortableTh
                  sortKey="productionLine"
                  sort={prodSort}
                  onSort={handleProdSort}
                  defaultDirection="asc"
                  className="py-2 px-3"
                >
                  Line
                </SortableTh>
                <SortableTh
                  sortKey="orderQty"
                  sort={prodSort}
                  onSort={handleProdSort}
                  align="right"
                  className="py-2 px-3 text-right whitespace-nowrap"
                >
                  Order
                </SortableTh>
                <SortableTh
                  sortKey="completedQty"
                  sort={prodSort}
                  onSort={handleProdSort}
                  align="right"
                  className="py-2 px-3 text-right whitespace-nowrap"
                >
                  Done
                </SortableTh>
                <SortableTh
                  sortKey="pendingQty"
                  sort={prodSort}
                  onSort={handleProdSort}
                  align="right"
                  className="py-2 px-3 text-right whitespace-nowrap"
                >
                  Pending
                </SortableTh>
                <SortableTh
                  sortKey="status"
                  sort={prodSort}
                  onSort={handleProdSort}
                  className="py-2 px-3 whitespace-nowrap"
                >
                  Status
                </SortableTh>
                <th className="py-2 px-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {sortedOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 px-4 text-center text-xs text-slate-500">
                    {searchQuery.trim()
                      ? 'No pending production orders match your search.'
                      : 'All released production orders are completed. View full history in Order Monitor (COOIS).'}
                  </td>
                </tr>
              ) : (
                sortedOrders.map(({ order, metrics }) => {
                  const isSelected = activeEntry?.order.id === order.id;
                  const overdue = isDateOverdue(order.dueDate, false);
                  return (
                    <tr
                      key={order.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {order.prodOrderNumber}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                        <div className="text-indigo-700">{order.planOrderNumber}</div>
                        <div className="text-slate-500">{order.soNumber || 'MTS'}</div>
                      </td>
                      <td className="py-2 px-3 max-w-[200px]">
                        <div className="font-mono font-medium text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{order.sku}</span>
                          {fgCodesWithSfgBom.has(order.sku.trim().toUpperCase()) && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-violet-800 bg-violet-100 rounded">
                              SFG BOM
                            </span>
                          )}
                          {Array.isArray(order.customBom) && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-amber-800 bg-amber-100 rounded">
                              Custom BOM ({order.customBom.length})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{order.materialName}</div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-mono tabular-nums text-[11px]">
                        <div className="text-slate-800">{order.releaseDate}</div>
                        <div className={overdue ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                          Due {order.dueDate}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-700 max-w-[140px] truncate">
                        {order.productionLine}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatNumber(order.orderQty)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatNumber(metrics.completedQty)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        <span className="text-amber-700">
                          {formatNumber(metrics.pendingQty)}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {renderStatusText(metrics.status)}
                        <div className="w-16 h-1 bg-slate-100 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-emerald-600"
                            style={{ width: `${metrics.completionPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canShortClose &&
                            onShortCloseProductionOrder &&
                            !order.shortClosed &&
                            metrics.pendingQty > 0 && (
                              <button
                                type="button"
                                onClick={() => setShortCloseOrder(order)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded whitespace-nowrap"
                                title="Short-close Production Order with partial FG qty"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Short Close</span>
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectProdOrder(order.id, order.prodOrderNumber);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap ${
                              isSelected
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Separate BOM Check & MPKP Stock Availability Interface */}
      <FgBomCheckModal
        draft={bomDraft}
        materials={materials}
        bomItems={bomItems}
        sfgBomItems={sfgBomItems}
        canSyncMasterBom={canSyncMasterBom}
        onConfirmPost={handleConfirmBomAndPost}
        onClose={() => setBomDraft(null)}
      />

      {/* Short-Close Production Order Modal */}
      {shortCloseOrder && onShortCloseProductionOrder && (
        <ShortCloseProdOrderModal
          candidateProdOrders={[shortCloseOrder]}
          allProductionOrders={productionOrders}
          fgConfirmations={fgConfirmations}
          onConfirm={(payload) => {
            const res = onShortCloseProductionOrder(payload);
            if (res.ok && selectedProdId === shortCloseOrder.id) {
              handleClearForm();
            }
            return res;
          }}
          onClose={() => setShortCloseOrder(null)}
        />
      )}
        </>
      )}
    </div>
  );
};
