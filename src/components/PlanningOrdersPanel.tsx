import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  Lock,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  PurchaseOrder,
  RawMaterial,
  Role,
  SupplierProfile,
} from '../types/inventory';
import { hasRole, hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import { DEFAULT_COMPANY_ADDRESS } from '../utils/gstUtils';
import {
  buildPoVerificationInfo,
  computePoDisplayTotals,
  formatIndianNumber,
  formatPoDisplayDate,
  formatStateLine,
  getFilledPoAddendumMetaFields,
  getFilledPoMetaFields,
  resolvePoScheduleRows,
} from '../utils/poFormatters';

const PoVerificationQr = lazy(() =>
  import('./PoVerificationQr').then((m) => ({ default: m.PoVerificationQr }))
);
import {
  DEFAULT_PO_RETENTION_MONTHS,
  formatCurrencyINR,
  formatNumber,
  formatTimestamp,
  getPoEffectiveDateIso,
  getPoRetentionCutoffIso,
} from '../utils/storage';
import {
  CreatePoLineInput,
  CreatePoPayload,
  Me21nPurchaseOrderWorkspace,
  SaveSupplierProfilePayload,
} from './Me21nPurchaseOrderWorkspace';
import { sortRows, useTableSort } from '../utils/tableSort';
import { SortableTh } from './SortableTh';

export type { CreatePoLineInput, CreatePoPayload, SaveSupplierProfilePayload };

interface PlanningOrdersPanelProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  purchaseOrders: PurchaseOrder[];
  supplierProfiles: SupplierProfile[];
  preselectedMaterialId?: string;
  initialEditPoId?: string | null;
  poRetentionMonths?: number;
  poAutoDeleteEnabled?: boolean;
  lastPoCleanupAt?: string;
  lastPoCleanupCount?: number;
  initialInspectPoId?: string | null;
  onClearInspectPo?: () => void;
  onClearEditPo?: () => void;
  onCreatePo: (
    payload: CreatePoPayload
  ) => { ok: boolean; error?: string; createdPo?: PurchaseOrder };
  onUpdatePo: (
    poId: string,
    payload: CreatePoPayload
  ) => { ok: boolean; error?: string; updatedPo?: PurchaseOrder };
  onApprovePo?: (
    poId: string
  ) => { ok: boolean; error?: string; approvedPo?: PurchaseOrder };
  onShortClosePo: (
    poId: string,
    options?: { note?: string }
  ) => { ok: boolean; error?: string; updatedPo?: PurchaseOrder };
  onDeletePo: (poId: string) => void;
  onRequestDeletePo?: (poId: string, reason?: string) => void;
  onRejectDeletePo?: (poId: string) => void;
  onRunPoCleanup?: () => void;
  onSaveSupplierProfile: (
    payload: SaveSupplierProfilePayload
  ) => { ok: boolean; error?: string; profile?: SupplierProfile };
  onDeleteSupplierProfile: (profileId: string) => void;
  onOpenPoTracker?: () => void;
  onReceivePoToInward: (po: PurchaseOrder) => void;
}

export const PlanningOrdersPanel: React.FC<PlanningOrdersPanelProps> = ({
  role,
  roles,
  materials,
  purchaseOrders,
  supplierProfiles,
  preselectedMaterialId,
  initialEditPoId,
  poRetentionMonths = DEFAULT_PO_RETENTION_MONTHS,
  poAutoDeleteEnabled = true,
  lastPoCleanupAt,
  lastPoCleanupCount,
  initialInspectPoId,
  onClearInspectPo,
  onClearEditPo,
  onCreatePo,
  onUpdatePo,
  onApprovePo,
  onShortClosePo,
  onDeletePo,
  onRequestDeletePo,
  onRejectDeletePo,
  onRunPoCleanup,
  onSaveSupplierProfile,
  onDeleteSupplierProfile,
  onOpenPoTracker,
  onReceivePoToInward,
}) => {
  const userRoles = resolveRoles(role, roles);
  const isAdmin = hasRole(userRoles, 'admin');
  const canApprovePo = hasRole(userRoles, 'admin', 'director');
  const canCreatePo = hasRoleOrAdmin(userRoles, 'planning', 'director');
  const canReceivePo = hasRoleOrAdmin(userRoles, 'store');

  const isPendingAdminApproval = (po: PurchaseOrder) => po.approvalStatus === 'PENDING_ADMIN';

  const triggerPoPdfDownload = async (po: PurchaseOrder) => {
    const { downloadPurchaseOrderPdf } = await import('../utils/poPdfGenerator');
    await downloadPurchaseOrderPdf(po);
  };

  const handleApproveAndDownload = (po: PurchaseOrder) => {
    if (!canApprovePo || !onApprovePo) return;
    const res = onApprovePo(po.id);
    if (res.ok && res.approvedPo) {
      if (lastCreatedPo?.id === po.id) {
        setLastCreatedPo(res.approvedPo);
      }
      setIsPoVerifiedForApproval(false);
      void triggerPoPdfDownload(res.approvedPo);
    }
  };

  const [isMe21nOpen, setIsMe21nOpen] = useState(
    Boolean((preselectedMaterialId || initialEditPoId) && canCreatePo)
  );
  const [editingPoId, setEditingPoId] = useState<string | null>(initialEditPoId || null);
  const [workspaceInitMaterialIds, setWorkspaceInitMaterialIds] = useState<string[] | undefined>(
    preselectedMaterialId ? [preselectedMaterialId] : undefined
  );
  const [inspectingPoId, setInspectingPoId] = useState<string | null>(initialInspectPoId || null);
  const [isPoVerifiedForApproval, setIsPoVerifiedForApproval] = useState(false);
  const [lastCreatedPo, setLastCreatedPo] = useState<PurchaseOrder | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'WAITING_ADMIN' | 'OPEN' | 'RECEIVED'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [shortCloseTargetPo, setShortCloseTargetPo] = useState<PurchaseOrder | null>(null);
  const [shortCloseNote, setShortCloseNote] = useState('');
  const [deleteTargetPo, setDeleteTargetPo] = useState<PurchaseOrder | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  useEffect(() => {
    if (preselectedMaterialId && canCreatePo) {
      setEditingPoId(null);
      setWorkspaceInitMaterialIds([preselectedMaterialId]);
      setIsMe21nOpen(true);
    }
  }, [preselectedMaterialId, canCreatePo]);

  useEffect(() => {
    if (initialEditPoId && canCreatePo) {
      setEditingPoId(initialEditPoId);
      setWorkspaceInitMaterialIds(undefined);
      setIsMe21nOpen(true);
    }
  }, [initialEditPoId, canCreatePo]);

  useEffect(() => {
    if (initialInspectPoId) {
      setInspectingPoId(initialInspectPoId);
      setIsPoVerifiedForApproval(false);
      onClearInspectPo?.();
    }
  }, [initialInspectPoId, onClearInspectPo]);

  useEffect(() => {
    setIsPoVerifiedForApproval(false);
  }, [inspectingPoId]);

  const kpis = useMemo(() => {
    let openCount = 0;
    let receivedCount = 0;
    let waitingAdminCount = 0;
    let totalTaxable = 0;
    let totalGrossValue = 0;
    let totalLines = 0;

    purchaseOrders.forEach((po) => {
      if (po.approvalStatus === 'PENDING_ADMIN') waitingAdminCount += 1;
      if (po.status === 'RECEIVED') receivedCount += 1;
      else openCount += 1;
      totalLines += po.items.length;
      const totals = computePoDisplayTotals(po);
      totalTaxable += totals.subtotal;
      totalGrossValue += totals.roundedTotal;
    });

    return {
      totalOrders: purchaseOrders.length,
      totalLines,
      openCount,
      receivedCount,
      waitingAdminCount,
      totalTaxable,
      totalGrossValue,
    };
  }, [purchaseOrders]);

  const filteredPos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchaseOrders.filter((po) => {
      if (statusFilter === 'WAITING_ADMIN' && po.approvalStatus !== 'PENDING_ADMIN') return false;
      if (statusFilter === 'OPEN' && po.status === 'RECEIVED') return false;
      if (statusFilter === 'RECEIVED' && po.status !== 'RECEIVED') return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        (po.referenceNo || '').toLowerCase().includes(q) ||
        po.supplier.toLowerCase().includes(q) ||
        (po.supplierGstin || '').toLowerCase().includes(q) ||
        po.items.some(
          (it) =>
            it.sku.toLowerCase().includes(q) ||
            it.materialName.toLowerCase().includes(q) ||
            (it.hsnCode || '').toLowerCase().includes(q)
        )
      );
    });
  }, [purchaseOrders, statusFilter, searchQuery]);

  const { sort: poSort, onSort: handlePoSort } = useTableSort<
    | 'poNumber'
    | 'orderDate'
    | 'supplier'
    | 'items'
    | 'expectedDate'
    | 'totalQty'
    | 'gst'
    | 'grandTotal'
    | 'status'
  >(null);

  const sortedPos = useMemo(() => {
    return sortRows(filteredPos, poSort, {
      poNumber: (po) => po.poNumber,
      orderDate: (po) => po.orderDate,
      supplier: (po) => po.supplier,
      items: (po) => po.items[0]?.sku || '',
      expectedDate: (po) => po.expectedDate,
      totalQty: (po) => po.items.reduce((s, it) => s + (it.orderedQty || 0), 0),
      gst: (po) => {
        const t = computePoDisplayTotals(po);
        return t.totalTax;
      },
      grandTotal: (po) => computePoDisplayTotals(po).roundedTotal,
      status: (po) =>
        po.approvalStatus === 'PENDING_ADMIN' ? 'PENDING_ADMIN' : po.status,
    });
  }, [filteredPos, poSort]);

  const inspectedPo = useMemo(
    () => (inspectingPoId ? purchaseOrders.find((p) => p.id === inspectingPoId) || null : null),
    [purchaseOrders, inspectingPoId]
  );

  const inspectedTotals = useMemo(
    () => (inspectedPo ? computePoDisplayTotals(inspectedPo) : null),
    [inspectedPo]
  );

  const inspectedSchedule = useMemo(
    () => (inspectedPo ? resolvePoScheduleRows(inspectedPo) : []),
    [inspectedPo]
  );

  const inspectedVerification = useMemo(
    () => (inspectedPo ? buildPoVerificationInfo(inspectedPo) : null),
    [inspectedPo]
  );

  const editingPo = useMemo(
    () => (editingPoId ? purchaseOrders.find((p) => p.id === editingPoId) || null : null),
    [purchaseOrders, editingPoId]
  );

  const isPoNever = poRetentionMonths === 0;
  const retentionCutoffIso = useMemo(
    () => getPoRetentionCutoffIso(poRetentionMonths),
    [poRetentionMonths]
  );

  const expiredPosCount = useMemo(
    () =>
      isPoNever || !retentionCutoffIso
        ? 0
        : purchaseOrders.filter((po) => getPoEffectiveDateIso(po) < retentionCutoffIso).length,
    [purchaseOrders, isPoNever, retentionCutoffIso]
  );

  if (!canCreatePo && !canReceivePo && !canApprovePo) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-6 max-w-xl flex items-center gap-3">
        <Lock className="w-5 h-5 text-slate-500 shrink-0" />
        <div className="text-xs text-slate-700 font-medium">
          Purchase Order access required.
        </div>
      </div>
    );
  }

  if (isMe21nOpen && canCreatePo) {
    return (
      <Me21nPurchaseOrderWorkspace
        materials={materials}
        purchaseOrders={purchaseOrders}
        supplierProfiles={supplierProfiles}
        initialMaterialIds={workspaceInitMaterialIds}
        editingPo={editingPo}
        poRetentionMonths={poRetentionMonths}
        onBack={() => {
          setIsMe21nOpen(false);
          setEditingPoId(null);
          setWorkspaceInitMaterialIds(undefined);
          onClearEditPo?.();
        }}
        onCreatePo={onCreatePo}
        onUpdatePo={onUpdatePo}
        onShortClosePo={onShortClosePo}
        canDirectDeletePo={isAdmin}
        onDeletePo={(poId) => {
          onDeletePo(poId);
          setEditingPoId(null);
          setIsMe21nOpen(false);
          onClearEditPo?.();
        }}
        onRequestDeletePo={(poId, reason) => {
          onRequestDeletePo?.(poId, reason);
          setEditingPoId(null);
          setIsMe21nOpen(false);
          onClearEditPo?.();
        }}
        onSaveSupplierProfile={onSaveSupplierProfile}
        onDeleteSupplierProfile={onDeleteSupplierProfile}
        onPoSaved={(savedPo) => {
          setLastCreatedPo(savedPo);
          if (canApprovePo || savedPo.approvalStatus !== 'PENDING_ADMIN') {
            setInspectingPoId(savedPo.id);
          }
          setIsMe21nOpen(false);
          setEditingPoId(null);
          setWorkspaceInitMaterialIds(undefined);
          onClearEditPo?.();
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact KPI Strip — Mirroring Sales Orders */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Purchase Orders
          </span>
          <span className="text-lg font-display font-semibold font-mono tabular-nums text-slate-900">
            {kpis.totalOrders}
            <span className="text-[11px] font-normal text-slate-500 ml-1">
              ({kpis.totalLines} lines)
            </span>
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Open POs
          </span>
          <span className="text-lg font-display font-semibold font-mono tabular-nums text-red-700">
            {kpis.openCount}
            <span className="text-[11px] font-normal text-slate-500 ml-1">
              / {kpis.receivedCount} recd
            </span>
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Taxable Value
          </span>
          <span className="text-base font-display font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrencyINR(kpis.totalTaxable)}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            PO Value (Incl. GST)
          </span>
          <span className="text-base font-display font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrencyINR(kpis.totalGrossValue)}
          </span>
        </div>
      </div>

      {/* Saved PO Banner — Waiting for Admin Approval OR Approved PDF Ready */}
      {lastCreatedPo && (
        isPendingAdminApproval(lastCreatedPo) ? (
          <div className="bg-amber-50 border border-amber-300 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-950">
              <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                <strong className="font-mono">{lastCreatedPo.poNumber}</strong> submitted for{' '}
                <strong>{lastCreatedPo.supplier}</strong> —{' '}
                <strong>Waiting for Admin / Director Approval</strong>. PDF will be generated once
                approved by Admin or Director.
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {canApprovePo && onApprovePo && (
                <button
                  type="button"
                  onClick={() => setInspectingPoId(lastCreatedPo.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>View &amp; Approve</span>
                </button>
              )}
              {onOpenPoTracker && (
                <button
                  type="button"
                  onClick={onOpenPoTracker}
                  className="px-2.5 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded whitespace-nowrap"
                >
                  Open PO Tracker
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastCreatedPo(null)}
                className="px-2 py-1 text-xs text-amber-900 hover:bg-amber-100 rounded"
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-950">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                <strong className="font-mono">{lastCreatedPo.poNumber}</strong> approved &amp;
                2-page PDF generated for <strong>{lastCreatedPo.supplier}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInspectingPoId(lastCreatedPo.id)}
                className="px-2.5 py-1 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded whitespace-nowrap"
              >
                View Sheet
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerPoPdfDownload(lastCreatedPo);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setLastCreatedPo(null)}
                className="px-2 py-1 text-xs text-emerald-800 hover:bg-emerald-100 rounded"
              >
                Dismiss
              </button>
            </div>
          </div>
        )
      )}

      {/* PO PDF Retention Policy Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 shadow-2xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-semibold text-slate-900">
            {isPoNever
              ? 'PO PDF History Retention: Never (Keep All)'
              : `PO PDF History Retention: Last ${poRetentionMonths} Months`}
          </span>
          <span className="text-slate-300">·</span>
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            Cutoff: {isPoNever ? 'Never' : formatPoDisplayDate(retentionCutoffIso)}
          </span>
          <span className="text-slate-300">·</span>
          <span
            className={`font-mono text-[11px] font-semibold ${
              isPoNever
                ? 'text-slate-600'
                : poAutoDeleteEnabled
                  ? 'text-emerald-700'
                  : 'text-amber-700'
            }`}
          >
            Auto-Delete Older: {isPoNever ? 'NEVER' : poAutoDeleteEnabled ? 'ON' : 'PAUSED'}
          </span>
          {!isPoNever &&
            lastPoCleanupAt &&
            typeof lastPoCleanupCount === 'number' &&
            lastPoCleanupCount > 0 && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-[11px] text-slate-500">
                  Last cleanup: {lastPoCleanupCount} purged ({formatTimestamp(lastPoCleanupAt)})
                </span>
              </>
            )}
        </div>
        {isAdmin && !isPoNever && expiredPosCount > 0 && onRunPoCleanup && (
          <button
            type="button"
            onClick={onRunPoCleanup}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clean {expiredPosCount} Expired (&gt;{poRetentionMonths}m)</span>
          </button>
        )}
      </div>

      {/* Purchase Orders Register Card (Mirroring VA05 Register) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-display font-semibold text-slate-900">Purchase Orders</h2>
            {canCreatePo && (
              <button
                type="button"
                onClick={() => {
                  setEditingPoId(null);
                  setWorkspaceInitMaterialIds(undefined);
                  setIsMe21nOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Purchase Order</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-slate-200 rounded-md overflow-hidden text-xs">
              {(
                [
                  { id: 'all', label: `All (${purchaseOrders.length})` },
                  { id: 'WAITING_ADMIN', label: `Awaiting Approval (${kpis.waitingAdminCount})` },
                  { id: 'OPEN', label: `Open (${kpis.openCount})` },
                  { id: 'RECEIVED', label: `Received (${kpis.receivedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PO, Supplier, GSTIN, SKU..."
                className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md w-56 focus:outline-none focus:border-[#0070F2]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <SortableTh
                  sortKey="poNumber"
                  sort={poSort}
                  onSort={handlePoSort}
                  defaultDirection="asc"
                  className="py-2 px-3 whitespace-nowrap"
                >
                  PO #
                </SortableTh>
                <SortableTh
                  sortKey="orderDate"
                  sort={poSort}
                  onSort={handlePoSort}
                  className="py-2 px-2.5 whitespace-nowrap"
                >
                  Dated
                </SortableTh>
                <SortableTh
                  sortKey="supplier"
                  sort={poSort}
                  onSort={handlePoSort}
                  defaultDirection="asc"
                  className="py-2 px-2.5"
                >
                  Supplier &amp; GSTIN
                </SortableTh>
                <SortableTh
                  sortKey="items"
                  sort={poSort}
                  onSort={handlePoSort}
                  defaultDirection="asc"
                  className="py-2 px-2.5"
                >
                  Items / Material
                </SortableTh>
                <SortableTh
                  sortKey="expectedDate"
                  sort={poSort}
                  onSort={handlePoSort}
                  className="py-2 px-2.5 whitespace-nowrap"
                >
                  Due Date
                </SortableTh>
                <SortableTh
                  sortKey="totalQty"
                  sort={poSort}
                  onSort={handlePoSort}
                  align="right"
                  className="py-2 px-2.5 text-right whitespace-nowrap"
                >
                  Total Qty
                </SortableTh>
                <SortableTh
                  sortKey="gst"
                  sort={poSort}
                  onSort={handlePoSort}
                  align="right"
                  className="py-2 px-2.5 text-right whitespace-nowrap"
                >
                  GST
                </SortableTh>
                <SortableTh
                  sortKey="grandTotal"
                  sort={poSort}
                  onSort={handlePoSort}
                  align="right"
                  className="py-2 px-2.5 text-right whitespace-nowrap"
                >
                  Grand Total
                </SortableTh>
                <SortableTh
                  sortKey="status"
                  sort={poSort}
                  onSort={handlePoSort}
                  defaultDirection="asc"
                  className="py-2 px-2.5 whitespace-nowrap"
                >
                  Status
                </SortableTh>
                <th className="py-2 px-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {sortedPos.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    No purchase orders found.
                  </td>
                </tr>
              ) : (
                sortedPos.map((po) => {
                  const totals = computePoDisplayTotals(po);
                  const firstItem = po.items[0];
                  const extraCount = po.items.length - 1;
                  const gstLabel =
                    totals.totalIgst > 0
                      ? `IGST ${totals.effIgstRate.toFixed(0)}%`
                      : totals.totalCgst > 0 || totals.totalSgst > 0
                        ? `CGST+SGST ${(totals.effCgstRate + totals.effSgstRate).toFixed(0)}%`
                        : '0%';

                  return (
                    <tr key={po.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{po.poNumber}</div>
                        {po.referenceNo && po.referenceNo !== po.poNumber && (
                          <div className="text-[10px] font-mono text-slate-500 truncate max-w-[140px]">
                            Ref: {po.referenceNo}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap font-mono tabular-nums text-slate-700">
                        {formatPoDisplayDate(po.orderDate)}
                      </td>
                      <td className="py-2 px-2.5 max-w-[200px]">
                        <div className="text-slate-900 font-medium truncate">{po.supplier}</div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {po.supplierGstin || po.supplierState || '—'}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 max-w-[230px]">
                        {firstItem ? (
                          <>
                            <div className="font-mono font-medium text-red-800 truncate">
                              {firstItem.sku}
                              {extraCount > 0 && (
                                <span className="text-[10px] text-slate-500 ml-1.5">
                                  +{extraCount} more
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {firstItem.materialName}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap font-mono tabular-nums text-slate-700">
                        <Calendar className="w-3 h-3 inline mr-1 text-slate-400" />
                        {formatPoDisplayDate(po.expectedDate)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatNumber(totals.totalQty)}{' '}
                        <span className="text-[10px] font-normal text-slate-500">
                          {totals.totalUnitLabel}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        <div>{formatCurrencyINR(totals.totalTax)}</div>
                        <div className="text-[10px] text-slate-500">{gstLabel}</div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrencyINR(totals.roundedTotal)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {isPendingAdminApproval(po) ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded">
                            <Clock className="w-2.5 h-2.5 shrink-0" />
                            <span>
                              {po.pendingApprovalReason === 'UPDATED_PO'
                                ? 'UPDATED · AWAITING APPROVAL'
                                : 'WAITING ADMIN / DIRECTOR'}
                            </span>
                          </span>
                        ) : (
                          <>
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                po.status === 'RECEIVED'
                                  ? 'text-emerald-700'
                                  : po.status === 'PARTIAL'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {po.status}
                            </span>
                            {po.shortClosedAt && (
                              <div className="text-[10px] font-mono text-amber-700 font-medium">
                                SHORT-CLOSED
                              </div>
                            )}
                          </>
                        )}
                        {po.deleteRequestStatus === 'PENDING_ADMIN_DELETE' && (
                          <div className="mt-0.5">
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-rose-800 bg-rose-100 border border-rose-200 px-1.5 py-0.5 rounded">
                              DELETE PENDING ADMIN
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isPendingAdminApproval(po) ? (
                            <>
                              {canApprovePo && onApprovePo ? (
                                <button
                                  type="button"
                                  onClick={() => setInspectingPoId(po.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                                  title="Open full PO sheet to verify details before approving and generating PDF"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>View &amp; Approve</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInspectingPoId(po.id)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                                  title="Preview Draft Purchase Order (PDF locked until Admin or Director verifies & approves)"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Draft</span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setInspectingPoId(po.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded"
                                title="Preview 2-Page Purchase Order Sheet"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void triggerPoPdfDownload(po);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                                title="Download Purchase Order PDF"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                              {canReceivePo && po.status !== 'RECEIVED' && (
                                <button
                                  type="button"
                                  onClick={() => onReceivePoToInward(po)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                                >
                                  <ArrowDownToLine className="w-3 h-3" />
                                  <span>101</span>
                                </button>
                              )}
                            </>
                          )}
                          {canCreatePo && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPoId(po.id);
                                  setWorkspaceInitMaterialIds(undefined);
                                  setIsMe21nOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                                title="Edit Purchase Order"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              {po.items.some(
                                (it) => it.receivedQty > 0 && it.orderedQty > it.receivedQty
                              ) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShortCloseNote('');
                                    setShortCloseTargetPo(po);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded"
                                  title="Adjust ordered qty to received qty and close PO"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>Close PO</span>
                                </button>
                              )}
                              {po.deleteRequestStatus === 'PENDING_ADMIN_DELETE' ? (
                                isAdmin ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteReason('');
                                      setDeleteTargetPo(po);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                                    title="Review and approve or decline PO deletion request"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Approve Delete</span>
                                  </button>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded"
                                    title={`Delete requested by ${po.deleteRequestedBy || 'user'} · Waiting for Admin approval`}
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    <span>Del. Pending</span>
                                  </span>
                                )
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteReason('');
                                    setDeleteTargetPo(po);
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                                  title={
                                    isAdmin
                                      ? 'Admin Delete Purchase Order'
                                      : 'Request Admin Approval to Delete Purchase Order'
                                  }
                                  aria-label={`Delete ${po.poNumber}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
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

      {/* 2-PAGE PURCHASE ORDER SHEET PREVIEW MODAL (Exact Match to Sample PDF) */}
      {inspectedPo && inspectedTotals && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-100 border border-slate-300 rounded-lg max-w-4xl w-full shadow-2xl my-4 overflow-hidden">
            {/* Modal Toolbar */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {inspectedPo.poNumber}
                </span>
                <span className="text-xs text-slate-600">{inspectedPo.supplier}</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {formatPoDisplayDate(inspectedPo.orderDate)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {canCreatePo && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const id = inspectedPo.id;
                        setInspectingPoId(null);
                        setEditingPoId(id);
                        setWorkspaceInitMaterialIds(undefined);
                        setIsMe21nOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit PO</span>
                    </button>
                    {inspectedPo.items.some(
                      (it) => it.receivedQty > 0 && it.orderedQty > it.receivedQty
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          setShortCloseNote('');
                          setShortCloseTargetPo(inspectedPo);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Close PO</span>
                      </button>
                    )}
                    {inspectedPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE' && !isAdmin ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded whitespace-nowrap">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Delete Pending Admin</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteReason('');
                          setDeleteTargetPo(inspectedPo);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {isAdmin
                            ? inspectedPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE'
                              ? 'Approve Delete'
                              : 'Delete PO'
                            : 'Request Delete'}
                        </span>
                      </button>
                    )}
                  </>
                )}
                {isPendingAdminApproval(inspectedPo) ? (
                  <>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Waiting for Admin / Director Verification</span>
                    </span>
                    {canApprovePo && onApprovePo && (
                      <button
                        type="button"
                        disabled={!isPoVerifiedForApproval}
                        onClick={() => handleApproveAndDownload(inspectedPo)}
                        title={
                          isPoVerifiedForApproval
                            ? 'Approve PO and generate official 2-page PDF'
                            : 'Check the verification confirmation box below before approving'
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded whitespace-nowrap transition-colors ${
                          isPoVerifiedForApproval
                            ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                            : 'text-slate-400 bg-slate-200 cursor-not-allowed'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve &amp; Generate PDF</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void triggerPoPdfDownload(inspectedPo);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setInspectingPoId(null)}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isPendingAdminApproval(inspectedPo) && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
                {canApprovePo && onApprovePo ? (
                  <>
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
                      <input
                        type="checkbox"
                        checked={isPoVerifiedForApproval}
                        onChange={(e) => setIsPoVerifiedForApproval(e.target.checked)}
                        className="w-4 h-4 rounded border-amber-400 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>
                        I have reviewed &amp; verified the Supplier, Items, Quantities, Rates, GST,
                        and Delivery Schedule for{' '}
                        <strong className="font-mono">{inspectedPo.poNumber}</strong>.
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={!isPoVerifiedForApproval}
                      onClick={() => handleApproveAndDownload(inspectedPo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors ${
                        isPoVerifiedForApproval
                          ? 'text-white bg-emerald-700 hover:bg-emerald-800 shadow-xs'
                          : 'text-slate-400 bg-slate-200 cursor-not-allowed'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Confirm Verification &amp; Generate PDF</span>
                    </button>
                  </>
                ) : (
                  <span className="font-medium">
                    Draft Preview Only — Official Purchase Order PDF will be generated and enabled
                    only after Admin or Director reviews, verifies, and confirms this PO.
                  </span>
                )}
              </div>
            )}

            {/* Scrollable 2-Page Document Preview */}
            <div className="p-4 space-y-5 max-h-[82vh] overflow-y-auto">
              {/* PAGE 1: PURCHASE ORDER */}
              <div className="bg-white border border-slate-300 shadow-sm p-6 text-[11px] text-black">
                {/* Master Wordmark Logo + Title Header Banner */}
                <div className="flex items-center justify-between gap-4 pb-2.5 mb-3 border-b-2 border-black">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src="/assets/aistudio/master_logo_red_text.png"
                      alt="Master logo"
                      className="h-9 w-auto object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 uppercase tracking-wide truncate">
                        {inspectedPo.companyName ||
                          DEFAULT_COMPANY_ADDRESS.companyName ||
                          'MPee Kitchenette Pvt. Ltd.'}
                      </div>
                      <div className="text-[10px] font-medium text-slate-500">
                        Official Procurement &amp; GST Tax Document
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold tracking-wide text-slate-900">
                      PURCHASE ORDER
                    </div>
                    <div className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-900">
                      PO # {inspectedPo.poNumber}
                    </div>
                  </div>
                </div>

                {/* Modern Side-by-Side Party Cards */}
                {(() => {
                  const invName =
                    inspectedPo.companyName ||
                    DEFAULT_COMPANY_ADDRESS.companyName ||
                    'MPee Kitchenette Pvt. Ltd.';
                  const invAddress = (inspectedPo.companyAddress || DEFAULT_COMPANY_ADDRESS.address || '').trim();
                  const invPhone = (inspectedPo.companyPhone || DEFAULT_COMPANY_ADDRESS.phone || '').trim();
                  const invGstin = (inspectedPo.companyGstin || DEFAULT_COMPANY_ADDRESS.gstin || '').trim();
                  const invState = formatStateLine(
                    inspectedPo.companyState || DEFAULT_COMPANY_ADDRESS.stateCode,
                    invGstin
                  );
                  const invCin = (inspectedPo.companyCin || DEFAULT_COMPANY_ADDRESS.cin || '').trim();
                  const invEmail = (inspectedPo.companyEmail || DEFAULT_COMPANY_ADDRESS.email || '').trim();
                  const supAddress = (inspectedPo.supplierAddress || '').trim();
                  const supPhone = (inspectedPo.supplierPhone || '').trim();
                  const supGstin = (inspectedPo.supplierGstin || '').trim();
                  const supState = formatStateLine(inspectedPo.supplierState, supGstin);

                  const metaFields = getFilledPoMetaFields(inspectedPo);
                  const metaRow1 = metaFields.slice(0, 4);
                  const metaRow2 = metaFields.slice(4);
                  const gridColsClass = (count: number) => {
                    if (count <= 1) return 'grid-cols-1';
                    if (count === 2) return 'grid-cols-2';
                    if (count === 3) return 'grid-cols-1 md:grid-cols-3';
                    return 'grid-cols-2 md:grid-cols-4';
                  };

                  const showDueDateCol = inspectedPo.items.some((item) =>
                    Boolean(formatPoDisplayDate(item.dueDate || inspectedPo.expectedDate))
                  );
                  const showDiscCol = inspectedPo.items.some(
                    (item) => (item.discountPercent || 0) > 0
                  );

                  return (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                        <div className="p-3 rounded-md border border-slate-300 bg-white space-y-0.5 leading-snug text-slate-700">
                          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-900 mb-1">
                            Invoice To
                          </div>
                          <div className="font-normal text-xs text-slate-900">{invName}</div>
                          {invAddress && <div className="whitespace-pre-line">{invAddress}</div>}
                          {invPhone && <div>Ph No: {invPhone}</div>}
                          {invGstin && <div className="font-mono">GSTIN/UIN: {invGstin}</div>}
                          {invState && <div>{invState}</div>}
                          {invCin && <div className="font-mono">CIN: {invCin}</div>}
                          {invEmail && <div>E-Mail: {invEmail}</div>}
                        </div>

                        <div className="p-3 rounded-md border border-slate-300 bg-white flex items-start justify-between gap-3">
                          <div className="space-y-0.5 leading-snug min-w-0 flex-1 text-slate-700">
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-900 mb-1">
                              Supplier (Bill from)
                            </div>
                            <div className="font-normal text-xs text-slate-900">
                              {inspectedPo.supplier}
                            </div>
                            {supAddress && <div className="whitespace-pre-line">{supAddress}</div>}
                            {supPhone && <div className="font-mono">Phone: {supPhone}</div>}
                            {supGstin && <div className="font-mono">GSTIN/UIN: {supGstin}</div>}
                            {supState && <div>{supState}</div>}
                          </div>
                          {inspectedVerification && (
                            <div className="self-center shrink-0">
                              <Suspense
                                fallback={
                                  <div className="w-[90px] h-[90px] rounded border border-slate-200 bg-slate-50" />
                                }
                              >
                                <PoVerificationQr
                                  payload={inspectedVerification.payload}
                                  authCode={inspectedVerification.authCode}
                                  isApproved={inspectedVerification.isApproved}
                                  sizePx={86}
                                />
                              </Suspense>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Compact Rounded Metadata Strip — only filled cells */}
                      {metaFields.length > 0 && (
                        <div className="rounded-md border border-slate-200 bg-slate-50 mb-4 overflow-hidden">
                          <div
                            className={`grid ${gridColsClass(metaRow1.length)} gap-y-2 p-2.5 ${
                              metaRow2.length > 0 ? 'border-b border-slate-200' : ''
                            }`}
                          >
                            {metaRow1.map((field) => (
                              <div key={field.label}>
                                <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                                  {field.label}
                                </div>
                                <div
                                  className={`${field.mono ? 'font-mono ' : ''}text-slate-900`}
                                >
                                  {field.value}
                                </div>
                              </div>
                            ))}
                          </div>
                          {metaRow2.length > 0 && (
                            <div className={`grid ${gridColsClass(metaRow2.length)} gap-y-2 p-2.5`}>
                              {metaRow2.map((field) => (
                                <div key={field.label}>
                                  <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                                    {field.label}
                                  </div>
                                  <div
                                    className={`${field.mono ? 'font-mono ' : ''}text-slate-900`}
                                  >
                                    {field.value}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Print-Friendly Modern Items Table (light header tint, hairline dividers, bold headers only) */}
                      <div className="overflow-x-auto mb-4">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-900 border-y border-slate-300 text-[9.5px] font-bold uppercase tracking-wider">
                              <th className="py-2 px-2 w-9 text-center">#</th>
                              <th className="py-2 px-2 text-left">Description of Goods</th>
                              {showDueDateCol && (
                                <th className="py-2 px-2 w-24 text-center">Due Date</th>
                              )}
                              <th className="py-2 px-2 w-20 text-right">Qty</th>
                              <th className="py-2 px-2 w-20 text-right">Rate</th>
                              <th className="py-2 px-1.5 w-12 text-center">Unit</th>
                              {showDiscCol && (
                                <th className="py-2 px-1.5 w-14 text-right">Disc.</th>
                              )}
                              <th className="py-2 px-2 w-24 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 font-mono tabular-nums text-slate-900">
                            {inspectedPo.items.map((item, idx) => {
                              const disc = item.discountPercent || 0;
                              const lineAmt =
                                typeof item.taxableAmount === 'number'
                                  ? item.taxableAmount
                                  : item.orderedQty * item.unitPrice * (1 - disc / 100);
                              return (
                                <tr
                                  key={`${item.materialId}-${idx}`}
                                  className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                                >
                                  <td className="py-2 px-2 text-center text-slate-500 align-top">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-2 font-sans align-top">
                                    <div className="text-slate-900">
                                      <span className="font-mono">{item.sku}</span>
                                      <span className="text-slate-400 mx-1">·</span>
                                      <span>{item.materialName}</span>
                                    </div>
                                    {item.remarks && item.remarks.trim() && (
                                      <div className="text-[10px] text-slate-500 mt-0.5 whitespace-pre-wrap break-words">
                                        {item.remarks.trim()}
                                      </div>
                                    )}
                                  </td>
                                  {showDueDateCol && (
                                    <td className="py-2 px-2 text-center whitespace-nowrap text-slate-700 align-top">
                                      {formatPoDisplayDate(
                                        item.dueDate || inspectedPo.expectedDate
                                      )}
                                    </td>
                                  )}
                                  <td className="py-2 px-2 text-right whitespace-nowrap align-top">
                                    {formatIndianNumber(item.orderedQty)}
                                  </td>
                                  <td className="py-2 px-2 text-right text-slate-700 align-top">
                                    {formatIndianNumber(item.unitPrice)}
                                  </td>
                                  <td className="py-2 px-1.5 text-center font-sans text-slate-500 align-top">
                                    {item.unit}
                                  </td>
                                  {showDiscCol && (
                                    <td className="py-2 px-1.5 text-right text-slate-500 align-top">
                                      {disc > 0 ? `${disc}%` : ''}
                                    </td>
                                  )}
                                  <td className="py-2 px-2 text-right align-top">
                                    {formatIndianNumber(lineAmt, true)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}

                {/* Compact Side-by-Side Info & Totals Cards */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-5">
                  <div className="md:col-span-7 p-3 rounded-md border border-slate-200 bg-slate-50 space-y-2">
                    <div>
                      <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                        Amount Chargeable (in words)
                      </div>
                      <div className="text-slate-900 mt-0.5">{inspectedTotals.fullInWords}</div>
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      Company PAN:{' '}
                      <span className="font-mono text-slate-900">
                        {inspectedPo.companyPan || DEFAULT_COMPANY_ADDRESS.pan || 'AADCM4888Q'}
                      </span>
                    </div>
                    {inspectedPo.remarks && inspectedPo.remarks.trim() && (
                      <div className="pt-2 border-t border-slate-200">
                        <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                          Order Remarks
                        </div>
                        <div className="text-slate-700 mt-0.5 whitespace-pre-wrap">
                          {inspectedPo.remarks.trim()}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5 rounded-md border border-slate-300 bg-white overflow-hidden flex flex-col justify-between">
                    <div className="p-3 space-y-1.5 font-mono tabular-nums">
                      <div className="flex justify-between text-slate-700">
                        <span className="font-sans">Taxable Subtotal</span>
                        <span className="text-slate-900">
                          {formatIndianNumber(inspectedTotals.subtotal, true)}
                        </span>
                      </div>
                      {inspectedTotals.totalIgst > 0 ? (
                        <div className="flex justify-between text-slate-700">
                          <span className="font-sans">
                            IGST ({inspectedTotals.effIgstRate.toFixed(1)}%)
                          </span>
                          <span className="text-slate-900">
                            {formatIndianNumber(inspectedTotals.totalIgst, true)}
                          </span>
                        </div>
                      ) : inspectedTotals.totalCgst > 0 || inspectedTotals.totalSgst > 0 ? (
                        <>
                          <div className="flex justify-between text-slate-700">
                            <span className="font-sans">
                              CGST ({inspectedTotals.effCgstRate.toFixed(1)}%)
                            </span>
                            <span className="text-slate-900">
                              {formatIndianNumber(inspectedTotals.totalCgst, true)}
                            </span>
                          </div>
                          <div className="flex justify-between text-slate-700">
                            <span className="font-sans">
                              SGST ({inspectedTotals.effSgstRate.toFixed(1)}%)
                            </span>
                            <span className="text-slate-900">
                              {formatIndianNumber(inspectedTotals.totalSgst, true)}
                            </span>
                          </div>
                        </>
                      ) : null}
                      {Math.abs(inspectedTotals.roundingAdjustment) > 0.001 && (
                        <div className="flex justify-between text-slate-600">
                          <span className="font-sans">Rounding Adjustment</span>
                          <span>
                            {inspectedTotals.roundingAdjustment > 0 ? '+' : ''}
                            {inspectedTotals.roundingAdjustment.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="px-3 py-2.5 bg-slate-100 border-t border-slate-300 text-slate-900 flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-wider uppercase">
                        Total (INR)
                      </span>
                      <span className="font-mono text-sm tabular-nums">
                        INR {formatIndianNumber(inspectedTotals.roundedTotal, true)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Clean Hairline Declaration & Authorised Signatory */}
                <div className="pt-3 border-t border-slate-300 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-7 text-[10px] text-slate-600 leading-relaxed">
                    <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                      Declaration
                    </div>
                    We declare that this purchase order shows the actual price of the goods
                    described and that all particulars are true and correct. E. &amp; O.E.
                  </div>
                  <div className="md:col-span-5 text-right">
                    <div className="text-[10px] text-slate-600">
                      for{' '}
                      {inspectedPo.companyName ||
                        DEFAULT_COMPANY_ADDRESS.companyName ||
                        'MPee Kitchenette Pvt. Ltd.'}
                    </div>
                    {inspectedVerification?.isApproved && inspectedPo.approvedBy && (
                      <div className="text-[9px] text-slate-500 mt-3">
                        Approved by {inspectedPo.approvedBy}
                      </div>
                    )}
                    <div className="font-bold text-slate-900 mt-1">Authorised Signatory</div>
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-500">
                  <span>This is a computer generated document.</span>
                  <span className="font-mono">
                    Qty: {formatIndianNumber(inspectedTotals.totalQty)}{' '}
                    {inspectedTotals.totalUnitLabel} · {inspectedVerification?.authCode}
                  </span>
                </div>
              </div>

              {/* PAGE 2: MODERN DELIVERY SCHEDULE ADDENDUM */}
              <div className="bg-white border border-slate-300 shadow-sm p-6 text-[11px] text-slate-900">
                <div className="flex items-center justify-between gap-4 pb-2.5 mb-3.5 border-b-2 border-slate-900">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src="/assets/aistudio/master_logo_red_text.png"
                      alt="Master logo"
                      className="h-9 w-auto object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 uppercase tracking-wide truncate">
                        {inspectedPo.companyName ||
                          DEFAULT_COMPANY_ADDRESS.companyName ||
                          'MPee Kitchenette Pvt. Ltd.'}
                      </div>
                      <div className="text-[10px] font-medium text-slate-500">
                        Supplier Dispatch &amp; Schedule Compliance
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold tracking-wide text-slate-900">
                      DELIVERY SCHEDULE ADDENDUM
                    </div>
                    <div className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-900">
                      PO # {inspectedPo.poNumber}
                    </div>
                  </div>
                </div>

                {/* Soft Rounded Metadata Strip — only filled cells */}
                {(() => {
                  const p2MetaFields = getFilledPoAddendumMetaFields(inspectedPo);
                  if (p2MetaFields.length === 0) return null;
                  const colsClass =
                    p2MetaFields.length <= 1
                      ? 'grid-cols-1'
                      : p2MetaFields.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-1 md:grid-cols-3';
                  return (
                    <div
                      className={`grid ${colsClass} gap-2 p-2.5 rounded-md border border-slate-200 bg-slate-50 mb-4`}
                    >
                      {p2MetaFields.map((field) => (
                        <div key={field.label}>
                          <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                            {field.label}
                          </div>
                          <div className={`${field.mono ? 'font-mono ' : ''}text-slate-900`}>
                            {field.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                <div className="mb-2 text-[10.5px] text-slate-600">
                  Supplier shall deliver the material strictly as per the following delivery
                  schedule.
                </div>

                <div className="overflow-x-auto mb-4">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 border-y border-slate-300 text-[9.5px] font-bold uppercase tracking-wider">
                        <th className="py-2 px-2.5 text-left">Item Code</th>
                        <th className="py-2 px-2.5 text-left">Item Name</th>
                        <th className="py-2 px-2.5 w-32 text-center">Delivery Date</th>
                        <th className="py-2 px-2.5 w-36 text-right">Scheduled Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {inspectedSchedule.map((row, idx) => (
                        <tr
                          key={row.id}
                          className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                        >
                          <td className="py-2 px-2.5 text-slate-900">{row.itemCode}</td>
                          <td className="py-2 px-2.5 font-sans text-slate-700">{row.itemName}</td>
                          <td className="py-2 px-2.5 text-center text-slate-700">
                            {formatPoDisplayDate(row.deliveryDate)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-900">
                            {formatIndianNumber(row.scheduledQty)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Delivery Compliance Card */}
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 mb-5 space-y-1 text-slate-700">
                  <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500">
                    Delivery Compliance
                  </div>
                  <ol className="list-decimal list-inside space-y-0.5 pl-1 text-[10.5px]">
                    <li>Supplier shall adhere strictly to the above delivery schedule.</li>
                    <li>Any delay or constraint must be communicated in advance.</li>
                    <li>Partial deliveries shall be accepted only as per this addendum.</li>
                    <li>
                      This Delivery Schedule Addendum forms an integral part of the Purchase Order.
                    </li>
                  </ol>
                </div>

                {/* Signatures & Centered Authenticity QR Stamp */}
                <div className="grid grid-cols-1 md:grid-cols-12 rounded-md border border-slate-300 bg-white overflow-hidden">
                  <div className="md:col-span-5 p-4 flex flex-col justify-end text-center min-h-[104px]">
                    <div className="border-t border-slate-300 w-44 mx-auto pt-1.5 font-semibold text-slate-900">
                      Purchase Manager
                    </div>
                  </div>
                  <div className="md:col-span-2 p-2.5 flex items-center justify-center min-h-[104px]">
                    {inspectedVerification && (
                      <Suspense
                        fallback={
                          <div className="w-[82px] h-[82px] rounded border border-slate-200 bg-slate-50" />
                        }
                      >
                        <PoVerificationQr
                          payload={inspectedVerification.payload}
                          authCode={inspectedVerification.authCode}
                          isApproved={inspectedVerification.isApproved}
                          sizePx={78}
                        />
                      </Suspense>
                    )}
                  </div>
                  <div className="md:col-span-5 p-4 flex flex-col justify-end text-center min-h-[104px]">
                    <div className="border-t border-slate-300 w-44 mx-auto pt-1.5 font-semibold text-slate-900">
                      Supplier Acceptance
                    </div>
                  </div>
                </div>

                <div className="text-center text-[9.5px] text-slate-500 mt-3">
                  Delivery Schedule Addendum attached to Purchase Order {inspectedPo.poNumber}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Short-Close Confirmation Modal */}
      {shortCloseTargetPo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Short-Close PO · {shortCloseTargetPo.poNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShortCloseTargetPo(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700">
                Adjust PO ordered quantities down to the actual <strong>101 Received Qty</strong>{' '}
                so pending balance is closed and PO status becomes <strong>RECEIVED</strong>:
              </p>
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-1.5 px-2.5">Material</th>
                      <th className="py-1.5 px-2 text-right">Ordered</th>
                      <th className="py-1.5 px-2 text-right">Arrived (101)</th>
                      <th className="py-1.5 px-2 text-right">Cancelled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {shortCloseTargetPo.items.map((it, idx) => {
                      const cancelled = Math.max(0, Number((it.orderedQty - it.receivedQty).toFixed(2)));
                      return (
                        <tr key={`${it.materialId}-${idx}`}>
                          <td className="py-1.5 px-2.5 font-sans">
                            <span className="font-mono font-semibold">{it.sku}</span> · {it.materialName}
                          </td>
                          <td className="py-1.5 px-2 text-right">{formatNumber(it.orderedQty)}</td>
                          <td className="py-1.5 px-2 text-right font-semibold text-emerald-700">
                            {formatNumber(it.receivedQty)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-semibold text-amber-700">
                            -{formatNumber(cancelled)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Short-Close Reason (Optional)
                </label>
                <input
                  type="text"
                  value={shortCloseNote}
                  onChange={(e) => setShortCloseNote(e.target.value)}
                  placeholder="e.g., Balance qty won't arrive; closing PO at received qty"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                />
              </div>
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShortCloseTargetPo(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = onShortClosePo(shortCloseTargetPo.id, { note: shortCloseNote.trim() });
                  setShortCloseTargetPo(null);
                  if (res.ok && res.updatedPo && lastCreatedPo?.id === res.updatedPo.id) {
                    setLastCreatedPo(res.updatedPo);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
              >
                Confirm Close PO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete PO Admin Approval / Delete Request Modal */}
      {deleteTargetPo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-700">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="text-sm font-semibold text-slate-900">
                  {isAdmin
                    ? deleteTargetPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE'
                      ? `Admin Approval · Delete Request (${deleteTargetPo.poNumber})`
                      : `Admin Approval · Delete PO ${deleteTargetPo.poNumber}`
                    : `Request Admin Approval · Delete ${deleteTargetPo.poNumber}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetPo(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs text-slate-700">
              {isAdmin ? (
                <>
                  <p>
                    {deleteTargetPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE'
                      ? 'Approve permanent deletion of Purchase Order '
                      : 'Permanently delete Purchase Order '}
                    <strong className="font-mono">{deleteTargetPo.poNumber}</strong> for{' '}
                    <strong>{deleteTargetPo.supplier}</strong>?
                  </p>
                  {deleteTargetPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE' && (
                    <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded text-rose-950 space-y-0.5">
                      <div>
                        Requested by:{' '}
                        <strong>
                          {deleteTargetPo.deleteRequestedBy || 'User'} (
                          {(deleteTargetPo.deleteRequestedByRole || 'planning').toUpperCase()})
                        </strong>
                      </div>
                      {deleteTargetPo.deleteRequestReason && (
                        <div>Reason: {deleteTargetPo.deleteRequestReason}</div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Admin approval is required to delete Purchase Order{' '}
                    <strong className="font-mono">{deleteTargetPo.poNumber}</strong> for{' '}
                    <strong>{deleteTargetPo.supplier}</strong>. Submit a deletion request to Admin:
                  </p>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Reason for Deleting PO
                    </label>
                    <input
                      type="text"
                      value={deleteReason}
                      onChange={(e) => setDeleteReason(e.target.value)}
                      placeholder="e.g., Duplicate PO or supplier order cancelled"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-red-500"
                    />
                  </div>
                </>
              )}
              {deleteTargetPo.items.some((it) => it.receivedQty > 0) && (
                <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded text-amber-900">
                  Note: Some items on this PO already have 101 inward receipts logged. Deleting the
                  PO removes the PO document while keeping existing stock and ledger history intact.
                </div>
              )}
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetPo(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
              >
                Cancel
              </button>
              {isAdmin &&
                deleteTargetPo.deleteRequestStatus === 'PENDING_ADMIN_DELETE' &&
                onRejectDeletePo && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = deleteTargetPo.id;
                      setDeleteTargetPo(null);
                      onRejectDeletePo(id);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                  >
                    Decline Request
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  const id = deleteTargetPo.id;
                  setDeleteTargetPo(null);
                  if (isAdmin) {
                    if (inspectingPoId === id) setInspectingPoId(null);
                    if (lastCreatedPo?.id === id) setLastCreatedPo(null);
                    onDeletePo(id);
                  } else {
                    onRequestDeletePo?.(id, deleteReason);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                {isAdmin ? 'Approve & Delete PO' : 'Send Delete Request to Admin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
