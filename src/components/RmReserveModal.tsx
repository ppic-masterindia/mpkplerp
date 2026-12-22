import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  Edit3,
  Factory,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ProductionOrder,
  ProductionRmReservation,
  RawMaterial,
} from '../types/inventory';
import { getRmReservationsAtLocation, sumRmReservations } from '../utils/rmReservation';
import { formatNumber, formatTimestamp } from '../utils/storage';

export interface CreateRmReservationPayload {
  materialId: string;
  location: 'MPKS' | 'MPKP';
  productionOrderId?: string;
  prodOrderNumber: string;
  fgSku: string;
  fgName?: string;
  qty: number;
  remarks?: string;
}

export interface UpdateRmReservationPayload {
  materialId: string;
  location: 'MPKS' | 'MPKP';
  reservationId: string;
  qty: number;
  remarks?: string;
}

interface RmReserveModalProps {
  material: RawMaterial;
  location: 'MPKS' | 'MPKP';
  isAdmin: boolean;
  productionOrders: ProductionOrder[];
  onCreateReservation: (payload: CreateRmReservationPayload) => { ok: boolean; error?: string };
  onUpdateReservation: (payload: UpdateRmReservationPayload) => { ok: boolean; error?: string };
  onRemoveReservation: (
    materialId: string,
    location: 'MPKS' | 'MPKP',
    reservationId: string
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}

export const RmReserveModal: React.FC<RmReserveModalProps> = ({
  material,
  location,
  isAdmin,
  productionOrders,
  onCreateReservation,
  onUpdateReservation,
  onRemoveReservation,
  onClose,
}) => {
  const unrestrictedQty = Number(
    (location === 'MPKS' ? material.currentStock || 0 : material.mpkpUnrestrictedQty || 0).toFixed(4)
  );
  const reservations = useMemo<ProductionRmReservation[]>(
    () => getRmReservationsAtLocation(material, location),
    [material, location]
  );
  const totalReservedQty = sumRmReservations(reservations);
  const freeUnreservedQty = Number(Math.max(0, unrestrictedQty - totalReservedQty).toFixed(4));
  const shortageQty = Number(Math.max(0, totalReservedQty - unrestrictedQty).toFixed(4));
  const otherLocation: 'MPKS' | 'MPKP' = location === 'MPKS' ? 'MPKP' : 'MPKS';
  const otherLocationReserved = sumRmReservations(
    getRmReservationsAtLocation(material, otherLocation)
  );

  // Add manual reservation form (Admin only)
  const [selectedProdId, setSelectedProdId] = useState('');
  const [manualProdNo, setManualProdNo] = useState('');
  const [manualFgSku, setManualFgSku] = useState('');
  const [qty, setQty] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Inline edit state (Admin only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const locLabel = location === 'MPKS' ? 'MPKS · Store' : 'MPKP · Production';

  const handleSelectProdOrder = (prodId: string) => {
    setSelectedProdId(prodId);
    const found = productionOrders.find((p) => p.id === prodId);
    if (found) {
      setManualProdNo(found.prodOrderNumber);
      setManualFgSku(found.sku);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    const parsedQty = Number(qty);
    const prodNo = manualProdNo.trim();
    const fgSku = manualFgSku.trim();
    if (!prodNo) {
      setError('Select or enter a Production Order #.');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('Enter a valid Reserve Qty greater than 0.');
      return;
    }
    const matchedProd = productionOrders.find(
      (p) => p.id === selectedProdId || p.prodOrderNumber.toUpperCase() === prodNo.toUpperCase()
    );
    const res = onCreateReservation({
      materialId: material.id,
      location,
      productionOrderId: matchedProd?.id,
      prodOrderNumber: prodNo,
      fgSku: fgSku || matchedProd?.sku || 'FG',
      fgName: matchedProd?.materialName,
      qty: Number(parsedQty.toFixed(4)),
      remarks: remarks.trim() || undefined,
    });
    if (!res.ok) {
      setError(res.error || 'Unable to add RM reservation.');
      return;
    }
    setSelectedProdId('');
    setManualProdNo('');
    setManualFgSku('');
    setQty('');
    setRemarks('');
  };

  const startEditing = (entry: ProductionRmReservation) => {
    setEditingId(entry.id);
    setEditQty(String(entry.qty));
    setEditRemarks(entry.remarks || '');
    setEditError(null);
  };

  const handleSaveEdit = (entry: ProductionRmReservation) => {
    if (!isAdmin) return;
    setEditError(null);
    const parsedQty = Number(editQty);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setEditError('Enter a valid quantity (0 or greater).');
      return;
    }
    const res = onUpdateReservation({
      materialId: material.id,
      location,
      reservationId: entry.id,
      qty: Number(parsedQty.toFixed(4)),
      remarks: editRemarks.trim() || undefined,
    });
    if (!res.ok) {
      setEditError(res.error || 'Unable to update reserved quantity.');
      return;
    }
    setEditingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden my-4">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-amber-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {locLabel} · Production Order RM Reserve
              </h3>
              <p className="text-xs text-slate-600 truncate">
                <span className="font-mono font-semibold text-red-800">{material.sku}</span> ·{' '}
                {material.name} ({material.unit})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Location Balance Summary */}
        <div className="px-4 py-3 bg-white border-b border-slate-200 grid grid-cols-3 gap-3 text-xs">
          <div className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {location} · Unrestricted
            </div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-slate-900">
              {formatNumber(unrestrictedQty)}{' '}
              <span className="text-[11px] font-normal text-slate-500">{material.unit}</span>
            </div>
            <div className="text-[10px] text-slate-500">Current physical stock</div>
          </div>

          <div className="border border-amber-200 rounded-lg px-3 py-2 bg-amber-50/60">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              {location} · Reserved (Prod)
            </div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-amber-900">
              {formatNumber(totalReservedQty)}{' '}
              <span className="text-[11px] font-normal text-amber-700">{material.unit}</span>
            </div>
            <div className="text-[10px] text-amber-800">
              {reservations.length} order{reservations.length === 1 ? '' : 's'}
              {otherLocationReserved > 0
                ? ` · ${otherLocation}: ${formatNumber(otherLocationReserved)}`
                : ''}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {shortageQty > 0 ? 'Shortage vs Reserve' : 'Free (Unreserved)'}
            </div>
            <div
              className={`mt-0.5 text-base font-mono font-bold tabular-nums ${
                shortageQty > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {formatNumber(shortageQty > 0 ? shortageQty : freeUnreservedQty)}{' '}
              <span className="text-[11px] font-normal text-slate-500">{material.unit}</span>
            </div>
            <div className="text-[10px] text-slate-500">
              {shortageQty > 0 ? 'Replenishment needed' : 'Available for other orders'}
            </div>
          </div>
        </div>

        <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {!isAdmin && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2 text-xs text-slate-600">
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>
                RM reservations are automatically created on Production Order release and reduced on
                CO11N FG Entry. Only Plant Admin can manually edit reserved quantities.
              </span>
            </div>
          )}

          {/* Active Production Order Reservations List */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                Production Order Allocations at {location} ({reservations.length})
              </span>
              <span className="font-mono text-[11px] text-amber-800 font-semibold tabular-nums">
                Total: {formatNumber(totalReservedQty)} {material.unit}
              </span>
            </div>

            {reservations.length === 0 ? (
              <div className="py-6 px-4 text-center text-xs text-slate-500">
                No raw material quantity is currently reserved at {location} for {material.sku}.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {reservations.map((entry) => {
                  const isEditing = isAdmin && editingId === entry.id;

                  if (isEditing) {
                    return (
                      <div key={entry.id} className="p-3.5 bg-amber-50/40 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-900">
                            {entry.prodOrderNumber} · FG {entry.fgSku}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            BOM: {formatNumber(entry.qtyPerFgUnit)} {material.unit}/FG
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-semibold uppercase text-slate-600 mb-1">
                              Reserved Qty ({material.unit}) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-amber-400 rounded tabular-nums focus:outline-none focus:border-[#0070F2]"
                              autoFocus
                            />
                          </div>
                          <div className="sm:col-span-8">
                            <label className="block text-[10px] font-semibold uppercase text-slate-600 mb-1">
                              Admin Note / Remarks
                            </label>
                            <input
                              type="text"
                              value={editRemarks}
                              onChange={(e) => setEditRemarks(e.target.value)}
                              placeholder="Reason for adjusting reserve qty..."
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded focus:outline-none focus:border-[#0070F2]"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Set qty to 0 to clear this reservation completely.
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Save Qty</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditError(null);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                        {editError && (
                          <div className="text-xs font-medium text-red-700">{editError}</div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/80"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Factory className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {entry.prodOrderNumber}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-xs font-medium text-red-800">
                            {entry.fgSku}
                          </span>
                          {entry.soNumber && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="font-mono text-[11px] text-slate-600">
                                {entry.soNumber}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                          {entry.fgName}
                          {entry.remarks ? ` · ${entry.remarks}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                          {entry.updatedBy ? `Edited by ${entry.updatedBy}` : `Reserved by ${entry.reservedBy}`}{' '}
                          · {formatTimestamp(entry.updatedAt || entry.reservedAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-sm font-bold text-amber-900">
                            {formatNumber(entry.qty)}{' '}
                            <span className="text-[11px] font-normal text-amber-700">
                              {material.unit}
                            </span>
                          </div>
                        </div>

                        {isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditing(entry)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              title="Admin: Edit reserved RM quantity"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveReservation(material.id, location, entry.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-800 bg-red-50 hover:bg-red-100 border border-red-200 rounded"
                              title="Admin: Release & remove this reservation"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Release</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Admin Add / Adjust Manual Production Order Reservation */}
          {isAdmin && (
            <form
              onSubmit={handleCreateSubmit}
              className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/50"
            >
              <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-800">
                Admin Override · Add Manual RM Reserve at {location}
              </div>
              <div className="p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Link Production Order
                    </label>
                    <select
                      value={selectedProdId}
                      onChange={(e) => handleSelectProdOrder(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                    >
                      <option value="">-- Manual / Select PRD Order --</option>
                      {productionOrders.map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.prodOrderNumber} · {po.sku} ({po.orderQty} {po.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Prod Order # *
                    </label>
                    <input
                      type="text"
                      value={manualProdNo}
                      onChange={(e) => setManualProdNo(e.target.value)}
                      placeholder="e.g. PRD-1005"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Reserve Qty ({material.unit}) *
                    </label>
                    <input
                      type="number"
                      min="0.0001"
                      step="any"
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                      placeholder="Qty"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md tabular-nums focus:outline-none focus:border-[#0070F2]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      FG Code
                    </label>
                    <input
                      type="text"
                      value={manualFgSku}
                      onChange={(e) => setManualFgSku(e.target.value)}
                      placeholder="e.g. FG-PC-5L"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Remarks (Optional)
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Admin reserve reason..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Reserve</span>
                    </button>
                  </div>
                </div>

                {error && <div className="text-xs font-medium text-red-700">{error}</div>}
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
