import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  GitBranch,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  BomConsumptionLine,
  FgConfirmation,
  ProductionOrder,
  RawMaterial,
  Role,
  SfgBomItem,
  SfgConfirmation,
  SfgProductionStage,
  ShiftCode,
} from '../types/inventory';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import { buildOrderMetricsIndex, isDateOverdue } from '../utils/orderMetrics';
import {
  computeSfgProgressForOrder,
  getPolishedSfgRecipesForFg,
  getPressedSfgRecipesForFg,
  getSfgBomRowsForFg,
  getSfgProgressKey,
} from '../utils/sfgBom';
import { formatNumber } from '../utils/storage';
import {
  SfgBatchOutputLine,
  SfgBomCheckDraft,
  SfgBomCheckModal,
  SfgInitialConsumptionRow,
} from './SfgBomCheckModal';
import { SuggestionInput, SuggestionOption } from './SuggestionInput';

export type { SfgBatchOutputLine };

export interface PostSfgConfirmationPayload {
  productionOrderId: string;
  stage: SfgProductionStage;
  outputs: SfgBatchOutputLine[];
  entryDate: string;
  shift: ShiftCode;
  remarks: string;
  bomLines: BomConsumptionLine[];
}

interface SfgProductionEntryViewProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  sfgBomItems: SfgBomItem[];
  productionOrders: ProductionOrder[];
  fgConfirmations: FgConfirmation[];
  sfgConfirmations: SfgConfirmation[];
  initialProdOrderNumber?: string;
  onPostSfgConfirmation: (
    payload: PostSfgConfirmationPayload
  ) => {
    ok: boolean;
    error?: string;
    confirmationNumber?: string;
    confirmationNumbers?: string[];
  };
  onOpenSfgBomTab?: () => void;
}

interface SfgRowInputState {
  yieldQty: string;
  scrapQty: string;
  batchOrLot: string;
}

export const SfgProductionEntryView: React.FC<SfgProductionEntryViewProps> = ({
  role,
  roles,
  materials,
  sfgBomItems,
  productionOrders,
  fgConfirmations,
  sfgConfirmations,
  initialProdOrderNumber,
  onPostSfgConfirmation,
  onOpenSfgBomTab,
}) => {
  const userRoles = resolveRoles(role, roles);
  const canConfirm = hasRoleOrAdmin(userRoles, 'production');

  const materialById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const materialBySkuUpper = useMemo(
    () => new Map(materials.map((m) => [m.sku.trim().toUpperCase(), m])),
    [materials]
  );

  const sfgCountsByFg = useMemo(() => {
    const map = new Map<string, { pressed: number; polished: number }>();
    const rowsByFg = new Map<string, SfgBomItem[]>();
    sfgBomItems.forEach((row) => {
      const k = row.fgCode.trim().toUpperCase();
      const arr = rowsByFg.get(k) || [];
      arr.push(row);
      rowsByFg.set(k, arr);
    });
    rowsByFg.forEach((rows, fg) => {
      map.set(fg, {
        pressed: getPressedSfgRecipesForFg(rows).length,
        polished: getPolishedSfgRecipesForFg(rows).length,
      });
    });
    return map;
  }, [sfgBomItems]);

  const pendingOrders = useMemo(() => {
    const idx = buildOrderMetricsIndex([], [], productionOrders, fgConfirmations);
    return productionOrders
      .map((order) => {
        const fgUpper = order.sku.trim().toUpperCase();
        const counts = sfgCountsByFg.get(fgUpper) || { pressed: 0, polished: 0 };
        return {
          order,
          metrics: idx.prodMetricsById.get(order.id)!,
          hasSfgBom: counts.polished > 0 || counts.pressed > 0,
          pressedCount: counts.pressed,
          polishedCount: counts.polished,
        };
      })
      .filter(
        ({ metrics }) =>
          metrics.pendingQty > 0 &&
          metrics.status !== 'COMPLETED' &&
          metrics.status !== 'SHORT_CLOSED'
      );
  }, [productionOrders, fgConfirmations, sfgCountsByFg]);

  const [selectedProdId, setSelectedProdId] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.id;
    }
    const firstWithSfg = pendingOrders.find((e) => e.hasSfgBom);
    return firstWithSfg ? firstWithSfg.order.id : '';
  });

  const [prodOrderQuery, setProdOrderQuery] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.prodOrderNumber;
    }
    const firstWithSfg = pendingOrders.find((e) => e.hasSfgBom);
    return firstWithSfg ? firstWithSfg.order.prodOrderNumber : '';
  });

  const [fgCodeQuery, setFgCodeQuery] = useState<string>(() => {
    if (initialProdOrderNumber) {
      const exact = pendingOrders.find(
        (e) => e.order.prodOrderNumber === initialProdOrderNumber
      );
      if (exact) return exact.order.sku;
    }
    const firstWithSfg = pendingOrders.find((e) => e.hasSfgBom);
    return firstWithSfg ? firstWithSfg.order.sku : '';
  });

  const [activeStage, setActiveStage] = useState<SfgProductionStage>('PRESSED');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shift, setShift] = useState<ShiftCode>('');
  const [remarks, setRemarks] = useState('');
  const [rowInputs, setRowInputs] = useState<Record<string, SfgRowInputState>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [bomCheckDraft, setBomCheckDraft] = useState<SfgBomCheckDraft | null>(null);
  const [lastPosted, setLastPosted] = useState<{
    confirmationNumbers: string[];
    stage: SfgProductionStage;
    prodOrderNumber: string;
    outputsSummary: string;
  } | null>(null);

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

  const fgSfgRows = useMemo(() => {
    if (!activeEntry) return [];
    return getSfgBomRowsForFg(sfgBomItems, activeEntry.order.sku, activeEntry.order.materialId);
  }, [activeEntry, sfgBomItems]);

  const pressedRecipes = useMemo(() => getPressedSfgRecipesForFg(fgSfgRows), [fgSfgRows]);
  const polishedRecipes = useMemo(() => getPolishedSfgRecipesForFg(fgSfgRows), [fgSfgRows]);

  const orderSfgProgress = useMemo(() => {
    if (!activeEntry) return new Map<string, { yieldQty: number; scrapQty: number }>();
    return computeSfgProgressForOrder(activeEntry.order.id, sfgConfirmations);
  }, [activeEntry, sfgConfirmations]);

  // Auto-switch to POLISHED if Pressed has 0 recipes (e.g. direct-RM polished only)
  useEffect(() => {
    if (activeStage === 'PRESSED' && pressedRecipes.length === 0 && polishedRecipes.length > 0) {
      setActiveStage('POLISHED');
    }
  }, [activeStage, pressedRecipes.length, polishedRecipes.length]);

  const kpis = useMemo(() => {
    const sfgMappedCount = pendingOrders.filter((e) => e.hasSfgBom).length;
    let pressedDoneTotal = 0;
    let polishedDoneTotal = 0;
    const pendingOrderIds = new Set(pendingOrders.map((e) => e.order.id));
    sfgConfirmations.forEach((c) => {
      if (!pendingOrderIds.has(c.productionOrderId)) return;
      if (c.stage === 'PRESSED') pressedDoneTotal += c.yieldQty;
      else polishedDoneTotal += c.yieldQty;
    });
    return {
      pendingCount: pendingOrders.length,
      sfgMappedCount,
      pressedDoneTotal: Number(pressedDoneTotal.toFixed(2)),
      polishedDoneTotal: Number(polishedDoneTotal.toFixed(2)),
    };
  }, [pendingOrders, sfgConfirmations]);

  const prodOrderSuggestions = useMemo<SuggestionOption[]>(() => {
    return pendingOrders.map(({ order, metrics, hasSfgBom, pressedCount, polishedCount }) => ({
      value: order.prodOrderNumber,
      label: `${order.prodOrderNumber} · ${order.sku}`,
      meta: `${
        hasSfgBom ? `SFG (${pressedCount}P/${polishedCount}Pol)` : 'No SFG BOM'
      } · Order ${formatNumber(order.orderQty)} · Pending FG ${formatNumber(metrics.pendingQty)}`,
    }));
  }, [pendingOrders]);

  const fgCodeSuggestions = useMemo<SuggestionOption[]>(() => {
    const seen = new Set<string>();
    const opts: SuggestionOption[] = [];
    pendingOrders.forEach(({ order, hasSfgBom, pressedCount, polishedCount }) => {
      const k = order.sku.toUpperCase();
      if (seen.has(k)) return;
      seen.add(k);
      opts.push({
        value: order.sku,
        label: `${order.sku} · ${order.materialName}`,
        meta: `${hasSfgBom ? `SFG (${pressedCount}P/${polishedCount}Pol)` : 'No SFG BOM'} · PRD: ${order.prodOrderNumber}`,
      });
    });
    return opts;
  }, [pendingOrders]);

  const handleSelectOrder = (order: ProductionOrder) => {
    setSelectedProdId(order.id);
    setProdOrderQuery(order.prodOrderNumber);
    setFgCodeQuery(order.sku);
    setRowInputs({});
    setRemarks('');
    setFormError(null);
  };

  const handleClearForm = () => {
    setSelectedProdId('');
    setProdOrderQuery('');
    setFgCodeQuery('');
    setRowInputs({});
    setShift('');
    setRemarks('');
    setFormError(null);
  };

  const updateRowInput = (sfgCode: string, patch: Partial<SfgRowInputState>) => {
    setFormError(null);
    setRowInputs((prev) => {
      const cur = prev[sfgCode] || { yieldQty: '', scrapQty: '', batchOrLot: '' };
      return { ...prev, [sfgCode]: { ...cur, ...patch } };
    });
  };

  const activeStageRows = useMemo(() => {
    if (!activeEntry) return [];
    const list = activeStage === 'PRESSED' ? pressedRecipes : polishedRecipes;
    return list.map((rec) => {
      const isPressed = activeStage === 'PRESSED';
      const code = isPressed
        ? (rec as (typeof pressedRecipes)[number]).pressedSfgCode
        : (rec as (typeof polishedRecipes)[number]).polishedSfgCode;
      const desc = isPressed
        ? (rec as (typeof pressedRecipes)[number]).pressedSfgDescription
        : (rec as (typeof polishedRecipes)[number]).polishedSfgDescription;
      const matId = isPressed
        ? (rec as (typeof pressedRecipes)[number]).pressedSfgMaterialId
        : (rec as (typeof polishedRecipes)[number]).polishedSfgMaterialId;
      const orderReq = Number((activeEntry.order.orderQty * rec.qtyPerFg).toFixed(4));
      const prog = orderSfgProgress.get(getSfgProgressKey(activeStage, code));
      const done = prog?.yieldQty || 0;
      const pending = Math.max(0, Number((orderReq - done).toFixed(4)));
      const mat =
        (matId && materialById.get(matId)) || materialBySkuUpper.get(code.toUpperCase());
      const mpkpStock = mat?.mpkpUnrestrictedQty || 0;
      const unitPrice = mat?.unitPrice || 0;

      const inputsLabel = isPressed
        ? (rec as (typeof pressedRecipes)[number]).rmInputs
            .map((i) => `${i.rmCode} (${formatNumber(i.qtyPerPressed)} ${i.unit})`)
            .join(' + ')
        : (rec as (typeof polishedRecipes)[number]).inputs
            .map((i) => `${i.code} (${formatNumber(i.qtyPerPolished)} ${i.unit})`)
            .join(' + ');

      return {
        code,
        desc,
        matId: mat?.id || matId,
        unit: mat?.unit || rec.unit,
        qtyPerFg: rec.qtyPerFg,
        orderReq,
        done,
        pending,
        mpkpStock,
        unitPrice,
        inputsLabel,
        recipe: rec,
      };
    });
  }, [
    activeEntry,
    activeStage,
    pressedRecipes,
    polishedRecipes,
    orderSfgProgress,
    materialById,
    materialBySkuUpper,
  ]);

  const handleFillAllPending = () => {
    setFormError(null);
    const next: Record<string, SfgRowInputState> = { ...rowInputs };
    activeStageRows.forEach((row) => {
      if (row.pending > 0) {
        next[row.code] = {
          ...(next[row.code] || { yieldQty: '', scrapQty: '', batchOrLot: '' }),
          yieldQty: String(row.pending),
        };
      }
    });
    setRowInputs(next);
  };

  const enteredOutputsCount = useMemo(() => {
    return activeStageRows.filter((r) => {
      const y = Number(rowInputs[r.code]?.yieldQty);
      return Number.isFinite(y) && y > 0;
    }).length;
  }, [activeStageRows, rowInputs]);

  const handleOpenConsumptionCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!activeEntry) {
      setFormError('Select a pending Production Order first.');
      return;
    }
    if (activeStageRows.length === 0) {
      setFormError(`No ${activeStage === 'PRESSED' ? 'Pressed' : 'Polished'} SFG BOM defined for ${activeEntry.order.sku}.`);
      return;
    }

    const outputs: SfgBatchOutputLine[] = [];
    const consumptionAgg = new Map<string, SfgInitialConsumptionRow>();

    for (const row of activeStageRows) {
      const inp = rowInputs[row.code];
      const goodQty = Number(inp?.yieldQty || 0);
      const scrapQty = inp?.scrapQty?.trim() ? Number(inp.scrapQty) : 0;

      if (!Number.isFinite(scrapQty) || scrapQty < 0) {
        setFormError(`Scrap Qty cannot be negative for ${row.code}.`);
        return;
      }
      if (!Number.isFinite(goodQty) || goodQty <= 0) {
        if (scrapQty > 0) {
          setFormError(`Enter Good SFG Qty > 0 along with Scrap Qty for ${row.code}.`);
          return;
        }
        continue;
      }

      const resolvedMat =
        (row.matId && materialById.get(row.matId)) ||
        materialBySkuUpper.get(row.code.toUpperCase());

      if (!resolvedMat) {
        setFormError(`SFG code ${row.code} is not registered in Materials List.`);
        return;
      }

      outputs.push({
        sfgMaterialId: resolvedMat.id,
        sfgCode: resolvedMat.sku,
        sfgDescription: resolvedMat.name,
        unit: resolvedMat.unit,
        yieldQty: Number(goodQty.toFixed(4)),
        scrapQty: Number(scrapQty.toFixed(4)),
        batchOrLot: (inp?.batchOrLot || '').trim().toUpperCase(),
      });

      const runQty = Number((goodQty + scrapQty).toFixed(4));

      if (activeStage === 'PRESSED') {
        const rec = row.recipe as (typeof pressedRecipes)[number];
        rec.rmInputs.forEach((rmInp) => {
          const mat =
            (rmInp.rmMaterialId && materialById.get(rmInp.rmMaterialId)) ||
            materialBySkuUpper.get(rmInp.rmCode.trim().toUpperCase());
          const req = Number((rmInp.qtyPerPressed * runQty).toFixed(4));
          const key = mat?.id || `SKU:${rmInp.rmCode.trim().toUpperCase()}`;
          const prev = consumptionAgg.get(key);
          if (prev) {
            prev.requiredQty = Number((prev.requiredQty + req).toFixed(4));
          } else {
            consumptionAgg.set(key, {
              materialId: mat?.id || '',
              sku: mat?.sku || rmInp.rmCode,
              name: mat?.name || rmInp.rmDescription,
              unit: mat?.unit || rmInp.unit,
              inputKind: 'CIRCLE_RM',
              requiredQty: req,
            });
          }
        });
      } else {
        const rec = row.recipe as (typeof polishedRecipes)[number];
        rec.inputs.forEach((polInp) => {
          const mat =
            (polInp.materialId && materialById.get(polInp.materialId)) ||
            materialBySkuUpper.get(polInp.code.trim().toUpperCase());
          const req = Number((polInp.qtyPerPolished * runQty).toFixed(4));
          const key = mat?.id || `SKU:${polInp.code.trim().toUpperCase()}`;
          const prev = consumptionAgg.get(key);
          if (prev) {
            prev.requiredQty = Number((prev.requiredQty + req).toFixed(4));
          } else {
            consumptionAgg.set(key, {
              materialId: mat?.id || '',
              sku: mat?.sku || polInp.code,
              name: mat?.name || polInp.description,
              unit: mat?.unit || polInp.unit,
              inputKind: polInp.inputKind,
              requiredQty: req,
            });
          }
        });
      }
    }

    if (outputs.length === 0) {
      setFormError('Enter Good SFG Qty for at least one SFG row below (supports single or multi-SFG combo entry).');
      return;
    }

    setBomCheckDraft({
      prodOrder: activeEntry.order,
      stage: activeStage,
      outputs,
      entryDate,
      shift,
      remarks: remarks.trim(),
      initialConsumptionRows: Array.from(consumptionAgg.values()),
    });
  };

  const handleConfirmSfgPost = ({
    bomLines,
  }: {
    bomLines: BomConsumptionLine[];
  }): { ok: boolean; error?: string } => {
    if (!bomCheckDraft) return { ok: false, error: 'Missing SFG draft.' };

    const res = onPostSfgConfirmation({
      productionOrderId: bomCheckDraft.prodOrder.id,
      stage: bomCheckDraft.stage,
      outputs: bomCheckDraft.outputs,
      entryDate: bomCheckDraft.entryDate,
      shift: bomCheckDraft.shift,
      remarks: bomCheckDraft.remarks,
      bomLines,
    });

    if (!res.ok) {
      return { ok: false, error: res.error || 'Unable to post SFG confirmation.' };
    }

    setLastPosted({
      confirmationNumbers:
        res.confirmationNumbers || (res.confirmationNumber ? [res.confirmationNumber] : ['SFG']),
      stage: bomCheckDraft.stage,
      prodOrderNumber: bomCheckDraft.prodOrder.prodOrderNumber,
      outputsSummary: bomCheckDraft.outputs
        .map((o) => `+${formatNumber(o.yieldQty)} ${o.unit} ${o.sfgCode}`)
        .join(' · '),
    });
    setBomCheckDraft(null);
    setRowInputs({});
    setRemarks('');
    return { ok: true };
  };

  const filteredPendingOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pendingOrders.filter(({ order }) => {
      if (!q) return true;
      return (
        order.prodOrderNumber.toLowerCase().includes(q) ||
        order.sku.toLowerCase().includes(q) ||
        order.materialName.toLowerCase().includes(q) ||
        (order.soNumber || '').toLowerCase().includes(q)
      );
    });
  }, [pendingOrders, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Compact KPI Strip (matches FG Entry density) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Pending Orders</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.pendingCount}
            </div>
          </div>
          <span className="text-[11px] font-mono text-violet-700 tabular-nums">
            {kpis.sfgMappedCount} SFG-mapped
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Stage 1 · Pressed Done</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-sky-700">
              {formatNumber(kpis.pressedDoneTotal)}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">MPKP WIP</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Stage 2 · Polished Done</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-violet-700">
              {formatNumber(kpis.polishedDoneTotal)}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">MPKP WIP</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Active Order SFGs</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {activeEntry ? `${pressedRecipes.length}P / ${polishedRecipes.length}Pol` : '—'}
            </div>
          </div>
          <span className="text-[11px] font-mono text-emerald-700">
            {activeEntry && (pressedRecipes.length > 1 || polishedRecipes.length > 1)
              ? 'Multi-SFG'
              : 'Stock → MPKP'}
          </span>
        </div>
      </div>

      {/* Compact Last Posted Banner */}
      {lastPosted && (
        <div className="bg-violet-50 border border-violet-200 rounded-md px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-violet-950">
            <CheckCircle2 className="w-4 h-4 text-violet-700 shrink-0" />
            <span>
              Posted{' '}
              <strong className="font-mono">{lastPosted.confirmationNumbers.join(', ')}</strong> (
              {lastPosted.stage === 'PRESSED' ? 'Pressed SFG' : 'Polished SFG'}) ·{' '}
              <strong className="font-mono">{lastPosted.outputsSummary}</strong> →{' '}
              <span className="font-mono">MPKP / UNRESTRICTED (131)</span> ({lastPosted.prodOrderNumber})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastPosted(null)}
            className="px-2 py-1 text-[11px] text-violet-800 hover:bg-violet-100 rounded"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Compact CO11N-SFG Confirmation Entry Card (Matches FG Entry Compactness) */}
      <div className="bg-white border border-slate-200 rounded-md">
        <div className="px-4 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 text-violet-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              CO11N-SFG · SFG Production Entry (131 MPKP Receipt · 263 RM/SFG Consumption)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Compact Inline Stage Toggle */}
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setActiveStage('PRESSED');
                  setRowInputs({});
                  setFormError(null);
                }}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeStage === 'PRESSED'
                    ? 'bg-sky-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stage 1 · Pressed ({pressedRecipes.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveStage('POLISHED');
                  setRowInputs({});
                  setFormError(null);
                }}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeStage === 'POLISHED'
                    ? 'bg-violet-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stage 2 · Polished ({polishedRecipes.length})
              </button>
            </div>

            {!canConfirm && (
              <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                View-Only ({userRoles.map((r) => r.toUpperCase()).join(' + ')})
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleOpenConsumptionCheck} className="p-4 space-y-3.5">
          {formError && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {formError}
            </div>
          )}

          {/* 5-Column Compact Header Row (Identical to FG Entry) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Production Order # <span className="text-red-600">*</span>
              </label>
              <SuggestionInput
                value={prodOrderQuery}
                onChange={(val) => {
                  setProdOrderQuery(val);
                  const exact = pendingOrders.find(
                    (e) => e.order.prodOrderNumber.toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) handleSelectOrder(exact.order);
                  else setSelectedProdId('');
                }}
                suggestions={prodOrderSuggestions}
                onSelectOption={(opt) => {
                  const found = pendingOrders.find((e) => e.order.prodOrderNumber === opt.value);
                  if (found) handleSelectOrder(found.order);
                }}
                placeholder="Type PRD # or SKU"
                mono
                disabled={!canConfirm}
                required
                ariaLabel="Production Order Number for SFG"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                FG Code / SKU <span className="text-red-600">*</span>
              </label>
              <SuggestionInput
                value={fgCodeQuery}
                onChange={(val) => {
                  setFgCodeQuery(val);
                  const exact = pendingOrders.find(
                    (e) => e.order.sku.toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) handleSelectOrder(exact.order);
                  else setSelectedProdId('');
                }}
                suggestions={fgCodeSuggestions}
                onSelectOption={(opt) => {
                  const found = pendingOrders.find(
                    (e) => e.order.sku.toUpperCase() === opt.value.toUpperCase()
                  );
                  if (found) handleSelectOrder(found.order);
                }}
                placeholder="Enter FG Code"
                mono
                disabled={!canConfirm}
                required
                ariaLabel="FG Code for SFG"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Entry Date <span className="text-red-600">*</span>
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
                placeholder="Press / Polish line note"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Compact Multi-SFG Entry Strip Table (Supports Combo Multi-SFG simultaneously) */}
          {!activeEntry ? (
            <div className="px-3 py-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-500">
              Type a Production Order # or FG Code above, or click <strong>Select</strong> on a pending order below.
            </div>
          ) : fgSfgRows.length === 0 ? (
            <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  No SFG BOM configured for <strong className="font-mono">{activeEntry.order.sku}</strong>. Create one in SFG Bill of Material or use FG Entry for direct RM consumption.
                </span>
              </div>
              {onOpenSfgBomTab && (
                <button
                  type="button"
                  onClick={onOpenSfgBomTab}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded whitespace-nowrap"
                >
                  Open SFG BOM →
                </button>
              )}
            </div>
          ) : activeStageRows.length === 0 ? (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
              No {activeStage === 'PRESSED' ? 'Pressed' : 'Polished'} SFG items defined for{' '}
              <strong className="font-mono">{activeEntry.order.sku}</strong>. Switch stage toggle above.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="font-semibold text-slate-700">
                  {activeStage === 'PRESSED' ? 'Stage 1 · Pressed SFGs' : 'Stage 2 · Polished SFGs'}{' '}
                  for <span className="font-mono text-slate-900">{activeEntry.order.prodOrderNumber}</span>{' '}
                  · <span className="font-mono">{activeEntry.order.sku}</span> (Order:{' '}
                  {formatNumber(activeEntry.order.orderQty)} {activeEntry.order.unit})
                  {activeStageRows.length > 1 && (
                    <span className="ml-2 px-1.5 py-0.5 text-[10px] font-mono bg-violet-100 text-violet-800 rounded">
                      Multi-SFG ({activeStageRows.length})
                    </span>
                  )}
                </div>
                {canConfirm && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillAllPending}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded whitespace-nowrap"
                      title="Fill remaining pending qty for all SFGs of this order"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Fill Pending</span>
                    </button>
                    {enteredOutputsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setRowInputs({})}
                        className="px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 rounded"
                      >
                        Reset Qtys
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/60 border-b border-slate-200 text-[10px] font-semibold text-slate-600 uppercase">
                      <th className="py-1.5 px-2.5 whitespace-nowrap">SFG Code &amp; Desc</th>
                      <th className="py-1.5 px-2.5">Consumes (Per 1 SFG)</th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Done / Req</th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Pending</th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap">MPKP Stock</th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap w-[108px]">
                        Good Qty <span className="text-red-600">*</span>
                      </th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap w-[86px]">Scrap</th>
                      <th className="py-1.5 px-2.5 whitespace-nowrap w-[128px]">Batch # (Opt)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeStageRows.map((row) => {
                      const inp = rowInputs[row.code] || { yieldQty: '', scrapQty: '', batchOrLot: '' };
                      const hasQty = Number(inp.yieldQty) > 0;
                      return (
                        <tr
                          key={row.code}
                          className={
                            hasQty
                              ? activeStage === 'PRESSED'
                                ? 'bg-sky-50/50'
                                : 'bg-violet-50/50'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-1.5 px-2.5 max-w-[200px]">
                            <div className="font-mono font-semibold text-slate-900">{row.code}</div>
                            <div className="text-[11px] text-slate-500 truncate">{row.desc}</div>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-[11px] text-slate-600 max-w-[230px]">
                            <div className="truncate" title={row.inputsLabel}>
                              {row.inputsLabel}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            <span className="text-emerald-700 font-semibold">
                              {formatNumber(row.done)}
                            </span>
                            <span className="text-slate-400"> / </span>
                            <span>{formatNumber(row.orderReq)}</span>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-amber-700">
                            {formatNumber(row.pending)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                            {formatNumber(row.mpkpStock)} {row.unit}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={inp.yieldQty}
                              onChange={(e) =>
                                updateRowInput(row.code, { yieldQty: e.target.value })
                              }
                              disabled={!canConfirm}
                              placeholder={row.pending > 0 ? String(row.pending) : '0'}
                              className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={inp.scrapQty}
                              onChange={(e) =>
                                updateRowInput(row.code, { scrapQty: e.target.value })
                              }
                              disabled={!canConfirm}
                              placeholder="0"
                              className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={inp.batchOrLot}
                              onChange={(e) =>
                                updateRowInput(row.code, { batchOrLot: e.target.value })
                              }
                              disabled={!canConfirm}
                              placeholder="Optional"
                              className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0070F2] disabled:bg-slate-100"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Compact Action Footer (Matches FG Entry) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <div className="text-xs font-mono text-slate-500 tabular-nums">
              {activeEntry
                ? enteredOutputsCount > 0
                  ? `${enteredOutputsCount} SFG line${enteredOutputsCount > 1 ? 's' : ''} ready · Editable RM/SFG consumption opens in next step`
                  : `Enter Good Qty on 1 or more SFG rows (stock posts to MPKP / UNRESTRICTED)`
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
                  disabled={!activeEntry || enteredOutputsCount === 0}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white disabled:bg-slate-300 rounded-md whitespace-nowrap ${
                    activeStage === 'PRESSED'
                      ? 'bg-sky-700 hover:bg-sky-800'
                      : 'bg-violet-700 hover:bg-violet-800'
                  }`}
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>
                    Check RM / SFG (263) &amp; Post{' '}
                    {enteredOutputsCount > 1 ? `${enteredOutputsCount} SFGs ` : ''}(131)
                  </span>
                </button>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Compact Pending Production Orders Queue */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-slate-700 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Pending Production Orders ({filteredPendingOrders.length})
            </h3>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PRD #, FG Code..."
              className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md w-52 focus:outline-none focus:border-[#0070F2]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                <th className="py-2 px-3">Prod Order #</th>
                <th className="py-2 px-3">FG Model</th>
                <th className="py-2 px-3">SFG Stages</th>
                <th className="py-2 px-3">Due Date</th>
                <th className="py-2 px-3 text-right">Order Qty</th>
                <th className="py-2 px-3 text-right">FG Pending</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredPendingOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                    No pending production orders available.
                  </td>
                </tr>
              ) : (
                filteredPendingOrders.map(
                  ({ order, metrics, hasSfgBom, pressedCount, polishedCount }) => {
                    const isSelected = activeEntry?.order.id === order.id;
                    const overdue = isDateOverdue(order.dueDate, false);
                    return (
                      <tr
                        key={order.id}
                        className={isSelected ? 'bg-violet-50/60' : 'hover:bg-slate-50/80'}
                      >
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {order.prodOrderNumber}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-mono font-medium text-slate-900">{order.sku}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            {order.materialName}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {hasSfgBom ? (
                            <span className="px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-violet-100 text-violet-800">
                              {pressedCount} Pressed · {polishedCount} Polished
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-mono text-slate-500 bg-slate-100 rounded">
                              NO SFG BOM
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                          <span className={overdue ? 'text-red-600 font-semibold' : 'text-slate-600'}>
                            {order.dueDate}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatNumber(order.orderQty)} {order.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700 font-semibold">
                          {formatNumber(metrics.pendingQty)}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectOrder(order);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                              isSelected
                                ? 'bg-violet-700 text-white'
                                : 'bg-violet-50 text-violet-800 hover:bg-violet-100'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </button>
                        </td>
                      </tr>
                    );
                  }
                )
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Editable RM / SFG Consumption Check Modal */}
      <SfgBomCheckModal
        draft={bomCheckDraft}
        materials={materials}
        onConfirmPost={handleConfirmSfgPost}
        onClose={() => setBomCheckDraft(null)}
      />
    </div>
  );
};
