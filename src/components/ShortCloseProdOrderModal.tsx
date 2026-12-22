import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Lock, X } from 'lucide-react';
import { FgConfirmation, PlannedOrder, ProductionOrder } from '../types/inventory';
import { computePlannedOrderMetrics, computeProductionOrderMetrics } from '../utils/orderMetrics';
import { formatNumber } from '../utils/storage';

export interface ShortCloseProductionOrderPayload {
  productionOrderId: string;
  note?: string;
  closeRemainingPlan?: boolean;
}

interface ShortCloseProdOrderModalProps {
  /** Candidate open Production Orders (1 when triggered from a single PRD, or 1+ when triggered from an MD04 Planned Order). */
  candidateProdOrders: ProductionOrder[];
  /** Optional parent Planned Order context (used to show remaining MD04 balance checkbox if unreleased qty exists). */
  plannedOrder?: PlannedOrder | null;
  allProductionOrders: ProductionOrder[];
  fgConfirmations: FgConfirmation[];
  onConfirm: (payload: ShortCloseProductionOrderPayload) => { ok: boolean; error?: string };
  onClose: () => void;
}

export const ShortCloseProdOrderModal: React.FC<ShortCloseProdOrderModalProps> = ({
  candidateProdOrders,
  plannedOrder,
  allProductionOrders,
  fgConfirmations,
  onConfirm,
  onClose,
}) => {
  const openCandidates = useMemo(() => {
    return candidateProdOrders
      .map((po) => ({
        po,
        metrics: computeProductionOrderMetrics(po, fgConfirmations),
      }))
      .filter(({ po, metrics }) => !po.shortClosed && metrics.pendingQty > 0);
  }, [candidateProdOrders, fgConfirmations]);

  const [selectedProdId, setSelectedProdId] = useState<string>(
    () => openCandidates[0]?.po.id || ''
  );
  const [note, setNote] = useState('');
  const [closeRemainingPlan, setCloseRemainingPlan] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (openCandidates.length > 0 && !openCandidates.some((c) => c.po.id === selectedProdId)) {
      setSelectedProdId(openCandidates[0].po.id);
    }
  }, [openCandidates, selectedProdId]);

  const activeCandidate =
    openCandidates.find((c) => c.po.id === selectedProdId) || openCandidates[0] || null;

  const planMetrics = useMemo(() => {
    if (!plannedOrder) return null;
    return computePlannedOrderMetrics(plannedOrder, allProductionOrders, fgConfirmations);
  }, [plannedOrder, allProductionOrders, fgConfirmations]);

  if (!activeCandidate) return null;

  const { po, metrics } = activeCandidate;
  const hasUnreleasedPlanBalance = Boolean(planMetrics && planMetrics.pendingReleaseQty > 0);
  const hasOtherOpenPrdsOnPlan = Boolean(
    plannedOrder &&
      allProductionOrders.some((other) => {
        if (other.plannedOrderId !== plannedOrder.id || other.id === po.id) return false;
        const om = computeProductionOrderMetrics(other, fgConfirmations);
        return !other.shortClosed && om.pendingQty > 0;
      })
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = onConfirm({
      productionOrderId: po.id,
      note: note.trim(),
      closeRemainingPlan: hasUnreleasedPlanBalance ? closeRemainingPlan : true,
    });
    if (!res.ok) {
      setError(res.error || 'Unable to short-close Production Order.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="short-close-prd-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <h3
              id="short-close-prd-title"
              className="text-sm font-semibold text-slate-900 truncate"
            >
              Short-Close Production Order · {po.prodOrderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs text-slate-700">
          {openCandidates.length > 1 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Select Production Order to Short-Close
              </label>
              <select
                value={po.id}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
              >
                {openCandidates.map((c) => (
                  <option key={c.po.id} value={c.po.id}>
                    {c.po.prodOrderNumber} · Done {formatNumber(c.metrics.completedQty)} /{' '}
                    {formatNumber(c.po.orderQty)} {c.po.unit} (Pend {formatNumber(c.metrics.pendingQty)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <p className="leading-relaxed">
            Close <strong className="font-mono text-indigo-800">{po.prodOrderNumber}</strong> for{' '}
            <strong className="font-mono text-slate-900">{po.sku}</strong> ({po.materialName}) with
            the currently confirmed partial FG quantity.
          </p>

          <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded p-2.5 font-mono tabular-nums text-center">
            <div>
              <div className="text-[10px] font-sans text-slate-500">Issued Qty</div>
              <div className="font-semibold text-slate-900">
                {formatNumber(po.orderQty)} {po.unit}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans text-slate-500">FG Done (Close At)</div>
              <div className="font-semibold text-emerald-700">
                {formatNumber(metrics.completedQty)} {po.unit}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans text-slate-500">Short-Closed Bal.</div>
              <div className="font-semibold text-amber-700">
                {formatNumber(metrics.pendingQty)} {po.unit}
              </div>
            </div>
          </div>

          <div className="px-3 py-2 bg-amber-50/80 border border-amber-200 rounded text-[11px] text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>
                Remaining RM stock reservations in <strong>MPKS / MPKP Reserve</strong> for{' '}
                <strong className="font-mono">{po.prodOrderNumber}</strong> will be released back to
                free stock.
              </div>
              {!hasOtherOpenPrdsOnPlan && !hasUnreleasedPlanBalance && (
                <div>
                  Linked Planned Order <strong className="font-mono">{po.planOrderNumber}</strong>{' '}
                  will be removed from <strong>MD04</strong> and recorded as{' '}
                  <strong>SHORT CLOSED</strong> in <strong>Order Monitor (COOIS)</strong>.
                </div>
              )}
            </div>
          </div>

          {hasUnreleasedPlanBalance && plannedOrder && planMetrics && (
            <label className="flex items-start gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded cursor-pointer">
              <input
                type="checkbox"
                checked={closeRemainingPlan}
                onChange={(e) => setCloseRemainingPlan(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span className="text-[11px] text-slate-700 leading-snug">
                Also close remaining unreleased balance (
                <strong className="font-mono tabular-nums">
                  {formatNumber(planMetrics.pendingReleaseQty)} {plannedOrder.unit}
                </strong>
                ) on <strong className="font-mono">{plannedOrder.planOrderNumber}</strong> and
                remove it from <strong>MD04</strong> (still tracked in Order Monitor COOIS).
              </span>
            </label>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Reason / Physical Constraint Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Mould/machine constraint, short RM, balance cancelled"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
            />
          </div>

          {error && (
            <div className="px-2.5 py-1.5 bg-red-50 border border-red-200 rounded text-[11px] text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Short Close Order</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
