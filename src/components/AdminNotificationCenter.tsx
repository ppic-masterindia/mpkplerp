import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Boxes,
  CheckCheck,
  ClipboardList,
  Clock,
  Eye,
  FileWarning,
  IndianRupee,
  KeyRound,
  PackageX,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { AdminNotification, PurchaseOrder, RawMaterial, Role } from '../types/inventory';
import { hasRole } from '../utils/accessControl';
import { CatalogMismatchIssue } from '../utils/materialMismatches';
import { evaluateMaterialMsl, isNotificationReadForUser } from '../utils/msl';
import { formatCurrencyINR, formatNumber, formatTimestamp } from '../utils/storage';

type NotificationFilter =
  | 'ALL'
  | 'STOCK_BELOW_MSL'
  | 'PO_PRICE_MISMATCH'
  | 'PO_QTY_MISMATCH'
  | 'WITHOUT_PO_INWARD'
  | 'PO_APPROVALS'
  | 'SECURITY_CATALOG';

interface AdminNotificationCenterProps {
  activeRoles: Role[];
  activeUserId: string;
  materials: RawMaterial[];
  notifications: AdminNotification[];
  purchaseOrders: PurchaseOrder[];
  catalogMismatches: CatalogMismatchIssue[];
  onMarkRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
  onDismissNotification?: (notificationId: string) => void;
  onViewAndApprovePo: (po: PurchaseOrder) => void;
  onApproveDeletePo?: (poId: string) => void;
  onRejectDeletePo?: (poId: string) => void;
  onRaisePoForMaterial?: (materialId: string) => void;
  onOpenInventory?: () => void;
  onOpenPlanning?: () => void;
  onOpenAuditLedger: () => void;
  onOpenMaterialsList: () => void;
  onOpenBom: () => void;
  onOpenUsers?: () => void;
}

export const AdminNotificationCenter: React.FC<AdminNotificationCenterProps> = ({
  activeRoles,
  activeUserId,
  materials,
  notifications,
  purchaseOrders,
  catalogMismatches,
  onMarkRead,
  onMarkAllRead,
  onClearNotifications,
  onDismissNotification,
  onViewAndApprovePo,
  onApproveDeletePo,
  onRejectDeletePo,
  onRaisePoForMaterial,
  onOpenInventory,
  onOpenPlanning,
  onOpenAuditLedger,
  onOpenMaterialsList,
  onOpenBom,
  onOpenUsers,
}) => {
  const isAdmin = hasRole(activeRoles, 'admin');
  const isAdminOrDirector = hasRole(activeRoles, 'admin', 'director');
  const [categoryFilter, setCategoryFilter] = useState<NotificationFilter>(
    isAdminOrDirector ? 'ALL' : 'STOCK_BELOW_MSL'
  );
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeletePo, setConfirmDeletePo] = useState<PurchaseOrder | null>(null);

  const poMap = useMemo(
    () => new Map(purchaseOrders.map((po) => [po.id, po])),
    [purchaseOrders]
  );

  const liveBelowMslItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = materials
      .map((mat) => ({ mat, msl: evaluateMaterialMsl(mat) }))
      .filter(({ mat, msl }) => {
        if (!msl.isBelowMsl) return false;
        if (!q) return true;
        return (
          mat.sku.toLowerCase().includes(q) ||
          mat.name.toLowerCase().includes(q) ||
          msl.basisLabel.toLowerCase().includes(q)
        );
      });
    rows.sort((a, b) => {
      const aZero = a.msl.basisStock <= 0 ? 0 : 1;
      const bZero = b.msl.basisStock <= 0 ? 0 : 1;
      if (aZero !== bZero) return aZero - bZero;
      return b.msl.shortageQty - a.msl.shortageQty;
    });
    return rows;
  }, [materials, searchQuery]);

  const allBelowMslStats = useMemo(() => {
    let total = 0;
    let rmCount = 0;
    let fgCount = 0;
    let zeroCount = 0;
    for (let i = 0; i < materials.length; i += 1) {
      const msl = evaluateMaterialMsl(materials[i]);
      if (msl.isBelowMsl) {
        total += 1;
        if (msl.isFg) fgCount += 1;
        else rmCount += 1;
        if (msl.basisStock <= 0) zeroCount += 1;
      }
    }
    return { total, rmCount, fgCount, zeroCount };
  }, [materials]);

  const pendingApprovalPos = useMemo(
    () =>
      isAdminOrDirector
        ? purchaseOrders.filter((po) => po.approvalStatus === 'PENDING_ADMIN')
        : [],
    [isAdminOrDirector, purchaseOrders]
  );

  const pendingDeletePos = useMemo(
    () =>
      isAdmin
        ? purchaseOrders.filter((po) => po.deleteRequestStatus === 'PENDING_ADMIN_DELETE')
        : [],
    [isAdmin, purchaseOrders]
  );

  const counts = useMemo(() => {
    let belowMsl = 0;
    let priceMismatch = 0;
    let qtyMismatch = 0;
    let withoutPo = 0;
    let passwordChanged = 0;
    let unread = 0;

    notifications.forEach((n) => {
      if (!isNotificationReadForUser(n, activeUserId)) unread += 1;
      if (n.type === 'STOCK_BELOW_MSL') belowMsl += 1;
      else if (n.type === 'PO_PRICE_MISMATCH') priceMismatch += 1;
      else if (n.type === 'PO_QTY_MISMATCH') qtyMismatch += 1;
      else if (n.type === 'WITHOUT_PO_INWARD') withoutPo += 1;
      else if (n.type === 'PASSWORD_CHANGED') passwordChanged += 1;
    });

    return {
      belowMsl,
      priceMismatch,
      qtyMismatch,
      withoutPo,
      passwordChanged,
      pendingPos: pendingApprovalPos.length,
      unread,
      totalActiveAttention:
        unread + pendingApprovalPos.length + catalogMismatches.length + allBelowMslStats.total,
    };
  }, [
    notifications,
    activeUserId,
    pendingApprovalPos.length,
    catalogMismatches.length,
    allBelowMslStats.total,
  ]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (showUnreadOnly && isNotificationReadForUser(n, activeUserId)) return false;
      if (categoryFilter === 'STOCK_BELOW_MSL' && n.type !== 'STOCK_BELOW_MSL') return false;
      if (categoryFilter === 'PO_PRICE_MISMATCH' && n.type !== 'PO_PRICE_MISMATCH') return false;
      if (categoryFilter === 'PO_QTY_MISMATCH' && n.type !== 'PO_QTY_MISMATCH') return false;
      if (categoryFilter === 'WITHOUT_PO_INWARD' && n.type !== 'WITHOUT_PO_INWARD') return false;
      if (
        categoryFilter === 'PO_APPROVALS' &&
        n.type !== 'PO_PENDING_APPROVAL' &&
        n.type !== 'PO_DELETE_APPROVAL'
      ) {
        return false;
      }
      if (categoryFilter === 'SECURITY_CATALOG' && n.type !== 'PASSWORD_CHANGED') return false;

      if (!q) return true;
      return (
        (n.title || '').toLowerCase().includes(q) ||
        (n.detail || '').toLowerCase().includes(q) ||
        (n.poNumber || '').toLowerCase().includes(q) ||
        (n.invoiceRef || '').toLowerCase().includes(q) ||
        (n.supplier || '').toLowerCase().includes(q) ||
        (n.sku || '').toLowerCase().includes(q) ||
        (n.materialName || '').toLowerCase().includes(q) ||
        (n.userName || '').toLowerCase().includes(q) ||
        (n.remarks || '').toLowerCase().includes(q)
      );
    });
  }, [notifications, activeUserId, categoryFilter, showUnreadOnly, searchQuery]);

  const getTypeBadge = (ntf: AdminNotification) => {
    switch (ntf.type) {
      case 'STOCK_BELOW_MSL':
        return {
          label: ntf.mslResolved
            ? 'MSL REPLENISHED'
            : (ntf.currentStockQty ?? 1) <= 0
              ? 'OUT OF STOCK · MSL'
              : 'BELOW MSL',
          className: ntf.mslResolved
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : 'bg-rose-100 text-rose-800 border-rose-300',
          stripe: ntf.mslResolved ? 'border-l-emerald-600' : 'border-l-rose-600',
          icon: (
            <TrendingDown
              className={`w-3.5 h-3.5 shrink-0 ${
                ntf.mslResolved ? 'text-emerald-700' : 'text-rose-700'
              }`}
            />
          ),
        };
      case 'PO_PRICE_MISMATCH':
        return {
          label: 'PO PRICE DIFF',
          className: 'bg-red-100 text-red-800 border-red-200',
          stripe: 'border-l-red-600',
          icon: <IndianRupee className="w-3.5 h-3.5 text-red-700 shrink-0" />,
        };
      case 'PO_QTY_MISMATCH':
        return {
          label: 'PO QTY DIFF',
          className: 'bg-amber-100 text-amber-900 border-amber-300',
          stripe: 'border-l-amber-600',
          icon: <Scale className="w-3.5 h-3.5 text-amber-700 shrink-0" />,
        };
      case 'WITHOUT_PO_INWARD':
        return {
          label: 'WITHOUT PO INWARD',
          className: 'bg-orange-100 text-orange-900 border-orange-300',
          stripe: 'border-l-orange-600',
          icon: <PackageX className="w-3.5 h-3.5 text-orange-700 shrink-0" />,
        };
      case 'PO_PENDING_APPROVAL':
        return {
          label: 'PO APPROVAL',
          className: 'bg-indigo-100 text-indigo-900 border-indigo-200',
          stripe: 'border-l-indigo-600',
          icon: <Clock className="w-3.5 h-3.5 text-indigo-700 shrink-0" />,
        };
      case 'PO_DELETE_APPROVAL':
        return {
          label: 'PO DELETE APPROVAL',
          className: 'bg-rose-100 text-rose-900 border-rose-300',
          stripe: 'border-l-rose-600',
          icon: <Trash2 className="w-3.5 h-3.5 text-rose-700 shrink-0" />,
        };
      default:
        return {
          label: 'PASSWORD CHANGED',
          className: 'bg-slate-100 text-slate-800 border-slate-200',
          stripe: 'border-l-slate-500',
          icon: <KeyRound className="w-3.5 h-3.5 text-slate-600 shrink-0" />,
        };
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      {isAdminOrDirector ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Unread Alerts
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-red-700">
                {counts.unread}
              </span>
              <span className="text-[11px] text-slate-500">{notifications.length} logged</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCategoryFilter('STOCK_BELOW_MSL')}
            className={`text-left bg-white border rounded-lg px-4 py-3 shadow-2xs transition-colors ${
              categoryFilter === 'STOCK_BELOW_MSL'
                ? 'border-rose-500 ring-1 ring-rose-200'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Below MSL Stock
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-rose-700">
                {allBelowMslStats.total}
              </span>
              <span className="text-[11px] text-slate-500">
                {allBelowMslStats.rmCount} RM · {allBelowMslStats.fgCount} FG
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('PO_PRICE_MISMATCH')}
            className={`text-left bg-white border rounded-lg px-4 py-3 shadow-2xs transition-colors ${
              categoryFilter === 'PO_PRICE_MISMATCH'
                ? 'border-red-500 ring-1 ring-red-200'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              PO Price vs Invoice
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-red-700">
                {counts.priceMismatch}
              </span>
              <span className="text-[11px] text-slate-500">Rate diffs</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('PO_QTY_MISMATCH')}
            className={`text-left bg-white border rounded-lg px-4 py-3 shadow-2xs transition-colors ${
              categoryFilter === 'PO_QTY_MISMATCH'
                ? 'border-amber-500 ring-1 ring-amber-200'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              PO Qty vs Invoice
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-amber-700">
                {counts.qtyMismatch}
              </span>
              <span className="text-[11px] text-slate-500">Qty diffs</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('WITHOUT_PO_INWARD')}
            className={`text-left bg-white border rounded-lg px-4 py-3 shadow-2xs transition-colors ${
              categoryFilter === 'WITHOUT_PO_INWARD'
                ? 'border-orange-500 ring-1 ring-orange-200'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Without-PO Inwards
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-orange-700">
                {counts.withoutPo}
              </span>
              <span className="text-[11px] text-slate-500">Direct 101</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('PO_APPROVALS')}
            className={`text-left bg-white border rounded-lg px-4 py-3 shadow-2xs transition-colors ${
              categoryFilter === 'PO_APPROVALS'
                ? 'border-indigo-500 ring-1 ring-indigo-200'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pending PO Approvals
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-indigo-700">
                {counts.pendingPos}
              </span>
              <span className="text-[11px] text-slate-500">View &amp; Approve</span>
            </div>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Unread MSL Alerts
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-rose-700">
                {counts.unread}
              </span>
              <span className="text-[11px] text-slate-500">{notifications.length} logged</span>
            </div>
          </div>

          <div className="bg-white border border-rose-200 rounded-lg px-4 py-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Below MSL
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-rose-700">
                {allBelowMslStats.total}
              </span>
              <span className="text-[11px] text-rose-600 font-medium">
                {allBelowMslStats.zeroCount} out of stock
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              RM Below MSL (MPKS)
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-amber-700">
                {allBelowMslStats.rmCount}
              </span>
              <span className="text-[11px] text-slate-500">Store stock</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              FG Below MSL (MPKW)
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-display font-bold font-mono tabular-nums text-indigo-700">
                {allBelowMslStats.fgCount}
              </span>
              <span className="text-[11px] text-slate-500">Warehouse stock</span>
            </div>
          </div>
        </div>
      )}

      {/* Live Materials Below Minimum Stock Level (MSL) */}
      {liveBelowMslItems.length > 0 &&
        (categoryFilter === 'ALL' || categoryFilter === 'STOCK_BELOW_MSL') && (
          <div className="bg-white border border-rose-300 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-rose-700 shrink-0" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-rose-950">
                  Live Stock Below Minimum Stock Level (MSL) · {liveBelowMslItems.length} SKU
                  {liveBelowMslItems.length > 1 ? 's' : ''}
                </h2>
              </div>
              <span className="text-[11px] text-rose-900">
                Notified to Admin, Director &amp; Planner · RM vs Store (MPKS) · FG vs Warehouse (MPKW)
              </span>
            </div>
            <div className="divide-y divide-rose-100 max-h-80 overflow-y-auto">
              {liveBelowMslItems.map(({ mat, msl }) => (
                <div
                  key={mat.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-rose-50/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold border rounded ${
                          msl.basisStock <= 0
                            ? 'bg-red-100 text-red-900 border-red-300'
                            : 'bg-rose-100 text-rose-800 border-rose-200'
                        }`}
                      >
                        {msl.basisStock <= 0 ? 'OUT OF STOCK' : 'BELOW MSL'}
                      </span>
                      <span className="font-mono font-bold text-slate-900">{mat.sku}</span>
                      <span className="font-medium text-slate-800 truncate">{mat.name}</span>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-700 rounded">
                        {msl.basisLabel}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                      <span className="px-2 py-0.5 bg-rose-50 border border-rose-200 rounded text-rose-900 font-semibold">
                        Current: {formatNumber(msl.basisStock)} {mat.unit}
                      </span>
                      <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                        MSL: {formatNumber(msl.msl || 0)} {mat.unit}
                      </span>
                      <span className="px-2 py-0.5 bg-red-600 text-white rounded font-semibold">
                        Short: -{formatNumber(msl.shortageQty)} {mat.unit}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!msl.isFg && onRaisePoForMaterial && (
                      <button
                        type="button"
                        onClick={() => onRaisePoForMaterial(mat.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-md whitespace-nowrap"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Raise PO</span>
                      </button>
                    )}
                    {msl.isFg && onOpenPlanning && (
                      <button
                        type="button"
                        onClick={onOpenPlanning}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Plan FG</span>
                      </button>
                    )}
                    {onOpenInventory && (
                      <button
                        type="button"
                        onClick={onOpenInventory}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                      >
                        <Boxes className="w-3.5 h-3.5" />
                        <span>Stock</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      {/* Live Pending PO Approvals Queue */}
      {pendingApprovalPos.length > 0 &&
        (categoryFilter === 'ALL' || categoryFilter === 'PO_APPROVALS') && (
          <div className="bg-white border border-amber-300 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-950">
                  Purchase Orders Awaiting Admin / Director Verification ({pendingApprovalPos.length})
                </h2>
              </div>
              <span className="text-[11px] text-amber-900">
                PDF is generated only after Admin or Director opens &amp; verifies the PO sheet.
              </span>
            </div>
            <div className="divide-y divide-amber-100">
              {pendingApprovalPos.map((po) => {
                const grandTotal =
                  typeof po.roundedTotal === 'number'
                    ? po.roundedTotal
                    : typeof po.grandTotal === 'number'
                      ? po.grandTotal
                      : po.items.reduce((s, it) => s + it.orderedQty * it.unitPrice, 0);
                return (
                  <div
                    key={po.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-amber-50/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">{po.poNumber}</span>
                        {po.pendingApprovalReason === 'UPDATED_PO' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-100 text-amber-900 border border-amber-200 rounded">
                            UPDATED PO
                          </span>
                        )}
                        <span className="font-medium text-slate-800">{po.supplier}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-700">
                          {po.items.length} line{po.items.length > 1 ? 's' : ''}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatCurrencyINR(grandTotal)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {po.pendingApprovalReason === 'UPDATED_PO' ? 'Updated by ' : 'Submitted by '}
                        <strong className="text-slate-700">
                          {po.pendingApprovalReason === 'UPDATED_PO'
                            ? po.updatedBy || po.createdBy
                            : po.createdBy}
                        </strong>{' '}
                        · {formatTimestamp(po.updatedAt || po.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewAndApprovePo(po)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>View &amp; Approve</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* Live Pending PO Deletion Approvals Queue (Strictly Admin Only) */}
      {isAdmin &&
        pendingDeletePos.length > 0 &&
        (categoryFilter === 'ALL' || categoryFilter === 'PO_APPROVALS') && (
          <div className="bg-white border border-rose-300 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-700 shrink-0" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-rose-950">
                  PO Deletion Requests Awaiting Admin Approval ({pendingDeletePos.length})
                </h2>
              </div>
              <span className="text-[11px] text-rose-900">
                Only Admin can approve and permanently delete Purchase Orders.
              </span>
            </div>
            <div className="divide-y divide-rose-100">
              {pendingDeletePos.map((po) => {
                const grandTotal =
                  typeof po.roundedTotal === 'number'
                    ? po.roundedTotal
                    : typeof po.grandTotal === 'number'
                      ? po.grandTotal
                      : po.items.reduce((s, it) => s + it.orderedQty * it.unitPrice, 0);
                return (
                  <div
                    key={po.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-rose-50/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">{po.poNumber}</span>
                        <span className="font-medium text-slate-800">{po.supplier}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatCurrencyINR(grandTotal)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Requested by{' '}
                        <strong className="text-slate-800">
                          {po.deleteRequestedBy || 'User'} (
                          {(po.deleteRequestedByRole || 'planning').toUpperCase()})
                        </strong>
                        {po.deleteRequestedAt ? ` · ${formatTimestamp(po.deleteRequestedAt)}` : ''}
                        {po.deleteRequestReason ? ` · Reason: ${po.deleteRequestReason}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onViewAndApprovePo(po)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View PO</span>
                      </button>
                      {onRejectDeletePo && (
                        <button
                          type="button"
                          onClick={() => onRejectDeletePo(po.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                        >
                          Decline
                        </button>
                      )}
                      {onApproveDeletePo && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePo(po)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Approve &amp; Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* Main Discrepancy & Alerts Feed */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isAdminOrDirector ? (
              <div className="inline-flex flex-wrap border border-slate-200 rounded-md overflow-hidden text-xs">
                {(
                  [
                    { id: 'ALL', label: `All (${notifications.length})` },
                    { id: 'STOCK_BELOW_MSL', label: `Below MSL (${counts.belowMsl})` },
                    { id: 'PO_PRICE_MISMATCH', label: `PO Price Diff (${counts.priceMismatch})` },
                    { id: 'PO_QTY_MISMATCH', label: `PO Qty Diff (${counts.qtyMismatch})` },
                    { id: 'WITHOUT_PO_INWARD', label: `Without PO (${counts.withoutPo})` },
                    { id: 'PO_APPROVALS', label: `PO Approvals` },
                    {
                      id: 'SECURITY_CATALOG',
                      label: `Security & Catalog (${counts.passwordChanged + catalogMismatches.length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                      categoryFilter === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                <TrendingDown className="w-4 h-4 text-rose-700" />
                <span>Below-MSL Alert Log ({counts.belowMsl})</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowUnreadOnly((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showUnreadOnly
                  ? 'bg-red-50 text-red-800 border-red-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {showUnreadOnly ? 'Unread Only: ON' : 'Unread Only'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAdminOrDirector
                    ? 'Search PO, Invoice, SKU, Supplier...'
                    : 'Search SKU, material name, location...'
                }
                className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-60 focus:outline-none focus:border-[#0070F2]"
              />
            </div>

            {counts.unread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>
            )}

            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearNotifications}
                title="Clears notifications for your account only — other operators keep theirs"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {/* Catalog & BOM Mismatches inline band when viewing All or Security & Catalog */}
        {isAdminOrDirector && catalogMismatches.length > 0 &&
          (categoryFilter === 'ALL' || categoryFilter === 'SECURITY_CATALOG') && (
            <div className="px-4 py-3 bg-amber-50/60 border-b border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {catalogMismatches.length} Active RM / FG Catalog &amp; BOM Mismatch
                    {catalogMismatches.length > 1 ? 'es' : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={onOpenMaterialsList}
                    className="font-medium text-red-700 hover:underline"
                  >
                    Open Materials List
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={onOpenBom}
                    className="font-medium text-red-700 hover:underline"
                  >
                    Open Master BOM
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {catalogMismatches.slice(0, 6).map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-amber-200 rounded-md px-3 py-2 text-xs"
                  >
                    <div className="font-semibold text-slate-900">{m.title}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{m.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Notifications List */}
        {filteredNotifications.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-700">
              No alerts or notifications match this filter.
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {isAdminOrDirector
                ? 'Any stock dropping below MSL, PO price/qty mismatch, without-PO inward, or pending PO approval will immediately appear here.'
                : 'Whenever any RM or FG stock drops below its Minimum Stock Level (MSL), it will immediately alert you here.'}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredNotifications.map((ntf) => {
              const badge = getTypeBadge(ntf);
              const isRead = isNotificationReadForUser(ntf, activeUserId);
              const linkedPo = ntf.poId ? poMap.get(ntf.poId) : undefined;
              const isLinkedPoPending = linkedPo?.approvalStatus === 'PENDING_ADMIN';

              return (
                <div
                  key={ntf.id}
                  className={`px-4 py-3.5 border-l-4 ${badge.stripe} ${
                    !isRead ? 'bg-red-50/25' : 'bg-white'
                  } hover:bg-slate-50/70 transition-colors`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {badge.icon}
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold border rounded ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {!isRead && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#0070F2] text-white rounded">
                            NEW
                          </span>
                        )}
                        <span className="text-xs font-semibold text-slate-900">
                          {ntf.title ||
                            (ntf.type === 'PASSWORD_CHANGED'
                              ? `${ntf.userName} (${ntf.username}) changed password`
                              : 'Discrepancy Alert')}
                        </span>
                      </div>

                      {ntf.detail && (
                        <div className="text-xs text-slate-700 leading-relaxed">{ntf.detail}</div>
                      )}

                      {/* Structured MSL Metrics */}
                      {ntf.type === 'STOCK_BELOW_MSL' && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono tabular-nums">
                          {typeof ntf.currentStockQty === 'number' && (
                            <span
                              className={`px-2 py-0.5 border rounded font-semibold ${
                                ntf.mslResolved
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-900'
                              }`}
                            >
                              Stock: {formatNumber(ntf.currentStockQty)} {ntf.unit || ''}
                            </span>
                          )}
                          {typeof ntf.mslQty === 'number' && (
                            <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              MSL: {formatNumber(ntf.mslQty)} {ntf.unit || ''}
                            </span>
                          )}
                          {typeof ntf.shortageQty === 'number' && ntf.shortageQty > 0 && !ntf.mslResolved && (
                            <span className="px-2 py-0.5 bg-rose-700 text-white rounded font-semibold">
                              Shortage: -{formatNumber(ntf.shortageQty)} {ntf.unit || ''}
                            </span>
                          )}
                          {ntf.basisLocation && (
                            <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              {ntf.basisLocation === 'MPKW' ? 'MPKW · Warehouse' : 'MPKS · Store'}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Structured Variance Metrics */}
                      {ntf.type === 'PO_PRICE_MISMATCH' && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono">
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                            PO Rate: {formatCurrencyINR(ntf.poUnitPrice || 0)}
                          </span>
                          <span className="px-2 py-0.5 bg-red-50 border border-red-200 rounded text-red-800 font-semibold">
                            Invoice Rate: {formatCurrencyINR(ntf.invoiceUnitPrice || 0)}
                          </span>
                          {typeof ntf.priceDiff === 'number' && (
                            <span
                              className={`px-2 py-0.5 border rounded font-semibold ${
                                ntf.priceDiff > 0
                                  ? 'bg-red-100 border-red-300 text-red-900'
                                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              }`}
                            >
                              Diff: {ntf.priceDiff > 0 ? '+' : ''}
                              {formatCurrencyINR(ntf.priceDiff)}
                            </span>
                          )}
                          {typeof ntf.valueImpact === 'number' && (
                            <span className="px-2 py-0.5 bg-slate-900 text-white rounded font-semibold">
                              Impact ({formatNumber(ntf.inwardQty || 0)} {ntf.unit || ''}):{' '}
                              {ntf.valueImpact > 0 ? '+' : ''}
                              {formatCurrencyINR(ntf.valueImpact)}
                            </span>
                          )}
                        </div>
                      )}

                      {ntf.type === 'PO_QTY_MISMATCH' && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono">
                          {typeof ntf.poOrderedQty === 'number' && (
                            <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              PO Ordered: {formatNumber(ntf.poOrderedQty)} {ntf.unit || ''}
                            </span>
                          )}
                          {typeof ntf.poPendingQty === 'number' && (
                            <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              PO Pending: {formatNumber(ntf.poPendingQty)} {ntf.unit || ''}
                            </span>
                          )}
                          <span className="px-2 py-0.5 bg-amber-50 border border-amber-300 rounded text-amber-900 font-semibold">
                            Invoice Qty: {formatNumber(ntf.inwardQty || 0)} {ntf.unit || ''}
                          </span>
                          {typeof ntf.qtyDiff === 'number' && (
                            <span
                              className={`px-2 py-0.5 border rounded font-semibold ${
                                ntf.qtyDiff > 0
                                  ? 'bg-red-100 border-red-300 text-red-900'
                                  : 'bg-amber-100 border-amber-300 text-amber-950'
                              }`}
                            >
                              {ntf.qtyDiff > 0 ? 'EXCESS' : 'SHORT'}:{' '}
                              {ntf.qtyDiff > 0 ? '+' : ''}
                              {formatNumber(ntf.qtyDiff)} {ntf.unit || ''}
                            </span>
                          )}
                        </div>
                      )}

                      {ntf.type === 'WITHOUT_PO_INWARD' && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono">
                          <span className="px-2 py-0.5 bg-orange-50 border border-orange-200 rounded text-orange-900 font-semibold">
                            Qty: {formatNumber(ntf.inwardQty || 0)} {ntf.unit || ''}
                          </span>
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-800">
                            Invoice Rate: {formatCurrencyINR(ntf.invoiceUnitPrice || 0)}
                          </span>
                          {typeof ntf.valueImpact === 'number' && (
                            <span className="px-2 py-0.5 bg-slate-900 text-white rounded font-semibold">
                              Total Value: {formatCurrencyINR(ntf.valueImpact)}
                            </span>
                          )}
                          {ntf.remarks && (
                            <span className="font-sans px-2 py-0.5 bg-amber-50 border border-amber-200 rounded text-amber-950">
                              Remarks: {ntf.remarks}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Meta Row */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                        {ntf.poNumber && (
                          <span className="font-mono text-slate-700 font-medium">
                            PO: {ntf.poNumber}
                          </span>
                        )}
                        {ntf.invoiceRef && (
                          <span className="font-mono text-slate-700">
                            Invoice/Challan: {ntf.invoiceRef}
                          </span>
                        )}
                        {ntf.supplier && <span>Supplier: {ntf.supplier}</span>}
                        {ntf.sku && (
                          <span className="font-mono text-slate-700">
                            {ntf.sku}
                            {ntf.materialName ? ` · ${ntf.materialName}` : ''}
                          </span>
                        )}
                        <span>
                          By: <strong className="text-slate-700">{ntf.userName}</strong> (
                          {ntf.userRole.toUpperCase()})
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatTimestamp(ntf.timestamp)}
                        </span>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {ntf.type === 'STOCK_BELOW_MSL' &&
                        ntf.basisLocation === 'MPKS' &&
                        ntf.materialId &&
                        onRaisePoForMaterial && (
                          <button
                            type="button"
                            onClick={() => onRaisePoForMaterial(ntf.materialId!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded whitespace-nowrap"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            <span>Raise PO</span>
                          </button>
                        )}
                      {ntf.type === 'STOCK_BELOW_MSL' &&
                        ntf.basisLocation === 'MPKW' &&
                        onOpenPlanning && (
                          <button
                            type="button"
                            onClick={onOpenPlanning}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded whitespace-nowrap"
                          >
                            <ClipboardList className="w-3.5 h-3.5" />
                            <span>Plan FG</span>
                          </button>
                        )}
                      {ntf.type === 'STOCK_BELOW_MSL' && onOpenInventory && (
                        <button
                          type="button"
                          onClick={onOpenInventory}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded whitespace-nowrap"
                        >
                          <Boxes className="w-3.5 h-3.5" />
                          <span>Stock</span>
                        </button>
                      )}
                      {isAdminOrDirector && linkedPo && isLinkedPoPending && (
                        <button
                          type="button"
                          onClick={() => onViewAndApprovePo(linkedPo)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>View &amp; Approve</span>
                        </button>
                      )}
                      {isAdminOrDirector && linkedPo && !isLinkedPoPending && (
                        <button
                          type="button"
                          onClick={() => onViewAndApprovePo(linkedPo)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View PO</span>
                        </button>
                      )}
                      {(ntf.type === 'PO_PRICE_MISMATCH' ||
                        ntf.type === 'PO_QTY_MISMATCH' ||
                        ntf.type === 'WITHOUT_PO_INWARD') && (
                        <button
                          type="button"
                          onClick={onOpenAuditLedger}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded whitespace-nowrap"
                        >
                          <FileWarning className="w-3.5 h-3.5" />
                          <span>MB51 Ledger</span>
                        </button>
                      )}
                      {ntf.type === 'PASSWORD_CHANGED' && onOpenUsers && (
                        <button
                          type="button"
                          onClick={onOpenUsers}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded whitespace-nowrap"
                        >
                          <span>User Access</span>
                        </button>
                      )}
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(ntf.id)}
                          className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded whitespace-nowrap"
                        >
                          Mark Read
                        </button>
                      )}
                      {onDismissNotification && (
                        <button
                          type="button"
                          onClick={() => onDismissNotification(ntf.id)}
                          title="Clear this notification for your account only"
                          className="px-2 py-1 text-xs font-medium text-slate-500 bg-white border border-slate-200 hover:text-slate-800 hover:bg-slate-50 rounded whitespace-nowrap"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Approve & Delete Confirmation Modal */}
      {isAdmin && confirmDeletePo && onApproveDeletePo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-700">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Admin Approval · Delete PO {confirmDeletePo.poNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeletePo(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs text-slate-700">
              <p>
                Approve permanent deletion of{' '}
                <strong className="font-mono">{confirmDeletePo.poNumber}</strong> (
                <strong>{confirmDeletePo.supplier}</strong>)?
              </p>
              {confirmDeletePo.deleteRequestReason && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded text-rose-950">
                  Reason: {confirmDeletePo.deleteRequestReason}
                </div>
              )}
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePo(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
              >
                Cancel
              </button>
              {onRejectDeletePo && (
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmDeletePo.id;
                    setConfirmDeletePo(null);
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
                  const id = confirmDeletePo.id;
                  setConfirmDeletePo(null);
                  onApproveDeletePo(id);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                Approve &amp; Delete PO
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
