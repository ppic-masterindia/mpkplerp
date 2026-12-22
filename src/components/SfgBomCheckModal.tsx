import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BomConsumptionLine,
  ProductionOrder,
  RawMaterial,
  SfgProductionStage,
  ShiftCode,
  UnitType,
} from '../types/inventory';
import { isFinishedGood, isSemiFinishedGood } from '../utils/locations';
import { formatNumber } from '../utils/storage';
import { MaterialSearchSelect } from './MaterialSearchSelect';

export interface SfgBatchOutputLine {
  sfgMaterialId: string;
  sfgCode: string;
  sfgDescription: string;
  unit: UnitType;
  yieldQty: number;
  scrapQty: number;
  batchOrLot: string;
}

export interface SfgInitialConsumptionRow {
  materialId: string;
  sku: string;
  name: string;
  unit: UnitType;
  inputKind: 'CIRCLE_RM' | 'PRESSED_SFG' | 'DIRECT_RM' | 'EXTRA';
  requiredQty: number;
  qtyPerUnit?: number;
}

export interface SfgBomCheckDraft {
  prodOrder: ProductionOrder;
  stage: SfgProductionStage;
  outputs: SfgBatchOutputLine[];
  entryDate: string;
  shift: ShiftCode;
  remarks: string;
  initialConsumptionRows: SfgInitialConsumptionRow[];
}

interface EditableSfgConsumptionRow {
  rowId: string;
  materialId: string;
  inputKind: 'CIRCLE_RM' | 'PRESSED_SFG' | 'DIRECT_RM' | 'EXTRA';
  requiredQtyStr: string;
  defaultRequiredQty: number;
}

interface SfgBomCheckModalProps {
  draft: SfgBomCheckDraft | null;
  materials: RawMaterial[];
  onConfirmPost: (payload: {
    bomLines: BomConsumptionLine[];
  }) => { ok: boolean; error?: string };
  onClose: () => void;
}

export const SfgBomCheckModal: React.FC<SfgBomCheckModalProps> = ({
  draft,
  materials,
  onConfirmPost,
  onClose,
}) => {
  const consumableMaterials = useMemo(
    () => materials.filter((m) => !isFinishedGood(m)),
    [materials]
  );

  const materialById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const buildInitialRows = (sourceDraft: SfgBomCheckDraft | null): EditableSfgConsumptionRow[] => {
    if (!sourceDraft) return [];
    const ts = Date.now();
    return sourceDraft.initialConsumptionRows.map((item, idx) => ({
      rowId: `sfg-rm-${idx}-${ts}`,
      materialId: item.materialId,
      inputKind: item.inputKind,
      requiredQtyStr: item.requiredQty > 0 ? String(Number(item.requiredQty.toFixed(4))) : '',
      defaultRequiredQty: Number(item.requiredQty.toFixed(4)),
    }));
  };

  const [rows, setRows] = useState<EditableSfgConsumptionRow[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setRows(buildInitialRows(draft));
    setSubmitError(null);
  }, [draft]);

  if (!draft) return null;

  const totalRequiredByMatId = new Map<string, number>();
  rows.forEach((r) => {
    if (!r.materialId) return;
    const val = Number(r.requiredQtyStr);
    if (Number.isFinite(val) && val > 0) {
      totalRequiredByMatId.set(
        r.materialId,
        Number(((totalRequiredByMatId.get(r.materialId) || 0) + val).toFixed(4))
      );
    }
  });

  let negativeLineCount = 0;
  let invalidLineCount = 0;

  const evaluatedRows = rows.map((row) => {
    const mat = row.materialId ? materialById.get(row.materialId) : undefined;
    const reqQty = Number(row.requiredQtyStr);
    const qtyInvalid = !Number.isFinite(reqQty) || reqQty <= 0;
    const matInvalid = !mat;
    const mpkpAvailable = mat ? Number((mat.mpkpUnrestrictedQty || 0).toFixed(4)) : 0;
    const aggregatedReq = mat ? totalRequiredByMatId.get(mat.id) || reqQty : reqQty;
    const balanceAfter = mat ? Number((mpkpAvailable - aggregatedReq).toFixed(4)) : 0;
    const isNegative = Boolean(mat && !qtyInvalid && balanceAfter < -0.0001);

    if (matInvalid || qtyInvalid) invalidLineCount += 1;
    if (isNegative) negativeLineCount += 1;

    return {
      row,
      mat,
      reqQty,
      qtyInvalid,
      matInvalid,
      mpkpAvailable,
      balanceAfter,
      isNegative,
    };
  });

  const hasBlocker = negativeLineCount > 0 || invalidLineCount > 0;
  const totalGoodQty = draft.outputs.reduce((sum, o) => sum + o.yieldQty, 0);
  const totalScrapQty = draft.outputs.reduce((sum, o) => sum + o.scrapQty, 0);

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowId: `sfg-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        materialId: '',
        inputKind: 'EXTRA',
        requiredQtyStr: '',
        defaultRequiredQty: 0,
      },
    ]);
    setSubmitError(null);
  };

  const handleDeleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
    setSubmitError(null);
  };

  const handleChangeMaterial = (rowId: string, materialId: string) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, materialId } : r))
    );
    setSubmitError(null);
  };

  const handleChangeQty = (rowId: string, val: string) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, requiredQtyStr: val } : r))
    );
    setSubmitError(null);
  };

  const handleConfirm = () => {
    setSubmitError(null);
    if (hasBlocker) {
      setSubmitError(
        negativeLineCount > 0
          ? `Negative MPKP stock detected on ${negativeLineCount} line(s). Transfer stock (SAP 261), complete Pressed SFG first, or adjust physical consumed qty.`
          : 'Select valid materials and enter positive Required Qty values.'
      );
      return;
    }

    const mergedMap = new Map<string, BomConsumptionLine>();
    for (const ev of evaluatedRows) {
      if (!ev.mat) continue;
      const prev = mergedMap.get(ev.mat.id);
      if (prev) {
        prev.requiredQty = Number((prev.requiredQty + ev.reqQty).toFixed(4));
      } else {
        mergedMap.set(ev.mat.id, {
          materialId: ev.mat.id,
          sku: ev.mat.sku,
          materialName: ev.mat.name,
          requiredQty: Number(ev.reqQty.toFixed(4)),
          unit: ev.mat.unit as UnitType,
        });
      }
    }

    const res = onConfirmPost({ bomLines: Array.from(mergedMap.values()) });
    if (!res.ok) {
      setSubmitError(res.error || 'Unable to post SFG confirmation.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sfg-bom-check-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-5xl w-full shadow-2xl my-4 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <GitBranch className="w-4 h-4 text-violet-400 shrink-0" />
              <h2 id="sfg-bom-check-title" className="text-sm sm:text-base font-semibold truncate">
                SFG Material Consumption Check · MPKP Issue (263) &amp; SFG Receipt (131)
              </h2>
              <span
                className={`px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide rounded border ${
                  draft.stage === 'PRESSED'
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                    : 'bg-violet-500/25 text-violet-200 border-violet-400/40'
                }`}
              >
                {draft.stage === 'PRESSED' ? 'Stage 1 · Pressed SFG' : 'Stage 2 · Polished SFG'}
              </span>
              {draft.outputs.length > 1 && (
                <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide bg-amber-500/20 text-amber-200 border border-amber-400/40 rounded">
                  Multi-SFG Combo ({draft.outputs.length} SFGs)
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 font-mono">
              <span>PRD: {draft.prodOrder.prodOrderNumber}</span>
              <span>
                FG: {draft.prodOrder.sku} · {draft.prodOrder.materialName}
              </span>
              <span className="text-emerald-300">
                Outputs:{' '}
                {draft.outputs
                  .map((o) => `${o.sfgCode} (${formatNumber(o.yieldQty)} ${o.unit})`)
                  .join(' + ')}
              </span>
              {totalScrapQty > 0 && (
                <span className="text-amber-300">Scrap: {formatNumber(totalScrapQty)}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 shrink-0"
            aria-label="Close SFG Consumption Check"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status / Actions Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {negativeLineCount > 0 ? (
            <div className="flex items-center gap-2 text-xs text-red-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                <strong>
                  Negative MPKP Stock ({negativeLineCount} line{negativeLineCount > 1 ? 's' : ''}):
                </strong>{' '}
                {draft.stage === 'POLISHED'
                  ? 'Complete Stage 1 Pressed SFG or transfer RM (SAP 261), or edit physical qty below.'
                  : 'Transfer Circle RM from MPKS → MPKP (SAP 261) or edit physical RM qty below.'}
              </span>
            </div>
          ) : evaluatedRows.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-amber-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                No consumption lines listed. Click &ldquo;+ Add RM / SFG&rdquo; to enter physical components consumed, or proceed if none.
              </span>
            </div>
          ) : invalidLineCount > 0 ? (
            <div className="flex items-center gap-2 text-xs text-amber-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Select valid materials and enter positive Required Qty values before posting.</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-emerald-800 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                All {evaluatedRows.length} component(s) have sufficient MPKP / UNRESTRICTED stock. Ready to consume (263) &amp; credit{' '}
                <strong>{formatNumber(totalGoodQty)}</strong> SFG to MPKP / UNRESTRICTED (131).
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRows(buildInitialRows(draft));
                setSubmitError(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
              title="Reset to SFG BOM calculated quantities"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset SFG BOM</span>
            </button>
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-violet-900 bg-violet-50 border border-violet-200 rounded-md hover:bg-violet-100 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add RM / SFG</span>
            </button>
          </div>
        </div>

        {/* Editable Consumption Table */}
        <div className="flex-1 overflow-y-auto p-4">
          {submitError && (
            <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {submitError}
            </div>
          )}

          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800 text-white text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-2 px-2.5 w-9 text-center">#</th>
                  <th className="py-2 px-2.5 min-w-[140px]">RM / SFG Code</th>
                  <th className="py-2 px-2.5 min-w-[200px]">Material Description</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Type</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">BOM Qty</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap min-w-[115px]">
                    Actual Qty <span className="text-red-400">*</span>
                  </th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">MPKP Stock</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Balance After</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">UOM</th>
                  <th className="py-2 px-2.5 text-center whitespace-nowrap">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {evaluatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 px-4 text-center text-slate-500">
                      No consumption lines listed. Click <strong>+ Add RM / SFG</strong> to add physical components.
                    </td>
                  </tr>
                ) : (
                  evaluatedRows.map((ev, idx) => {
                    const isSfgMat = ev.mat ? isSemiFinishedGood(ev.mat) : ev.row.inputKind === 'PRESSED_SFG';
                    return (
                      <tr
                        key={ev.row.rowId}
                        className={
                          ev.isNegative
                            ? 'bg-red-50/70'
                            : ev.matInvalid || ev.qtyInvalid
                              ? 'bg-amber-50/50'
                              : 'hover:bg-slate-50/80'
                        }
                      >
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5">
                          <MaterialSearchSelect
                            materials={consumableMaterials}
                            value={ev.row.materialId}
                            onChange={(id) => handleChangeMaterial(ev.row.rowId, id)}
                            field="sku"
                            compact
                            placeholder="RM / SFG Code..."
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <MaterialSearchSelect
                            materials={consumableMaterials}
                            value={ev.row.materialId}
                            onChange={(id) => handleChangeMaterial(ev.row.rowId, id)}
                            field="name"
                            compact
                            placeholder="Description..."
                          />
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded ${
                              isSfgMat
                                ? 'bg-sky-100 text-sky-800'
                                : ev.row.inputKind === 'EXTRA'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isSfgMat
                              ? 'PRESSED SFG'
                              : ev.row.inputKind === 'CIRCLE_RM'
                                ? 'CIRCLE RM'
                                : ev.row.inputKind === 'DIRECT_RM'
                                  ? 'DIRECT RM'
                                  : 'ADDED RM'}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {ev.row.defaultRequiredQty > 0
                            ? formatNumber(ev.row.defaultRequiredQty)
                            : '—'}
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="number"
                            step="0.0001"
                            min="0.0001"
                            value={ev.row.requiredQtyStr}
                            onChange={(e) => handleChangeQty(ev.row.rowId, e.target.value)}
                            className={`w-full px-2 py-1 text-xs font-mono text-right tabular-nums border rounded focus:outline-none focus:border-[#0070F2] ${
                              ev.isNegative
                                ? 'border-red-400 bg-white text-red-900 font-semibold'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {ev.mat ? formatNumber(ev.mpkpAvailable) : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {ev.mat && !ev.qtyInvalid ? (
                            <span
                              className={
                                ev.isNegative ? 'text-red-700 font-bold' : 'text-emerald-700'
                              }
                            >
                              {ev.balanceAfter < 0
                                ? formatNumber(ev.balanceAfter)
                                : `+${formatNumber(ev.balanceAfter)}`}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {ev.mat?.unit || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(ev.row.rowId)}
                            title="Delete material line from this SFG run"
                            className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-100/70 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-600 font-mono">
            Consumes inputs from <strong>MPKP / UNRESTRICTED (263)</strong> &amp; credits SFG to{' '}
            <strong>MPKP / UNRESTRICTED (131)</strong> · Valued via Materials List price.
          </span>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={hasBlocker}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white disabled:bg-red-300 disabled:text-red-950/60 disabled:cursor-not-allowed rounded-md whitespace-nowrap transition-colors ${
                draft.stage === 'PRESSED'
                  ? 'bg-sky-700 hover:bg-sky-800'
                  : 'bg-violet-700 hover:bg-violet-800'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>
                {negativeLineCount > 0
                  ? 'Blocked (Negative MPKP Stock)'
                  : `Confirm & Post ${draft.outputs.length > 1 ? `${draft.outputs.length} SFGs ` : ''}(131 / 263)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
