import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  Layers,
  List,
  Lock,
  LogOut,
  Menu,
  PackageCheck,
  PackagePlus,
  RefreshCw,
  Rows3,
  Rows4,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  UserCircle2,
  UserCog,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import type {
  ImportedBomRowInput,
  SaveBomItemPayload,
  UpdateBomDescriptionPayload,
} from './components/BillOfMaterialPanel';
import { ConfirmModal } from './components/ConfirmModal';
import type { PostFgConfirmationPayload } from './components/FgProductionEntryPanel';
import type { SaveSfgBomRowPayload } from './components/SfgBillOfMaterialPanel';
import type { PostSfgConfirmationPayload } from './components/SfgProductionEntryView';
import {
  getSfgBomRowsForFg,
  resolveSharedSfgDescriptions,
  syncMasterBomChangeToSfgBom,
  syncSfgBomChangesToMasterBom,
  validateUniqueSfgCodes,
} from './utils/sfgBom';
import { ToastViewport, emitToast } from './components/ToastViewport';
import { LoginModal } from './components/LoginModal';
import { InitialAdminSetup } from './components/InitialAdminSetup';
import type {
  CreateMpkwReservationPayload,
  UpdateMpkwReservationPayload,
} from './components/MpkwReserveModal';
import type {
  CreatePlannedOrderPayload,
  ReleaseToProductionPayload,
  UpdatePlannedOrderPayload,
} from './components/PlannedOrderPanel';
import type { ShortCloseProductionOrderPayload } from './components/ShortCloseProdOrderModal';
import type {
  CreatePoPayload,
  SaveSupplierProfilePayload,
} from './components/PlanningOrdersPanel';
import type { DirectProductionOrderPayload } from './components/PlanningShortagePanel';
import type { ParsedPriceUpdate, ParsedStockUpdate } from './components/PriceUploadPanel';
import type { QualityApprovalPayload } from './components/QualityApprovalModal';
import type {
  CreateRmReservationPayload,
  UpdateRmReservationPayload,
} from './components/RmReserveModal';
import type {
  CreateSalesOrderPayload,
  SaveCustomerProfilePayload,
} from './components/SalesOrderPanel';
import type {
  FgMovementPayload,
  InwardOutwardBatchPayload,
  StoreMovementMode,
  WarehouseInwardPayload,
  WarehouseMovementPayload,
  WarehouseReworkPayload,
} from './components/StoreMovementWorkflow';

// Code-split heavy ERP workspaces for instant startup and smooth SAP-grade navigation
const DirectorDashboard = lazy(() =>
  import('./components/DirectorDashboard').then((m) => ({ default: m.DirectorDashboard }))
);
const InventoryTable = lazy(() =>
  import('./components/InventoryTable').then((m) => ({ default: m.InventoryTable }))
);
const SalesOrderPanel = lazy(() =>
  import('./components/SalesOrderPanel').then((m) => ({ default: m.SalesOrderPanel }))
);
const PlannedOrderPanel = lazy(() =>
  import('./components/PlannedOrderPanel').then((m) => ({ default: m.PlannedOrderPanel }))
);
const PlanningShortagePanel = lazy(() =>
  import('./components/PlanningShortagePanel').then((m) => ({
    default: m.PlanningShortagePanel,
  }))
);
const FgProductionEntryPanel = lazy(() =>
  import('./components/FgProductionEntryPanel').then((m) => ({
    default: m.FgProductionEntryPanel,
  }))
);
const OrderMonitorPanel = lazy(() =>
  import('./components/OrderMonitorPanel').then((m) => ({ default: m.OrderMonitorPanel }))
);
const BillOfMaterialPanel = lazy(() =>
  import('./components/BillOfMaterialPanel').then((m) => ({ default: m.BillOfMaterialPanel }))
);
const SfgBillOfMaterialPanel = lazy(() =>
  import('./components/SfgBillOfMaterialPanel').then((m) => ({
    default: m.SfgBillOfMaterialPanel,
  }))
);
const PlanningOrdersPanel = lazy(() =>
  import('./components/PlanningOrdersPanel').then((m) => ({ default: m.PlanningOrdersPanel }))
);
const PoDeliveryTrackerPanel = lazy(() =>
  import('./components/PoDeliveryTrackerPanel').then((m) => ({
    default: m.PoDeliveryTrackerPanel,
  }))
);
const MaterialsList = lazy(() =>
  import('./components/MaterialsList').then((m) => ({ default: m.MaterialsList }))
);
const StoreMovementWorkflow = lazy(() =>
  import('./components/StoreMovementWorkflow').then((m) => ({
    default: m.StoreMovementWorkflow,
  }))
);
const AuditLedger = lazy(() =>
  import('./components/AuditLedger').then((m) => ({ default: m.AuditLedger }))
);
const ValuationReport = lazy(() =>
  import('./components/ValuationReport').then((m) => ({ default: m.ValuationReport }))
);
const AdminNotificationCenter = lazy(() =>
  import('./components/AdminNotificationCenter').then((m) => ({
    default: m.AdminNotificationCenter,
  }))
);
const UserManagement = lazy(() =>
  import('./components/UserManagement').then((m) => ({ default: m.UserManagement }))
);
const SettingsPanel = lazy(() =>
  import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel }))
);
const ChangePasswordModal = lazy(() =>
  import('./components/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const MaterialModal = lazy(() =>
  import('./components/MaterialModal').then((m) => ({ default: m.MaterialModal }))
);
const MpkwReserveModal = lazy(() =>
  import('./components/MpkwReserveModal').then((m) => ({ default: m.MpkwReserveModal }))
);
const QualityApprovalModal = lazy(() =>
  import('./components/QualityApprovalModal').then((m) => ({ default: m.QualityApprovalModal }))
);
const RejectModal = lazy(() =>
  import('./components/RejectModal').then((m) => ({ default: m.RejectModal }))
);
const ReturnSupplierModal = lazy(() =>
  import('./components/ReturnSupplierModal').then((m) => ({ default: m.ReturnSupplierModal }))
);
const RmReserveModal = lazy(() =>
  import('./components/RmReserveModal').then((m) => ({ default: m.RmReserveModal }))
);

const ModuleSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading module">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((k) => (
        <div
          key={k}
          className="bg-white border border-[#DCE3EC] rounded-xl p-4 h-24 flex flex-col justify-between"
        >
          <div className="h-3 w-28 bg-slate-200/80 rounded" />
          <div className="h-7 w-36 bg-slate-200 rounded" />
        </div>
      ))}
    </div>
    <div className="bg-white border border-[#DCE3EC] rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="h-4 w-52 bg-slate-200 rounded" />
        <div className="h-8 w-40 bg-slate-100 rounded-md" />
      </div>
      <div className="space-y-2.5 pt-2">
        {[0, 1, 2, 3, 4, 5].map((r) => (
          <div key={r} className="h-9 w-full bg-slate-100/90 rounded-md" />
        ))}
      </div>
    </div>
  </div>
);
import { APPROVED_CUSTOMERS, ROLE_META } from './data/seedData';
import {
  AdminNotification,
  AdminNotificationType,
  AppTab,
  BomItem,
  CustomerProfile,
  FactoryLocationCode,
  FgConfirmation,
  MaterialCategory,
  PersistedStoreState,
  PlannedOrder,
  ProductionOrder,
  ProductionRmReservation,
  PurchaseOrder,
  RawMaterial,
  Role,
  SalesOrder,
  SapMovementCode,
  SfgBomItem,
  SfgConfirmation,
  SubLocationCode,
  SupplierProfile,
  ToastMessage,
  Transaction,
  UnitType,
  UserAccount,
  WarehouseReservation,
} from './types/inventory';
import { getUserRoles, hasRole, hasRoleOrAdmin, pickPrimaryRole } from './utils/accessControl';
import { computeOrderTaxes } from './utils/gstUtils';
import { isFinishedGood } from './utils/locations';
import { buildLatestFgSalesPriceMap, resolveMaterialUnitPrice } from './utils/valuation';
import {
  detectCatalogAndBomMismatches,
  normalizeItemCode,
} from './utils/materialMismatches';
import {
  canRoleSeeNotification,
  evaluateMaterialMsl,
  isNotificationDismissedForUser,
  isNotificationReadForUser,
} from './utils/msl';
import {
  buildOrderMetricsIndex,
  computePlannedOrderMetrics,
  computeProductionOrderMetrics,
} from './utils/orderMetrics';
import { generateCompactOrderNumber } from './utils/orderNumbers';
import {
  getRmReservationsAtLocation,
  reduceRmReserveForFgEntry,
  reserveRmForProductionOrder,
  shiftRmReserveOn261Issue,
  sumRmReservations,
  syncRmReserveForProdOrderChange,
} from './utils/rmReservation';
import {
  DEFAULT_PO_RETENTION_MONTHS,
  DEFAULT_TXN_RETENTION_MONTHS,
  clearCompanyDataAsync,
  createUniqueId,
  formatCurrencyINR,
  formatNumber,
  formatTimestamp,
  createInitialAdmin,
  getServerSetupRequired,
  initStoreStateAsync,
  loginToServer,
  logoutFromServer,
  changePasswordOnServer,
  checkCloudSession,
  pruneExpiredPurchaseOrders,
  pruneExpiredTransactions,
  replaceStoreStateAsync,
  refreshStoreStateAsync,
  resetStoreStateAsync,
  syncStoreStateAsync,
} from './utils/storage';

const TAB_TITLES: Record<AppTab, string> = {
  director_dashboard: 'Company Executive Dashboard',
  inventory: 'Master Inventory',
  planning: 'Planning · FG Kit & Shortage Readiness',
  sales_orders: 'Sales Orders',
  planned_orders: 'Planned Orders & MRP Release',
  fg_entry: 'FG Production Entry',
  order_monitor: 'Order & FG Production Monitor',
  bom: 'Bill of Material',
  sfg_bom: 'SFG Bill of Material',
  materials_list: 'Materials List',
  planning_po: 'Purchase Orders',
  po_tracker: 'PO Delivery Tracker',
  store_movement: 'ERP Location Movements',
  ledger: 'Transaction Audit Ledger',
  valuation: 'Valuation & Variance Report',
  users: 'User & Login Access',
  notifications: 'Notification Center',
  settings: 'System Settings & Backups',
};

const TAB_TCODES: Record<AppTab, string> = {
  director_dashboard: 'EXEC',
  inventory: 'MMBE',
  planning: 'CO09',
  sales_orders: 'VA01',
  planned_orders: 'MD04',
  fg_entry: 'CO11N',
  order_monitor: 'COOIS',
  bom: 'CS03',
  sfg_bom: 'CS12',
  materials_list: 'MM60',
  planning_po: 'ME21N',
  po_tracker: 'ME2N',
  store_movement: 'MIGO',
  ledger: 'MB51',
  valuation: 'MB52',
  users: 'SU01',
  notifications: 'ALRT',
  settings: 'CONF',
};


const EMPTY_STORE: PersistedStoreState = {
  materials: [],
  transactions: [],
  users: [],
  notifications: [],
  purchaseOrders: [],
  salesOrders: [],
  plannedOrders: [],
  productionOrders: [],
  fgConfirmations: [],
  sfgConfirmations: [],
  customerProfiles: [],
  supplierProfiles: [],
  bomItems: [],
  sfgBomItems: [],
  activeRole: null,
  activeUserId: null,
  poRetentionMonths: DEFAULT_PO_RETENTION_MONTHS,
  poAutoDeleteEnabled: true,
  txnRetentionMonths: DEFAULT_TXN_RETENTION_MONTHS,
  txnAutoDeleteEnabled: true,
};

export default function App() {
  const [store, setStore] = useState<PersistedStoreState>(EMPTY_STORE);
  const [isHydrated, setIsHydrated] = useState(false);
  const [requiresInitialAdminSetup, setRequiresInitialAdminSetup] = useState(false);
  const prevStoreRef = useRef<PersistedStoreState | null>(null);
  const latestStoreRef = useRef<PersistedStoreState>(store);
  const pendingSyncTimerRef = useRef<number | null>(null);
  const skipNextSyncRef = useRef(false);
  const saveConflictRef = useRef(false);
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const cloudConnectionWarningRef = useRef(false);
  const prevMslSnapshotRef = useRef<Map<
    string,
    { basisStock: number; msl: number | undefined; isBelowMsl: boolean }
  > | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('inventory');
  const [preselectedMatId, setPreselectedMatId] = useState<string | undefined>(undefined);
  const [planOrderJumpFilter, setPlanOrderJumpFilter] = useState<string>('');
  const [salesOrderJumpTarget, setSalesOrderJumpTarget] = useState<{
    soNumber: string;
    nonce: number;
  } | null>(null);
  const [fgEntryJumpProdNumber, setFgEntryJumpProdNumber] = useState<string | undefined>(undefined);
  const [monitorJumpFilter, setMonitorJumpFilter] = useState<string>('');
  const [isRoleSwitcherOpen, setIsRoleSwitcherOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<RawMaterial | null>(null);
  const [deletingMaterial, setDeletingMaterial] = useState<RawMaterial | null>(null);
  const [rejectingMaterial, setRejectingMaterial] = useState<RawMaterial | null>(null);
  const [returningMaterial, setReturningMaterial] = useState<RawMaterial | null>(null);
  const [reservingMaterialId, setReservingMaterialId] = useState<string | null>(null);
  const [rmReserveModalTarget, setRmReserveModalTarget] = useState<{
    materialId: string;
    location: 'MPKS' | 'MPKP';
  } | null>(null);
  const [approvingQualityTarget, setApprovingQualityTarget] = useState<{
    material: RawMaterial;
    location: FactoryLocationCode;
  } | null>(null);
  const [initialQualityLocation, setInitialQualityLocation] = useState<'MPKS' | 'MPKP'>('MPKS');
  const [deletingUser, setDeletingUser] = useState<UserAccount | null>(null);
  const [storeMovementMode, setStoreMovementMode] = useState<StoreMovementMode>('inward');
  const [prefilledPo, setPrefilledPo] = useState<PurchaseOrder | null>(null);
  const [editingPoIdForNav, setEditingPoIdForNav] = useState<string | null>(null);
  const [inspectingPoIdForNav, setInspectingPoIdForNav] = useState<string | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isClearDataConfirmOpen, setIsClearDataConfirmOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [commandPaletteSeedQuery, setCommandPaletteSeedQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [tcodeInput, setTcodeInput] = useState('');
  const [tableDensity, setTableDensity] = useState<'comfortable' | 'compact'>(() => {
    try {
      return window.localStorage.getItem('mpee_erp_table_density') === 'compact'
        ? 'compact'
        : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });

  const toggleTableDensity = () => {
    setTableDensity((prev) => {
      const next = prev === 'compact' ? 'comfortable' : 'compact';
      try {
        window.localStorage.setItem('mpee_erp_table_density', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const fgSalesPriceMap = useMemo(
    () => buildLatestFgSalesPriceMap(store.salesOrders),
    [store.salesOrders]
  );

  // Memoized sidebar & header badge counts so UI interactions (typing, modals, tab switches) stay instant

  const poCounts = useMemo(() => {
    let pendingApproval = 0;
    let pendingDeleteApproval = 0;
    let openPo = 0;
    let pendingLines = 0;
    for (let i = 0; i < store.purchaseOrders.length; i += 1) {
      const po = store.purchaseOrders[i];
      if (po.approvalStatus === 'PENDING_ADMIN') pendingApproval += 1;
      if (po.deleteRequestStatus === 'PENDING_ADMIN_DELETE') pendingDeleteApproval += 1;
      if (po.status !== 'RECEIVED') {
        openPo += 1;
        for (let j = 0; j < po.items.length; j += 1) {
          const line = po.items[j];
          if (Math.max(0, Number((line.orderedQty - line.receivedQty).toFixed(2))) > 0) {
            pendingLines += 1;
          }
        }
      }
    }
    return { pendingApproval, pendingDeleteApproval, openPo, pendingLines };
  }, [store.purchaseOrders]);

  const pendingQiCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < store.materials.length; i += 1) {
      const m = store.materials[i];
      if ((m.qualityInspectionQty || 0) > 0 || (m.mpkpQualInsQty || 0) > 0) count += 1;
    }
    return count;
  }, [store.materials]);

  const orderBadgeCounts = useMemo(() => {
    const idx = buildOrderMetricsIndex(
      store.salesOrders,
      store.plannedOrders,
      store.productionOrders,
      store.fgConfirmations
    );
    let openSalesOrderCount = 0;
    idx.salesMetricsById.forEach((m) => {
      if (m.pendingFgQty > 0) openSalesOrderCount += 1;
    });
    let pendingPlanOrderCount = 0;
    idx.planMetricsById.forEach((m) => {
      if (m.pendingReleaseQty > 0) pendingPlanOrderCount += 1;
    });
    let pendingProdOrderCount = 0;
    idx.prodMetricsById.forEach((m) => {
      if (m.pendingQty > 0) pendingProdOrderCount += 1;
    });
    return { openSalesOrderCount, pendingPlanOrderCount, pendingProdOrderCount };
  }, [store.salesOrders, store.plannedOrders, store.productionOrders, store.fgConfirmations]);

  const pushToast = (kind: ToastMessage['kind'], title: string, detail?: string) => {
    emitToast(kind, title, detail);
  };

  useEffect(() => {
    let active = true;
    Promise.all([initStoreStateAsync(), getServerSetupRequired()]).then(([loaded, setupRequired]) => {
      if (!active) return;
      prevStoreRef.current = loaded;
      skipNextSyncRef.current = true;
      setStore(loaded);
      setRequiresInitialAdminSetup(setupRequired === true);
      const hydratedUser = loaded.activeUserId
        ? loaded.users.find((u) => u.id === loaded.activeUserId && u.isActive)
        : null;
      const hydratedRoles = hydratedUser
        ? getUserRoles(hydratedUser)
        : loaded.activeRole
          ? [loaded.activeRole]
          : [];
      if (hydratedRoles.includes('director') && !hydratedRoles.includes('admin')) {
        setActiveTab('director_dashboard');
      }
      setIsHydrated(true);
      if (
        loaded.lastPoCleanupAt &&
        typeof loaded.lastPoCleanupCount === 'number' &&
        loaded.lastPoCleanupCount > 0 &&
        Date.now() - new Date(loaded.lastPoCleanupAt).getTime() < 15000
      ) {
        const months = loaded.poRetentionMonths ?? DEFAULT_PO_RETENTION_MONTHS;
        pushToast(
          'info',
          `PO PDF Auto-Cleanup · Deleted ${loaded.lastPoCleanupCount} Expired PO(s)`,
          `Removed PO & PDF history older than ${months} months to conserve cloud storage space.`
        );
      }
      if (
        loaded.lastTxnCleanupAt &&
        typeof loaded.lastTxnCleanupCount === 'number' &&
        loaded.lastTxnCleanupCount > 0 &&
        Date.now() - new Date(loaded.lastTxnCleanupAt).getTime() < 15000
      ) {
        const months = loaded.txnRetentionMonths ?? DEFAULT_TXN_RETENTION_MONTHS;
        pushToast(
          'info',
          `Ledger Auto-Cleanup · Deleted ${loaded.lastTxnCleanupCount} Expired Log(s)`,
          `Removed transaction ledger logs older than ${months} months while preserving all current stock balances.`
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    const intervalId = window.setInterval(() => {
      setStore((prev) => {
        let next = prev;
        let changed = false;
        if (prev.poAutoDeleteEnabled !== false && prev.poRetentionMonths !== 0) {
          const poPruned = pruneExpiredPurchaseOrders(next);
          if (poPruned.changed) {
            next = poPruned.state;
            changed = true;
          }
        }
        if (prev.txnAutoDeleteEnabled !== false && prev.txnRetentionMonths !== 0) {
          const txnPruned = pruneExpiredTransactions(next);
          if (txnPruned.changed) {
            next = txnPruned.state;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 60 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [isHydrated]);

  useEffect(() => {
    latestStoreRef.current = store;
    if (!isHydrated) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      if (pendingSyncTimerRef.current !== null) {
        window.clearTimeout(pendingSyncTimerRef.current);
        pendingSyncTimerRef.current = null;
      }
      prevStoreRef.current = store;
      return;
    }

    if (pendingSyncTimerRef.current !== null) {
      window.clearTimeout(pendingSyncTimerRef.current);
    }
    pendingSyncTimerRef.current = window.setTimeout(() => {
      pendingSyncTimerRef.current = null;
      const prev = prevStoreRef.current || EMPTY_STORE;
      const current = latestStoreRef.current;
      if (prev === current) return;
      prevStoreRef.current = current;
      syncStoreStateAsync(prev, current).then((res) => {
        if (!res.ok) {
          if (res.state) {
            saveConflictRef.current = false;
            prevStoreRef.current = res.state;
            skipNextSyncRef.current = true;
            setStore(res.state);
          } else {
            saveConflictRef.current = true;
          }
          pushToast('error', 'Database Storage Error', res.error);
        } else {
          saveConflictRef.current = false;
        }
      });
    }, 120);
  }, [store, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    const flushPendingSync = () => {
      if (pendingSyncTimerRef.current === null) return;
      window.clearTimeout(pendingSyncTimerRef.current);
      pendingSyncTimerRef.current = null;
      const prev = prevStoreRef.current || EMPTY_STORE;
      const current = latestStoreRef.current;
      if (prev === current) return;
      prevStoreRef.current = current;
      void syncStoreStateAsync(prev, current);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingSync();
    };
    window.addEventListener('pagehide', flushPendingSync);
    window.addEventListener('beforeunload', flushPendingSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushPendingSync);
      window.removeEventListener('beforeunload', flushPendingSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      flushPendingSync();
    };
  }, [isHydrated]);

  const activeAccount = useMemo(() => {
    if (store.activeUserId) {
      const exact = store.users.find((u) => u.id === store.activeUserId && u.isActive);
      if (exact) return exact;
    }
    if (store.activeRole) {
      return store.users.find((u) => u.role === store.activeRole && u.isActive) || null;
    }
    return null;
  }, [store.users, store.activeUserId, store.activeRole]);

  const activeUser = activeAccount
    ? {
        id: activeAccount.id,
        role: activeAccount.role,
        roles: getUserRoles(activeAccount),
        name: activeAccount.name,
        title: activeAccount.position,
        employeeCode: activeAccount.employeeCode,
        department: activeAccount.department,
      }
    : null;

  const isAdminOrDirectorForHooks = Boolean(
    activeUser && hasRole(activeUser.roles, 'admin', 'director')
  );
  const catalogMismatches = useMemo(
    () =>
      isHydrated && isAdminOrDirectorForHooks
        ? detectCatalogAndBomMismatches(store.materials, store.bomItems)
        : [],
    [isHydrated, isAdminOrDirectorForHooks, store.materials, store.bomItems]
  );

  const liveBelowMslItems = useMemo(() => {
    if (!isHydrated) return [];
    const rows: Array<{
      mat: RawMaterial;
      msl: ReturnType<typeof evaluateMaterialMsl>;
    }> = [];
    for (let i = 0; i < store.materials.length; i += 1) {
      const mat = store.materials[i];
      const msl = evaluateMaterialMsl(mat);
      if (msl.isBelowMsl) {
        rows.push({ mat, msl });
      }
    }
    return rows;
  }, [isHydrated, store.materials]);

  // Automatic MSL Breach & Replenishment Notifier for Admin, Director, and Planner
  useEffect(() => {
    if (!isHydrated) {
      prevMslSnapshotRef.current = null;
      return;
    }

    const prevSnapshot = prevMslSnapshotRef.current;
    const nextSnapshot = new Map<
      string,
      { basisStock: number; msl: number | undefined; isBelowMsl: boolean }
    >();
    const newlyBreached: Array<{
      mat: RawMaterial;
      msl: ReturnType<typeof evaluateMaterialMsl>;
    }> = [];
    const newlyResolvedIds = new Set<string>();

    for (let i = 0; i < store.materials.length; i += 1) {
      const mat = store.materials[i];
      const curr = evaluateMaterialMsl(mat);
      nextSnapshot.set(mat.id, {
        basisStock: curr.basisStock,
        msl: curr.msl,
        isBelowMsl: curr.isBelowMsl,
      });

      if (!prevSnapshot) continue;
      const prev = prevSnapshot.get(mat.id);
      if (curr.isBelowMsl) {
        const crossedBelow = !prev || !prev.isBelowMsl;
        const droppedFurther = prev && prev.isBelowMsl && curr.basisStock < prev.basisStock;
        const mslRaised =
          prev &&
          prev.isBelowMsl &&
          curr.msl !== undefined &&
          (prev.msl === undefined || curr.msl > prev.msl);
        if (crossedBelow || droppedFurther || mslRaised) {
          newlyBreached.push({ mat, msl: curr });
        }
      } else if (prev && prev.isBelowMsl) {
        newlyResolvedIds.add(mat.id);
      }
    }

    prevMslSnapshotRef.current = nextSnapshot;
    if (!prevSnapshot) return;

    if (newlyBreached.length === 0 && newlyResolvedIds.size === 0) return;

    const nowIso = new Date().toISOString();
    const actorId = activeAccount?.id || 'system';
    const actorName = activeAccount?.name || 'System';
    const actorCode = activeAccount?.employeeCode || 'SYS';
    const actorUsername = activeAccount?.username || 'system';
    const actorRole: Role = activeAccount?.role || 'admin';
    const actorPosition = activeAccount?.position || 'Inventory Monitor';

    setStore((prev) => {
      const breachedIds = new Set(newlyBreached.map((b) => b.mat.id));
      const updatedExisting = prev.notifications
        .filter(
          (n) =>
            !(
              n.type === 'STOCK_BELOW_MSL' &&
              !n.mslResolved &&
              n.materialId &&
              breachedIds.has(n.materialId)
            )
        )
        .map((n) => {
          if (
            n.type === 'STOCK_BELOW_MSL' &&
            !n.mslResolved &&
            n.materialId &&
            newlyResolvedIds.has(n.materialId)
          ) {
            return { ...n, mslResolved: true, read: true };
          }
          return n;
        });

      const createdAlerts: AdminNotification[] = newlyBreached.map(({ mat, msl }) => {
        const isZero = msl.basisStock <= 0;
        return {
          id: createUniqueId('ntf'),
          type: 'STOCK_BELOW_MSL',
          severity: isZero ? 'critical' : 'warning',
          title: isZero
            ? `Out of Stock (Below MSL) · ${mat.sku}`
            : `Stock Below MSL · ${mat.sku}`,
          detail: `${mat.name} (${msl.basisLabel}) dropped to ${formatNumber(msl.basisStock)} ${mat.unit} — below MSL of ${formatNumber(msl.msl || 0)} ${mat.unit} (short by ${formatNumber(msl.shortageQty)} ${mat.unit}).`,
          targetRoles: ['admin', 'director', 'planning'],
          readByUserIds: [],
          userId: actorId,
          userName: actorName,
          employeeCode: actorCode,
          username: actorUsername,
          userRole: actorRole,
          userPosition: actorPosition,
          materialId: mat.id,
          sku: mat.sku,
          materialName: mat.name,
          unit: mat.unit,
          currentStockQty: msl.basisStock,
          mslQty: msl.msl,
          shortageQty: msl.shortageQty,
          basisLocation: msl.basisLocation,
          mslResolved: false,
          timestamp: nowIso,
          read: false,
        };
      });

      return {
        ...prev,
        notifications: [...createdAlerts, ...updatedExisting],
      };
    });

    if (
      newlyBreached.length > 0 &&
      activeUser &&
      hasRole(activeUser.roles, 'admin', 'director', 'planning')
    ) {
      if (newlyBreached.length === 1) {
        const { mat, msl } = newlyBreached[0];
        pushToast(
          'warning',
          msl.basisStock <= 0
            ? `Out of Stock (Below MSL) · ${mat.sku}`
            : `Stock Below MSL · ${mat.sku}`,
          `${mat.name} (${msl.basisLabel}): ${formatNumber(msl.basisStock)} / MSL ${formatNumber(msl.msl || 0)} ${mat.unit}`
        );
      } else {
        const previewSkus = newlyBreached
          .slice(0, 3)
          .map((b) => b.mat.sku)
          .join(', ');
        pushToast(
          'warning',
          `${newlyBreached.length} Stocks Below MSL`,
          `${previewSkus}${newlyBreached.length > 3 ? ` +${newlyBreached.length - 3} more` : ''} — check Notification Center (ALRT)`
        );
      }
    }
  }, [store.materials, isHydrated]);

  useEffect(() => {
    if (!isNotificationsOpen && !isAccountMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        isNotificationsOpen &&
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target as Node)
      ) {
        setIsNotificationsOpen(false);
      }
      if (
        isAccountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsNotificationsOpen(false);
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNotificationsOpen, isAccountMenuOpen]);

  useEffect(() => {
    const handleCommandShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleCommandShortcut);
    return () => window.removeEventListener('keydown', handleCommandShortcut);
  }, []);

  const canUserApproveQuality = (user: { role: Role; roles?: Role[] }) =>
    hasRoleOrAdmin(getUserRoles(user), 'quality');

  const handleCreateInitialAdmin = async (details: {
    name: string;
    username: string;
    password: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const result = await createInitialAdmin(store, details);
    if (!result.ok || !result.user || !result.state) return result;
    saveConflictRef.current = false;
    prevStoreRef.current = result.state;
    skipNextSyncRef.current = true;
    setStore(result.state);
    setRequiresInitialAdminSetup(false);
    handleLoginUser(result.user);
    return { ok: true };
  };

  const handleCredentialLogin = async ({
    username,
    password,
  }: {
    username: string;
    password: string;
  }): Promise<{ ok: boolean; user?: UserAccount; state?: unknown; error?: string }> => {
    const result = await loginToServer(username, password);
    if (!result.ok || !result.state || !result.user) return result;
    saveConflictRef.current = false;
    prevStoreRef.current = result.state;
    skipNextSyncRef.current = true;
    setStore(result.state);
    return result;
  };

  const handleLoginUser = (user: UserAccount) => {
    const uRoles = getUserRoles(user);
    setStore((prev) => ({
      ...prev,
      activeRole: user.role,
      activeUserId: user.id,
    }));
    setIsRoleSwitcherOpen(false);
    setIsNotificationsOpen(false);
    setIsAccountMenuOpen(false);
    setIsSidebarOpen(false);
    setPrefilledPo(null);

    const canAccessTab = (tab: AppTab): boolean => {
      if (tab === 'director_dashboard') {
        return hasRole(uRoles, 'admin', 'director');
      }
      if (
        tab === 'inventory' ||
        tab === 'order_monitor' ||
        tab === 'ledger' ||
        tab === 'materials_list' ||
        tab === 'bom' ||
        tab === 'sfg_bom'
      ) {
        return true;
      }
      if (tab === 'sales_orders') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning', 'production', 'warehouse', 'viewer');
      }
      if (tab === 'planning') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning');
      }
      if (tab === 'planned_orders') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning', 'production', 'store', 'viewer');
      }
      if (tab === 'fg_entry') {
        return hasRoleOrAdmin(
          uRoles,
          'director',
          'production',
          'planning',
          'quality',
          'warehouse',
          'viewer'
        );
      }
      if (tab === 'planning_po') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning', 'store');
      }
      if (tab === 'po_tracker') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning', 'store', 'viewer');
      }
      if (tab === 'store_movement') {
        return hasRoleOrAdmin(uRoles, 'store', 'quality', 'production', 'warehouse');
      }
      if (tab === 'valuation') {
        return hasRoleOrAdmin(uRoles, 'director', 'planning');
      }
      if (tab === 'notifications') {
        return hasRole(uRoles, 'admin', 'director', 'planning');
      }
      if (tab === 'users' || tab === 'settings') {
        return uRoles.includes('admin');
      }
      return true;
    };

    if (uRoles.includes('director') && !uRoles.includes('admin')) {
      setActiveTab('director_dashboard');
    } else if (!canAccessTab(activeTab)) {
      if (hasRole(uRoles, 'director')) setActiveTab('director_dashboard');
      else if (hasRole(uRoles, 'planning')) setActiveTab('planning_po');
      else if (hasRole(uRoles, 'production')) setActiveTab('fg_entry');
      else setActiveTab('inventory');
    }

    if (activeTab === 'store_movement') {
      if (hasRole(uRoles, 'admin', 'store')) {
        // Keep current mode or default inward
      } else if (hasRole(uRoles, 'quality')) {
        setStoreMovementMode('quality_approval');
      } else if (hasRole(uRoles, 'production')) {
        setStoreMovementMode('fg_transfer');
      } else if (hasRole(uRoles, 'warehouse')) {
        setStoreMovementMode('warehouse_ops');
      }
    }

    const roleSummary = uRoles.map((r) => ROLE_META[r].shortLabel).join(' + ');
    pushToast(
      'info',
      `Signed in as ${user.name}`,
      `${user.position} · ${roleSummary}`
    );

    if (hasRole(uRoles, 'admin', 'director', 'planning')) {
      const unread = store.notifications.filter(
        (n) =>
          canRoleSeeNotification(n, uRoles) &&
          !isNotificationDismissedForUser(n, user.id) &&
          !isNotificationReadForUser(n, user.id)
      );
      if (unread.length > 0) {
        const latest = unread[0];
        const latestSummary =
          latest.title ||
          (latest.type === 'PASSWORD_CHANGED'
            ? `${latest.userName} (${latest.username}) changed password`
            : 'Open Notification Center to review');
        pushToast(
          'warning',
          `${unread.length} Unread Notification${unread.length > 1 ? 's' : ''}`,
          `Latest: ${latestSummary}`
        );
      } else if (liveBelowMslItems.length > 0) {
        const preview = liveBelowMslItems
          .slice(0, 3)
          .map((b) => b.mat.sku)
          .join(', ');
        pushToast(
          'warning',
          `${liveBelowMslItems.length} Stock${liveBelowMslItems.length > 1 ? 's' : ''} Below MSL`,
          `${preview}${liveBelowMslItems.length > 3 ? ` +${liveBelowMslItems.length - 3} more` : ''} — open Notification Center (ALRT)`
        );
      }
    }
  };

  const clearSignedInState = () => {
    void logoutFromServer();
    saveConflictRef.current = false;
    setIsNotificationsOpen(false);
    setIsAccountMenuOpen(false);
    setIsChangePasswordOpen(false);
    skipNextSyncRef.current = true;
    setStore((prev) => ({ ...prev, activeRole: null, activeUserId: null }));
    setActiveTab('inventory');
  };

  const handleSignOut = () => {
    clearSignedInState();
  };

  useEffect(() => {
    if (!isHydrated || !store.activeUserId) {
      cloudConnectionWarningRef.current = false;
      return;
    }

    const checkConnection = async () => {
      const result = await checkCloudSession();
      if (!result.authenticated) {
        handleSignOut();
        return;
      }
      if (!result.ok && !cloudConnectionWarningRef.current) {
        cloudConnectionWarningRef.current = true;
        pushToast('warning', 'Cloud Connection Issue', result.error);
      } else if (result.ok && cloudConnectionWarningRef.current) {
        cloudConnectionWarningRef.current = false;
        pushToast('success', 'Cloud Connection Restored', 'ERP data sync is available again.');
      }
    };

    void checkConnection();
    const intervalId = window.setInterval(() => {
      void checkConnection();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [isHydrated, store.activeUserId]);

  useEffect(() => {
    if (!isHydrated || !store.activeUserId) return;

    let active = true;
    let refreshing = false;
    const refreshLatestState = async () => {
      if (
        !active ||
        refreshing ||
        saveConflictRef.current ||
        pendingSyncTimerRef.current !== null
      ) {
        return;
      }
      const current = latestStoreRef.current;
      if (prevStoreRef.current !== current) return;

      refreshing = true;
      try {
        const result = await refreshStoreStateAsync(current.activeUserId || undefined);
        if (
          active &&
          result.ok &&
          result.state &&
          latestStoreRef.current === current &&
          pendingSyncTimerRef.current === null &&
          !saveConflictRef.current
        ) {
          prevStoreRef.current = result.state;
          skipNextSyncRef.current = true;
          setStore(result.state);
        }
      } finally {
        refreshing = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void refreshLatestState();
    }, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void refreshLatestState();
    };
    window.addEventListener('focus', refreshLatestState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshLatestState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isHydrated, store.activeUserId]);

  useEffect(() => {
    if (!isHydrated || !store.activeUserId) return;

    let timeoutId: number;
    const resetIdleTimeout = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        void logoutFromServer().then(() => {
          setIsNotificationsOpen(false);
          setIsAccountMenuOpen(false);
          setIsChangePasswordOpen(false);
          skipNextSyncRef.current = true;
          setStore((prev) => ({ ...prev, activeRole: null, activeUserId: null }));
          setActiveTab('inventory');
          window.location.reload();
        });
      }, 30 * 60 * 1000);
    };
    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'touchstart',
      'scroll',
      'wheel',
    ];

    resetIdleTimeout();
    activityEvents.forEach((eventName) =>
      window.addEventListener(eventName, resetIdleTimeout, { passive: true })
    );
    return () => {
      window.clearTimeout(timeoutId);
      activityEvents.forEach((eventName) =>
        window.removeEventListener(eventName, resetIdleTimeout)
      );
    };
  }, [isHydrated, store.activeUserId]);

  const handleRefreshApp = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setIsNotificationsOpen(false);
    setIsAccountMenuOpen(false);
    try {
      if (pendingSyncTimerRef.current !== null) {
        window.clearTimeout(pendingSyncTimerRef.current);
        pendingSyncTimerRef.current = null;
        const previousStore = prevStoreRef.current || EMPTY_STORE;
        const pendingStore = latestStoreRef.current;
        if (previousStore !== pendingStore) {
          prevStoreRef.current = pendingStore;
          const saveResult = await syncStoreStateAsync(previousStore, pendingStore);
          if (!saveResult.ok) {
            pushToast('error', 'Refresh Failed', saveResult.error || 'Unable to save pending changes.');
            return;
          }
        }
      }

      const refreshResult = await refreshStoreStateAsync(store.activeUserId || undefined);
      if (!refreshResult.ok || !refreshResult.state) {
        pushToast(
          'error',
          'Refresh Failed',
          refreshResult.error || 'Unable to load the latest ERP data. Your current workspace is unchanged.'
        );
        return;
      }
      const refreshedStore = refreshResult.state;
      saveConflictRef.current = false;
      prevStoreRef.current = refreshedStore;
      skipNextSyncRef.current = true;
      setStore(refreshedStore);
      pushToast('success', 'Workspace Refreshed', 'Latest ERP data loaded. Your session is active.');
    } catch (error) {
      pushToast(
        'error',
        'Refresh Failed',
        error instanceof Error ? error.message : 'Unable to refresh the ERP workspace.'
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const recordPasswordChanged = (targetUser: UserAccount) => {
    const now = new Date().toISOString();
    const notification: AdminNotification = {
      id: createUniqueId('NTF'),
      type: 'PASSWORD_CHANGED',
      userId: targetUser.id,
      userName: targetUser.name,
      employeeCode: targetUser.employeeCode,
      username: targetUser.username,
      userRole: targetUser.role,
      userPosition: targetUser.position,
      timestamp: now,
      read: false,
    };

    setStore((prev) => ({
      ...prev,
      notifications: [notification, ...prev.notifications],
    }));

    pushToast(
      'success',
      'Password Updated',
      `${targetUser.name} (${targetUser.username}) · Plant Admin notified`
    );
  };

  const handleChangePassword = async ({
    userId,
    currentPassword,
    newPassword,
  }: {
    userId: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!activeUser || activeUser.id !== userId) {
      return { ok: false, error: 'You can only change the password for your signed-in account.' };
    }
    const targetUser = store.users.find((u) => u.id === userId);
    if (!targetUser) {
      return { ok: false, error: 'Operator account not found.' };
    }
    const result = await changePasswordOnServer(currentPassword, newPassword);
    if (!result.ok) return result;
    recordPasswordChanged(targetUser);
    return { ok: true };
  };

  const handleChangePasswordByUsername = async ({
    username,
    currentPassword,
    newPassword,
  }: {
    username: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const targetUser = store.users.find(
      (u) => u.username.toLowerCase() === username.trim().toLowerCase()
    );
    const passwordResult = await changePasswordOnServer(currentPassword, newPassword, username);
    if (!passwordResult.ok) return passwordResult;
    if (targetUser && activeUser?.id === targetUser.id) recordPasswordChanged(targetUser);
    return { ok: true };
  };

  const handleMarkNotificationRead = (notificationId: string) => {
    const uid = activeUser?.id;
    if (!uid) return;
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => {
        if (n.id !== notificationId) return n;
        const existingReaders = Array.isArray(n.readByUserIds) ? n.readByUserIds : [];
        if (existingReaders.includes(uid)) return n;
        return { ...n, readByUserIds: [...existingReaders, uid] };
      }),
    }));
  };

  const handleMarkAllNotificationsRead = () => {
    const uid = activeUser?.id;
    if (!uid) return;
    const uRoles = activeUser?.roles || [];
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => {
        if (!canRoleSeeNotification(n, uRoles) || isNotificationDismissedForUser(n, uid)) {
          return n;
        }
        const existingReaders = Array.isArray(n.readByUserIds) ? n.readByUserIds : [];
        if (existingReaders.includes(uid)) return n;
        return { ...n, readByUserIds: [...existingReaders, uid] };
      }),
    }));
  };

  const handleDismissNotification = (notificationId: string) => {
    const uid = activeUser?.id;
    if (!uid) return;
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => {
        if (n.id !== notificationId) return n;
        const existingDismissed = Array.isArray(n.dismissedByUserIds)
          ? n.dismissedByUserIds
          : [];
        const existingReaders = Array.isArray(n.readByUserIds) ? n.readByUserIds : [];
        const nextDismissed = existingDismissed.includes(uid)
          ? existingDismissed
          : [...existingDismissed, uid];
        const nextReaders = existingReaders.includes(uid)
          ? existingReaders
          : [...existingReaders, uid];
        if (
          nextDismissed === existingDismissed &&
          nextReaders === existingReaders
        ) {
          return n;
        }
        return { ...n, dismissedByUserIds: nextDismissed, readByUserIds: nextReaders };
      }),
    }));
  };

  const handleClearNotifications = (types?: AdminNotificationType[]) => {
    if (!activeUser || !hasRole(activeUser.roles, 'admin', 'director', 'planning')) return;
    const uid = activeUser.id;
    const uRoles = activeUser.roles;
    const typeFilter = types && types.length > 0 ? new Set(types) : null;
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => {
        if (!canRoleSeeNotification(n, uRoles)) return n;
        if (typeFilter && !typeFilter.has(n.type)) return n;
        const existingDismissed = Array.isArray(n.dismissedByUserIds)
          ? n.dismissedByUserIds
          : [];
        const existingReaders = Array.isArray(n.readByUserIds) ? n.readByUserIds : [];
        const nextDismissed = existingDismissed.includes(uid)
          ? existingDismissed
          : [...existingDismissed, uid];
        const nextReaders = existingReaders.includes(uid)
          ? existingReaders
          : [...existingReaders, uid];
        if (
          nextDismissed === existingDismissed &&
          nextReaders === existingReaders
        ) {
          return n;
        }
        return { ...n, dismissedByUserIds: nextDismissed, readByUserIds: nextReaders };
      }),
    }));
    if (!typeFilter) {
      setIsNotificationsOpen(false);
    }
  };

  const handleSaveMaterial = (
    payload: {
      sku: string;
      name: string;
      grade: string;
      materialCategory?: MaterialCategory;
      currentStock: number;
      qualityInspectionQty: number;
      unit: UnitType;
      minReorderLevel?: number;
      binLocation: string;
      blocLocQty: number;
      mpkpUnrestrictedQty: number;
      mpkpQualInsQty: number;
      mpkpBlocLocQty: number;
      mpkwUnrestrictedQty: number;
      mpkwBlocLocQty: number;
      mpkwReturnQty: number;
      mpkwReworkQty: number;
      unitPrice: number;
      hsnCode?: string;
      gstRate?: number;
    },
    overrideReason?: string,
    keepOpen?: boolean,
    bomQtyEdits?: Record<string, number>
  ) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const now = new Date().toISOString();
    const resolvedCategory: MaterialCategory =
      payload.materialCategory ||
      (payload.sku.toUpperCase().startsWith('FG-') ? 'FG' : 'RM');

    const normalizedMsl =
      typeof payload.minReorderLevel === 'number' && payload.minReorderLevel > 0
        ? Number(payload.minReorderLevel.toFixed(2))
        : undefined;
    const sanitizedPayload = {
      ...payload,
      minReorderLevel: normalizedMsl,
    };

    if (editingMaterial) {
      const balanceChanges: {
        location: FactoryLocationCode;
        subLocation: SubLocationCode;
        previous: number;
        resulting: number;
      }[] = [
        {
          location: 'MPKS',
          subLocation: 'UNRESTRICTED',
          previous: editingMaterial.currentStock,
          resulting: sanitizedPayload.currentStock,
        },
        {
          location: 'MPKS',
          subLocation: 'QUAL_INS',
          previous: editingMaterial.qualityInspectionQty || 0,
          resulting: sanitizedPayload.qualityInspectionQty,
        },
        {
          location: 'MPKS',
          subLocation: 'BLOC_LOC',
          previous: editingMaterial.blocLocQty || 0,
          resulting: sanitizedPayload.blocLocQty,
        },
        {
          location: 'MPKP',
          subLocation: 'UNRESTRICTED',
          previous: editingMaterial.mpkpUnrestrictedQty || 0,
          resulting: sanitizedPayload.mpkpUnrestrictedQty,
        },
        {
          location: 'MPKP',
          subLocation: 'QUAL_INS',
          previous: editingMaterial.mpkpQualInsQty || 0,
          resulting: sanitizedPayload.mpkpQualInsQty,
        },
        {
          location: 'MPKP',
          subLocation: 'BLOC_LOC',
          previous: editingMaterial.mpkpBlocLocQty || 0,
          resulting: sanitizedPayload.mpkpBlocLocQty,
        },
        {
          location: 'MPKW',
          subLocation: 'UNRESTRICTED',
          previous: editingMaterial.mpkwUnrestrictedQty || 0,
          resulting: sanitizedPayload.mpkwUnrestrictedQty,
        },
        {
          location: 'MPKW',
          subLocation: 'BLOC_LOC',
          previous: editingMaterial.mpkwBlocLocQty || 0,
          resulting: sanitizedPayload.mpkwBlocLocQty,
        },
        {
          location: 'MPKW',
          subLocation: 'RETURN',
          previous: editingMaterial.mpkwReturnQty || 0,
          resulting: sanitizedPayload.mpkwReturnQty,
        },
        {
          location: 'MPKW',
          subLocation: 'REWORK',
          previous: editingMaterial.mpkwReworkQty || 0,
          resulting: sanitizedPayload.mpkwReworkQty,
        },
      ];
      const changedBalanceEntries = balanceChanges.filter(
        ({ previous, resulting }) => previous !== resulting
      );
      const stockChanged = changedBalanceEntries.length > 0;
      const oldSkuUpper = editingMaterial.sku.trim().toUpperCase();
      const updatedMaterials = store.materials.map((m) =>
        m.id === editingMaterial.id
          ? {
              ...m,
              ...sanitizedPayload,
              materialCategory: resolvedCategory,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: now,
            }
          : m
      );

      // Auto-sync RM/FG Code, Description, UOM, and Admin BOM Consumption edits into Bill of Material
      let bomSyncedCount = 0;
      const updatedBomItems = store.bomItems.map((b) => {
        const matchesFg =
          b.fgMaterialId === editingMaterial.id || b.fgCode.toUpperCase() === oldSkuUpper;
        const matchesRm =
          b.rmMaterialId === editingMaterial.id || b.rmCode.toUpperCase() === oldSkuUpper;
        const editedQty = bomQtyEdits?.[b.id];

        if (!matchesFg && !matchesRm && editedQty === undefined) {
          return b;
        }

        const nextItem: BomItem = { ...b };
        let touched = false;

        if (matchesFg) {
          if (
            nextItem.fgMaterialId !== editingMaterial.id ||
            nextItem.fgCode !== payload.sku ||
            nextItem.fgDescription !== payload.name
          ) {
            nextItem.fgMaterialId = editingMaterial.id;
            nextItem.fgCode = payload.sku;
            nextItem.fgDescription = payload.name;
            touched = true;
          }
        }
        if (matchesRm) {
          if (
            nextItem.rmMaterialId !== editingMaterial.id ||
            nextItem.rmCode !== payload.sku ||
            nextItem.rmDescription !== payload.name ||
            nextItem.uom !== payload.unit
          ) {
            nextItem.rmMaterialId = editingMaterial.id;
            nextItem.rmCode = payload.sku;
            nextItem.rmDescription = payload.name;
            nextItem.uom = payload.unit;
            touched = true;
          }
        }
        if (editedQty !== undefined && editedQty !== nextItem.qtyPerUnit) {
          nextItem.qtyPerUnit = editedQty;
          touched = true;
        }

        if (touched) {
          bomSyncedCount += 1;
          nextItem.updatedBy = activeUser.name;
          nextItem.updatedAt = now;
          return nextItem;
        }
        return b;
      });

      let nextTransactions = store.transactions;
      if (stockChanged) {
        const overrideTransactions = changedBalanceEntries.map(
          (change): Transaction => ({
            id: createUniqueId('TXN'),
            timestamp: now,
            type: 'OVERRIDE',
            movementCode: change.resulting >= change.previous ? '701' : '702',
            factoryLocation: change.location,
            fromLocation: `${change.location} / ${change.subLocation}`,
            toLocation: `${change.location} / ${change.subLocation}`,
            materialId: editingMaterial.id,
            sku: payload.sku,
            materialName: payload.name,
            quantity: Math.abs(change.resulting - change.previous),
            unit: payload.unit,
            previousStock: change.previous,
            resultingStock: change.resulting,
            reference: `AUD-${now.slice(0, 10).replace(/-/g, '')}`,
            counterparty: 'Admin Direct Stock Override',
            batchOrLot: payload.binLocation,
            remarks: overrideReason || 'Admin physical stock adjustment',
            operatorName: activeUser.name,
            operatorRole: activeUser.role,
          })
        );
        nextTransactions = [...overrideTransactions, ...store.transactions];
      }

      setStore((prev) => ({
        ...prev,
        materials: updatedMaterials,
        bomItems: updatedBomItems,
        transactions: nextTransactions,
      }));
      const remainingMismatches = detectCatalogAndBomMismatches(
        updatedMaterials,
        updatedBomItems
      );
      pushToast(
        'success',
        stockChanged ? 'Master Updated & Physical Counts Reconciled' : 'Master Material Updated',
        `${payload.sku} · ${payload.name}${
          bomSyncedCount > 0 ? ` · Synced ${bomSyncedCount} BOM line(s)` : ''
        }`
      );
      if (remainingMismatches.length > 0) {
        pushToast(
          'warning',
          `${remainingMismatches.length} Catalog Mismatch${remainingMismatches.length > 1 ? 'es' : ''} Detected`,
          remainingMismatches[0].title
        );
      }
    } else {
      const newMatId = createUniqueId('MAT');
      const newMaterial: RawMaterial = {
        id: newMatId,
        ...sanitizedPayload,
        materialCategory: resolvedCategory,
        mpkpUnrestrictedQty: 0,
        mpkpQualInsQty: 0,
        mpkpBlocLocQty: 0,
        mpkwUnrestrictedQty: 0,
        mpkwBlocLocQty: 0,
        mpkwReturnQty: 0,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: now,
      };
      const openingTxn: Transaction = {
        id: createUniqueId('TXN'),
        timestamp: now,
        type: 'INWARD',
        movementCode: '561',
        factoryLocation: 'MPKS',
        fromLocation: 'OPENING',
        toLocation: 'MPKS / UNRESTRICTED',
        materialId: newMatId,
        sku: payload.sku,
        materialName: payload.name,
        quantity: payload.currentStock,
        unit: payload.unit,
        previousStock: 0,
        resultingStock: payload.currentStock,
        reference: 'OPENING-BAL',
        counterparty: 'Master Catalog Registration',
        batchOrLot: payload.binLocation,
        remarks: `Initial opening stock registered by Admin (${resolvedCategory})`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      };

      setStore((prev) => ({
        ...prev,
        materials: [newMaterial, ...prev.materials],
        transactions: payload.currentStock > 0 ? [openingTxn, ...prev.transactions] : prev.transactions,
      }));
      pushToast(
        'success',
        resolvedCategory === 'FG' ? 'New Finished Good Added' : 'New Raw Material Added',
        `${payload.sku} · ${payload.name}`
      );
    }

    if (!keepOpen) {
      setIsMaterialModalOpen(false);
    }
    setEditingMaterial(null);
  };

  const handleUpdateMaterialMsl = (materialId: string, nextMsl?: number) => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'store', 'warehouse', 'director')) {
      return;
    }
    const target = store.materials.find((m) => m.id === materialId);
    if (!target) return;
    const normalizedMsl =
      typeof nextMsl === 'number' && Number.isFinite(nextMsl) && nextMsl > 0
        ? Number(nextMsl.toFixed(2))
        : undefined;
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === materialId
          ? {
              ...m,
              minReorderLevel: normalizedMsl,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: now,
            }
          : m
      ),
    }));
    pushToast(
      'success',
      normalizedMsl !== undefined ? 'MSL Updated' : 'MSL Cleared (Optional)',
      `${target.sku} · ${
        normalizedMsl !== undefined
          ? `Min Stock set to ${normalizedMsl} ${target.unit}`
          : 'Minimum stock threshold cleared'
      }`
    );
  };

  const handleConfirmDeleteMaterial = () => {
    if (!deletingMaterial || !activeUser || !activeUser.roles.includes('admin')) return;
    setStore((prev) => ({
      ...prev,
      materials: prev.materials.filter((m) => m.id !== deletingMaterial.id),
    }));
    pushToast(
      'warning',
      'Raw Material Removed',
      `${deletingMaterial.sku} removed from master inventory`
    );
    setDeletingMaterial(null);
  };

  const handlePostMovement = (
    payload: InwardOutwardBatchPayload
  ): { ok: boolean; error?: string } => {
    const isOutwardReverse = payload.type === 'OUTWARD' && Boolean(payload.reverse);

    if (!activeUser) {
      return { ok: false, error: 'Sign in required to execute material movements.' };
    }
    if (payload.type === 'INWARD' && !hasRoleOrAdmin(activeUser.roles, 'store')) {
      return {
        ok: false,
        error: 'Only Store Department or Admin can execute 101 Goods Inward receipts.',
      };
    }
    if (
      payload.type === 'OUTWARD' &&
      !isOutwardReverse &&
      !hasRoleOrAdmin(activeUser.roles, 'store')
    ) {
      return {
        ok: false,
        error: 'Only Store Department or Admin can issue 261 stock from MPKS to MPKP.',
      };
    }
    if (
      isOutwardReverse &&
      !hasRoleOrAdmin(activeUser.roles, 'store', 'production')
    ) {
      return {
        ok: false,
        error: 'Only Production, Store, or Admin can post 262 Production Returns to Store.',
      };
    }

    if (!payload.reference.trim()) {
      return {
        ok: false,
        error:
          payload.type === 'INWARD'
            ? 'Challan / Invoice Number is required.'
            : 'Production Batch / Work Order ID is required.',
      };
    }

    if (payload.type === 'INWARD' && !payload.counterparty.trim()) {
      return { ok: false, error: 'Supplier Name is required.' };
    }

    if (!payload.items || payload.items.length === 0) {
      return { ok: false, error: 'Add at least one raw material line item.' };
    }

    if (
      payload.type === 'INWARD' &&
      payload.items.some((item) => !item.poId) &&
      !payload.remarks.trim()
    ) {
      return {
        ok: false,
        error: 'Remarks are mandatory when inwarding material without a Purchase Order.',
      };
    }

    const materialMap = new Map(store.materials.map((m) => [m.id, m]));
    const cumulativeOutwardByMat = new Map<string, number>();

    for (let i = 0; i < payload.items.length; i += 1) {
      const item = payload.items[i];
      const target = materialMap.get(item.materialId);
      if (!target) {
        return { ok: false, error: `Line ${i + 1}: Selected raw material no longer exists.` };
      }
      if (item.quantity <= 0 || Number.isNaN(item.quantity)) {
        return {
          ok: false,
          error: `Line ${i + 1} (${target.sku}): Movement quantity must be greater than zero.`,
        };
      }
      if (payload.type === 'INWARD') {
        if (
          item.invoiceUnitPrice === undefined ||
          Number.isNaN(item.invoiceUnitPrice) ||
          item.invoiceUnitPrice < 0
        ) {
          return {
            ok: false,
            error: `Line ${i + 1} (${target.sku}): Invoice unit price must be zero or positive.`,
          };
        }
        if (
          item.rejectedQty !== undefined &&
          (Number.isNaN(item.rejectedQty) || item.rejectedQty < 0)
        ) {
          return {
            ok: false,
            error: `Line ${i + 1} (${target.sku}): Rejected quantity cannot be negative.`,
          };
        }
      } else if (!isOutwardReverse) {
        const prevRequested = cumulativeOutwardByMat.get(target.id) || 0;
        const nextRequested = Number((prevRequested + item.quantity).toFixed(2));
        if (nextRequested > target.currentStock) {
          return {
            ok: false,
            error: `Insufficient stock for ${target.sku}. Available: ${target.currentStock} ${target.unit}, Total requested: ${nextRequested} ${target.unit}.`,
          };
        }
        cumulativeOutwardByMat.set(target.id, nextRequested);
      }
    }

    const now = new Date();
    const chosenDate = payload.date
      ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    const runningState = new Map<
      string,
      {
        currentStock: number;
        qualityInspectionQty: number;
        blocLocQty: number;
        mpkpUnrestrictedQty: number;
        unitPrice: number;
      }
    >();
    store.materials.forEach((m) => {
      runningState.set(m.id, {
        currentStock: m.currentStock,
        qualityInspectionQty: m.qualityInspectionQty || 0,
        blocLocQty: m.blocLocQty || 0,
        mpkpUnrestrictedQty: m.mpkpUnrestrictedQty || 0,
        unitPrice: m.unitPrice,
      });
    });

    const newTxns: Transaction[] = [];
    let totalDocValue = 0;

    payload.items.forEach((item) => {
      const target = materialMap.get(item.materialId)!;
      const prevState = runningState.get(target.id)!;

      // Mandatory Quality Gate: 101 Inward posts into MPKS/QUAL INS first, NOT MPKS/UNRESTRICTED.
      const resultingStock =
        payload.type === 'INWARD'
          ? prevState.currentStock
          : isOutwardReverse
            ? Number((prevState.currentStock + item.quantity).toFixed(2))
            : Number((prevState.currentStock - item.quantity).toFixed(2));

      const nextQiQty =
        payload.type === 'INWARD'
          ? Number((prevState.qualityInspectionQty + item.quantity).toFixed(2))
          : prevState.qualityInspectionQty;

      // 261 credits MPKP/UNRESTRICTED; 262 deducts MPKP/UNRESTRICTED back to MPKS/UNRESTRICTED.
      const nextMpkpUnrestricted =
        payload.type === 'OUTWARD'
          ? isOutwardReverse
            ? Math.max(0, Number((prevState.mpkpUnrestrictedQty - item.quantity).toFixed(2)))
            : Number((prevState.mpkpUnrestrictedQty + item.quantity).toFixed(2))
          : prevState.mpkpUnrestrictedQty;

      const nextUnitPrice =
        payload.type === 'INWARD' && typeof item.invoiceUnitPrice === 'number'
          ? Number(item.invoiceUnitPrice.toFixed(2))
          : prevState.unitPrice;
      const priceUpdated = payload.type === 'INWARD' && nextUnitPrice !== prevState.unitPrice;

      const addedRejected =
        payload.type === 'INWARD' &&
        typeof item.rejectedQty === 'number' &&
        !Number.isNaN(item.rejectedQty) &&
        item.rejectedQty > 0
          ? item.rejectedQty
          : 0;
      const nextBlocLocQty = Number((prevState.blocLocQty + addedRejected).toFixed(2));

      totalDocValue += item.quantity * nextUnitPrice;

      const remarkParts = [payload.remarks.trim()];
      if (payload.type === 'INWARD') {
        if (item.poNumber) {
          remarkParts.push(`PO: ${item.poNumber}`);
        } else {
          remarkParts.push('Without PO');
        }
        remarkParts.push('Posted to MPKS / QUAL INS (Pending QC Approval)');
      }
      if (priceUpdated) {
        remarkParts.push(
          `Invoice Price Updated: ₹${prevState.unitPrice.toFixed(2)} → ₹${nextUnitPrice.toFixed(2)}/${target.unit}`
        );
      } else if (payload.type === 'INWARD') {
        remarkParts.push(`Invoice Rate: ₹${nextUnitPrice.toFixed(2)}/${target.unit}`);
      } else if (isOutwardReverse) {
        remarkParts.push('Returned MPKP / UNRESTRICTED → MPKS / UNRESTRICTED');
      } else {
        if (payload.prodOrderNumber) {
          remarkParts.push(
            `Prod Order: ${payload.prodOrderNumber}${payload.fgSku ? ` (${payload.fgSku})` : ''}`
          );
        }
        remarkParts.push('Issued MPKS / UNRESTRICTED → MPKP / UNRESTRICTED');
      }
      if (addedRejected > 0) {
        remarkParts.push(
          `Rejected to MPKS / BLOC LOC: ${addedRejected} ${target.unit} (Value: ₹${(
            addedRejected * nextUnitPrice
          ).toFixed(2)})`
        );
      }

      const movementExtras: Record<string, string> = {};
      if (payload.type === 'INWARD') {
        movementExtras['Challan / Invoice No.'] = payload.reference.trim();
        movementExtras['Supplier Name'] = payload.counterparty.trim();
        if (item.poNumber) movementExtras['Purchase Order #'] = item.poNumber;
        else movementExtras['PO Status'] = 'Direct Inward (Without PO)';
        if (typeof item.poUnitPrice === 'number') {
          movementExtras['PO Rate'] = `₹${item.poUnitPrice.toFixed(2)} / ${target.unit}`;
        }
        movementExtras['Invoice Rate'] = `₹${nextUnitPrice.toFixed(2)} / ${target.unit}`;
        if ((item.batchOrLot || '').trim()) {
          movementExtras['Batch / Lot No.'] = (item.batchOrLot || '').trim();
        }
        if (addedRejected > 0) {
          movementExtras['Rejected to Bloc Loc'] = `${addedRejected} ${target.unit}`;
        }
      } else {
        movementExtras['Work Order / Batch ID'] = payload.reference.trim();
        if (payload.counterparty.trim()) {
          movementExtras['Production Line'] = payload.counterparty.trim();
        }
        if (payload.prodOrderNumber) {
          movementExtras['Production Order No.'] = payload.prodOrderNumber;
        }
        if (payload.fgSku) {
          movementExtras['Target FG SKU'] = payload.fgSku;
        }
      }

      newTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: payload.type,
        movementCode: payload.type === 'INWARD' ? '101' : isOutwardReverse ? '262' : '261',
        factoryLocation: payload.type === 'INWARD' ? 'MPKS' : isOutwardReverse ? 'MPKP' : 'MPKS',
        fromLocation:
          payload.type === 'INWARD'
            ? 'VENDOR'
            : isOutwardReverse
              ? 'MPKP / UNRESTRICTED'
              : 'MPKS / UNRESTRICTED',
        toLocation:
          payload.type === 'INWARD'
            ? 'MPKS / QUAL INS'
            : isOutwardReverse
              ? 'MPKS / UNRESTRICTED'
              : 'MPKP / UNRESTRICTED',
        materialId: target.id,
        sku: target.sku,
        materialName: target.name,
        quantity: item.quantity,
        unit: target.unit,
        previousStock: prevState.currentStock,
        resultingStock,
        ...(payload.type === 'INWARD'
          ? {
              qiPrevious: prevState.qualityInspectionQty,
              qiResulting: nextQiQty,
              previousUnitPrice: prevState.unitPrice,
              unitPrice: nextUnitPrice,
              ...(item.poId ? { poId: item.poId } : {}),
              ...(item.poNumber ? { poNumber: item.poNumber } : {}),
              ...(typeof item.poUnitPrice === 'number' ? { poUnitPrice: item.poUnitPrice } : {}),
              ...(addedRejected > 0 ? { rejectedQty: addedRejected } : {}),
            }
          : {
              unitPrice: resolveMaterialUnitPrice(target, fgSalesPriceMap),
              ...(payload.productionOrderId
                ? { productionOrderId: payload.productionOrderId }
                : {}),
              ...(payload.prodOrderNumber ? { prodOrderNumber: payload.prodOrderNumber } : {}),
              ...(payload.fgSku ? { fgSku: payload.fgSku } : {}),
            }),
        ...(addedRejected > 0
          ? { blocLocPrevious: prevState.blocLocQty, blocLocResulting: nextBlocLocQty }
          : {}),
        reference: payload.reference.trim(),
        counterparty:
          payload.type === 'INWARD'
            ? payload.counterparty.trim()
            : payload.counterparty.trim() ||
              (isOutwardReverse
                ? 'Production Return (MPKP → MPKS)'
                : 'Production Issue (MPKS → MPKP)'),
        batchOrLot:
          payload.type === 'INWARD'
            ? (item.batchOrLot || '').trim()
            : isOutwardReverse
              ? 'MPKP-RETURN'
              : payload.prodOrderNumber || 'MPKP-ISSUE',
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: movementExtras,
        remarks: remarkParts.filter(Boolean).join(' · '),
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });

      runningState.set(target.id, {
        currentStock: resultingStock,
        qualityInspectionQty: nextQiQty,
        blocLocQty: nextBlocLocQty,
        mpkpUnrestrictedQty: nextMpkpUnrestricted,
        unitPrice: nextUnitPrice,
      });
    });

    // Aggregate 101 inward quantities linked to each (poId, materialId) & build Admin Discrepancy Notifications
    const poInwardMap = new Map<string, Map<string, number>>();
    const inwardDiscrepancyNotifications: AdminNotification[] = [];
    const poById = new Map(store.purchaseOrders.map((po) => [po.id, po]));

    if (payload.type === 'INWARD') {
      payload.items.forEach((item) => {
        const target = materialMap.get(item.materialId)!;
        const invoiceRate =
          typeof item.invoiceUnitPrice === 'number'
            ? Number(item.invoiceUnitPrice.toFixed(2))
            : target.unitPrice;
        const supplierName = payload.counterparty.trim();
        const invoiceRef = payload.reference.trim();

        // 1) Inwarding material WITHOUT a Purchase Order
        const activeAccount = store.users.find((u) => u.id === activeUser.id);
        const actorUsername = activeAccount?.username || activeUser.employeeCode;
        const actorPosition = activeAccount?.position || activeUser.title;

        if (!item.poId && !item.poNumber) {
          const totalVal = Number((item.quantity * invoiceRate).toFixed(2));
          inwardDiscrepancyNotifications.push({
            id: createUniqueId('NTF'),
            type: 'WITHOUT_PO_INWARD',
            severity: 'warning',
            title: `Inward Without PO · ${target.sku}`,
            detail: `${item.quantity} ${target.unit} of ${target.name} inwarded without a Purchase Order from ${supplierName} (Invoice: ${invoiceRef}) @ ₹${invoiceRate.toFixed(2)}/${target.unit}.`,
            userId: activeUser.id,
            userName: activeUser.name,
            employeeCode: activeUser.employeeCode,
            username: actorUsername,
            userRole: activeUser.role,
            userPosition: actorPosition,
            invoiceRef,
            supplier: supplierName,
            materialId: target.id,
            sku: target.sku,
            materialName: target.name,
            unit: target.unit,
            invoiceUnitPrice: invoiceRate,
            inwardQty: item.quantity,
            valueImpact: totalVal,
            remarks: payload.remarks.trim(),
            timestamp,
            read: false,
          });
          return;
        }

        // Track PO inward totals per (poId, materialId)
        if (item.poId) {
          let matMap = poInwardMap.get(item.poId);
          if (!matMap) {
            matMap = new Map<string, number>();
            poInwardMap.set(item.poId, matMap);
          }
          const prevQty = matMap.get(item.materialId) || 0;
          matMap.set(item.materialId, Number((prevQty + item.quantity).toFixed(2)));
        }

        // 2) PO Price vs Invoice Price discrepancy
        const linkedPo = item.poId ? poById.get(item.poId) : undefined;
        const matchedPoLine = linkedPo?.items.find((l) => l.materialId === item.materialId);
        const poRate =
          typeof item.poUnitPrice === 'number'
            ? Number(item.poUnitPrice.toFixed(2))
            : matchedPoLine
              ? Number(matchedPoLine.unitPrice.toFixed(2))
              : undefined;

        if (typeof poRate === 'number' && Math.abs(invoiceRate - poRate) > 0.005) {
          const priceDiff = Number((invoiceRate - poRate).toFixed(2));
          const valueImpact = Number((priceDiff * item.quantity).toFixed(2));
          const poNo = linkedPo?.poNumber || item.poNumber || 'PO';
          inwardDiscrepancyNotifications.push({
            id: createUniqueId('NTF'),
            type: 'PO_PRICE_MISMATCH',
            severity: priceDiff > 0 ? 'critical' : 'warning',
            title: `PO Price vs Invoice Price Diff · ${poNo} (${target.sku})`,
            detail: `${target.name}: PO Rate ₹${poRate.toFixed(2)} vs Invoice Rate ₹${invoiceRate.toFixed(2)} (${priceDiff > 0 ? '+' : ''}₹${priceDiff.toFixed(2)}/${target.unit}) on ${item.quantity} ${target.unit} from ${supplierName}.`,
            userId: activeUser.id,
            userName: activeUser.name,
            employeeCode: activeUser.employeeCode,
            username: actorUsername,
            userRole: activeUser.role,
            userPosition: actorPosition,
            poId: linkedPo?.id || item.poId,
            poNumber: poNo,
            invoiceRef,
            supplier: supplierName,
            materialId: target.id,
            sku: target.sku,
            materialName: target.name,
            unit: target.unit,
            poUnitPrice: poRate,
            invoiceUnitPrice: invoiceRate,
            priceDiff,
            inwardQty: item.quantity,
            valueImpact,
            remarks: payload.remarks.trim() || undefined,
            timestamp,
            read: false,
          });
        }
      });

      // 3) PO Qty vs Invoice Qty discrepancy (aggregated per PO + material so split batches don't false-alarm)
      const activeAccountForQty = store.users.find((u) => u.id === activeUser.id);
      const qtyActorUsername = activeAccountForQty?.username || activeUser.employeeCode;
      const qtyActorPosition = activeAccountForQty?.position || activeUser.title;

      poInwardMap.forEach((matQtyMap, poId) => {
        const linkedPo = poById.get(poId);
        if (!linkedPo) return;
        matQtyMap.forEach((inwardedQty, matId) => {
          const target = materialMap.get(matId);
          if (!target) return;
          const poLinesForMat = linkedPo.items.filter((l) => l.materialId === matId);
          if (poLinesForMat.length === 0) return;

          const totalOrdered = Number(
            poLinesForMat.reduce((s, l) => s + Number(l.orderedQty || 0), 0).toFixed(2)
          );
          const totalReceivedBefore = Number(
            poLinesForMat.reduce((s, l) => s + Number(l.receivedQty || 0), 0).toFixed(2)
          );
          const totalPendingBefore = Math.max(
            0,
            Number((totalOrdered - totalReceivedBefore).toFixed(2))
          );

          const qtyDiff = Number((inwardedQty - totalPendingBefore).toFixed(2));
          if (Math.abs(qtyDiff) > 0.005) {
            const isExcess = qtyDiff > 0;
            inwardDiscrepancyNotifications.push({
              id: createUniqueId('NTF'),
              type: 'PO_QTY_MISMATCH',
              severity: isExcess ? 'critical' : 'warning',
              title: `PO Qty vs Invoice Qty ${isExcess ? 'Excess' : 'Short'} · ${linkedPo.poNumber} (${target.sku})`,
              detail: `${target.name}: PO Pending Qty ${totalPendingBefore} ${target.unit} (Ordered ${totalOrdered} ${target.unit}) vs Invoice Qty ${inwardedQty} ${target.unit} (${isExcess ? '+' : ''}${qtyDiff} ${target.unit}) from ${payload.counterparty.trim()}.`,
              userId: activeUser.id,
              userName: activeUser.name,
              employeeCode: activeUser.employeeCode,
              username: qtyActorUsername,
              userRole: activeUser.role,
              userPosition: qtyActorPosition,
              poId: linkedPo.id,
              poNumber: linkedPo.poNumber,
              invoiceRef: payload.reference.trim(),
              supplier: payload.counterparty.trim(),
              materialId: target.id,
              sku: target.sku,
              materialName: target.name,
              unit: target.unit,
              poOrderedQty: totalOrdered,
              poPendingQty: totalPendingBefore,
              inwardQty: inwardedQty,
              qtyDiff,
              remarks: payload.remarks.trim() || undefined,
              timestamp,
              read: false,
            });
          }
        });
      });
    }

    // Track 261 Issue quantities (MPKS -> MPKP) so Store RM reserves shift to Production RM reserves
    const issued261ByMatId = new Map<string, number>();
    if (payload.type === 'OUTWARD' && !isOutwardReverse) {
      payload.items.forEach((item) => {
        if (item.quantity > 0) {
          issued261ByMatId.set(
            item.materialId,
            Number(((issued261ByMatId.get(item.materialId) || 0) + item.quantity).toFixed(4))
          );
        }
      });
    }

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        const finalState = runningState.get(m.id);
        if (!finalState) return m;
        if (
          finalState.currentStock === m.currentStock &&
          finalState.qualityInspectionQty === (m.qualityInspectionQty || 0) &&
          finalState.blocLocQty === (m.blocLocQty || 0) &&
          finalState.mpkpUnrestrictedQty === (m.mpkpUnrestrictedQty || 0) &&
          finalState.unitPrice === m.unitPrice
        ) {
          return m;
        }
        const issued261Qty = issued261ByMatId.get(m.id) || 0;
        const shiftedReserve =
          issued261Qty > 0 && (m.mpksReserveQty || 0) > 0
            ? shiftRmReserveOn261Issue(
                m,
                issued261Qty,
                activeUser.name,
                timestamp,
                createUniqueId,
                payload.productionOrderId
              )
            : null;
        return {
          ...m,
          currentStock: finalState.currentStock,
          qualityInspectionQty: finalState.qualityInspectionQty,
          blocLocQty: finalState.blocLocQty,
          mpkpUnrestrictedQty: finalState.mpkpUnrestrictedQty,
          unitPrice: finalState.unitPrice,
          ...(shiftedReserve || {}),
          lastUpdatedBy: activeUser.name,
          lastUpdatedAt: timestamp,
        };
      }),
      purchaseOrders:
        poInwardMap.size > 0
          ? prev.purchaseOrders.map((po) => {
              const incomingByMat = poInwardMap.get(po.id);
              if (!incomingByMat) return po;

              const remainingToApply = new Map(incomingByMat);
              const updatedItems = po.items.map((line) => {
                const addQty = remainingToApply.get(line.materialId) || 0;
                if (addQty <= 0) return line;
                const linePending = Math.max(
                  0,
                  Number((line.orderedQty - line.receivedQty).toFixed(2))
                );
                // If multiple lines exist for same material, fill pending first; otherwise add full qty
                const hasMoreSameMat = po.items.some(
                  (other) => other !== line && other.materialId === line.materialId
                );
                const applyNow =
                  hasMoreSameMat && linePending > 0 ? Math.min(addQty, linePending) : addQty;
                remainingToApply.set(
                  line.materialId,
                  Math.max(0, Number((addQty - applyNow).toFixed(2)))
                );
                return {
                  ...line,
                  receivedQty: Number((line.receivedQty + applyNow).toFixed(2)),
                };
              });

              const allReceived =
                updatedItems.length > 0 &&
                updatedItems.every((l) => l.receivedQty >= l.orderedQty);
              const anyReceived = updatedItems.some((l) => l.receivedQty > 0);
              const nextStatus: PurchaseOrder['status'] = allReceived
                ? 'RECEIVED'
                : anyReceived
                  ? 'PARTIAL'
                  : 'OPEN';

              return {
                ...po,
                status: nextStatus,
                items: updatedItems,
              };
            })
          : prev.purchaseOrders,
      transactions: [...newTxns.reverse(), ...prev.transactions],
      notifications:
        inwardDiscrepancyNotifications.length > 0
          ? [...inwardDiscrepancyNotifications, ...prev.notifications]
          : prev.notifications,
    }));

    if (prefilledPo && (poInwardMap.has(prefilledPo.id) || payload.type === 'INWARD')) {
      setPrefilledPo(null);
    }

    pushToast(
      'success',
      `${
        payload.type === 'INWARD'
          ? '101 Inward Posted → MPKS / QUAL INS'
          : isOutwardReverse
            ? '262 Return Posted (MPKP → MPKS)'
            : '261 Issue Posted (MPKS → MPKP)'
      } (${newTxns.length} ${newTxns.length === 1 ? 'item' : 'items'})`,
      payload.type === 'INWARD'
        ? `${payload.reference.trim()} · QI Value ₹${totalDocValue.toLocaleString('en-IN', {
            maximumFractionDigits: 2,
          })} · Awaiting Quality Approval`
        : `${payload.reference.trim()} · Value ₹${totalDocValue.toLocaleString('en-IN', {
            maximumFractionDigits: 2,
          })}`
    );

    if (inwardDiscrepancyNotifications.length > 0) {
      pushToast(
        'warning',
        `${inwardDiscrepancyNotifications.length} Discrepancy Alert${
          inwardDiscrepancyNotifications.length > 1 ? 's' : ''
        } Logged for Admin`,
        inwardDiscrepancyNotifications.map((n) => n.title).slice(0, 2).join(' · ')
      );
    }

    return { ok: true };
  };

  const handleQualityApproval = (
    payload: QualityApprovalPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !canUserApproveQuality(activeUser)) {
      return {
        ok: false,
        error:
          'Strict Separation of Duties: Only Quality Department Inspectors or Admins can approve Quality Inspection lots (321/350).',
      };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }

    const loc: 'MPKS' | 'MPKP' = payload.location === 'MPKP' ? 'MPKP' : 'MPKS';
    if (loc === 'MPKP' && !isFinishedGood(target)) {
      return {
        ok: false,
        error: `MPKP / QUAL INS is ONLY FOR FG. ${target.sku} is a Raw Material.`,
      };
    }

    const prevQi =
      loc === 'MPKP' ? target.mpkpQualInsQty || 0 : target.qualityInspectionQty || 0;
    const prevStock =
      loc === 'MPKP' ? target.mpkpUnrestrictedQty || 0 : target.currentStock;
    const prevBloc =
      loc === 'MPKP' ? target.mpkpBlocLocQty || 0 : target.blocLocQty || 0;

    if (
      Number.isNaN(payload.approvedQty) ||
      payload.approvedQty < 0 ||
      Number.isNaN(payload.rejectedQty) ||
      payload.rejectedQty < 0
    ) {
      return { ok: false, error: 'Approved and rejected quantities must be zero or positive.' };
    }

    const totalProcessed = Number((payload.approvedQty + payload.rejectedQty).toFixed(2));
    if (totalProcessed <= 0) {
      return { ok: false, error: 'Enter an Approved Qty or Rejected Qty greater than zero.' };
    }
    if (totalProcessed > prevQi) {
      return {
        ok: false,
        error: `Approved + Rejected (${totalProcessed} ${target.unit}) exceeds pending ${loc} / QUAL INS balance (${prevQi} ${target.unit}).`,
      };
    }
    if (!payload.reference.trim()) {
      return { ok: false, error: 'QC Inspection Report / Approval Slip Number is required.' };
    }

    const now = new Date();
    const chosenDate = payload.date
      ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    const qiAfterApprove = Number((prevQi - payload.approvedQty).toFixed(2));
    const finalQi = Number((qiAfterApprove - payload.rejectedQty).toFixed(2));
    const nextStock = Number((prevStock + payload.approvedQty).toFixed(2));
    const nextBloc = Number((prevBloc + payload.rejectedQty).toFixed(2));

    const newTxns: Transaction[] = [];
    const effectiveUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);

    if (payload.approvedQty > 0) {
      const approvedValue = payload.approvedQty * effectiveUnitPrice;
      newTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'QUALITY_APPROVAL',
        movementCode: '321',
        factoryLocation: loc,
        fromLocation: `${loc} / QUAL INS`,
        toLocation: `${loc} / UNRESTRICTED`,
        materialId: target.id,
        sku: target.sku,
        materialName: target.name,
        quantity: payload.approvedQty,
        unit: target.unit,
        previousStock: prevStock,
        resultingStock: nextStock,
        qiPrevious: prevQi,
        qiResulting: qiAfterApprove,
        unitPrice: effectiveUnitPrice,
        reference: payload.reference.trim(),
        counterparty: `${loc} Quality Approval → UNRESTRICTED`,
        batchOrLot: loc === 'MPKP' ? 'FQC-FG-APPROVED' : 'IQL-RM-APPROVED',
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: {
          'QC Inspection Slip No.': payload.reference.trim(),
          'Inspection Area': loc === 'MPKP' ? 'FG Area (MPKP)' : 'RM Area (MPKS)',
          'Approved Qty (321)': `${payload.approvedQty} ${target.unit}`,
          ...(payload.rejectedQty > 0
            ? { 'Rejected Qty (350)': `${payload.rejectedQty} ${target.unit}` }
            : {}),
        },
        remarks: `${payload.remarks} (+₹${approvedValue.toFixed(2)} moved to ${loc} / UNRESTRICTED)`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    }

    if (payload.rejectedQty > 0) {
      const rejectedValue = payload.rejectedQty * effectiveUnitPrice;
      newTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'QUALITY_APPROVAL',
        movementCode: '350',
        factoryLocation: loc,
        fromLocation: `${loc} / QUAL INS`,
        toLocation: `${loc} / BLOC LOC`,
        materialId: target.id,
        sku: target.sku,
        materialName: target.name,
        quantity: payload.rejectedQty,
        unit: target.unit,
        previousStock: nextStock,
        resultingStock: nextStock,
        qiPrevious: qiAfterApprove,
        qiResulting: finalQi,
        blocLocPrevious: prevBloc,
        blocLocResulting: nextBloc,
        unitPrice: effectiveUnitPrice,
        rejectedQty: payload.rejectedQty,
        reference: payload.reference.trim(),
        counterparty: `${loc} Quality Rejection → BLOC LOC`,
        batchOrLot: loc === 'MPKP' ? 'FQC-FG-REJECTED' : 'IQL-RM-REJECTED',
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: {
          'QC Inspection Slip No.': payload.reference.trim(),
          'Inspection Area': loc === 'MPKP' ? 'FG Area (MPKP)' : 'RM Area (MPKS)',
          ...(payload.approvedQty > 0
            ? { 'Approved Qty (321)': `${payload.approvedQty} ${target.unit}` }
            : {}),
          'Rejected Qty (350)': `${payload.rejectedQty} ${target.unit}`,
        },
        remarks: `${payload.remarks} (+₹${rejectedValue.toFixed(2)} moved to ${loc} / BLOC LOC)`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    }

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(loc === 'MPKP'
                ? {
                    mpkpUnrestrictedQty: nextStock,
                    mpkpQualInsQty: finalQi,
                    mpkpBlocLocQty: nextBloc,
                  }
                : {
                    currentStock: nextStock,
                    qualityInspectionQty: finalQi,
                    blocLocQty: nextBloc,
                  }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [...newTxns.reverse(), ...prev.transactions],
    }));

    const detailParts: string[] = [];
    if (payload.approvedQty > 0) {
      detailParts.push(
        `+${payload.approvedQty} ${target.unit} → ${loc} / UNRESTRICTED (+₹${(
          payload.approvedQty * effectiveUnitPrice
        ).toLocaleString('en-IN', { maximumFractionDigits: 2 })})`
      );
    }
    if (payload.rejectedQty > 0) {
      detailParts.push(`${payload.rejectedQty} ${target.unit} → ${loc} / BLOC LOC`);
    }

    pushToast(
      payload.approvedQty > 0 ? 'success' : 'warning',
      payload.approvedQty > 0
        ? `321 Quality Approved (${loc}) · ${target.sku}`
        : `350 Quality Rejected (${loc}) · ${target.sku}`,
      detailParts.join(' · ')
    );

    return { ok: true };
  };

  const handleConfirmRejectMaterial = (materialId: string, qty: number, reason: string) => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'store', 'quality')) {
      return;
    }
    const target = store.materials.find((m) => m.id === materialId);
    if (!target || qty <= 0 || qty > target.currentStock) return;

    const now = new Date().toISOString();
    const prevBloc = target.blocLocQty || 0;
    const nextStock = Number((target.currentStock - qty).toFixed(2));
    const nextBlocLocQty = Number((prevBloc + qty).toFixed(2));

    const rejectTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp: now,
      type: 'STORE_MOVEMENT',
      movementCode: '344',
      factoryLocation: 'MPKS',
      fromLocation: 'MPKS / UNRESTRICTED',
      toLocation: 'MPKS / BLOC LOC',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: qty,
      unit: target.unit,
      previousStock: target.currentStock,
      resultingStock: nextStock,
      blocLocPrevious: prevBloc,
      blocLocResulting: nextBlocLocQty,
      reference: `REJ-${now.slice(0, 10).replace(/-/g, '')}`,
      counterparty: 'MPKS Bloc Loc · Internal Quarantine Hold',
      batchOrLot: 'QC-REJECTION',
      remarks: `${reason} (MPKS Bloc Loc Value +₹${(qty * target.unitPrice).toFixed(2)})`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              currentStock: nextStock,
              blocLocQty: nextBlocLocQty,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: now,
            }
          : m
      ),
      transactions: [rejectTxn, ...prev.transactions],
    }));

    pushToast(
      'warning',
      'Moved Rejected Stock → MPKS / BLOC LOC',
      `${target.sku}: ${qty} ${target.unit} rejected (MPKS Bloc Loc: ${nextBlocLocQty} ${target.unit})`
    );
    setRejectingMaterial(null);
  };

  const handleStoreMoveToBlocLoc = (payload: {
    materialId: string;
    location?: FactoryLocationCode;
    quantity: number;
    reference: string;
    holdCategory: string;
    date: string;
    remarks: string;
    direction?: 'to_bloc' | 'to_store';
    fromReturn?: boolean;
  }): { ok: boolean; error?: string } => {
    const loc: FactoryLocationCode = payload.location || 'MPKS';
    if (!activeUser) {
      return { ok: false, error: 'Sign in required.' };
    }
    const roleAllowedForLoc =
      hasRoleOrAdmin(activeUser.roles, 'quality') ||
      (hasRole(activeUser.roles, 'store') && loc === 'MPKS') ||
      (hasRole(activeUser.roles, 'production') && loc === 'MPKP') ||
      (hasRole(activeUser.roles, 'warehouse') && loc === 'MPKW');

    if (!roleAllowedForLoc) {
      return {
        ok: false,
        error: `Your department cannot post 344/343 movements inside ${loc}.`,
      };
    }

    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const isReverse = payload.direction === 'to_store';
    const isFromReturn = loc === 'MPKW' && Boolean(payload.fromReturn);

    const prevUnrestricted =
      loc === 'MPKS'
        ? target.currentStock
        : loc === 'MPKP'
          ? target.mpkpUnrestrictedQty || 0
          : target.mpkwUnrestrictedQty || 0;
    const prevBloc =
      loc === 'MPKS'
        ? target.blocLocQty || 0
        : loc === 'MPKP'
          ? target.mpkpBlocLocQty || 0
          : target.mpkwBlocLocQty || 0;
    const prevReturn = loc === 'MPKW' ? target.mpkwReturnQty || 0 : 0;

    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return {
        ok: false,
        error: isReverse
          ? 'Release quantity must be greater than zero.'
          : 'Hold quantity must be greater than zero.',
      };
    }

    if (isFromReturn) {
      if (prevReturn <= 0) {
        return { ok: false, error: `No customer return balance in MPKW / RETURN for ${target.sku}.` };
      }
      if (payload.quantity > prevReturn) {
        return {
          ok: false,
          error: `Quantity exceeds MPKW / RETURN balance (${prevReturn} ${target.unit}).`,
        };
      }
    } else if (isReverse) {
      if (prevBloc <= 0) {
        return { ok: false, error: `No quantity held in ${loc} / BLOC LOC for ${target.sku}.` };
      }
      if (payload.quantity > prevBloc) {
        return {
          ok: false,
          error: `Release quantity exceeds ${loc} / BLOC LOC balance (${prevBloc} ${target.unit}).`,
        };
      }
    } else if (payload.quantity > prevUnrestricted) {
      return {
        ok: false,
        error: `Quantity exceeds available ${loc} / UNRESTRICTED stock (${prevUnrestricted} ${target.unit}).`,
      };
    }

    const now = new Date();
    const chosenDate = payload.date ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`) : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    let nextUnrestricted = prevUnrestricted;
    let nextBloc = prevBloc;
    let nextReturn = prevReturn;
    let fromLocation = '';
    let toLocation = '';

    if (isFromReturn) {
      nextReturn = Number((prevReturn - payload.quantity).toFixed(2));
      if (isReverse) {
        // 343: MPKW / RETURN -> MPKW / UNRESTRICTED
        nextUnrestricted = Number((prevUnrestricted + payload.quantity).toFixed(2));
        fromLocation = 'MPKW / RETURN';
        toLocation = 'MPKW / UNRESTRICTED';
      } else {
        // 344: MPKW / RETURN -> MPKW / BLOC LOC
        nextBloc = Number((prevBloc + payload.quantity).toFixed(2));
        fromLocation = 'MPKW / RETURN';
        toLocation = 'MPKW / BLOC LOC';
      }
    } else if (isReverse) {
      nextUnrestricted = Number((prevUnrestricted + payload.quantity).toFixed(2));
      nextBloc = Number((prevBloc - payload.quantity).toFixed(2));
      fromLocation = `${loc} / BLOC LOC`;
      toLocation = `${loc} / UNRESTRICTED`;
    } else {
      nextUnrestricted = Number((prevUnrestricted - payload.quantity).toFixed(2));
      nextBloc = Number((prevBloc + payload.quantity).toFixed(2));
      fromLocation = `${loc} / UNRESTRICTED`;
      toLocation = `${loc} / BLOC LOC`;
    }

    const moveUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
    const moveTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'STORE_MOVEMENT',
      movementCode: isReverse ? '343' : '344',
      factoryLocation: loc,
      fromLocation,
      toLocation,
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: payload.quantity,
      unit: target.unit,
      previousStock: prevUnrestricted,
      resultingStock: nextUnrestricted,
      blocLocPrevious: prevBloc,
      blocLocResulting: nextBloc,
      unitPrice: moveUnitPrice,
      reference: payload.reference,
      counterparty: isFromReturn
        ? isReverse
          ? `MPKW Return Released → UNRESTRICTED · ${payload.holdCategory}`
          : `MPKW Return Blocked → BLOC LOC · ${payload.holdCategory}`
        : isReverse
          ? `${loc} Bloc Loc Release · ${payload.holdCategory}`
          : `${loc} Bloc Loc Hold · ${payload.holdCategory}`,
      batchOrLot: isFromReturn
        ? isReverse
          ? 'MPKW-RET-RELEASE'
          : 'MPKW-RET-BLOCK'
        : isReverse
          ? `${loc}-BLOC-RELEASE`
          : `${loc}-BLOC-HOLD`,
      documentDate: payload.date || undefined,
      userRemarks: payload.remarks.trim() || undefined,
      extraDetails: {
        'Reference Slip No.': payload.reference.trim(),
        [isReverse ? 'Release Reason' : 'Hold Category']: payload.holdCategory,
        'Factory Location': loc,
        'Movement Path': `${fromLocation} → ${toLocation}`,
      },
      remarks: `${payload.remarks} (${fromLocation} → ${toLocation} · Value ₹${(
        payload.quantity * moveUnitPrice
      ).toFixed(2)})`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(loc === 'MPKS'
                ? { currentStock: nextUnrestricted, blocLocQty: nextBloc }
                : loc === 'MPKP'
                  ? { mpkpUnrestrictedQty: nextUnrestricted, mpkpBlocLocQty: nextBloc }
                  : {
                      mpkwUnrestrictedQty: nextUnrestricted,
                      mpkwBlocLocQty: nextBloc,
                      mpkwReturnQty: nextReturn,
                    }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [moveTxn, ...prev.transactions],
    }));

    pushToast(
      isReverse ? 'success' : 'warning',
      isReverse ? `343 Released (${fromLocation} → ${toLocation})` : `344 Blocked (${fromLocation} → ${toLocation})`,
      `${target.sku}: ${payload.quantity} ${target.unit}`
    );
    return { ok: true };
  };

  const handleReturnToSupplier = (payload: {
    materialId: string;
    quantity: number;
    supplier: string;
    reference: string;
    batchOrLot: string;
    date?: string;
    remarks: string;
  }): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'store')) {
      return {
        ok: false,
        error: 'Only Store Department or Admin can execute 122 Vendor Return dispatches.',
      };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected raw material no longer exists.' };
    }
    const prevBloc = target.blocLocQty || 0;
    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return { ok: false, error: 'Return quantity must be greater than zero.' };
    }
    if (payload.quantity > prevBloc) {
      return {
        ok: false,
        error: `Return quantity exceeds MPKS / BLOC LOC rejected balance (${prevBloc} ${target.unit}).`,
      };
    }

    const now = new Date();
    const chosenDate = payload.date ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`) : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();
    const nextBloc = Number((prevBloc - payload.quantity).toFixed(2));

    const returnTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'SUPPLIER_RETURN',
      movementCode: '122',
      factoryLocation: 'MPKS',
      fromLocation: 'MPKS / BLOC LOC',
      toLocation: 'VENDOR',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: payload.quantity,
      unit: target.unit,
      previousStock: target.currentStock,
      resultingStock: target.currentStock,
      blocLocPrevious: prevBloc,
      blocLocResulting: nextBloc,
      unitPrice: target.unitPrice,
      reference: payload.reference,
      counterparty: payload.supplier,
      batchOrLot: payload.batchOrLot,
      documentDate: payload.date || undefined,
      userRemarks: payload.remarks.trim() || undefined,
      extraDetails: {
        'Debit Note / Return Challan #': payload.reference.trim(),
        'Supplier Name': payload.supplier.trim(),
        ...(payload.batchOrLot.trim() ? { 'Batch / Lot No.': payload.batchOrLot.trim() } : {}),
      },
      remarks: `${payload.remarks} (Returned Value ₹${(payload.quantity * target.unitPrice).toFixed(
        2
      )})`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              blocLocQty: nextBloc,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [returnTxn, ...prev.transactions],
    }));

    pushToast(
      'info',
      '122 Returned to Vendor (MPKS / BLOC LOC → VENDOR)',
      `${target.sku}: ${payload.quantity} ${target.unit} dispatched to ${payload.supplier}`
    );
    return { ok: true };
  };

  const handleFgMovement = (payload: FgMovementPayload): { ok: boolean; error?: string } => {
    if (!activeUser) {
      return { ok: false, error: 'Sign in required.' };
    }
    if (payload.action === '131' && !hasRoleOrAdmin(activeUser.roles, 'production')) {
      return {
        ok: false,
        error: 'Only Production Department or Admin can post 131 FG Receipts to MPKP / QUAL INS.',
      };
    }
    if (payload.action === '311' && !hasRoleOrAdmin(activeUser.roles, 'production', 'warehouse')) {
      return {
        ok: false,
        error: 'Only Production, Warehouse, or Admin can transfer 311 FG from MPKP to MPKW.',
      };
    }

    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return { ok: false, error: 'Quantity must be greater than zero.' };
    }
    if (!payload.reference.trim()) {
      return { ok: false, error: 'Production Order / Transfer Slip reference is required.' };
    }

    const now = new Date();
    const chosenDate = payload.date ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`) : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    if (payload.action === '131') {
      if (!isFinishedGood(target)) {
        return {
          ok: false,
          error: `MPKP / QUAL INS is strictly ONLY FOR FG. ${target.sku} is classified as RM.`,
        };
      }
      const prevQi = target.mpkpQualInsQty || 0;
      const nextQi = Number((prevQi + payload.quantity).toFixed(2));
      const mpkpUnres = target.mpkpUnrestrictedQty || 0;

      const fgUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
      const fgTxn: Transaction = {
        id: createUniqueId('TXN'),
        timestamp,
        type: 'FG_MOVEMENT',
        movementCode: '131',
        factoryLocation: 'MPKP',
        fromLocation: 'PRODUCTION LINE',
        toLocation: 'MPKP / QUAL INS',
        materialId: target.id,
        sku: target.sku,
        materialName: target.name,
        quantity: payload.quantity,
        unit: target.unit,
        previousStock: mpkpUnres,
        resultingStock: mpkpUnres,
        qiPrevious: prevQi,
        qiResulting: nextQi,
        unitPrice: fgUnitPrice,
        reference: payload.reference.trim(),
        counterparty: 'Production Line → MPKP / QUAL INS (FG)',
        batchOrLot: payload.batchOrLot.trim() || 'FG-PROD-LOT',
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: {
          'Production Order / WO #': payload.reference.trim(),
          'Batch / Lot No.': payload.batchOrLot.trim() || 'FG-PROD-LOT',
          'Destination Queue': 'MPKP / QUAL INS (Pending FQC)',
        },
        remarks: `${payload.remarks.trim()} (Awaiting FQC 321 Approval · Value ₹${(
          payload.quantity * fgUnitPrice
        ).toFixed(2)})`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      };

      setStore((prev) => ({
        ...prev,
        materials: prev.materials.map((m) =>
          m.id === target.id
            ? {
                ...m,
                mpkpQualInsQty: nextQi,
                lastUpdatedBy: activeUser.name,
                lastUpdatedAt: timestamp,
              }
            : m
        ),
        transactions: [fgTxn, ...prev.transactions],
      }));

      pushToast(
        'success',
        `131 FG Posted → MPKP / QUAL INS`,
        `${target.sku}: +${payload.quantity} ${target.unit} queued for Quality Dept FQC (321/350)`
      );
      return { ok: true };
    }

    // 311: MPKP / UNRESTRICTED -> MPKW / UNRESTRICTED
    const prevMpkp = target.mpkpUnrestrictedQty || 0;
    const prevMpkw = target.mpkwUnrestrictedQty || 0;
    if (payload.quantity > prevMpkp) {
      return {
        ok: false,
        error: `Transfer quantity exceeds MPKP / UNRESTRICTED balance (${prevMpkp} ${target.unit}).`,
      };
    }

    const nextMpkp = Number((prevMpkp - payload.quantity).toFixed(2));
    const nextMpkw = Number((prevMpkw + payload.quantity).toFixed(2));

    const transferTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'FG_MOVEMENT',
      movementCode: '311',
      factoryLocation: 'MPKP',
      fromLocation: 'MPKP / UNRESTRICTED',
      toLocation: 'MPKW / UNRESTRICTED',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: payload.quantity,
      unit: target.unit,
      previousStock: prevMpkp,
      resultingStock: nextMpkp,
      unitPrice: resolveMaterialUnitPrice(target, fgSalesPriceMap),
      reference: payload.reference.trim(),
      counterparty: 'MPKP Production → MPKW Warehouse',
      batchOrLot: payload.batchOrLot.trim() || 'FG-XFER-MPKW',
      documentDate: payload.date || undefined,
      userRemarks: payload.remarks.trim() || undefined,
      extraDetails: {
        'Transfer Slip No.': payload.reference.trim(),
        'Batch / Lot No.': payload.batchOrLot.trim() || 'FG-XFER-MPKW',
        'MPKW Unrestricted Balance': `${prevMpkw} → ${nextMpkw} ${target.unit}`,
      },
      remarks: `${payload.remarks.trim()} (MPKW Unrestricted: ${prevMpkw} → ${nextMpkw} ${target.unit})`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              mpkpUnrestrictedQty: nextMpkp,
              mpkwUnrestrictedQty: nextMpkw,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [transferTxn, ...prev.transactions],
    }));

    pushToast(
      'success',
      `311 FG Transferred (MPKP → MPKW)`,
      `${target.sku}: ${payload.quantity} ${target.unit} moved into MPKW / UNRESTRICTED`
    );
    return { ok: true };
  };

  const handleWarehouseInward = (
    payload: WarehouseInwardPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'warehouse')) {
      return {
        ok: false,
        error: 'Only Warehouse Department (MPKW) or Admin can post 101 Vendor Inward receipts.',
      };
    }
    if (!payload.reference.trim()) {
      return { ok: false, error: 'Challan / Invoice Number is required.' };
    }
    if (!payload.supplier.trim()) {
      return { ok: false, error: 'Supplier Name is required.' };
    }
    if (payload.items.length === 0) {
      return { ok: false, error: 'Add at least one item to receive.' };
    }

    const now = new Date();
    const chosenDate = payload.date
      ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime())
      ? now.toISOString()
      : chosenDate.toISOString();
    const materialsById = new Map(store.materials.map((material) => [material.id, material]));
    const materialsBySku = new Map(
      store.materials.map((material) => [material.sku.trim().toUpperCase(), material])
    );
    const seenSkus = new Set<string>();
    const newMaterials: RawMaterial[] = [];
    const updatedMaterials = new Map<string, RawMaterial>();
    const transactions: Transaction[] = [];

    for (let i = 0; i < payload.items.length; i += 1) {
      const item = payload.items[i];
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        return { ok: false, error: `Line ${i + 1}: Quantity must be greater than zero.` };
      }
      if (!Number.isFinite(item.invoiceUnitPrice) || item.invoiceUnitPrice < 0) {
        return { ok: false, error: `Line ${i + 1}: Invoice price must be zero or positive.` };
      }

      const custom = item.customMaterial;
      const sku = (custom?.sku || '').trim().toUpperCase();
      const skuKey = (custom?.sku || materialsById.get(item.materialId || '')?.sku || '')
        .trim()
        .toUpperCase();
      if (!skuKey) {
        return { ok: false, error: `Line ${i + 1}: Material or custom item code is required.` };
      }
      if (seenSkus.has(skuKey)) {
        return { ok: false, error: `Line ${i + 1} (${skuKey}): Duplicate item code in receipt.` };
      }
      seenSkus.add(skuKey);

      let target = item.materialId ? materialsById.get(item.materialId) : undefined;
      if (custom) {
        target = materialsBySku.get(sku) || target;
        if (!sku || !custom.name.trim()) {
          return { ok: false, error: `Line ${i + 1}: Custom item code and description are required.` };
        }
      }
      if (!target && !custom) {
        return { ok: false, error: `Line ${i + 1}: Selected material no longer exists.` };
      }
      if (!target && custom) {
        target = {
          id: createUniqueId('MAT'),
          sku,
          name: custom.name.trim(),
          grade: 'Custom FG (Vendor Inward)',
          materialCategory: 'FG',
          currentStock: 0,
          qualityInspectionQty: 0,
          blocLocQty: 0,
          mpkpUnrestrictedQty: 0,
          mpkpQualInsQty: 0,
          mpkpBlocLocQty: 0,
          mpkwUnrestrictedQty: 0,
          mpkwReserveQty: 0,
          mpkwBlocLocQty: 0,
          mpkwReturnQty: 0,
          mpkwReworkQty: 0,
          unit: custom.unit,
          minReorderLevel: 0,
          binLocation: 'MPKW',
          unitPrice: item.invoiceUnitPrice,
          lastUpdatedBy: activeUser.name,
          lastUpdatedAt: timestamp,
        };
        newMaterials.push(target);
        materialsById.set(target.id, target);
        materialsBySku.set(sku, target);
      }

      if (!target) {
        return { ok: false, error: `Line ${i + 1}: Unable to resolve the received item.` };
      }
      const resolvedTarget = target;
      const current = updatedMaterials.get(resolvedTarget.id) || resolvedTarget;
      const previousStock = current.mpkwUnrestrictedQty || 0;
      const resultingStock = Number((previousStock + item.quantity).toFixed(2));
      const unitPrice = Number(item.invoiceUnitPrice.toFixed(2));
      const batchOrLot = (item.batchOrLot || '').trim();
      const receivedMaterial: RawMaterial = {
        ...current,
        mpkwUnrestrictedQty: resultingStock,
        unitPrice,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: timestamp,
      };
      updatedMaterials.set(resolvedTarget.id, receivedMaterial);

      transactions.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'INWARD',
        movementCode: '101',
        factoryLocation: 'MPKW',
        fromLocation: 'VENDOR',
        toLocation: 'MPKW / UNRESTRICTED',
        materialId: resolvedTarget.id,
        sku: resolvedTarget.sku,
        materialName: resolvedTarget.name,
        quantity: item.quantity,
        unit: resolvedTarget.unit,
        previousStock,
        resultingStock,
        previousUnitPrice: current.unitPrice,
        unitPrice,
        reference: payload.reference.trim(),
        counterparty: payload.supplier.trim(),
        batchOrLot,
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: {
          'Challan / Invoice No.': payload.reference.trim(),
          'Supplier Name': payload.supplier.trim(),
          'Receipt Location': 'MPKW / UNRESTRICTED',
          'Invoice Rate': `₹${unitPrice.toFixed(2)} / ${resolvedTarget.unit}`,
          ...(batchOrLot ? { 'Batch / Lot No.': batchOrLot } : {}),
          ...(newMaterials.some((material) => material.id === resolvedTarget.id)
            ? { 'Added to Material List': 'Yes (Custom Item)' }
            : {}),
        },
        remarks: [
          payload.remarks.trim(),
          `Vendor inward posted directly to MPKW / UNRESTRICTED`,
          `Invoice Rate: ₹${unitPrice.toFixed(2)}/${resolvedTarget.unit}`,
        ]
          .filter(Boolean)
          .join(' · '),
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    }

    setStore((prev) => ({
      ...prev,
      materials: [
        ...prev.materials.map((material) => updatedMaterials.get(material.id) || material),
        ...newMaterials
          .map((material) => updatedMaterials.get(material.id) || material)
          .filter((material) => !prev.materials.some((existing) => existing.id === material.id)),
      ],
      transactions: [...transactions.reverse(), ...prev.transactions],
    }));
    pushToast(
      'success',
      '101 Vendor Inward Posted → MPKW / UNRESTRICTED',
      `${payload.reference.trim()} · ${transactions.length} item(s) received from ${payload.supplier.trim()}`
    );
    return { ok: true };
  };

  const handleWarehouseMovement = (
    payload: WarehouseMovementPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'warehouse')) {
      return {
        ok: false,
        error: 'Only Warehouse Department (MPKW) or Admin can post 601/651 Warehouse movements.',
      };
    }

    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return { ok: false, error: 'Quantity must be greater than zero.' };
    }
    if (!payload.reference.trim()) {
      return { ok: false, error: 'Delivery / Return document reference is required.' };
    }
    if (!payload.customer.trim()) {
      return { ok: false, error: 'Customer / Distributor name is required.' };
    }

    const customSkuClean = (payload.customFg?.sku || '').trim().toUpperCase();
    const customNameClean = (payload.customFg?.name || '').trim();
    const customUnit = payload.customFg?.unit || 'Pcs';

    let target = payload.materialId
      ? store.materials.find((m) => m.id === payload.materialId)
      : undefined;
    if (!target && payload.action === '651' && customSkuClean) {
      target = store.materials.find((m) => m.sku.trim().toUpperCase() === customSkuClean);
    }

    if (!target && payload.action === '601') {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    if (!target && payload.action === '651') {
      if (!customSkuClean || !customNameClean) {
        return { ok: false, error: 'Enter Custom FG Code and Description for customer return.' };
      }
    }

    const now = new Date();
    const chosenDate = payload.date ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`) : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    const transporterClean = (payload.transporterName || '').trim();
    const lrNoClean = (payload.lrNumber || '').trim();
    const logisticsNote = [
      transporterClean ? `Transport: ${transporterClean}` : '',
      lrNoClean ? `LR: ${lrNoClean}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    if (payload.action === '601' && target) {
      const prevMpkw = target.mpkwUnrestrictedQty || 0;
      const prevReserve = target.mpkwReserveQty || 0;
      const dispatchFromReserve = payload.source === 'RESERVE';
      if (dispatchFromReserve) {
        if (payload.quantity > prevReserve) {
          return {
            ok: false,
            error: `Dispatch quantity exceeds MPKW / RESERVE balance (${prevReserve} ${target.unit}).`,
          };
        }
        const customerLower = payload.customer.trim().toLowerCase();
        let remaining = Number(payload.quantity.toFixed(2));
        const currentReservations = [...(target.mpkwReservations || [])];
        const updatedReservations: WarehouseReservation[] = [];

        // First deduct from reservations matching the dispatched customer
        const matchingIndices: number[] = [];
        const otherIndices: number[] = [];
        currentReservations.forEach((r, idx) => {
          if (r.customer.trim().toLowerCase() === customerLower) {
            matchingIndices.push(idx);
          } else {
            otherIndices.push(idx);
          }
        });

        const deductions = new Map<number, number>();
        for (const idx of [...matchingIndices, ...otherIndices]) {
          if (remaining <= 0) break;
          const availInEntry = currentReservations[idx].qty;
          const take = Math.min(availInEntry, remaining);
          deductions.set(idx, Number(take.toFixed(2)));
          remaining = Number((remaining - take).toFixed(2));
        }

        currentReservations.forEach((r, idx) => {
          const deducted = deductions.get(idx) || 0;
          const nextEntryQty = Number((r.qty - deducted).toFixed(2));
          if (nextEntryQty > 0) {
            updatedReservations.push({
              ...r,
              qty: nextEntryQty,
              updatedBy: activeUser.name,
              updatedAt: timestamp,
            });
          }
        });

        const nextReserve = Number((prevReserve - payload.quantity).toFixed(2));
        const resUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
        const dispatchExtraDetails: Record<string, string> = {
          'Invoice / Dispatch Challan #': payload.reference.trim(),
          'Customer Name': payload.customer.trim(),
          'Dispatch Stock Source': 'MPKW / RESERVE',
          'Batch / Lot No.': payload.batchOrLot.trim() || 'RESERVE-DISPATCH',
          ...(transporterClean ? { Transportation: transporterClean } : {}),
          ...(lrNoClean ? { 'LR No.': lrNoClean } : {}),
        };
        const dispatchTxn: Transaction = {
          id: createUniqueId('TXN'),
          timestamp,
          type: 'WAREHOUSE_MOVEMENT',
          movementCode: '601',
          factoryLocation: 'MPKW',
          fromLocation: 'MPKW / RESERVE',
          toLocation: 'CUSTOMER',
          materialId: target.id,
          sku: target.sku,
          materialName: target.name,
          quantity: payload.quantity,
          unit: target.unit,
          previousStock: prevReserve,
          resultingStock: nextReserve,
          unitPrice: resUnitPrice,
          reference: payload.reference.trim(),
          counterparty: payload.customer.trim(),
          batchOrLot: payload.batchOrLot.trim() || 'RESERVE-DISPATCH',
          transporterName: transporterClean || undefined,
          lrNumber: lrNoClean || undefined,
          documentDate: payload.date || undefined,
          userRemarks: payload.remarks.trim() || undefined,
          extraDetails: dispatchExtraDetails,
          remarks: `${payload.remarks.trim()} (From MPKW Reserve${
            logisticsNote ? ` · ${logisticsNote}` : ''
          } · Value ₹${(payload.quantity * resUnitPrice).toFixed(2)})`,
          operatorName: activeUser.name,
          operatorRole: activeUser.role,
        };

        setStore((prev) => ({
          ...prev,
          materials: prev.materials.map((m) =>
            m.id === target!.id
              ? {
                  ...m,
                  mpkwReserveQty: nextReserve,
                  mpkwReservations: updatedReservations,
                  lastUpdatedBy: activeUser.name,
                  lastUpdatedAt: timestamp,
                }
              : m
          ),
          transactions: [dispatchTxn, ...prev.transactions],
        }));

        pushToast(
          'success',
          `601 Reserved Dispatch (MPKW / RESERVE → CUSTOMER)`,
          `${target.sku}: ${payload.quantity} ${target.unit} dispatched to ${payload.customer.trim()}`
        );
        return { ok: true };
      }

      if (payload.quantity > prevMpkw) {
        return {
          ok: false,
          error: `Dispatch quantity exceeds MPKW / UNRESTRICTED balance (${prevMpkw} ${target.unit}).`,
        };
      }
      const nextMpkw = Number((prevMpkw - payload.quantity).toFixed(2));
      const dispUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
      const dispatchExtraDetails: Record<string, string> = {
        'Invoice / Dispatch Challan #': payload.reference.trim(),
        'Customer Name': payload.customer.trim(),
        'Dispatch Stock Source': 'MPKW / UNRESTRICTED',
        'Batch / Lot No.': payload.batchOrLot.trim() || 'CUST-DISPATCH',
        ...(transporterClean ? { Transportation: transporterClean } : {}),
        ...(lrNoClean ? { 'LR No.': lrNoClean } : {}),
      };
      const dispatchTxn: Transaction = {
        id: createUniqueId('TXN'),
        timestamp,
        type: 'WAREHOUSE_MOVEMENT',
        movementCode: '601',
        factoryLocation: 'MPKW',
        fromLocation: 'MPKW / UNRESTRICTED',
        toLocation: 'CUSTOMER',
        materialId: target.id,
        sku: target.sku,
        materialName: target.name,
        quantity: payload.quantity,
        unit: target.unit,
        previousStock: prevMpkw,
        resultingStock: nextMpkw,
        unitPrice: dispUnitPrice,
        reference: payload.reference.trim(),
        counterparty: payload.customer.trim(),
        batchOrLot: payload.batchOrLot.trim() || 'CUST-DISPATCH',
        transporterName: transporterClean || undefined,
        lrNumber: lrNoClean || undefined,
        documentDate: payload.date || undefined,
        userRemarks: payload.remarks.trim() || undefined,
        extraDetails: dispatchExtraDetails,
        remarks: `${payload.remarks.trim()} (${
          logisticsNote ? `${logisticsNote} · ` : ''
        }Dispatch Value ₹${(payload.quantity * dispUnitPrice).toFixed(2)})`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      };

      setStore((prev) => ({
        ...prev,
        materials: prev.materials.map((m) =>
          m.id === target!.id
            ? {
                ...m,
                mpkwUnrestrictedQty: nextMpkw,
                lastUpdatedBy: activeUser.name,
                lastUpdatedAt: timestamp,
              }
            : m
        ),
        transactions: [dispatchTxn, ...prev.transactions],
      }));

      pushToast(
        'success',
        `601 Customer Dispatch (MPKW → CUSTOMER)`,
        `${target.sku}: ${payload.quantity} ${target.unit} dispatched to ${payload.customer.trim()}`
      );
      return { ok: true };
    }

    // 651: CUSTOMER -> MPKW / RETURN (supports both existing catalog FGs and new Custom FGs)
    const fallbackPrice = target ? resolveMaterialUnitPrice(target, fgSalesPriceMap) : 0;
    const invoicePrice =
      typeof payload.invoiceUnitPrice === 'number' &&
      Number.isFinite(payload.invoiceUnitPrice) &&
      payload.invoiceUnitPrice > 0
        ? Number(payload.invoiceUnitPrice.toFixed(2))
        : fallbackPrice;
    if (!Number.isFinite(invoicePrice) || invoicePrice <= 0) {
      return {
        ok: false,
        error: 'Invoice Price (₹) must be greater than zero to calculate Customer Return Value.',
      };
    }

    const isNewCustomFg = !target;
    const resolvedMaterialId = target ? target.id : createUniqueId('MAT');
    const resolvedSku = target ? target.sku : customSkuClean;
    const resolvedName = target ? target.name : customNameClean;
    const resolvedUnit = target ? target.unit : customUnit;
    const prevReturn = target ? target.mpkwReturnQty || 0 : 0;
    const nextReturn = Number((prevReturn + payload.quantity).toFixed(2));
    const returnValue = Number((payload.quantity * invoicePrice).toFixed(2));

    const returnTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'WAREHOUSE_MOVEMENT',
      movementCode: '651',
      factoryLocation: 'MPKW',
      fromLocation: 'CUSTOMER',
      toLocation: 'MPKW / RETURN',
      materialId: resolvedMaterialId,
      sku: resolvedSku,
      materialName: resolvedName,
      quantity: payload.quantity,
      unit: resolvedUnit,
      previousStock: prevReturn,
      resultingStock: nextReturn,
      unitPrice: invoicePrice,
      reference: payload.reference.trim(),
      counterparty: payload.customer.trim(),
      batchOrLot: payload.batchOrLot.trim() || 'CUST-RETURN',
      documentDate: payload.date || undefined,
      userRemarks: payload.remarks.trim() || undefined,
      extraDetails: {
        'Return Note / RMA #': payload.reference.trim(),
        'Customer Name': payload.customer.trim(),
        'Invoice Unit Price': formatCurrencyINR(invoicePrice),
        'Customer Return Value': formatCurrencyINR(returnValue),
        'Batch / Lot No.': payload.batchOrLot.trim() || 'CUST-RETURN',
        ...(isNewCustomFg ? { 'Added to Material List': 'Yes (Custom FG)' } : {}),
      },
      remarks: `${payload.remarks.trim()} (Return Value ₹${returnValue.toFixed(
        2
      )} @ ₹${invoicePrice.toFixed(2)}/${resolvedUnit} · MPKW / RETURN: ${prevReturn} → ${nextReturn} ${resolvedUnit}${
        isNewCustomFg ? ' · Added to Material List' : ''
      })`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => {
      const existingInPrev =
        prev.materials.find((m) => m.id === resolvedMaterialId) ||
        prev.materials.find((m) => m.sku.trim().toUpperCase() === resolvedSku.trim().toUpperCase());

      if (existingInPrev) {
        const updatedReturnQty = Number(
          ((existingInPrev.mpkwReturnQty || 0) + payload.quantity).toFixed(2)
        );
        return {
          ...prev,
          materials: prev.materials.map((m) =>
            m.id === existingInPrev.id
              ? {
                  ...m,
                  mpkwReturnQty: updatedReturnQty,
                  unitPrice: m.unitPrice > 0 ? m.unitPrice : invoicePrice,
                  lastUpdatedBy: activeUser.name,
                  lastUpdatedAt: timestamp,
                }
              : m
          ),
          transactions: [
            {
              ...returnTxn,
              materialId: existingInPrev.id,
              previousStock: existingInPrev.mpkwReturnQty || 0,
              resultingStock: updatedReturnQty,
            },
            ...prev.transactions,
          ],
        };
      }

      const newCustomFgMaterial: RawMaterial = {
        id: resolvedMaterialId,
        sku: resolvedSku,
        name: resolvedName,
        grade: 'Custom FG (Customer Return)',
        materialCategory: 'FG',
        currentStock: 0,
        qualityInspectionQty: 0,
        blocLocQty: 0,
        mpkpUnrestrictedQty: 0,
        mpkpQualInsQty: 0,
        mpkpBlocLocQty: 0,
        mpkwUnrestrictedQty: 0,
        mpkwReserveQty: 0,
        mpkwBlocLocQty: 0,
        mpkwReturnQty: payload.quantity,
        mpkwReworkQty: 0,
        unit: resolvedUnit,
        minReorderLevel: 0,
        binLocation: 'MPKW-RET',
        unitPrice: invoicePrice,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: timestamp,
      };

      return {
        ...prev,
        materials: [newCustomFgMaterial, ...prev.materials],
        transactions: [returnTxn, ...prev.transactions],
      };
    });

    pushToast(
      'info',
      isNewCustomFg
        ? `651 Customer Return · Custom FG Added to Material List`
        : `651 Customer Return (CUSTOMER → MPKW / RETURN)`,
      `${resolvedSku}: +${payload.quantity} ${resolvedUnit} · Return Value ${formatCurrencyINR(
        returnValue
      )}`
    );
    return { ok: true };
  };

  const handleWarehouseRework = (
    payload: WarehouseReworkPayload
  ): { ok: boolean; error?: string } => {
    const canPerform =
      payload.action === 'rm_to_mpkw'
        ? Boolean(activeUser && hasRoleOrAdmin(activeUser.roles, 'warehouse', 'store'))
        : Boolean(activeUser && hasRoleOrAdmin(activeUser.roles, 'warehouse'));

    if (!activeUser || !canPerform) {
      return {
        ok: false,
        error:
          payload.action === 'rm_to_mpkw'
            ? 'Only Store (MPKS), Warehouse (MPKW), or Admin can transfer Raw Materials to Warehouse.'
            : 'Only Warehouse (MPKW) or Admin can post Warehouse Rework movements.',
      };
    }

    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return { ok: false, error: 'Quantity must be greater than zero.' };
    }
    if (!payload.reference.trim()) {
      return { ok: false, error: 'Document / Slip reference is required.' };
    }

    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }

    const qty = Number(payload.quantity.toFixed(4));
    const destSubLoc: 'UNRESTRICTED' | 'REWORK' =
      payload.targetSubLocation === 'UNRESTRICTED' ? 'UNRESTRICTED' : 'REWORK';

    let sourceAvail = 0;
    let sourceLabel = '';
    if (payload.action === 'unrestricted_to_rework') {
      sourceAvail = target.mpkwUnrestrictedQty || 0;
      sourceLabel = 'MPKW / UNRESTRICTED';
    } else if (payload.action === 'return_to_rework') {
      sourceAvail = target.mpkwReturnQty || 0;
      sourceLabel = 'MPKW / RETURN';
    } else if (payload.action === 'rework_to_unrestricted' || payload.action === 'rework_consume') {
      sourceAvail = target.mpkwReworkQty || 0;
      sourceLabel = 'MPKW / REWORK';
    } else {
      sourceAvail = target.currentStock || 0;
      sourceLabel = 'MPKS / UNRESTRICTED';
    }

    if (qty > sourceAvail + 0.0001) {
      return {
        ok: false,
        error: `Quantity exceeds ${sourceLabel} balance (${formatNumber(sourceAvail)} ${target.unit}).`,
      };
    }

    const now = new Date();
    const chosenDate = payload.date
      ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime())
      ? now.toISOString()
      : chosenDate.toISOString();

    const unitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
    const reasonClean = payload.reasonOrFgRef.trim();
    const remarksClean = payload.remarks.trim();
    const refClean = payload.reference.trim();
    const batchClean = payload.batchOrLot.trim();

    let movementCode: SapMovementCode = '311';
    let fromLocation = sourceLabel;
    let toLocation = 'MPKW / REWORK';
    let counterparty = 'MPKW Warehouse Rework';
    let toastTitle = '';
    let fgSkuExtracted: string | undefined;

    if (payload.action === 'unrestricted_to_rework') {
      movementCode = '311';
      fromLocation = 'MPKW / UNRESTRICTED';
      toLocation = 'MPKW / REWORK';
      counterparty = reasonClean || 'MPKW Rework Bay';
      toastTitle = '311 Rework Transfer (MPKW / UNRESTRICTED → MPKW / REWORK)';
    } else if (payload.action === 'return_to_rework') {
      movementCode = '311';
      fromLocation = 'MPKW / RETURN';
      toLocation = 'MPKW / REWORK';
      counterparty = reasonClean || 'Customer Return Rework';
      toastTitle = '311 Return to Rework (MPKW / RETURN → MPKW / REWORK)';
    } else if (payload.action === 'rework_to_unrestricted') {
      movementCode = '311';
      fromLocation = 'MPKW / REWORK';
      toLocation = 'MPKW / UNRESTRICTED';
      counterparty = reasonClean || 'MPKW Unrestricted (Ready for 601)';
      toastTitle = '311 Rework Cleared (MPKW / REWORK → MPKW / UNRESTRICTED)';
    } else if (payload.action === 'rm_to_mpkw') {
      movementCode = '311';
      fromLocation = 'MPKS / UNRESTRICTED';
      toLocation = `MPKW / ${destSubLoc}`;
      counterparty = reasonClean || `RM Transfer to MPKW / ${destSubLoc}`;
      toastTitle = `311 RM Transfer (MPKS / UNRESTRICTED → MPKW / ${destSubLoc})`;
    } else {
      movementCode = '263';
      fromLocation = 'MPKW / REWORK';
      toLocation = 'REWORK CONSUMED';
      counterparty = reasonClean || 'MPKW Rework Consumption';
      toastTitle = '263 Rework RM Consumed (MPKW / REWORK)';
      if (reasonClean) {
        fgSkuExtracted = reasonClean.split('·')[0].trim().toUpperCase();
      }
    }

    const extraDetails: Record<string, string> = {
      'Slip / Document #': refClean,
      'Movement Flow': `${fromLocation} → ${toLocation}`,
      ...(reasonClean
        ? {
            [payload.action === 'rework_consume' || payload.action === 'rm_to_mpkw'
              ? 'Target FG / Rework Ref'
              : 'Rework Note']: reasonClean,
          }
        : {}),
      ...(batchClean ? { 'Batch / Lot No.': batchClean } : {}),
    };

    const fullRemarks = [
      remarksClean,
      reasonClean && !remarksClean.includes(reasonClean) ? reasonClean : '',
      `(${fromLocation} → ${toLocation} · Value ${formatCurrencyINR(qty * unitPrice)})`,
    ]
      .filter(Boolean)
      .join(' · ');

    setStore((prev) => {
      const liveMat = prev.materials.find((m) => m.id === target.id);
      if (!liveMat) return prev;

      let prevSource = 0;
      let nextSource = 0;
      const patch: Partial<RawMaterial> = {
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: timestamp,
      };

      if (payload.action === 'unrestricted_to_rework') {
        prevSource = liveMat.mpkwUnrestrictedQty || 0;
        nextSource = Math.max(0, Number((prevSource - qty).toFixed(4)));
        patch.mpkwUnrestrictedQty = nextSource;
        patch.mpkwReworkQty = Number(((liveMat.mpkwReworkQty || 0) + qty).toFixed(4));
      } else if (payload.action === 'return_to_rework') {
        prevSource = liveMat.mpkwReturnQty || 0;
        nextSource = Math.max(0, Number((prevSource - qty).toFixed(4)));
        patch.mpkwReturnQty = nextSource;
        patch.mpkwReworkQty = Number(((liveMat.mpkwReworkQty || 0) + qty).toFixed(4));
      } else if (payload.action === 'rework_to_unrestricted') {
        prevSource = liveMat.mpkwReworkQty || 0;
        nextSource = Math.max(0, Number((prevSource - qty).toFixed(4)));
        patch.mpkwReworkQty = nextSource;
        patch.mpkwUnrestrictedQty = Number(((liveMat.mpkwUnrestrictedQty || 0) + qty).toFixed(4));
      } else if (payload.action === 'rm_to_mpkw') {
        prevSource = liveMat.currentStock || 0;
        nextSource = Math.max(0, Number((prevSource - qty).toFixed(4)));
        patch.currentStock = nextSource;
        if (destSubLoc === 'UNRESTRICTED') {
          patch.mpkwUnrestrictedQty = Number(((liveMat.mpkwUnrestrictedQty || 0) + qty).toFixed(4));
        } else {
          patch.mpkwReworkQty = Number(((liveMat.mpkwReworkQty || 0) + qty).toFixed(4));
        }
      } else {
        prevSource = liveMat.mpkwReworkQty || 0;
        nextSource = Math.max(0, Number((prevSource - qty).toFixed(4)));
        patch.mpkwReworkQty = nextSource;
      }

      const reworkTxn: Transaction = {
        id: createUniqueId('TXN'),
        timestamp,
        type: 'WAREHOUSE_MOVEMENT',
        movementCode,
        factoryLocation: 'MPKW',
        fromLocation,
        toLocation,
        materialId: liveMat.id,
        sku: liveMat.sku,
        materialName: liveMat.name,
        quantity: qty,
        unit: liveMat.unit,
        previousStock: prevSource,
        resultingStock: nextSource,
        unitPrice,
        reference: refClean,
        counterparty,
        batchOrLot: batchClean || 'MPKW-RWK',
        fgSku: fgSkuExtracted,
        documentDate: payload.date || undefined,
        userRemarks: remarksClean || undefined,
        extraDetails,
        remarks: fullRemarks,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      };

      return {
        ...prev,
        materials: prev.materials.map((m) => (m.id === liveMat.id ? { ...m, ...patch } : m)),
        transactions: [reworkTxn, ...prev.transactions],
      };
    });

    pushToast(
      payload.action === 'rework_consume' ? 'warning' : 'success',
      toastTitle,
      `${target.sku}: ${formatNumber(qty)} ${target.unit} (${fromLocation} → ${toLocation})`
    );
    return { ok: true };
  };

  const handleCreateMpkwReservation = (
    payload: CreateMpkwReservationPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'warehouse', 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Warehouse (MPKW), Planning, Director, or Admin can reserve FG stock.',
      };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const qty = Number(payload.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: 'Reserve quantity must be greater than zero.' };
    }
    const customer = payload.customer.trim();
    if (!customer) {
      return { ok: false, error: 'Customer / Party name is required.' };
    }
    const prevUnrestricted = target.mpkwUnrestrictedQty || 0;
    if (qty > prevUnrestricted) {
      return {
        ok: false,
        error: `Reserve qty exceeds MPKW / UNRESTRICTED (${prevUnrestricted} ${target.unit}).`,
      };
    }

    const timestamp = new Date().toISOString();
    const nextUnrestricted = Number((prevUnrestricted - qty).toFixed(2));
    const newEntry: WarehouseReservation = {
      id: createUniqueId('RSV'),
      customer,
      qty: Number(qty.toFixed(2)),
      soNumber: payload.soNumber?.trim() || undefined,
      remarks: payload.remarks?.trim() || undefined,
      reservedBy: activeUser.name,
      reservedAt: timestamp,
    };
    const nextReservations = [...(target.mpkwReservations || []), newEntry];
    const nextReserveQty = Number(
      nextReservations.reduce((sum, r) => sum + r.qty, 0).toFixed(2)
    );

    const txn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'WAREHOUSE_MOVEMENT',
      movementCode: '311',
      factoryLocation: 'MPKW',
      fromLocation: 'MPKW / UNRESTRICTED',
      toLocation: 'MPKW / RESERVE',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: newEntry.qty,
      unit: target.unit,
      previousStock: prevUnrestricted,
      resultingStock: nextUnrestricted,
      reference: newEntry.soNumber ? `RSV-${newEntry.soNumber}` : `RSV-${target.sku}`,
      counterparty: customer,
      batchOrLot: 'MPKW-RESERVE',
      remarks: [
        `Reserved for ${customer}`,
        newEntry.soNumber ? `SO ${newEntry.soNumber}` : '',
        newEntry.remarks || '',
      ]
        .filter(Boolean)
        .join(' · '),
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              mpkwUnrestrictedQty: nextUnrestricted,
              mpkwReserveQty: nextReserveQty,
              mpkwReservations: nextReservations,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [txn, ...prev.transactions],
    }));

    pushToast(
      'success',
      `Moved to MPKW / RESERVE`,
      `${target.sku}: ${newEntry.qty} ${target.unit} reserved for ${customer}`
    );
    return { ok: true };
  };

  const handleUpdateMpkwReservation = (
    payload: UpdateMpkwReservationPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'warehouse', 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Warehouse (MPKW), Planning, Director, or Admin can edit MPKW reservations.',
      };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const existingList = target.mpkwReservations || [];
    const existing = existingList.find((r) => r.id === payload.reservationId);
    if (!existing) {
      return { ok: false, error: 'Reservation entry no longer exists.' };
    }
    const customer = payload.customer.trim();
    if (!customer) {
      return { ok: false, error: 'Customer / Party name is required.' };
    }
    const nextQty = Number(payload.qty);
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      return { ok: false, error: 'Quantity must be greater than zero (or use Release).' };
    }

    const delta = Number((nextQty - existing.qty).toFixed(2));
    const prevUnrestricted = target.mpkwUnrestrictedQty || 0;
    if (delta > prevUnrestricted) {
      return {
        ok: false,
        error: `Increase of ${delta} ${target.unit} exceeds MPKW / UNRESTRICTED (${prevUnrestricted} ${target.unit}).`,
      };
    }

    const timestamp = new Date().toISOString();
    const nextUnrestricted = Number((prevUnrestricted - delta).toFixed(2));
    const nextReservations = existingList.map((r) =>
      r.id === existing.id
        ? {
            ...r,
            customer,
            qty: Number(nextQty.toFixed(2)),
            soNumber: payload.soNumber?.trim() || undefined,
            remarks: payload.remarks?.trim() || undefined,
            updatedBy: activeUser.name,
            updatedAt: timestamp,
          }
        : r
    );
    const nextReserveQty = Number(
      nextReservations.reduce((sum, r) => sum + r.qty, 0).toFixed(2)
    );

    const txn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'WAREHOUSE_MOVEMENT',
      movementCode: '311',
      factoryLocation: 'MPKW',
      fromLocation: delta >= 0 ? 'MPKW / UNRESTRICTED' : 'MPKW / RESERVE',
      toLocation: delta >= 0 ? 'MPKW / RESERVE' : 'MPKW / UNRESTRICTED',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: Math.abs(delta),
      unit: target.unit,
      previousStock: prevUnrestricted,
      resultingStock: nextUnrestricted,
      reference: payload.soNumber?.trim()
        ? `RSV-EDIT-${payload.soNumber.trim()}`
        : `RSV-EDIT-${target.sku}`,
      counterparty: customer,
      batchOrLot: 'MPKW-RESERVE',
      remarks: [
        `Updated reservation for ${customer} (${existing.qty} → ${nextQty} ${target.unit})`,
        payload.remarks?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · '),
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              mpkwUnrestrictedQty: nextUnrestricted,
              mpkwReserveQty: nextReserveQty,
              mpkwReservations: nextReservations,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [txn, ...prev.transactions],
    }));

    pushToast(
      'success',
      `MPKW Reservation Updated`,
      `${target.sku}: ${customer} → ${nextQty} ${target.unit}`
    );
    return { ok: true };
  };

  const handleReleaseMpkwReservation = (
    materialId: string,
    reservationId: string
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'warehouse', 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Warehouse (MPKW), Planning, Director, or Admin can release MPKW reservations.',
      };
    }
    const target = store.materials.find((m) => m.id === materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const existingList = target.mpkwReservations || [];
    const existing = existingList.find((r) => r.id === reservationId);
    if (!existing) {
      return { ok: false, error: 'Reservation entry no longer exists.' };
    }

    const timestamp = new Date().toISOString();
    const prevUnrestricted = target.mpkwUnrestrictedQty || 0;
    const nextUnrestricted = Number((prevUnrestricted + existing.qty).toFixed(2));
    const nextReservations = existingList.filter((r) => r.id !== reservationId);
    const nextReserveQty = Number(
      nextReservations.reduce((sum, r) => sum + r.qty, 0).toFixed(2)
    );

    const txn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'WAREHOUSE_MOVEMENT',
      movementCode: '311',
      factoryLocation: 'MPKW',
      fromLocation: 'MPKW / RESERVE',
      toLocation: 'MPKW / UNRESTRICTED',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: existing.qty,
      unit: target.unit,
      previousStock: prevUnrestricted,
      resultingStock: nextUnrestricted,
      reference: existing.soNumber
        ? `RSV-REL-${existing.soNumber}`
        : `RSV-REL-${target.sku}`,
      counterparty: existing.customer,
      batchOrLot: 'MPKW-RESERVE',
      remarks: `Released ${existing.qty} ${target.unit} reserved for ${existing.customer} back to MPKW / UNRESTRICTED`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              mpkwUnrestrictedQty: nextUnrestricted,
              mpkwReserveQty: nextReserveQty,
              mpkwReservations: nextReservations,
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [txn, ...prev.transactions],
    }));

    pushToast(
      'info',
      `Released from MPKW / RESERVE`,
      `${target.sku}: ${existing.qty} ${target.unit} (${existing.customer}) returned to MPKW / UNRESTRICTED`
    );
    return { ok: true };
  };

  // Admin-only RM Production Reserve handlers (MPKS & MPKP)
  const handleCreateRmReservation = (
    payload: CreateRmReservationPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Plant Admin can add or edit RM reserve quantities.' };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const qty = Number(payload.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: 'Reserve quantity must be greater than zero.' };
    }
    const prodNum = payload.prodOrderNumber.trim();
    const fgSku = payload.fgSku.trim();
    if (!prodNum || !fgSku) {
      return { ok: false, error: 'Production Order number and FG SKU are required.' };
    }

    const linkedProd = payload.productionOrderId
      ? store.productionOrders.find((p) => p.id === payload.productionOrderId)
      : store.productionOrders.find(
          (p) => p.prodOrderNumber.toUpperCase() === prodNum.toUpperCase()
        );

    const timestamp = new Date().toISOString();
    const existingList = getRmReservationsAtLocation(target, payload.location);
    const newEntry: ProductionRmReservation = {
      id: createUniqueId('RMR'),
      productionOrderId: linkedProd?.id || payload.productionOrderId || `MANUAL-${Date.now()}`,
      prodOrderNumber: linkedProd?.prodOrderNumber || prodNum,
      planOrderNumber: linkedProd?.planOrderNumber,
      soNumber: linkedProd?.soNumber,
      fgMaterialId: linkedProd?.materialId || '',
      fgSku: linkedProd?.sku || fgSku,
      fgName: linkedProd?.materialName || payload.fgName?.trim() || fgSku,
      fgOrderQty: linkedProd?.orderQty || 1,
      qtyPerFgUnit:
        linkedProd && linkedProd.orderQty > 0
          ? Number((qty / linkedProd.orderQty).toFixed(4))
          : Number(qty.toFixed(4)),
      qty: Number(qty.toFixed(4)),
      location: payload.location,
      remarks: payload.remarks?.trim() || 'Admin manual RM reserve adjustment',
      reservedBy: activeUser.name,
      reservedAt: timestamp,
    };

    const nextList = [...existingList, newEntry];
    const nextSum = sumRmReservations(nextList);

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(payload.location === 'MPKS'
                ? { mpksReservations: nextList, mpksReserveQty: nextSum }
                : { mpkpReservations: nextList, mpkpReserveQty: nextSum }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
    }));

    pushToast(
      'success',
      `RM Reserved at ${payload.location} / RESERVE`,
      `${target.sku}: +${newEntry.qty} ${target.unit} reserved for ${newEntry.prodOrderNumber} (${newEntry.fgSku})`
    );
    return { ok: true };
  };

  const handleUpdateRmReservation = (
    payload: UpdateRmReservationPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Plant Admin can edit RM reserve quantities.' };
    }
    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const existingList = getRmReservationsAtLocation(target, payload.location);
    const existing = existingList.find((r) => r.id === payload.reservationId);
    if (!existing) {
      return { ok: false, error: 'Reservation entry no longer exists.' };
    }
    const nextQty = Number(payload.qty);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return { ok: false, error: 'Reserve quantity cannot be negative.' };
    }

    const timestamp = new Date().toISOString();
    const nextList =
      nextQty <= 0.0001
        ? existingList.filter((r) => r.id !== existing.id)
        : existingList.map((r) =>
            r.id === existing.id
              ? {
                  ...r,
                  qty: Number(nextQty.toFixed(4)),
                  remarks:
                    payload.remarks !== undefined
                      ? payload.remarks.trim() || undefined
                      : r.remarks,
                  updatedBy: activeUser.name,
                  updatedAt: timestamp,
                }
              : r
          );
    const nextSum = sumRmReservations(nextList);

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(payload.location === 'MPKS'
                ? { mpksReservations: nextList, mpksReserveQty: nextSum }
                : { mpkpReservations: nextList, mpkpReserveQty: nextSum }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
    }));

    pushToast(
      'success',
      `${payload.location} RM Reserve Updated`,
      `${target.sku} (${existing.prodOrderNumber}): ${existing.qty} → ${Number(nextQty.toFixed(4))} ${target.unit}`
    );
    return { ok: true };
  };

  const handleRemoveRmReservation = (
    materialId: string,
    location: 'MPKS' | 'MPKP',
    reservationId: string
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Plant Admin can release RM reservations.' };
    }
    const target = store.materials.find((m) => m.id === materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    const existingList = getRmReservationsAtLocation(target, location);
    const existing = existingList.find((r) => r.id === reservationId);
    if (!existing) {
      return { ok: false, error: 'Reservation entry no longer exists.' };
    }

    const timestamp = new Date().toISOString();
    const nextList = existingList.filter((r) => r.id !== reservationId);
    const nextSum = sumRmReservations(nextList);

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(location === 'MPKS'
                ? { mpksReservations: nextList, mpksReserveQty: nextSum }
                : { mpkpReservations: nextList, mpkpReserveQty: nextSum }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
    }));

    pushToast(
      'info',
      `Released ${location} RM Reserve`,
      `${target.sku}: Cleared ${existing.qty} ${target.unit} reserved for ${existing.prodOrderNumber}`
    );
    return { ok: true };
  };

  const handleSaveSupplierProfile = (
    payload: SaveSupplierProfilePayload
  ): { ok: boolean; error?: string; profile?: SupplierProfile } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return { ok: false, error: 'Only Planning, Director, or Admin can save Supplier Address profiles.' };
    }
    const cleanName = payload.supplierName.trim();
    if (!cleanName) {
      return { ok: false, error: 'Supplier Name is required.' };
    }
    const now = new Date().toISOString();
    const existing =
      (payload.id && store.supplierProfiles.find((s) => s.id === payload.id)) ||
      store.supplierProfiles.find(
        (s) => s.supplierName.toLowerCase() === cleanName.toLowerCase()
      );

    const profile: SupplierProfile = {
      id: existing ? existing.id : createUniqueId('SUP'),
      supplierName: cleanName,
      addressName: payload.addressName.trim() || `${cleanName}-Billing-1`,
      address: payload.address.trim(),
      phone: payload.phone.trim(),
      gstin: payload.gstin.trim().toUpperCase(),
      gstCategory: payload.gstCategory,
      stateNameAndCode: payload.stateNameAndCode.trim(),
      ...(payload.defaultTaxTemplate !== undefined
        ? { defaultTaxTemplate: payload.defaultTaxTemplate }
        : existing?.defaultTaxTemplate !== undefined
          ? { defaultTaxTemplate: existing.defaultTaxTemplate }
          : {}),
      ...(typeof payload.defaultGstRate === 'number' && Number.isFinite(payload.defaultGstRate)
        ? { defaultGstRate: payload.defaultGstRate }
        : typeof existing?.defaultGstRate === 'number'
          ? { defaultGstRate: existing.defaultGstRate }
          : {}),
      updatedAt: now,
    };

    setStore((prev) => ({
      ...prev,
      supplierProfiles: existing
        ? prev.supplierProfiles.map((s) => (s.id === existing.id ? profile : s))
        : [profile, ...prev.supplierProfiles],
    }));

    pushToast(
      'success',
      'Supplier Address Saved',
      `${profile.supplierName} (${profile.gstin || profile.gstCategory})`
    );
    return { ok: true, profile };
  };

  const handleDeleteSupplierProfile = (profileId: string) => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) return;
    setStore((prev) => ({
      ...prev,
      supplierProfiles: prev.supplierProfiles.filter((s) => s.id !== profileId),
    }));
    pushToast('warning', 'Supplier Address Deleted', 'Removed from saved supplier profiles');
  };

  const handleCreatePo = (
    payload: CreatePoPayload
  ): { ok: boolean; error?: string; createdPo?: PurchaseOrder } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return { ok: false, error: 'Only Planning Department, Director, or Admin can release Purchase Orders.' };
    }
    if (
      store.purchaseOrders.some(
        (po) => po.poNumber.toLowerCase() === payload.poNumber.trim().toLowerCase()
      )
    ) {
      return { ok: false, error: `Purchase Order "${payload.poNumber}" already exists.` };
    }

    const materialMap = new Map(store.materials.map((m) => [m.id, m]));
    const items = [];
    for (let i = 0; i < payload.items.length; i += 1) {
      const line = payload.items[i];
      const mat = materialMap.get(line.materialId);
      if (!mat) {
        return { ok: false, error: `Line ${i + 1}: Selected material not found.` };
      }
      items.push({
        materialId: mat.id,
        sku: mat.sku,
        materialName: mat.name,
        unit: mat.unit,
        orderedQty: line.orderedQty,
        receivedQty: 0,
        unitPrice: line.unitPrice,
        dueDate: line.dueDate || payload.expectedDate,
        hsnCode: line.hsnCode || mat.hsnCode,
        discountPercent: line.discountPercent,
        gstRate: line.gstRate,
        taxableAmount: line.taxableAmount,
        cgstRate: line.cgstRate,
        cgstAmount: line.cgstAmount,
        sgstRate: line.sgstRate,
        sgstAmount: line.sgstAmount,
        igstRate: line.igstRate,
        igstAmount: line.igstAmount,
        totalTaxAmount: line.totalTaxAmount,
        grandTotal: line.grandTotal,
        ...(line.remarks?.trim() ? { remarks: line.remarks.trim() } : {}),
      });
    }

    const now = new Date().toISOString();
    const newPo: PurchaseOrder = {
      id: createUniqueId('PO'),
      poNumber: payload.poNumber,
      referenceNo: payload.referenceNo?.trim() || '',
      supplier: payload.supplier,
      orderDate: payload.orderDate,
      expectedDate: payload.expectedDate,
      status: 'OPEN',
      approvalStatus: 'PENDING_ADMIN',
      pendingApprovalReason: 'NEW_PO',
      paymentTerms: payload.paymentTerms,
      dispatchedThrough: payload.dispatchedThrough,
      destination: payload.destination,
      termsOfDelivery: payload.termsOfDelivery,
      taxTemplate: payload.taxTemplate,
      discountPercent: payload.discountPercent,
      discountAmount: payload.discountAmount,
      taxableTotal: payload.taxableTotal,
      totalCgst: payload.totalCgst,
      totalSgst: payload.totalSgst,
      totalIgst: payload.totalIgst,
      totalTaxAmount: payload.totalTaxAmount,
      grandTotal: payload.grandTotal,
      roundingAdjustment: payload.roundingAdjustment,
      roundedTotal: payload.roundedTotal,
      amountInWords: payload.amountInWords,
      supplierAddressName: payload.supplierAddressName,
      supplierAddress: payload.supplierAddress,
      supplierPhone: payload.supplierPhone,
      supplierGstin: payload.supplierGstin,
      supplierGstCategory: payload.supplierGstCategory,
      supplierState: payload.supplierState,
      companyName: payload.companyName,
      companyAddressName: payload.companyAddressName,
      companyAddress: payload.companyAddress,
      companyPhone: payload.companyPhone,
      companyEmail: payload.companyEmail,
      companyGstin: payload.companyGstin,
      companyState: payload.companyState,
      companyCin: payload.companyCin,
      companyPan: payload.companyPan,
      deliverySchedule: payload.deliverySchedule,
      remarks: payload.remarks,
      createdBy: activeUser.name,
      createdAt: now,
      items,
    };

    const poPriceByMatId = new Map<string, number>();
    const poHsnByMatId = new Map<string, string>();
    let vendorGstRate: number | undefined =
      payload.taxTemplate === 'ZERO_RATED' ? 0 : undefined;
    payload.items.forEach((it) => {
      if (Number.isFinite(it.unitPrice) && it.unitPrice >= 0) {
        poPriceByMatId.set(it.materialId, it.unitPrice);
      }
      const cleanHsn = (it.hsnCode || '').trim();
      if (cleanHsn) {
        poHsnByMatId.set(it.materialId, cleanHsn);
      }
      if (
        vendorGstRate === undefined &&
        typeof it.gstRate === 'number' &&
        Number.isFinite(it.gstRate) &&
        it.gstRate >= 0
      ) {
        vendorGstRate = it.gstRate;
      }
    });
    const supplierKey = newPo.supplier.trim().toLowerCase();

    const poCreatorAccount = store.users.find((u) => u.id === activeUser.id);
    const pendingPoNotification: AdminNotification = {
      id: createUniqueId('NTF'),
      type: 'PO_PENDING_APPROVAL',
      severity: 'info',
      targetRoles: ['admin', 'director'],
      title: `PO Awaiting Verification & Approval · ${newPo.poNumber}`,
      detail: `${newPo.supplier} · ${newPo.items.length} item(s) · Grand Total ₹${(
        newPo.roundedTotal ??
        newPo.grandTotal ??
        0
      ).toLocaleString('en-IN', { maximumFractionDigits: 2 })} · Open View & Approve for Admin / Director confirmation before generating PDF.`,
      userId: activeUser.id,
      userName: activeUser.name,
      employeeCode: activeUser.employeeCode,
      username: poCreatorAccount?.username || activeUser.employeeCode,
      userRole: activeUser.role,
      userPosition: poCreatorAccount?.position || activeUser.title,
      poId: newPo.id,
      poNumber: newPo.poNumber,
      supplier: newPo.supplier,
      valueImpact: newPo.roundedTotal ?? newPo.grandTotal ?? 0,
      timestamp: now,
      read: false,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        const notedPrice = poPriceByMatId.get(m.id);
        const notedHsn = poHsnByMatId.get(m.id);
        if (typeof notedPrice !== 'number' && !notedHsn) return m;
        const shouldSyncMaster =
          typeof notedPrice === 'number' &&
          (Boolean(payload.syncMasterUnitPrice) || (m.unitPrice === 0 && notedPrice > 0));
        return {
          ...m,
          ...(typeof notedPrice === 'number'
            ? {
                lastPoPrice: notedPrice,
                lastPoNumber: newPo.poNumber,
                lastPoDate: newPo.orderDate,
                lastPoSupplier: newPo.supplier,
              }
            : {}),
          ...(shouldSyncMaster && typeof notedPrice === 'number' ? { unitPrice: notedPrice } : {}),
          ...(notedHsn ? { hsnCode: notedHsn } : {}),
          lastUpdatedBy: activeUser.name,
          lastUpdatedAt: now,
        };
      }),
      supplierProfiles: prev.supplierProfiles.map((s) => {
        if (!supplierKey || s.supplierName.trim().toLowerCase() !== supplierKey) return s;
        return {
          ...s,
          defaultTaxTemplate: payload.taxTemplate,
          ...(vendorGstRate !== undefined ? { defaultGstRate: vendorGstRate } : {}),
          ...(payload.supplierGstCategory ? { gstCategory: payload.supplierGstCategory } : {}),
          updatedAt: now,
        };
      }),
      purchaseOrders: [newPo, ...prev.purchaseOrders],
      notifications: [pendingPoNotification, ...prev.notifications],
    }));

    pushToast(
      'warning',
      `PO Submitted · ${newPo.poNumber}`,
      `${newPo.supplier} · Waiting for Admin / Director "View & Approve" confirmation before PDF generation`
    );
    return { ok: true, createdPo: newPo };
  };

  const handleApprovePo = (
    poId: string
  ): { ok: boolean; error?: string; approvedPo?: PurchaseOrder } => {
    if (!activeUser || !hasRole(activeUser.roles, 'admin', 'director')) {
      return {
        ok: false,
        error: 'Only Admin or Director can approve Purchase Orders and generate the PDF.',
      };
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) {
      return { ok: false, error: 'Purchase Order no longer exists.' };
    }
    const now = new Date().toISOString();
    const approvedPo: PurchaseOrder = {
      ...target,
      approvalStatus: 'APPROVED',
      pendingApprovalReason: undefined,
      approvedBy: activeUser.name,
      approvedAt: now,
      updatedBy: activeUser.name,
      updatedAt: now,
    };

    setStore((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) => (p.id === poId ? approvedPo : p)),
      notifications: prev.notifications.map((n) =>
        n.type === 'PO_PENDING_APPROVAL' && n.poId === poId ? { ...n, read: true } : n
      ),
    }));

    pushToast(
      'success',
      `PO Verified, Approved & PDF Generated · ${approvedPo.poNumber}`,
      `Approved by ${activeUser.name} · ${approvedPo.supplier}`
    );
    return { ok: true, approvedPo };
  };

  const handleUpdatePo = (
    poId: string,
    payload: CreatePoPayload
  ): { ok: boolean; error?: string; updatedPo?: PurchaseOrder } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return { ok: false, error: 'Only Planning Department, Director, or Admin can edit Purchase Orders.' };
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) {
      return { ok: false, error: 'Purchase Order no longer exists.' };
    }
    if (
      store.purchaseOrders.some(
        (po) =>
          po.id !== poId &&
          po.poNumber.toLowerCase() === payload.poNumber.trim().toLowerCase()
      )
    ) {
      return { ok: false, error: `Purchase Order "${payload.poNumber}" already exists.` };
    }

    const materialMap = new Map(store.materials.map((m) => [m.id, m]));
    const usedPrevIndices = new Set<number>();
    const items = [];
    for (let i = 0; i < payload.items.length; i += 1) {
      const line = payload.items[i];
      const mat = materialMap.get(line.materialId);
      if (!mat) {
        return { ok: false, error: `Line ${i + 1}: Selected material not found.` };
      }

      // Preserve receivedQty from matching original PO line
      let matchedPrevIdx = -1;
      if (
        i < target.items.length &&
        !usedPrevIndices.has(i) &&
        target.items[i].materialId === mat.id
      ) {
        matchedPrevIdx = i;
      } else {
        matchedPrevIdx = target.items.findIndex(
          (prevLine, idx) => !usedPrevIndices.has(idx) && prevLine.materialId === mat.id
        );
      }
      let prevReceived = 0;
      let prevShortClosedFrom: number | undefined;
      if (matchedPrevIdx !== -1) {
        usedPrevIndices.add(matchedPrevIdx);
        prevReceived = target.items[matchedPrevIdx].receivedQty || 0;
        prevShortClosedFrom = target.items[matchedPrevIdx].shortClosedFromQty;
      }

      if (line.orderedQty < prevReceived) {
        return {
          ok: false,
          error: `${mat.sku}: Ordered Qty (${line.orderedQty}) cannot be lower than already received 101 Qty (${prevReceived}).`,
        };
      }

      items.push({
        materialId: mat.id,
        sku: mat.sku,
        materialName: mat.name,
        unit: mat.unit,
        orderedQty: line.orderedQty,
        receivedQty: prevReceived,
        unitPrice: line.unitPrice,
        dueDate: line.dueDate || payload.expectedDate,
        hsnCode: line.hsnCode || mat.hsnCode,
        discountPercent: line.discountPercent,
        gstRate: line.gstRate,
        taxableAmount: line.taxableAmount,
        cgstRate: line.cgstRate,
        cgstAmount: line.cgstAmount,
        sgstRate: line.sgstRate,
        sgstAmount: line.sgstAmount,
        igstRate: line.igstRate,
        igstAmount: line.igstAmount,
        totalTaxAmount: line.totalTaxAmount,
        grandTotal: line.grandTotal,
        ...(line.remarks?.trim() ? { remarks: line.remarks.trim() } : {}),
        ...(prevShortClosedFrom ? { shortClosedFromQty: prevShortClosedFrom } : {}),
      });
    }

    // Ensure no line with already-received 101 qty was silently removed
    const droppedReceivedLine = target.items.find(
      (prevLine, idx) => !usedPrevIndices.has(idx) && (prevLine.receivedQty || 0) > 0
    );
    if (droppedReceivedLine) {
      return {
        ok: false,
        error: `Cannot remove ${droppedReceivedLine.sku} because ${droppedReceivedLine.receivedQty} ${droppedReceivedLine.unit} has already been inwarded via 101.`,
      };
    }

    const allReceived =
      items.length > 0 && items.every((l) => l.receivedQty >= l.orderedQty);
    const anyReceived = items.some((l) => l.receivedQty > 0);
    const nextStatus: PurchaseOrder['status'] = allReceived
      ? 'RECEIVED'
      : anyReceived
        ? 'PARTIAL'
        : 'OPEN';

    const now = new Date().toISOString();
    const updatedPo: PurchaseOrder = {
      ...target,
      poNumber: payload.poNumber,
      referenceNo: payload.referenceNo?.trim() || '',
      supplier: payload.supplier,
      orderDate: payload.orderDate,
      expectedDate: payload.expectedDate,
      status: nextStatus,
      approvalStatus: 'PENDING_ADMIN',
      pendingApprovalReason: 'UPDATED_PO',
      approvedBy: undefined,
      approvedAt: undefined,
      paymentTerms: payload.paymentTerms,
      dispatchedThrough: payload.dispatchedThrough,
      destination: payload.destination,
      termsOfDelivery: payload.termsOfDelivery,
      taxTemplate: payload.taxTemplate,
      discountPercent: payload.discountPercent,
      discountAmount: payload.discountAmount,
      taxableTotal: payload.taxableTotal,
      totalCgst: payload.totalCgst,
      totalSgst: payload.totalSgst,
      totalIgst: payload.totalIgst,
      totalTaxAmount: payload.totalTaxAmount,
      grandTotal: payload.grandTotal,
      roundingAdjustment: payload.roundingAdjustment,
      roundedTotal: payload.roundedTotal,
      amountInWords: payload.amountInWords,
      supplierAddressName: payload.supplierAddressName,
      supplierAddress: payload.supplierAddress,
      supplierPhone: payload.supplierPhone,
      supplierGstin: payload.supplierGstin,
      supplierGstCategory: payload.supplierGstCategory,
      supplierState: payload.supplierState,
      companyName: payload.companyName,
      companyAddressName: payload.companyAddressName,
      companyAddress: payload.companyAddress,
      companyPhone: payload.companyPhone,
      companyEmail: payload.companyEmail,
      companyGstin: payload.companyGstin,
      companyState: payload.companyState,
      companyCin: payload.companyCin,
      companyPan: payload.companyPan,
      deliverySchedule: payload.deliverySchedule,
      remarks: payload.remarks,
      updatedBy: activeUser.name,
      updatedAt: now,
      items,
    };

    const poPriceByMatId = new Map<string, number>();
    const poHsnByMatId = new Map<string, string>();
    let changedGstRate: number | undefined;
    let firstValidGstRate: number | undefined;
    payload.items.forEach((it, idx) => {
      if (Number.isFinite(it.unitPrice) && it.unitPrice >= 0) {
        poPriceByMatId.set(it.materialId, it.unitPrice);
      }
      const cleanHsn = (it.hsnCode || '').trim();
      if (cleanHsn) {
        poHsnByMatId.set(it.materialId, cleanHsn);
      }
      if (typeof it.gstRate === 'number' && Number.isFinite(it.gstRate) && it.gstRate >= 0) {
        if (firstValidGstRate === undefined) firstValidGstRate = it.gstRate;
        const prevItem = target.items[idx] || target.items.find((p) => p.materialId === it.materialId);
        if (prevItem && prevItem.gstRate !== it.gstRate) {
          changedGstRate = it.gstRate;
        }
      }
    });
    const vendorGstRate: number | undefined =
      payload.taxTemplate === 'ZERO_RATED'
        ? 0
        : changedGstRate !== undefined
          ? changedGstRate
          : firstValidGstRate;
    const supplierKey = updatedPo.supplier.trim().toLowerCase();

    const updaterAccount = store.users.find((u) => u.id === activeUser.id);
    const updatedPoNotification: AdminNotification = {
      id: createUniqueId('NTF'),
      type: 'PO_PENDING_APPROVAL',
      severity: 'warning',
      targetRoles: ['admin', 'director'],
      title: `Updated PO Awaiting Confirmation · ${updatedPo.poNumber}`,
      detail: `Updated by ${activeUser.name} · ${updatedPo.supplier} · ${updatedPo.items.length} item(s) · Grand Total ₹${(
        updatedPo.roundedTotal ??
        updatedPo.grandTotal ??
        0
      ).toLocaleString('en-IN', { maximumFractionDigits: 2 })} · Admin & Director confirmation required before generating PDF.`,
      userId: activeUser.id,
      userName: activeUser.name,
      employeeCode: activeUser.employeeCode,
      username: updaterAccount?.username || activeUser.employeeCode,
      userRole: activeUser.role,
      userPosition: updaterAccount?.position || activeUser.title,
      poId: updatedPo.id,
      poNumber: updatedPo.poNumber,
      supplier: updatedPo.supplier,
      valueImpact: updatedPo.roundedTotal ?? updatedPo.grandTotal ?? 0,
      timestamp: now,
      read: false,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        const notedPrice = poPriceByMatId.get(m.id);
        const notedHsn = poHsnByMatId.get(m.id);
        if (typeof notedPrice !== 'number' && !notedHsn) return m;
        const shouldSyncMaster =
          typeof notedPrice === 'number' &&
          (Boolean(payload.syncMasterUnitPrice) || (m.unitPrice === 0 && notedPrice > 0));
        return {
          ...m,
          ...(typeof notedPrice === 'number'
            ? {
                lastPoPrice: notedPrice,
                lastPoNumber: updatedPo.poNumber,
                lastPoDate: updatedPo.orderDate,
                lastPoSupplier: updatedPo.supplier,
              }
            : {}),
          ...(shouldSyncMaster && typeof notedPrice === 'number' ? { unitPrice: notedPrice } : {}),
          ...(notedHsn ? { hsnCode: notedHsn } : {}),
          lastUpdatedBy: activeUser.name,
          lastUpdatedAt: now,
        };
      }),
      supplierProfiles: prev.supplierProfiles.map((s) => {
        if (!supplierKey || s.supplierName.trim().toLowerCase() !== supplierKey) return s;
        return {
          ...s,
          defaultTaxTemplate: payload.taxTemplate,
          ...(vendorGstRate !== undefined ? { defaultGstRate: vendorGstRate } : {}),
          ...(payload.supplierGstCategory ? { gstCategory: payload.supplierGstCategory } : {}),
          updatedAt: now,
        };
      }),
      purchaseOrders: prev.purchaseOrders.map((p) => (p.id === poId ? updatedPo : p)),
      notifications: [
        updatedPoNotification,
        ...prev.notifications.map((n) =>
          n.type === 'PO_PENDING_APPROVAL' && n.poId === poId ? { ...n, read: true } : n
        ),
      ],
    }));

    pushToast(
      'warning',
      `PO Updated · ${updatedPo.poNumber}`,
      `${updatedPo.supplier} · Admin / Director confirmation required before PDF generation`
    );
    return { ok: true, updatedPo };
  };

  const handleShortClosePo = (
    poId: string,
    options?: { lineIndex?: number; note?: string }
  ): { ok: boolean; error?: string; updatedPo?: PurchaseOrder } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return { ok: false, error: 'Only Planning Department, Director, or Admin can close Purchase Orders.' };
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) {
      return { ok: false, error: 'Purchase Order no longer exists.' };
    }

    let changedCount = 0;
    const adjustedSummaries: string[] = [];
    const adjustedSkuQtyMap = new Map<string, { oldQty: number; newQty: number }>();

    const adjustedLines = target.items.map((line, idx) => {
      const isTargetLine =
        typeof options?.lineIndex === 'number' ? idx === options.lineIndex : true;
      if (!isTargetLine) return line;
      const canClosePartial = line.receivedQty > 0 && line.orderedQty > line.receivedQty;
      const isZeroLineInFullClose =
        typeof options?.lineIndex !== 'number' &&
        line.receivedQty === 0 &&
        line.orderedQty > 0 &&
        target.items.some((other) => other.receivedQty > 0);

      if (!canClosePartial && !isZeroLineInFullClose) return line;
      changedCount += 1;
      const origQty = line.shortClosedFromQty ?? line.orderedQty;
      const newQty = Number(line.receivedQty.toFixed(2));
      adjustedSummaries.push(`${line.sku}: ${line.orderedQty} → ${newQty}`);
      adjustedSkuQtyMap.set(line.sku.trim().toUpperCase(), {
        oldQty: line.orderedQty,
        newQty,
      });
      return {
        ...line,
        orderedQty: newQty,
        shortClosedFromQty: origQty,
      };
    });

    if (changedCount === 0) {
      return {
        ok: false,
        error: 'No partial lines with received 101 qty found to short-close.',
      };
    }

    const taxSummary = computeOrderTaxes(
      adjustedLines.map((l) => ({
        hsnCode: l.hsnCode || '39269099',
        quantity: l.orderedQty,
        unitPrice: l.unitPrice,
        discountPercent: l.discountPercent || 0,
        gstRate: l.gstRate ?? 18,
      })),
      target.taxTemplate || 'OUT_STATE',
      target.discountPercent || 0,
      target.roundingAdjustment === 0 && target.grandTotal !== target.roundedTotal,
      'INPUT'
    );

    const recomputedItems = adjustedLines.map((line, idx) => {
      const lt = taxSummary.lineTaxes[idx];
      if (!lt) return line;
      return {
        ...line,
        taxableAmount: lt.taxableAmount,
        cgstRate: lt.cgstRate,
        cgstAmount: lt.cgstAmount,
        sgstRate: lt.sgstRate,
        sgstAmount: lt.sgstAmount,
        igstRate: lt.igstRate,
        igstAmount: lt.igstAmount,
        totalTaxAmount: lt.totalTaxAmount,
        grandTotal: lt.grandTotal,
      };
    });

    // Update single-row delivery schedule entry if it matched the original ordered qty
    const nextSchedule = (target.deliverySchedule || []).map((s) => {
      const adj = adjustedSkuQtyMap.get(s.itemCode.trim().toUpperCase());
      if (adj && Math.abs(s.scheduledQty - adj.oldQty) < 0.01) {
        return { ...s, scheduledQty: adj.newQty };
      }
      return s;
    });

    const allReceived =
      recomputedItems.length > 0 &&
      recomputedItems.every((l) => l.receivedQty >= l.orderedQty);
    const anyReceived = recomputedItems.some((l) => l.receivedQty > 0);
    const nextStatus: PurchaseOrder['status'] = allReceived
      ? 'RECEIVED'
      : anyReceived
        ? 'PARTIAL'
        : 'OPEN';

    const now = new Date().toISOString();
    const noteText =
      options?.note?.trim() || `Short-closed at received qty (${adjustedSummaries.join(', ')})`;
    const nextRemarks = target.remarks
      ? `${target.remarks} · [${noteText}]`
      : `[${noteText}]`;

    const updatedPo: PurchaseOrder = {
      ...target,
      status: nextStatus,
      discountAmount: taxSummary.discountAmount,
      taxableTotal: taxSummary.taxableTotal,
      totalCgst: taxSummary.totalCgst,
      totalSgst: taxSummary.totalSgst,
      totalIgst: taxSummary.totalIgst,
      totalTaxAmount: taxSummary.totalTax,
      grandTotal: taxSummary.grandTotal,
      roundingAdjustment: taxSummary.roundingAdjustment,
      roundedTotal: taxSummary.roundedTotal,
      amountInWords: taxSummary.amountInWords,
      deliverySchedule: nextSchedule,
      remarks: nextRemarks,
      shortClosedAt: now,
      shortClosedBy: activeUser.name,
      shortCloseNote: noteText,
      updatedAt: now,
      updatedBy: activeUser.name,
      items: recomputedItems,
    };

    setStore((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) => (p.id === poId ? updatedPo : p)),
    }));

    pushToast(
      'success',
      `PO Closed at Received Qty · ${updatedPo.poNumber}`,
      adjustedSummaries.join(' · ')
    );
    return { ok: true, updatedPo };
  };

  const handleDeletePo = (poId: string) => {
    if (!activeUser || !hasRole(activeUser.roles, 'admin')) {
      pushToast(
        'error',
        'Admin Approval Required',
        'Only Admin can approve and delete Purchase Orders.'
      );
      return;
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) return;

    setStore((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.filter((p) => p.id !== poId),
      notifications: prev.notifications.map((n) =>
        (n.type === 'PO_DELETE_APPROVAL' || n.type === 'PO_PENDING_APPROVAL') && n.poId === poId
          ? { ...n, read: true }
          : n
      ),
    }));
    if (prefilledPo?.id === poId) setPrefilledPo(null);
    if (editingPoIdForNav === poId) setEditingPoIdForNav(null);

    pushToast(
      'warning',
      `Purchase Order Deleted (Admin Approved) · ${target.poNumber}`,
      `${target.supplier} (${target.items.length} line(s)) · Approved by ${activeUser.name}`
    );
  };

  const handleRequestPoDelete = (poId: string, reason?: string) => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      pushToast(
        'error',
        'Permission Denied',
        'Only Planning, Director, or Admin can request Purchase Order deletion.'
      );
      return;
    }
    if (hasRole(activeUser.roles, 'admin')) {
      handleDeletePo(poId);
      return;
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) return;
    if (target.deleteRequestStatus === 'PENDING_ADMIN_DELETE') {
      pushToast(
        'info',
        `Delete Request Already Sent · ${target.poNumber}`,
        'Waiting for Admin approval to delete this Purchase Order.'
      );
      return;
    }

    const now = new Date().toISOString();
    const cleanReason = reason?.trim() || 'Requested Purchase Order deletion';
    const requesterAccount = store.users.find((u) => u.id === activeUser.id);
    const deleteApprovalNotif: AdminNotification = {
      id: createUniqueId('NTF'),
      type: 'PO_DELETE_APPROVAL',
      severity: 'warning',
      targetRoles: ['admin'],
      title: `PO Delete Approval Required · ${target.poNumber}`,
      detail: `${activeUser.name} (${activeUser.role.toUpperCase()}) requested deletion of ${target.poNumber} (${target.supplier}) · Reason: ${cleanReason}. Admin approval required.`,
      userId: activeUser.id,
      userName: activeUser.name,
      employeeCode: activeUser.employeeCode,
      username: requesterAccount?.username || activeUser.employeeCode,
      userRole: activeUser.role,
      userPosition: requesterAccount?.position || activeUser.title,
      poId: target.id,
      poNumber: target.poNumber,
      supplier: target.supplier,
      valueImpact: target.roundedTotal ?? target.grandTotal ?? 0,
      remarks: cleanReason,
      timestamp: now,
      read: false,
    };

    setStore((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === poId
          ? {
              ...p,
              deleteRequestStatus: 'PENDING_ADMIN_DELETE',
              deleteRequestedBy: activeUser.name,
              deleteRequestedByRole: activeUser.role,
              deleteRequestedAt: now,
              deleteRequestReason: cleanReason,
            }
          : p
      ),
      notifications: [deleteApprovalNotif, ...prev.notifications],
    }));

    pushToast(
      'warning',
      `Delete Request Sent to Admin · ${target.poNumber}`,
      `Admin approval is required before ${target.poNumber} can be deleted.`
    );
  };

  const handleRejectPoDelete = (poId: string) => {
    if (!activeUser || !hasRole(activeUser.roles, 'admin')) {
      pushToast('error', 'Admin Only', 'Only Admin can decline PO deletion requests.');
      return;
    }
    const target = store.purchaseOrders.find((p) => p.id === poId);
    if (!target) return;

    setStore((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === poId
          ? {
              ...p,
              deleteRequestStatus: undefined,
              deleteRequestedBy: undefined,
              deleteRequestedByRole: undefined,
              deleteRequestedAt: undefined,
              deleteRequestReason: undefined,
            }
          : p
      ),
      notifications: prev.notifications.map((n) =>
        n.type === 'PO_DELETE_APPROVAL' && n.poId === poId ? { ...n, read: true } : n
      ),
    }));

    pushToast(
      'info',
      `PO Delete Request Declined · ${target.poNumber}`,
      `${target.poNumber} remains active in Purchase Orders.`
    );
  };

  const handleRunPoRetentionCleanup = () => {
    if (!activeUser || !hasRole(activeUser.roles, 'admin')) {
      pushToast('error', 'Admin Approval Required', 'Only Admin can clean up expired POs.');
      return;
    }
    const currentMonths = store.poRetentionMonths ?? DEFAULT_PO_RETENTION_MONTHS;
    if (currentMonths === 0) {
      pushToast(
        'info',
        'PO Retention Set to Never',
        'All Purchase Orders and PO PDF history are kept indefinitely. Select a retention window in Settings to enable cleanup.'
      );
      return;
    }
    const pruned = pruneExpiredPurchaseOrders(store, { force: true });
    if (!pruned.changed || pruned.removedPos.length === 0) {
      pushToast(
        'info',
        'No Expired POs Found',
        `All current PO PDF records are within the last ${currentMonths} months (cutoff ${pruned.cutoffIso}).`
      );
      return;
    }

    const removedIds = new Set(pruned.removedPos.map((p) => p.id));
    setStore(pruned.state);
    if (prefilledPo && removedIds.has(prefilledPo.id)) setPrefilledPo(null);
    if (editingPoIdForNav && removedIds.has(editingPoIdForNav)) setEditingPoIdForNav(null);

    pushToast(
      'success',
      `Cleaned ${pruned.removedPos.length} Expired PO(s)`,
      `Deleted PO & PDF history prior to ${pruned.cutoffIso}; latest material PO rates preserved.`
    );
  };

  const handleUpdatePoRetentionPolicy = (patch: {
    poAutoDeleteEnabled?: boolean;
    poRetentionMonths?: number;
  }) => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      pushToast('error', 'Admin Only', 'Only Admins can change PO retention policy.');
      return;
    }

    const nextMonths =
      typeof patch.poRetentionMonths === 'number' &&
      Number.isFinite(patch.poRetentionMonths) &&
      patch.poRetentionMonths >= 0
        ? Math.floor(patch.poRetentionMonths)
        : (store.poRetentionMonths ?? DEFAULT_PO_RETENTION_MONTHS);
    const nextEnabled =
      typeof patch.poAutoDeleteEnabled === 'boolean'
        ? patch.poAutoDeleteEnabled
        : store.poAutoDeleteEnabled !== false;

    const updatedBase: PersistedStoreState = {
      ...store,
      poRetentionMonths: nextMonths,
      poAutoDeleteEnabled: nextEnabled,
    };

    const pruned =
      nextEnabled && nextMonths > 0
        ? pruneExpiredPurchaseOrders(updatedBase, { months: nextMonths })
        : { state: updatedBase, removedPos: [], cutoffIso: '', changed: false };

    setStore(pruned.state);
    if (pruned.removedPos.length > 0) {
      const removedIds = new Set(pruned.removedPos.map((p) => p.id));
      if (prefilledPo && removedIds.has(prefilledPo.id)) setPrefilledPo(null);
      if (editingPoIdForNav && removedIds.has(editingPoIdForNav)) setEditingPoIdForNav(null);
      pushToast(
        'success',
        `PO Retention Updated · Cleaned ${pruned.removedPos.length} Old PO(s)`,
        `Kept last ${nextMonths} months of PO PDF history.`
      );
    } else if (nextMonths === 0) {
      pushToast(
        'info',
        'PO Retention Policy Updated',
        'Retention set to Never — all Purchase Orders and PO PDF history will be retained indefinitely.'
      );
    } else {
      pushToast(
        'info',
        'PO Retention Policy Updated',
        nextEnabled
          ? `Auto-delete enabled: keeps last ${nextMonths} months of PO PDF history.`
          : 'Auto-delete paused (manual cleanup still available).'
      );
    }
  };

  const handleRunTxnRetentionCleanup = () => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      pushToast(
        'error',
        'Admin Only',
        'Only Admins can clean up expired transaction ledger logs.'
      );
      return;
    }
    const currentMonths = store.txnRetentionMonths ?? DEFAULT_TXN_RETENTION_MONTHS;
    if (currentMonths === 0) {
      pushToast(
        'info',
        'Ledger Retention Set to Never',
        'All transaction ledger logs are kept indefinitely. Select a retention window in Settings to enable cleanup.'
      );
      return;
    }
    const pruned = pruneExpiredTransactions(store, { force: true });
    if (!pruned.changed || pruned.removedTxns.length === 0) {
      pushToast(
        'info',
        'No Expired Ledger Logs Found',
        `All current transaction ledger logs are within the last ${currentMonths} months (cutoff ${pruned.cutoffIso}).`
      );
      return;
    }

    setStore(pruned.state);
    pushToast(
      'success',
      `Cleaned ${pruned.removedTxns.length} Expired Ledger Log(s)`,
      `Deleted transaction history prior to ${pruned.cutoffIso}; all Master Inventory stock balances preserved.`
    );
  };

  const handleUpdateTxnRetentionPolicy = (patch: {
    txnAutoDeleteEnabled?: boolean;
    txnRetentionMonths?: number;
  }) => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      pushToast('error', 'Admin Only', 'Only Admins can change Transaction Ledger retention policy.');
      return;
    }

    const nextMonths =
      typeof patch.txnRetentionMonths === 'number' &&
      Number.isFinite(patch.txnRetentionMonths) &&
      patch.txnRetentionMonths >= 0
        ? Math.floor(patch.txnRetentionMonths)
        : (store.txnRetentionMonths ?? DEFAULT_TXN_RETENTION_MONTHS);
    const nextEnabled =
      typeof patch.txnAutoDeleteEnabled === 'boolean'
        ? patch.txnAutoDeleteEnabled
        : store.txnAutoDeleteEnabled !== false;

    const updatedBase: PersistedStoreState = {
      ...store,
      txnRetentionMonths: nextMonths,
      txnAutoDeleteEnabled: nextEnabled,
    };

    const pruned =
      nextEnabled && nextMonths > 0
        ? pruneExpiredTransactions(updatedBase, { months: nextMonths })
        : { state: updatedBase, removedTxns: [], cutoffIso: '', changed: false };

    setStore(pruned.state);
    if (pruned.removedTxns.length > 0) {
      pushToast(
        'success',
        `Ledger Retention Updated · Cleaned ${pruned.removedTxns.length} Old Log(s)`,
        `Kept last ${nextMonths} months of transaction ledger logs; stock balances preserved.`
      );
    } else if (nextMonths === 0) {
      pushToast(
        'info',
        'Ledger Retention Policy Updated',
        'Retention set to Never — all MB51 transaction ledger logs will be retained indefinitely.'
      );
    } else {
      pushToast(
        'info',
        'Ledger Retention Policy Updated',
        nextEnabled
          ? `Auto-delete enabled: keeps last ${nextMonths} months of transaction ledger logs.`
          : 'Auto-delete paused (manual cleanup still available).'
      );
    }
  };

  const handlePostScrap = (payload: {
    materialId: string;
    location?: FactoryLocationCode;
    quantity: number;
    source: 'store' | 'bloc';
    reference: string;
    costCenter: string;
    date: string;
    remarks: string;
  }): { ok: boolean; error?: string } => {
    const loc: FactoryLocationCode = payload.location || 'MPKS';
    if (
      !activeUser ||
      !hasRoleOrAdmin(activeUser.roles, 'quality', 'production', 'warehouse')
    ) {
      return {
        ok: false,
        error: 'Only Quality, Production, Warehouse, or Admin can post 551 Scrap Write-Offs.',
      };
    }

    const target = store.materials.find((m) => m.id === payload.materialId);
    if (!target) {
      return { ok: false, error: 'Selected material no longer exists.' };
    }
    if (payload.quantity <= 0 || Number.isNaN(payload.quantity)) {
      return { ok: false, error: 'Scrap quantity must be greater than zero.' };
    }

    const prevUnrestricted =
      loc === 'MPKS'
        ? target.currentStock
        : loc === 'MPKP'
          ? target.mpkpUnrestrictedQty || 0
          : target.mpkwUnrestrictedQty || 0;
    const prevBloc =
      loc === 'MPKS'
        ? target.blocLocQty || 0
        : loc === 'MPKP'
          ? target.mpkpBlocLocQty || 0
          : target.mpkwBlocLocQty || 0;

    if (payload.source === 'store' && payload.quantity > prevUnrestricted) {
      return {
        ok: false,
        error: `Scrap quantity exceeds available ${loc} / UNRESTRICTED stock (${prevUnrestricted} ${target.unit}).`,
      };
    }
    if (payload.source === 'bloc' && payload.quantity > prevBloc) {
      return {
        ok: false,
        error: `Scrap quantity exceeds ${loc} / BLOC LOC balance (${prevBloc} ${target.unit}).`,
      };
    }

    const now = new Date();
    const chosenDate = payload.date
      ? new Date(`${payload.date}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    const nextUnrestricted =
      payload.source === 'store'
        ? Number((prevUnrestricted - payload.quantity).toFixed(2))
        : prevUnrestricted;
    const nextBloc =
      payload.source === 'bloc'
        ? Number((prevBloc - payload.quantity).toFixed(2))
        : prevBloc;

    const fromSub = payload.source === 'bloc' ? 'BLOC LOC' : 'UNRESTRICTED';
    const scrapUnitPrice = resolveMaterialUnitPrice(target, fgSalesPriceMap);
    const scrapTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'SCRAP',
      movementCode: '551',
      factoryLocation: loc,
      fromLocation: `${loc} / ${fromSub}`,
      toLocation: 'SCRAP',
      materialId: target.id,
      sku: target.sku,
      materialName: target.name,
      quantity: payload.quantity,
      unit: target.unit,
      previousStock: prevUnrestricted,
      resultingStock: nextUnrestricted,
      ...(payload.source === 'bloc'
        ? { blocLocPrevious: prevBloc, blocLocResulting: nextBloc }
        : {}),
      unitPrice: scrapUnitPrice,
      reference: payload.reference.trim(),
      counterparty: `Scrap (${loc}) · ${payload.costCenter}`,
      batchOrLot: payload.source === 'bloc' ? `${loc}-SCRAP-BLOC` : `${loc}-SCRAP-UNRES`,
      documentDate: payload.date || undefined,
      userRemarks: payload.remarks.trim() || undefined,
      extraDetails: {
        'Scrap Disposal Slip #': payload.reference.trim(),
        'Cost Center': payload.costCenter,
        'Scrap Source': `${loc} / ${fromSub}`,
      },
      remarks: `${payload.remarks.trim()} (Write-Off Value ₹${(
        payload.quantity * scrapUnitPrice
      ).toFixed(2)})`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    setStore((prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === target.id
          ? {
              ...m,
              ...(loc === 'MPKS'
                ? { currentStock: nextUnrestricted, blocLocQty: nextBloc }
                : loc === 'MPKP'
                  ? { mpkpUnrestrictedQty: nextUnrestricted, mpkpBlocLocQty: nextBloc }
                  : { mpkwUnrestrictedQty: nextUnrestricted, mpkwBlocLocQty: nextBloc }),
              lastUpdatedBy: activeUser.name,
              lastUpdatedAt: timestamp,
            }
          : m
      ),
      transactions: [scrapTxn, ...prev.transactions],
    }));

    pushToast(
      'warning',
      `551 Scrap Write-Off (${loc} / ${fromSub}) · ${target.sku}`,
      `${payload.quantity} ${target.unit} written off to ${payload.costCenter}`
    );
    return { ok: true };
  };

  const handleResetFactoryData = async () => {
    const fresh = await resetStoreStateAsync(store.activeRole, store.activeUserId);
    prevStoreRef.current = fresh;
    prevMslSnapshotRef.current = null;
    skipNextSyncRef.current = true;
    setStore(fresh);
    setIsResetConfirmOpen(false);
    setActiveTab('inventory');
    pushToast('info', 'Store Data Reset', 'Restored 12 cookware raw materials and baseline audit logs.');
  };

  const handleClearCompanyData = async () => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      setIsClearDataConfirmOpen(false);
      return;
    }
    const cleared = await clearCompanyDataAsync(
      store.users,
      store.activeRole,
      store.activeUserId
    );
    prevStoreRef.current = cleared;
    prevMslSnapshotRef.current = null;
    skipNextSyncRef.current = true;
    setStore(cleared);
    setIsClearDataConfirmOpen(false);
    setActiveTab('inventory');
    pushToast(
      'info',
      'Old Company Data Deleted',
      'Cleared all MPKS, MPKP & MPKW stock, orders, BOM, and audit logs. Operator logins preserved — ready for new data import.'
    );
  };

  const handleRestoreBackup = async (restored: PersistedStoreState) => {
    const res = await replaceStoreStateAsync(restored);
    if (!res.ok) {
      pushToast('error', 'Backup Restore Failed', res.error);
      return;
    }
    prevStoreRef.current = restored;
    prevMslSnapshotRef.current = null;
    skipNextSyncRef.current = true;
    setStore(restored);
    setActiveTab('inventory');
    pushToast(
      'success',
      'Full Store Backup Restored',
      `${restored.materials.length.toLocaleString('en-IN')} materials & ${restored.transactions.length.toLocaleString('en-IN')} transactions loaded into IndexedDB.`
    );
  };

  const handleCreateUser = (payload: {
    name: string;
    employeeCode: string;
    position: string;
    role: Role;
    roles?: Role[];
    department: string;
    username: string;
    password: string;
  }): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Admins can create operator logins.' };
    }
    if (store.users.some((u) => u.username.toLowerCase() === payload.username.toLowerCase())) {
      return { ok: false, error: `Username "${payload.username}" is already assigned.` };
    }
    if (
      store.users.some((u) => u.employeeCode.toLowerCase() === payload.employeeCode.toLowerCase())
    ) {
      return { ok: false, error: `Employee code "${payload.employeeCode}" already exists.` };
    }

    const normalizedRoles =
      payload.roles && payload.roles.length > 0
        ? Array.from(new Set(payload.roles))
        : [payload.role];
    const primaryRole = pickPrimaryRole(normalizedRoles);

    const newUser: UserAccount = {
      id: `usr-${Date.now().toString(36)}`,
      ...payload,
      role: primaryRole,
      roles: normalizedRoles,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    setStore((prev) => ({
      ...prev,
      users: [newUser, ...prev.users],
    }));

    pushToast(
      'success',
      `Login Created for ${newUser.name}`,
      `${newUser.position} → ${normalizedRoles.map((r) => r.toUpperCase()).join(' + ')} access (${newUser.username})`
    );
    return { ok: true };
  };

  const handleUpdateUser = (
    userId: string,
    payload: {
      name: string;
      employeeCode: string;
      position: string;
      role: Role;
      roles?: Role[];
      department: string;
      username: string;
      password: string;
    }
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Admins can update operator logins.' };
    }
    if (
      store.users.some(
        (u) => u.id !== userId && u.username.toLowerCase() === payload.username.toLowerCase()
      )
    ) {
      return { ok: false, error: `Username "${payload.username}" is already taken.` };
    }
    const normalizedRoles =
      payload.roles && payload.roles.length > 0
        ? Array.from(new Set(payload.roles))
        : [payload.role];
    const primaryRole = pickPrimaryRole(normalizedRoles);

    if (userId === activeUser.id && !normalizedRoles.includes('admin')) {
      return { ok: false, error: 'Cannot downgrade your own active Admin session.' };
    }

    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId ? { ...u, ...payload, role: primaryRole, roles: normalizedRoles } : u
      ),
    }));
    pushToast(
      'success',
      `Updated Account · ${payload.name}`,
      `${payload.position} (${normalizedRoles.map((r) => r.toUpperCase()).join(' + ')})`
    );
    return { ok: true };
  };

  const handleToggleUserActive = (userId: string) => {
    if (!activeUser || !activeUser.roles.includes('admin') || userId === activeUser.id) return;
    const target = store.users.find((u) => u.id === userId);
    if (!target) return;

    const nextActive = !target.isActive;
    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, isActive: nextActive } : u)),
    }));
    pushToast(
      nextActive ? 'success' : 'warning',
      nextActive ? `Account Enabled · ${target.name}` : `Account Disabled · ${target.name}`,
      `${target.username} (${target.position})`
    );
  };

  const handleConfirmDeleteUser = () => {
    if (!deletingUser || !activeUser || !activeUser.roles.includes('admin')) return;
    if (deletingUser.id === activeUser.id) return;

    setStore((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.id !== deletingUser.id),
    }));
    pushToast(
      'warning',
      `Removed Operator Account`,
      `${deletingUser.name} (${deletingUser.username})`
    );
    setDeletingUser(null);
  };

  const handleBulkPriceUpdate = (updates: ParsedPriceUpdate[], fileName: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const now = new Date().toISOString();
    const updateMap = new Map(updates.map((u) => [u.materialId, u.newPrice]));
    const unitById = new Map(store.materials.map((m) => [m.id, m.unit]));
    const changedItems = updates.filter((u) => u.newPrice !== u.oldPrice);

    const updatedMaterials = store.materials.map((m) => {
      const nextPrice = updateMap.get(m.id);
      if (nextPrice === undefined) return m;
      return {
        ...m,
        unitPrice: nextPrice,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: now,
      };
    });

    const priceAuditEntries: Transaction[] = changedItems.map((u) => ({
      id: createUniqueId('TXN'),
      timestamp: now,
      type: 'OVERRIDE',
      movementCode: 'MR21',
      materialId: u.materialId,
      sku: u.sku,
      materialName: u.name,
      quantity: u.currentStock,
      unit: (unitById.get(u.materialId) || 'Kg') as UnitType,
      previousStock: u.currentStock,
      resultingStock: u.currentStock,
      reference: `PRICE-XLSX-${now.slice(0, 10).replace(/-/g, '')}`,
      counterparty: `Excel Upload (${fileName})`,
      batchOrLot: 'UNIT-PRICE-REVISION',
      remarks: `Unit price updated from ₹${u.oldPrice} to ₹${u.newPrice}`,
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    }));

    setStore((prev) => ({
      ...prev,
      materials: updatedMaterials,
      transactions: [...priceAuditEntries, ...prev.transactions],
    }));

    pushToast(
      'success',
      `Updated ${changedItems.length} Raw Material Price(s)`,
      `Current values recalculated from ${fileName}`
    );
  };

  const handleBulkStockUpdate = (updates: ParsedStockUpdate[], fileName: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const now = new Date().toISOString();
    const dateStamp = now.slice(0, 10).replace(/-/g, '');
    const existingById = new Map<string, ParsedStockUpdate>();
    updates.forEach((u) => {
      if (u.materialId) existingById.set(u.materialId, u);
    });

    const updatedMaterials = store.materials.map((m) => {
      const upd = existingById.get(m.id);
      if (!upd) return m;
      return {
        ...m,
        name: upd.name,
        materialCategory: upd.materialCategory,
        unit: upd.unit,
        currentStock: upd.newStock,
        qualityInspectionQty: upd.newQualityInspection,
        blocLocQty: upd.newBlocLoc,
        mpkpUnrestrictedQty: upd.newMpkpUnrestricted,
        mpkpQualInsQty: upd.newMpkpQualIns,
        mpkpBlocLocQty: upd.newMpkpBlocLoc,
        mpkwUnrestrictedQty: upd.newMpkwUnrestricted,
        mpkwBlocLocQty: upd.newMpkwBlocLoc,
        mpkwReturnQty: upd.newMpkwReturn,
        unitPrice: upd.newPrice,
        minReorderLevel: upd.hasMslCol ? upd.newMsl : m.minReorderLevel,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: now,
      };
    });

    const newMaterials: RawMaterial[] = [];
    const newMatIdBySku = new Map<string, string>();
    updates.forEach((u) => {
      if (!u.isNew) return;
      const newId = createUniqueId('MAT');
      newMatIdBySku.set(u.sku, newId);
      newMaterials.push({
        id: newId,
        sku: u.sku,
        name: u.name,
        grade: '',
        materialCategory: u.materialCategory,
        currentStock: u.newStock,
        qualityInspectionQty: u.newQualityInspection,
        blocLocQty: u.newBlocLoc,
        mpkpUnrestrictedQty: u.newMpkpUnrestricted,
        mpkpQualInsQty: u.newMpkpQualIns,
        mpkpBlocLocQty: u.newMpkpBlocLoc,
        mpkwUnrestrictedQty: u.newMpkwUnrestricted,
        mpkwBlocLocQty: u.newMpkwBlocLoc,
        mpkwReturnQty: u.newMpkwReturn,
        unit: u.unit,
        minReorderLevel: u.hasMslCol ? u.newMsl : undefined,
        binLocation: '',
        unitPrice: u.newPrice,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: now,
      });
    });

    const stockAuditEntries: Transaction[] = [];
    updates.forEach((u) => {
      const mpksChanged =
        u.newStock !== u.oldStock ||
        u.newQualityInspection !== u.oldQualityInspection ||
        u.newBlocLoc !== u.oldBlocLoc;
      const mpkpChanged =
        u.newMpkpUnrestricted !== u.oldMpkpUnrestricted ||
        u.newMpkpQualIns !== u.oldMpkpQualIns ||
        u.newMpkpBlocLoc !== u.oldMpkpBlocLoc;
      const mpkwChanged =
        u.newMpkwUnrestricted !== u.oldMpkwUnrestricted ||
        u.newMpkwBlocLoc !== u.oldMpkwBlocLoc ||
        u.newMpkwReturn !== u.oldMpkwReturn;
      const priceChanged = !u.isNew && u.newPrice !== u.oldPrice;
      const mslChanged = Boolean(u.hasMslCol && u.newMsl !== u.oldMsl);

      if (!u.isNew && !mpksChanged && !mpkpChanged && !mpkwChanged && !priceChanged && !mslChanged) {
        return;
      }

      const matId =
        u.materialId || newMatIdBySku.get(u.sku) || createUniqueId('MAT');

      const totalOldU = u.oldStock + u.oldMpkpUnrestricted + u.oldMpkwUnrestricted;
      const totalNewU = u.newStock + u.newMpkpUnrestricted + u.newMpkwUnrestricted;

      const movementCode = u.isNew
        ? '561'
        : totalNewU > totalOldU
          ? '701'
          : totalNewU < totalOldU
            ? '702'
            : u.newBlocLoc !== u.oldBlocLoc ||
                u.newMpkpBlocLoc !== u.oldMpkpBlocLoc ||
                u.newMpkwBlocLoc !== u.oldMpkwBlocLoc
              ? '344'
              : 'MR21';

      const txnType = u.isNew ? 'INWARD' : 'OVERRIDE';

      const primaryFactoryLoc: FactoryLocationCode =
        mpksChanged || u.newStock > 0 || u.newQualityInspection > 0 || u.newBlocLoc > 0
          ? 'MPKS'
          : mpkpChanged ||
              u.newMpkpUnrestricted > 0 ||
              u.newMpkpQualIns > 0 ||
              u.newMpkpBlocLoc > 0
            ? 'MPKP'
            : 'MPKW';

      const notes: string[] = [];
      if (u.isNew) {
        notes.push(
          `New ${u.materialCategory} imported via Excel · MPKS:${u.newStock}/${u.newQualityInspection}/${u.newBlocLoc}, MPKP:${u.newMpkpUnrestricted}/${u.newMpkpQualIns}/${u.newMpkpBlocLoc}, MPKW:${u.newMpkwUnrestricted}/${u.newMpkwBlocLoc}/${u.newMpkwReturn} ${u.unit}`
        );
      } else {
        if (mpksChanged) {
          notes.push(
            `MPKS: ${u.oldStock}/${u.oldQualityInspection}/${u.oldBlocLoc} → ${u.newStock}/${u.newQualityInspection}/${u.newBlocLoc} ${u.unit}`
          );
        }
        if (mpkpChanged) {
          notes.push(
            `MPKP: ${u.oldMpkpUnrestricted}/${u.oldMpkpQualIns}/${u.oldMpkpBlocLoc} → ${u.newMpkpUnrestricted}/${u.newMpkpQualIns}/${u.newMpkpBlocLoc} ${u.unit}`
          );
        }
        if (mpkwChanged) {
          notes.push(
            `MPKW: ${u.oldMpkwUnrestricted}/${u.oldMpkwBlocLoc}/${u.oldMpkwReturn} → ${u.newMpkwUnrestricted}/${u.newMpkwBlocLoc}/${u.newMpkwReturn} ${u.unit}`
          );
        }
      }
      if (priceChanged) {
        notes.push(`Rate: ₹${u.oldPrice} → ₹${u.newPrice}`);
      }
      if (mslChanged) {
        notes.push(`MSL: ${u.oldMsl ?? 'Optional'} → ${u.newMsl ?? 'Optional'}`);
      }

      const movedQty = u.isNew
        ? totalNewU ||
          u.newQualityInspection + u.newBlocLoc + u.newMpkpQualIns + u.newMpkpBlocLoc + u.newMpkwBlocLoc + u.newMpkwReturn
        : Math.abs(totalNewU - totalOldU) ||
          Math.abs(u.newQualityInspection - u.oldQualityInspection) ||
          Math.abs(u.newBlocLoc - u.oldBlocLoc) ||
          Math.abs(u.newMpkpQualIns - u.oldMpkpQualIns) ||
          Math.abs(u.newMpkpBlocLoc - u.oldMpkpBlocLoc) ||
          Math.abs(u.newMpkwBlocLoc - u.oldMpkwBlocLoc) ||
          Math.abs(u.newMpkwReturn - u.oldMpkwReturn);

      stockAuditEntries.push({
        id: createUniqueId('TXN'),
        timestamp: now,
        type: txnType,
        movementCode,
        factoryLocation: primaryFactoryLoc,
        materialId: matId,
        sku: u.sku,
        materialName: u.name,
        quantity: Number(movedQty.toFixed(2)),
        unit: u.unit,
        previousStock: totalOldU,
        resultingStock: totalNewU,
        ...(u.newQualityInspection !== u.oldQualityInspection
          ? { qiPrevious: u.oldQualityInspection, qiResulting: u.newQualityInspection }
          : {}),
        ...(u.newBlocLoc !== u.oldBlocLoc
          ? { blocLocPrevious: u.oldBlocLoc, blocLocResulting: u.newBlocLoc }
          : {}),
        ...(priceChanged ? { previousUnitPrice: u.oldPrice, unitPrice: u.newPrice } : {}),
        reference: `STOCK-XLSX-${dateStamp}`,
        counterparty: `Admin Multi-Location Import (${fileName})`,
        batchOrLot: u.isNew ? 'INITIAL-STOCK-UPLOAD' : 'ADMIN-STOCK-UPLOAD',
        remarks: notes.join(' · '),
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    });

    // Also sync updated description/unit into BOM items automatically
    const updatedBomItems = store.bomItems.map((b) => {
      const updByFg = existingById.get(b.fgMaterialId);
      const updByRm = existingById.get(b.rmMaterialId);
      if (!updByFg && !updByRm) return b;
      return {
        ...b,
        ...(updByFg ? { fgDescription: updByFg.name } : {}),
        ...(updByRm ? { rmDescription: updByRm.name, uom: updByRm.unit } : {}),
        updatedBy: activeUser.name,
        updatedAt: now,
      };
    });

    const nextMaterials = [...newMaterials, ...updatedMaterials];
    setStore((prev) => ({
      ...prev,
      materials: nextMaterials,
      bomItems: updatedBomItems,
      transactions: [...stockAuditEntries, ...prev.transactions],
      skipDemoSeed: true,
    }));

    const importMismatches = detectCatalogAndBomMismatches(nextMaterials, updatedBomItems);
    pushToast(
      'success',
      `All-Location Stock Imported from Excel`,
      `${stockAuditEntries.length} movement(s) logged across MPKS/MPKP/MPKW from ${fileName}${
        newMaterials.length > 0 ? ` · ${newMaterials.length} new SKU(s) added` : ''
      }`
    );
    if (importMismatches.length > 0) {
      pushToast(
        'warning',
        `${importMismatches.length} RM / FG Mismatch${importMismatches.length > 1 ? 'es' : ''} Detected`,
        'Check Materials List or Master Inventory to resolve conflicting codes/descriptions.'
      );
    }
  };

  // --- Bill of Material (BOM) Handlers with Bidirectional Materials List Sync ---
  const upsertCatalogMaterialFromBom = (
    catalog: RawMaterial[],
    params: {
      materialId?: string;
      code: string;
      description: string;
      category: MaterialCategory;
      uom: UnitType;
      userName: string;
      now: string;
      allowOverwriteExistingDesc?: boolean;
    }
  ): { material: RawMaterial; changed: boolean } => {
    const cleanCode = params.code.trim().toUpperCase();
    const cleanDesc = params.description.trim() || cleanCode;
    const existingIdx = catalog.findIndex(
      (m) =>
        (params.materialId && m.id === params.materialId) ||
        m.sku.toUpperCase() === cleanCode
    );

    if (existingIdx >= 0) {
      const existing = catalog[existingIdx];
      const shouldSyncUnit = params.category === 'RM';
      const allowDescUpdate = Boolean(params.allowOverwriteExistingDesc);
      const nextName = allowDescUpdate ? cleanDesc : existing.name;
      if (
        existing.sku !== cleanCode ||
        existing.name !== nextName ||
        (shouldSyncUnit && existing.unit !== params.uom)
      ) {
        const updated: RawMaterial = {
          ...existing,
          sku: cleanCode,
          name: nextName,
          unit: shouldSyncUnit ? params.uom : existing.unit,
          lastUpdatedBy: params.userName,
          lastUpdatedAt: params.now,
        };
        catalog[existingIdx] = updated;
        return { material: updated, changed: true };
      }
      return { material: existing, changed: false };
    }

    const created: RawMaterial = {
      id: createUniqueId('MAT'),
      sku: cleanCode,
      name: cleanDesc,
      grade: 'Synced via Bill of Material',
      materialCategory: params.category,
      currentStock: 0,
      qualityInspectionQty: 0,
      blocLocQty: 0,
      mpkpUnrestrictedQty: 0,
      mpkpQualInsQty: 0,
      mpkpBlocLocQty: 0,
      mpkwUnrestrictedQty: 0,
      mpkwBlocLocQty: 0,
      mpkwReturnQty: 0,
      unit: params.uom,
      minReorderLevel: undefined,
      binLocation:
        params.category === 'FG'
          ? 'MPKP · FG Line'
          : params.category === 'SFG'
            ? 'MPKP · SFG WIP'
            : 'MPKS · Main Store',
      unitPrice: 0,
      lastUpdatedBy: params.userName,
      lastUpdatedAt: params.now,
    };
    catalog.unshift(created);
    return { material: created, changed: true };
  };

  const handleSaveBomItem = (
    payload: SaveBomItemPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Admin can edit the Bill of Material.' };
    }
    const cleanFgCode = payload.fgCode.trim().toUpperCase();
    const cleanRmCode = payload.rmCode.trim().toUpperCase();
    if (!cleanFgCode || !cleanRmCode) {
      return { ok: false, error: 'Both FG_Code and RM_Code are required.' };
    }
    if (!Number.isFinite(payload.qtyPerUnit) || payload.qtyPerUnit <= 0) {
      return { ok: false, error: 'BOM Consumption Qty must be greater than zero.' };
    }

    const duplicate = store.bomItems.find(
      (b) =>
        b.id !== payload.id &&
        b.fgCode.toUpperCase() === cleanFgCode &&
        b.rmCode.toUpperCase() === cleanRmCode
    );
    if (duplicate) {
      return {
        ok: false,
        error: `${cleanRmCode} is already mapped under ${cleanFgCode}. Edit the existing row instead.`,
      };
    }

    const now = new Date().toISOString();
    const isAdminUser = activeUser.roles.includes('admin');
    const nextMaterials = [...store.materials];
    const fgSync = upsertCatalogMaterialFromBom(nextMaterials, {
      materialId: payload.fgMaterialId,
      code: cleanFgCode,
      description: payload.fgDescription,
      category: 'FG',
      uom: 'Pcs',
      userName: activeUser.name,
      now,
      allowOverwriteExistingDesc: isAdminUser,
    });
    const rmSync = upsertCatalogMaterialFromBom(nextMaterials, {
      materialId: payload.rmMaterialId,
      code: cleanRmCode,
      description: payload.rmDescription,
      category: 'RM',
      uom: payload.uom,
      userName: activeUser.name,
      now,
      allowOverwriteExistingDesc: isAdminUser,
    });

    const resolvedFgDesc = isAdminUser ? payload.fgDescription.trim() || fgSync.material.name : fgSync.material.name;
    const resolvedRmDesc = isAdminUser ? payload.rmDescription.trim() || rmSync.material.name : rmSync.material.name;

    const newItem: BomItem = {
      id: payload.id || createUniqueId('BOM'),
      fgMaterialId: fgSync.material.id,
      fgCode: fgSync.material.sku,
      fgDescription: resolvedFgDesc,
      rmMaterialId: rmSync.material.id,
      rmCode: rmSync.material.sku,
      rmDescription: resolvedRmDesc,
      qtyPerUnit: Number(payload.qtyPerUnit.toFixed(4)),
      uom: payload.uom,
      updatedBy: activeUser.name,
      updatedAt: now,
    };

    const baseBomItems = payload.id
      ? store.bomItems.map((b) => (b.id === payload.id ? newItem : b))
      : [newItem, ...store.bomItems];

    // Keep descriptions consistent across all BOM lines sharing the same FG or RM code when Admin updates
    const nextBomItems = isAdminUser
      ? baseBomItems.map((b) => {
          const sameFg =
            b.fgMaterialId === newItem.fgMaterialId ||
            b.fgCode.toUpperCase() === newItem.fgCode.toUpperCase();
          const sameRm =
            b.rmMaterialId === newItem.rmMaterialId ||
            b.rmCode.toUpperCase() === newItem.rmCode.toUpperCase();
          if (!sameFg && !sameRm) return b;
          return {
            ...b,
            ...(sameFg ? { fgDescription: resolvedFgDesc } : {}),
            ...(sameRm ? { rmDescription: resolvedRmDesc } : {}),
            updatedBy: activeUser.name,
            updatedAt: now,
          };
        })
      : baseBomItems;

    // Interconnect Master BOM -> SFG BOM: auto-update matching RM qty/UOM/description in SFG BOM
    const sfgSyncRes = syncMasterBomChangeToSfgBom({
      fgCode: newItem.fgCode,
      rmCode: newItem.rmCode,
      newQtyPerUnit: newItem.qtyPerUnit,
      newUom: newItem.uom,
      newRmDescription: isAdminUser ? resolvedRmDesc : undefined,
      sfgBomItems: store.sfgBomItems || [],
      userName: activeUser.name,
      now,
    });
    const nextSfgBomItems = isAdminUser
      ? sfgSyncRes.nextSfgBomItems.map((row) =>
          row.fgCode.trim().toUpperCase() === newItem.fgCode.toUpperCase()
            ? { ...row, fgDescription: resolvedFgDesc, updatedBy: activeUser.name, updatedAt: now }
            : row
        )
      : sfgSyncRes.nextSfgBomItems;

    setStore((prev) => ({
      ...prev,
      materials: fgSync.changed || rmSync.changed ? nextMaterials : prev.materials,
      bomItems: nextBomItems,
      sfgBomItems:
        sfgSyncRes.updatedCount > 0 || isAdminUser ? nextSfgBomItems : prev.sfgBomItems,
    }));

    pushToast(
      'success',
      payload.id ? 'BOM Line Updated' : 'BOM Line Added',
      `${newItem.fgCode} ← ${newItem.rmCode} (${newItem.qtyPerUnit} ${newItem.uom})${
        sfgSyncRes.updatedCount > 0
          ? ` · Auto-updated ${sfgSyncRes.updatedCount} SFG BOM line(s)`
          : ''
      }`
    );
    const mismatches = detectCatalogAndBomMismatches(nextMaterials, nextBomItems);
    if (mismatches.length > 0 && isAdminUser) {
      pushToast(
        'warning',
        `${mismatches.length} Catalog Mismatch${mismatches.length > 1 ? 'es' : ''} Detected`,
        mismatches[0].title
      );
    }
    return { ok: true };
  };

  const handleUpdateBomDescription = (
    payload: UpdateBomDescriptionPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Admin can change descriptions in the Master BOM List.' };
    }
    const cleanCode = normalizeItemCode(payload.code);
    const cleanDesc = payload.newDescription.trim();
    if (!cleanCode || !cleanDesc) {
      return { ok: false, error: 'Description cannot be empty.' };
    }

    const now = new Date().toISOString();
    let updatedMaterialsCount = 0;
    const nextMaterials = store.materials.map((m) => {
      const matches =
        (payload.materialId && m.id === payload.materialId) ||
        normalizeItemCode(m.sku) === cleanCode;
      if (!matches) return m;
      updatedMaterialsCount += 1;
      return {
        ...m,
        name: cleanDesc,
        lastUpdatedBy: activeUser.name,
        lastUpdatedAt: now,
      };
    });

    let updatedBomCount = 0;
    const nextBomItems = store.bomItems.map((b) => {
      const matches =
        payload.targetType === 'FG'
          ? (payload.materialId && b.fgMaterialId === payload.materialId) ||
            normalizeItemCode(b.fgCode) === cleanCode
          : (payload.materialId && b.rmMaterialId === payload.materialId) ||
            normalizeItemCode(b.rmCode) === cleanCode;
      if (!matches) return b;
      updatedBomCount += 1;
      return {
        ...b,
        ...(payload.targetType === 'FG'
          ? { fgDescription: cleanDesc }
          : { rmDescription: cleanDesc }),
        updatedBy: activeUser.name,
        updatedAt: now,
      };
    });

    const nextSfgBomItems = (store.sfgBomItems || []).map((row) => {
      const matchFg =
        payload.targetType === 'FG' && normalizeItemCode(row.fgCode) === cleanCode;
      const matchRm =
        payload.targetType === 'RM' &&
        ((row.rmCode && normalizeItemCode(row.rmCode) === cleanCode) ||
          (!row.rmCode && normalizeItemCode(row.pressedSfgCode) === cleanCode));
      if (!matchFg && !matchRm) return row;
      return {
        ...row,
        ...(matchFg ? { fgDescription: cleanDesc } : {}),
        ...(matchRm && row.rmCode ? { rmDescription: cleanDesc } : {}),
        ...(matchRm && !row.rmCode ? { pressedSfgDescription: cleanDesc } : {}),
        updatedBy: activeUser.name,
        updatedAt: now,
      };
    });

    setStore((prev) => ({
      ...prev,
      materials: updatedMaterialsCount > 0 ? nextMaterials : prev.materials,
      bomItems: nextBomItems,
      sfgBomItems: nextSfgBomItems,
    }));

    pushToast(
      'success',
      `${payload.targetType} Description Updated (${cleanCode})`,
      `"${cleanDesc}" synced across ${updatedBomCount} BOM line(s) and Master Catalog.`
    );

    const remaining = detectCatalogAndBomMismatches(nextMaterials, nextBomItems);
    if (remaining.length > 0) {
      pushToast(
        'warning',
        `${remaining.length} Mismatch${remaining.length > 1 ? 'es' : ''} Remaining`,
        remaining[0].title
      );
    }
    return { ok: true };
  };

  const handleSyncMasterDescToBom = (code: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const cleanCode = normalizeItemCode(code);
    const masterMat = store.materials.find((m) => normalizeItemCode(m.sku) === cleanCode);
    if (!masterMat) return;
    const now = new Date().toISOString();
    let syncedLines = 0;
    const nextBomItems = store.bomItems.map((b) => {
      const matchFg =
        b.fgMaterialId === masterMat.id || normalizeItemCode(b.fgCode) === cleanCode;
      const matchRm =
        b.rmMaterialId === masterMat.id || normalizeItemCode(b.rmCode) === cleanCode;
      if (!matchFg && !matchRm) return b;
      syncedLines += 1;
      return {
        ...b,
        ...(matchFg ? { fgMaterialId: masterMat.id, fgDescription: masterMat.name } : {}),
        ...(matchRm ? { rmMaterialId: masterMat.id, rmDescription: masterMat.name } : {}),
        updatedBy: activeUser.name,
        updatedAt: now,
      };
    });
    let syncedSfgLines = 0;
    const nextSfgBomItems = (store.sfgBomItems || []).map((row) => {
      const matchFg = normalizeItemCode(row.fgCode) === cleanCode;
      const matchPol = normalizeItemCode(row.polishedSfgCode) === cleanCode;
      const matchPrs = normalizeItemCode(row.pressedSfgCode) === cleanCode;
      const matchRm = Boolean(row.rmCode && normalizeItemCode(row.rmCode) === cleanCode);
      if (!matchFg && !matchPol && !matchPrs && !matchRm) return row;
      syncedSfgLines += 1;
      return {
        ...row,
        ...(matchFg ? { fgMaterialId: masterMat.id, fgDescription: masterMat.name } : {}),
        ...(matchPol
          ? { polishedSfgMaterialId: masterMat.id, polishedSfgDescription: masterMat.name }
          : {}),
        ...(matchPrs
          ? { pressedSfgMaterialId: masterMat.id, pressedSfgDescription: masterMat.name }
          : {}),
        ...(matchRm ? { rmMaterialId: masterMat.id, rmDescription: masterMat.name } : {}),
        updatedBy: activeUser.name,
        updatedAt: now,
      };
    });
    if (syncedLines === 0 && syncedSfgLines === 0) return;
    setStore((prev) => ({
      ...prev,
      bomItems: syncedLines > 0 ? nextBomItems : prev.bomItems,
      sfgBomItems: syncedSfgLines > 0 ? nextSfgBomItems : prev.sfgBomItems,
    }));
    pushToast(
      'success',
      `Master Description Synced to BOM (${masterMat.sku})`,
      `Updated ${syncedLines} Master BOM & ${syncedSfgLines} SFG BOM line(s) to "${masterMat.name}".`
    );
  };

  const handleDeleteBomItem = (bomId: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const target = store.bomItems.find((b) => b.id === bomId);
    if (!target) return;
    setStore((prev) => ({
      ...prev,
      bomItems: prev.bomItems.filter((b) => b.id !== bomId),
    }));
    pushToast(
      'warning',
      'BOM Component Removed',
      `${target.rmCode} removed from ${target.fgCode}`
    );
  };

  const handleBulkImportBom = (
    rows: ImportedBomRowInput[],
    fileName: string,
    options?: { mode?: 'upsert' | 'new_fg_only' }
  ): { ok: boolean; error?: string; added?: number; updated?: number; materialsSynced?: number } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return { ok: false, error: 'Only Admin can import BOM Excel.' };
    }
    if (!rows || rows.length === 0) {
      return { ok: false, error: 'No valid BOM rows to import.' };
    }

    const mode = options?.mode ?? 'upsert';
    const existingFgCodes = new Set(store.bomItems.map((b) => b.fgCode.trim().toUpperCase()));

    if (mode === 'new_fg_only') {
      const incomingFgCodes = Array.from(
        new Set(rows.map((r) => r.fgCode.trim().toUpperCase()).filter(Boolean))
      );
      if (incomingFgCodes.length !== 1) {
        return {
          ok: false,
          error:
            'Upload New FG BOM accepts exactly one Finished Good (FG_Code) per upload. Found ' +
            `${incomingFgCodes.length} FG codes.`,
        };
      }
      const targetFgCode = incomingFgCodes[0];
      if (existingFgCodes.has(targetFgCode)) {
        return {
          ok: false,
          error: `FG_Code "${targetFgCode}" already has an existing BOM. Existing BOMs are protected and cannot be overwritten in Add New FG BOM mode.`,
        };
      }
    }

    const now = new Date().toISOString();
    const nextMaterials = [...store.materials];
    const nextBomItems = [...store.bomItems];
    let added = 0;
    let updated = 0;
    let materialsSynced = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const fgSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: row.fgCode,
        description: row.fgDescription,
        category: 'FG',
        uom: 'Pcs',
        userName: activeUser.name,
        now,
        allowOverwriteExistingDesc: false,
      });
      const rmSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: row.rmCode,
        description: row.rmDescription,
        category: 'RM',
        uom: row.uom,
        userName: activeUser.name,
        now,
        allowOverwriteExistingDesc: false,
      });
      if (fgSync.changed) materialsSynced += 1;
      if (rmSync.changed) materialsSynced += 1;

      const existingBomIdx = nextBomItems.findIndex(
        (b) =>
          b.fgCode.toUpperCase() === fgSync.material.sku.toUpperCase() &&
          b.rmCode.toUpperCase() === rmSync.material.sku.toUpperCase()
      );

      const bomRecord: BomItem = {
        id: existingBomIdx >= 0 ? nextBomItems[existingBomIdx].id : createUniqueId('BOM'),
        fgMaterialId: fgSync.material.id,
        fgCode: fgSync.material.sku,
        fgDescription: row.fgDescription.trim() || fgSync.material.name,
        rmMaterialId: rmSync.material.id,
        rmCode: rmSync.material.sku,
        rmDescription: row.rmDescription.trim() || rmSync.material.name,
        qtyPerUnit: row.qtyPerUnit,
        uom: row.uom,
        updatedBy: activeUser.name,
        updatedAt: now,
      };

      if (existingBomIdx >= 0) {
        nextBomItems[existingBomIdx] = bomRecord;
        updated += 1;
      } else {
        nextBomItems.unshift(bomRecord);
        added += 1;
      }
    }

    // Interconnect Master BOM Bulk Import -> SFG BOM
    let nextSfgBomItems = store.sfgBomItems || [];
    let sfgBomSyncedCount = 0;
    if (nextSfgBomItems.length > 0) {
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const syncRes = syncMasterBomChangeToSfgBom({
          fgCode: row.fgCode,
          rmCode: row.rmCode,
          newQtyPerUnit: row.qtyPerUnit,
          newUom: row.uom,
          sfgBomItems: nextSfgBomItems,
          userName: activeUser.name,
          now,
        });
        nextSfgBomItems = syncRes.nextSfgBomItems;
        sfgBomSyncedCount += syncRes.updatedCount;
      }
    }

    setStore((prev) => ({
      ...prev,
      materials: nextMaterials,
      bomItems: nextBomItems,
      sfgBomItems: sfgBomSyncedCount > 0 ? nextSfgBomItems : prev.sfgBomItems,
    }));

    const bomMismatches = detectCatalogAndBomMismatches(nextMaterials, nextBomItems);
    const sfgSyncText =
      sfgBomSyncedCount > 0 ? ` · ${sfgBomSyncedCount} SFG BOM line(s) auto-updated` : '';
    if (mode === 'new_fg_only') {
      const addedFgCode = rows[0].fgCode.trim().toUpperCase();
      pushToast(
        'success',
        `New FG BOM Added · ${addedFgCode}`,
        `${added} component line(s) added from ${fileName} without modifying any existing BOMs.${sfgSyncText}`
      );
    } else {
      pushToast(
        'success',
        `BOM Excel Imported (${fileName})`,
        `${added} added · ${updated} updated · Materials List auto-synced${sfgSyncText}`
      );
    }
    if (bomMismatches.length > 0) {
      pushToast(
        'warning',
        `${bomMismatches.length} Code / Description Mismatch${bomMismatches.length > 1 ? 'es' : ''} Detected`,
        'Review mismatches in Bill of Material or Materials List and update accordingly.'
      );
    }
    return { ok: true, added, updated, materialsSynced };
  };

  // --- SAP Order-to-Production-to-FG Interlinked Handlers (VA01 -> MD04 -> PRD -> CO11N) ---
  const nextSequentialOrderCode = (
    prefix: string,
    existingCodes: string[],
    startSeq: number
  ): string => {
    const year = new Date().getFullYear();
    let maxSeq = startSeq;
    existingCodes.forEach((code) => {
      const m = code.match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
      }
    });
    return `${prefix}-${year}-${maxSeq + 1}`;
  };

  const handleSaveCustomerProfile = (
    payload: SaveCustomerProfilePayload
  ): { ok: boolean; error?: string; profile?: CustomerProfile } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return { ok: false, error: 'Only Planning, Director, or Admin can save Customer Address profiles.' };
    }
    const cleanName = payload.customerName.trim();
    if (!cleanName) {
      return { ok: false, error: 'Customer Name is required.' };
    }
    const now = new Date().toISOString();
    const existing =
      (payload.id && store.customerProfiles.find((c) => c.id === payload.id)) ||
      store.customerProfiles.find(
        (c) => c.customerName.toLowerCase() === cleanName.toLowerCase()
      );

    const profile: CustomerProfile = {
      id: existing ? existing.id : createUniqueId('CUST'),
      customerName: cleanName,
      billingAddressName: payload.billingAddressName.trim() || `${cleanName}-Billing-1`,
      billingAddress: payload.billingAddress.trim(),
      billingGstin: payload.billingGstin.trim().toUpperCase(),
      gstCategory: payload.gstCategory,
      placeOfSupply: payload.placeOfSupply.trim(),
      shippingAddressName:
        payload.shippingAddressName.trim() ||
        payload.billingAddressName.trim() ||
        `${cleanName}-Shipping-1`,
      shippingAddress: payload.shippingAddress.trim() || payload.billingAddress.trim(),
      shippingGstin: payload.shippingGstin?.trim().toUpperCase() || undefined,
      updatedAt: now,
    };

    setStore((prev) => ({
      ...prev,
      customerProfiles: existing
        ? prev.customerProfiles.map((c) => (c.id === existing.id ? profile : c))
        : [profile, ...prev.customerProfiles],
    }));

    pushToast('success', 'Customer Address Saved', `${profile.customerName} (${profile.billingGstin || profile.gstCategory})`);
    return { ok: true, profile };
  };

  const handleDeleteCustomerProfile = (profileId: string) => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) return;
    setStore((prev) => ({
      ...prev,
      customerProfiles: prev.customerProfiles.filter((c) => c.id !== profileId),
    }));
    pushToast('warning', 'Customer Address Deleted', 'Removed from saved VA01 customer profiles');
  };

  const handleCreateSalesOrder = (
    payload: CreateSalesOrderPayload
  ): { ok: boolean; error?: string; createdPlanNumbers?: string[] } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Planning Department, Director, or Admin can create Sales Orders (VA01).',
      };
    }
    if (!payload.lines || payload.lines.length === 0) {
      return { ok: false, error: 'Add at least one Finished Good pressure cooker SKU line.' };
    }

    const now = new Date().toISOString();
    const matMap = new Map(store.materials.map((m) => [m.id, m]));
    const newSalesOrders: SalesOrder[] = [];
    const newPlannedOrders: PlannedOrder[] = [];
    const runningPlanCodes = store.plannedOrders.map((p) => p.planOrderNumber);
    const createdPlanNumbers: string[] = [];

    for (let i = 0; i < payload.lines.length; i += 1) {
      const line = payload.lines[i];
      const fg = matMap.get(line.materialId);
      if (!fg || !isFinishedGood(fg)) {
        return {
          ok: false,
          error: `Line ${i + 1}: Select a valid Finished Good (FG) pressure cooker SKU.`,
        };
      }
      if (!Number.isFinite(line.orderedQty) || line.orderedQty <= 0) {
        return {
          ok: false,
          error: `Line ${i + 1} (${fg.sku}): Ordered quantity must be greater than zero.`,
        };
      }

      const soId = createUniqueId('SO');
      const itemNo = String((i + 1) * 10);
      const soRecord: SalesOrder = {
        id: soId,
        soNumber: payload.soNumber,
        itemNo,
        customer: payload.customer,
        customerPoRef: payload.customerPoRef,
        orderType: payload.orderType,
        sourceWarehouse: payload.sourceWarehouse,
        orderDate: payload.orderDate,
        deliveryDate: line.deliveryDate,
        materialId: fg.id,
        sku: fg.sku,
        materialName: fg.name,
        unit: fg.unit,
        orderedQty: line.orderedQty,
        unitPrice: line.unitPrice,
        hsnCode: line.hsnCode,
        gstRate: line.gstRate,
        taxTemplate: payload.taxTemplate,
        discountPercent: payload.discountPercent,
        discountAmount: payload.discountAmount,
        taxableAmount: line.taxableAmount,
        cgstRate: line.cgstRate,
        cgstAmount: line.cgstAmount,
        sgstRate: line.sgstRate,
        sgstAmount: line.sgstAmount,
        igstRate: line.igstRate,
        igstAmount: line.igstAmount,
        totalTaxAmount: line.totalTaxAmount,
        grandTotal: line.grandTotal,
        roundingAdjustment: payload.roundingAdjustment,
        roundedTotal: payload.roundedTotal,
        amountInWords: payload.amountInWords,
        billingAddressName: payload.billingAddressName,
        billingAddress: payload.billingAddress,
        billingGstin: payload.billingGstin,
        gstCategory: payload.gstCategory,
        placeOfSupply: payload.placeOfSupply,
        shippingAddressName: payload.shippingAddressName,
        shippingAddress: payload.shippingAddress,
        shippingGstin: payload.shippingGstin,
        companyAddressName: payload.companyAddressName,
        companyGstin: payload.companyGstin,
        companyAddress: payload.companyAddress,
        remarks: payload.remarks,
        ...(Array.isArray(line.customBom) ? { customBom: line.customBom } : {}),
        createdBy: activeUser.name,
        createdAt: now,
      };
      newSalesOrders.push(soRecord);

      const planOrderNumber = generateCompactOrderNumber('PLD', runningPlanCodes);
      runningPlanCodes.push(planOrderNumber);
      createdPlanNumbers.push(planOrderNumber);

      const planRecord: PlannedOrder = {
        id: createUniqueId('PLD'),
        planOrderNumber,
        salesOrderId: soId,
        soNumber: payload.soNumber,
        customer: payload.customer,
        soDeliveryDate: line.deliveryDate,
        materialId: fg.id,
        sku: fg.sku,
        materialName: fg.name,
        unit: fg.unit,
        plannedQty: line.orderedQty,
        plannedDate: line.plannedDate || line.deliveryDate,
        remarks: payload.remarks
          ? `Auto-created from ${payload.soNumber}/${itemNo} · ${payload.remarks}`
          : `Auto-created from ${payload.soNumber}/${itemNo} (Delivery ${line.deliveryDate})`,
        ...(Array.isArray(line.customBom) ? { customBom: line.customBom } : {}),
        createdBy: activeUser.name,
        createdAt: now,
        updatedAt: now,
      };
      newPlannedOrders.push(planRecord);
    }

    const soPriceByMatId = new Map<string, number>();
    const soHsnByMatId = new Map<string, string>();
    newSalesOrders.forEach((so) => {
      if (Number.isFinite(so.unitPrice) && so.unitPrice > 0) {
        soPriceByMatId.set(so.materialId, Number(so.unitPrice.toFixed(2)));
      }
      const cleanHsn = (so.hsnCode || '').trim();
      if (cleanHsn) {
        soHsnByMatId.set(so.materialId, cleanHsn);
      }
    });

    setStore((prev) => ({
      ...prev,
      materials:
        soPriceByMatId.size > 0 || soHsnByMatId.size > 0
          ? prev.materials.map((m) => {
              const soPrice = soPriceByMatId.get(m.id);
              const soHsn = soHsnByMatId.get(m.id);
              const priceChanged = soPrice !== undefined && m.unitPrice !== soPrice;
              const hsnChanged = Boolean(soHsn && m.hsnCode !== soHsn);
              if (!priceChanged && !hsnChanged) return m;
              return {
                ...m,
                ...(priceChanged ? { unitPrice: soPrice } : {}),
                ...(hsnChanged ? { hsnCode: soHsn } : {}),
                lastUpdatedBy: activeUser.name,
                lastUpdatedAt: now,
              };
            })
          : prev.materials,
      salesOrders: [...newSalesOrders, ...prev.salesOrders],
      plannedOrders: [...newPlannedOrders, ...prev.plannedOrders],
    }));

    pushToast(
      'success',
      `Sales Order ${payload.soNumber} Saved → MD04 Synced`,
      `Auto-created ${createdPlanNumbers.join(', ')} for ${payload.customer}`
    );

    return { ok: true, createdPlanNumbers };
  };

  const handleCreatePlannedOrder = (
    payload: CreatePlannedOrderPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Planning Department, Director, or Admin can create Planned Orders.',
      };
    }
    const fg = store.materials.find((m) => m.id === payload.materialId);
    if (!fg || !isFinishedGood(fg)) {
      return { ok: false, error: 'Select a valid Finished Good pressure cooker SKU.' };
    }
    if (!Number.isFinite(payload.plannedQty) || payload.plannedQty <= 0) {
      return { ok: false, error: 'Planned quantity must be greater than zero.' };
    }

    const now = new Date().toISOString();
    const planOrderNumber = generateCompactOrderNumber(
      'PLD',
      store.plannedOrders.map((p) => p.planOrderNumber)
    );

    const newPlan: PlannedOrder = {
      id: createUniqueId('PLD'),
      planOrderNumber,
      materialId: fg.id,
      sku: fg.sku,
      materialName: fg.name,
      unit: fg.unit,
      plannedQty: payload.plannedQty,
      plannedDate: payload.plannedDate,
      remarks: payload.remarks || 'Manual MTS planned order (MD04)',
      createdBy: activeUser.name,
      createdAt: now,
      updatedAt: now,
    };

    setStore((prev) => ({
      ...prev,
      plannedOrders: [newPlan, ...prev.plannedOrders],
    }));

    pushToast(
      'success',
      `Planned Order ${planOrderNumber} Created (MD04)`,
      `${fg.sku} · ${payload.plannedQty} ${fg.unit} scheduled for ${payload.plannedDate}`
    );
    return { ok: true };
  };

  const handleUpdatePlannedOrder = (
    payload: UpdatePlannedOrderPayload
  ): { ok: boolean; error?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return {
        ok: false,
        error: 'Only Planning Department, Director, or Admin can modify Planned Orders.',
      };
    }
    const target = store.plannedOrders.find((p) => p.id === payload.plannedOrderId);
    if (!target) {
      return { ok: false, error: 'Planned Order not found.' };
    }

    const linkedProdOrders = store.productionOrders.filter(
      (po) => po.plannedOrderId === target.id
    );
    const updateMap = new Map<
      string,
      {
        orderQty: number;
        hasCustomBomUpdate?: boolean;
        customBom?: ProductionOrder['customBom'];
      }
    >();
    if (payload.prodOrderUpdates) {
      for (const upd of payload.prodOrderUpdates) {
        if (!Number.isFinite(upd.orderQty) || upd.orderQty < 0) {
          return { ok: false, error: 'Issued quantity cannot be negative.' };
        }
        updateMap.set(upd.productionOrderId, {
          orderQty: Number(upd.orderQty.toFixed(2)),
          hasCustomBomUpdate: upd.hasCustomBomUpdate,
          customBom: upd.customBom,
        });
      }
    }

    let nextTotalReleased = 0;
    for (const po of linkedProdOrders) {
      const updEntry = updateMap.get(po.id);
      const nextQty = updEntry ? updEntry.orderQty : po.orderQty;
      const poMetrics = computeProductionOrderMetrics(po, store.fgConfirmations);
      if (nextQty < poMetrics.completedQty) {
        return {
          ok: false,
          error: `${po.prodOrderNumber} issued qty (${nextQty}) cannot be less than confirmed CO11N FG qty (${poMetrics.completedQty} ${po.unit}).`,
        };
      }
      nextTotalReleased = Number((nextTotalReleased + nextQty).toFixed(2));
    }

    if (payload.plannedQty < nextTotalReleased) {
      return {
        ok: false,
        error: `Planned Qty (${payload.plannedQty}) cannot be less than total Issued Qty (${nextTotalReleased} ${target.unit}).`,
      };
    }

    const now = new Date().toISOString();
    setStore((prev) => {
      let nextMaterials = prev.materials;
      if (updateMap.size > 0) {
        for (const po of linkedProdOrders) {
          const updEntry = updateMap.get(po.id);
          if (!updEntry) continue;
          const poMetrics = computeProductionOrderMetrics(po, prev.fgConfirmations);
          const nextPending = Math.max(0, Number((updEntry.orderQty - poMetrics.completedQty).toFixed(2)));
          nextMaterials = syncRmReserveForProdOrderChange(
            nextMaterials,
            po.id,
            nextPending,
            updEntry.orderQty <= 0,
            activeUser.name,
            now
          );
        }
      }

      return {
        ...prev,
        materials: nextMaterials,
        plannedOrders: prev.plannedOrders.map((p) => {
          if (p.id !== target.id) return p;
          const nextPlan: PlannedOrder = {
            ...p,
            plannedQty: payload.plannedQty,
            plannedDate: payload.plannedDate,
            remarks: payload.remarks,
            updatedAt: now,
          };
          if (payload.hasCustomBomUpdate) {
            if (Array.isArray(payload.customBom)) {
              nextPlan.customBom = payload.customBom;
            } else {
              delete nextPlan.customBom;
            }
          }
          return nextPlan;
        }),
        productionOrders:
          updateMap.size > 0
            ? prev.productionOrders.flatMap((po) => {
                if (po.plannedOrderId !== target.id || !updateMap.has(po.id)) {
                  return [po];
                }
                const updEntry = updateMap.get(po.id)!;
                if (updEntry.orderQty <= 0) {
                  return [];
                }
                const nextPo: ProductionOrder = { ...po, orderQty: updEntry.orderQty };
                if (updEntry.hasCustomBomUpdate) {
                  if (Array.isArray(updEntry.customBom)) {
                    nextPo.customBom = updEntry.customBom;
                  } else {
                    delete nextPo.customBom;
                  }
                }
                return [nextPo];
              })
            : prev.productionOrders,
      };
    });

    pushToast(
      'success',
      `Planned Order ${target.planOrderNumber} Modified (MD04)`,
      `Planned: ${payload.plannedQty} ${target.unit} · Issued: ${nextTotalReleased} ${target.unit} · Date ${payload.plannedDate}`
    );
    return { ok: true };
  };

  const handleShortCloseProductionOrder = (
    payload: ShortCloseProductionOrderPayload
  ): { ok: boolean; error?: string } => {
    if (
      !activeUser ||
      !hasRoleOrAdmin(activeUser.roles, 'planning', 'production', 'director')
    ) {
      return {
        ok: false,
        error: 'Only Planning, Production, Director, or Admin can short-close Production Orders.',
      };
    }

    const target = store.productionOrders.find((p) => p.id === payload.productionOrderId);
    if (!target) {
      return { ok: false, error: 'Production Order not found.' };
    }
    if (target.shortClosed) {
      return { ok: false, error: `${target.prodOrderNumber} is already short-closed.` };
    }

    const currentMetrics = computeProductionOrderMetrics(target, store.fgConfirmations);
    if (currentMetrics.pendingQty <= 0) {
      return {
        ok: false,
        error: `${target.prodOrderNumber} already has 0 pending FG quantity.`,
      };
    }

    const now = new Date().toISOString();
    const cleanNote = (payload.note || '').trim();
    const shortClosedQty = currentMetrics.pendingQty;

    setStore((prev) => {
      // Release any remaining unissued RM reservations in MPKS / MPKP for this Production Order
      const nextMaterials = syncRmReserveForProdOrderChange(
        prev.materials,
        target.id,
        0,
        true,
        activeUser.name,
        now
      );

      const nextProductionOrders = prev.productionOrders.map((po) =>
        po.id === target.id
          ? {
              ...po,
              shortClosed: true,
              shortClosedFromQty: po.orderQty,
              shortClosedBy: activeUser.name,
              shortClosedAt: now,
              shortCloseNote: cleanNote || 'Short-closed with partial FG qty',
            }
          : po
      );

      const linkedPlan = prev.plannedOrders.find((p) => p.id === target.plannedOrderId);
      const nextPlannedOrders = linkedPlan
        ? prev.plannedOrders.map((p) => {
            if (p.id !== linkedPlan.id) return p;
            const linkedPrdsAfter = nextProductionOrders.filter((po) => po.plannedOrderId === p.id);
            const allPrdsClosed =
              linkedPrdsAfter.length > 0 &&
              linkedPrdsAfter.every((po) => {
                const m = computeProductionOrderMetrics(po, prev.fgConfirmations);
                return m.status === 'COMPLETED' || m.status === 'SHORT_CLOSED';
              });
            const releasedTotal = linkedPrdsAfter.reduce((s, po) => s + (po.orderQty || 0), 0);
            const hasPendingRelease = p.plannedQty - releasedTotal > 0.0001;
            const shouldClosePlan =
              allPrdsClosed && (!hasPendingRelease || Boolean(payload.closeRemainingPlan));
            if (!shouldClosePlan) return p;
            return {
              ...p,
              shortClosed: true,
              shortClosedBy: activeUser.name,
              shortClosedAt: now,
              shortCloseNote:
                cleanNote || `Short-closed via ${target.prodOrderNumber}`,
              updatedAt: now,
            };
          })
        : prev.plannedOrders;

      return {
        ...prev,
        materials: nextMaterials,
        productionOrders: nextProductionOrders,
        plannedOrders: nextPlannedOrders,
      };
    });

    pushToast(
      'warning',
      `${target.prodOrderNumber} Short-Closed`,
      `Closed at ${currentMetrics.completedQty}/${target.orderQty} ${target.unit} (Short-closed balance: ${shortClosedQty} ${target.unit}). RM reserves released · Reflected in Order Monitor (COOIS).`
    );
    return { ok: true };
  };

  const handleReleaseToProduction = (
    payload: ReleaseToProductionPayload
  ): { ok: boolean; error?: string; prodOrderNumber?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'planning', 'director')) {
      return {
        ok: false,
        error:
          'Only Planning Department, Director, or Admin can convert Planned Orders into Production Orders.',
      };
    }
    const plan = store.plannedOrders.find((p) => p.id === payload.plannedOrderId);
    if (!plan) {
      return { ok: false, error: 'Planned Order not found.' };
    }
    const planMetrics = computePlannedOrderMetrics(
      plan,
      store.productionOrders,
      store.fgConfirmations
    );
    if (!Number.isFinite(payload.releaseQty) || payload.releaseQty <= 0) {
      return { ok: false, error: 'Release quantity must be greater than zero.' };
    }
    if (payload.releaseQty > planMetrics.pendingReleaseQty) {
      return {
        ok: false,
        error: `Release qty (${payload.releaseQty}) exceeds pending balance (${planMetrics.pendingReleaseQty} ${plan.unit}).`,
      };
    }

    const now = new Date().toISOString();
    const prodOrderNumber = generateCompactOrderNumber(
      'PRD',
      store.productionOrders.map((p) => p.prodOrderNumber)
    );

    const resolvedOrderCustomBom = payload.hasCustomBomOverride
      ? payload.customBom
      : plan.customBom;

    const newProdOrder: ProductionOrder = {
      id: createUniqueId('PRD'),
      prodOrderNumber,
      plannedOrderId: plan.id,
      planOrderNumber: plan.planOrderNumber,
      salesOrderId: plan.salesOrderId,
      soNumber: plan.soNumber,
      customer: plan.customer,
      materialId: plan.materialId,
      sku: plan.sku,
      materialName: plan.materialName,
      unit: plan.unit,
      orderQty: payload.releaseQty,
      releaseDate: payload.releaseDate,
      dueDate: payload.dueDate || payload.releaseDate,
      productionLine: (payload.productionLine || '').trim(),
      remarks:
        payload.remarks ||
        `Released from ${plan.planOrderNumber}${plan.soNumber ? ` (${plan.soNumber})` : ''}`,
      ...(Array.isArray(resolvedOrderCustomBom) ? { customBom: resolvedOrderCustomBom } : {}),
      releasedBy: activeUser.name,
      createdAt: now,
    };

    const reserveResult = reserveRmForProductionOrder(
      store.materials,
      newProdOrder,
      store.bomItems,
      activeUser.name,
      now,
      createUniqueId
    );

    setStore((prev) => {
      const updatedReserve = reserveRmForProductionOrder(
        prev.materials,
        newProdOrder,
        prev.bomItems,
        activeUser.name,
        now,
        createUniqueId
      );
      return {
        ...prev,
        materials: updatedReserve.materials,
        productionOrders: [newProdOrder, ...prev.productionOrders],
        plannedOrders: prev.plannedOrders.map((p) =>
          p.id === plan.id ? { ...p, updatedAt: now } : p
        ),
      };
    });

    const remainingAfter = Math.max(
      0,
      Number((planMetrics.pendingReleaseQty - payload.releaseQty).toFixed(2))
    );
    const reserveSummary =
      reserveResult.reservedRmCount > 0
        ? ` · Reserved ${reserveResult.reservedRmCount} BOM RM(s) in Master Inventory`
        : '';
    pushToast(
      'success',
      `Production Order ${prodOrderNumber} Released`,
      `${payload.releaseQty} ${plan.unit} of ${plan.sku} on ${payload.releaseDate}${reserveSummary} · Plan pending: ${remainingAfter} ${plan.unit}`
    );

    return { ok: true, prodOrderNumber };
  };

  const handleDirectReleaseProductionOrder = (
    payload: DirectProductionOrderPayload
  ): { ok: boolean; error?: string; prodOrderNumber?: string; planOrderNumber?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'director', 'planning')) {
      return {
        ok: false,
        error: 'Only Admin, Director, or Planning can release Production Orders from Planning (CO09).',
      };
    }
    const fg = store.materials.find((m) => m.id === payload.materialId);
    if (!fg || !isFinishedGood(fg)) {
      return { ok: false, error: 'Selected Finished Good was not found.' };
    }
    if (!Number.isFinite(payload.orderQty) || payload.orderQty <= 0) {
      return { ok: false, error: 'Production quantity must be greater than zero.' };
    }

    const now = new Date().toISOString();
    const planOrderNumber = generateCompactOrderNumber(
      'PLD',
      store.plannedOrders.map((p) => p.planOrderNumber)
    );
    const prodOrderNumber = generateCompactOrderNumber(
      'PRD',
      store.productionOrders.map((p) => p.prodOrderNumber)
    );

    const newPlan: PlannedOrder = {
      id: createUniqueId('PLD'),
      planOrderNumber,
      materialId: fg.id,
      sku: fg.sku,
      materialName: fg.name,
      unit: fg.unit,
      plannedQty: Number(payload.orderQty.toFixed(2)),
      plannedDate: payload.releaseDate,
      remarks: payload.remarks || `Created from Planning Kit Readiness (${prodOrderNumber})`,
      createdBy: activeUser.name,
      createdAt: now,
      updatedAt: now,
    };

    const newProdOrder: ProductionOrder = {
      id: createUniqueId('PRD'),
      prodOrderNumber,
      plannedOrderId: newPlan.id,
      planOrderNumber: newPlan.planOrderNumber,
      materialId: fg.id,
      sku: fg.sku,
      materialName: fg.name,
      unit: fg.unit,
      orderQty: Number(payload.orderQty.toFixed(2)),
      releaseDate: payload.releaseDate,
      dueDate: payload.dueDate || payload.releaseDate,
      productionLine: (payload.productionLine || '').trim(),
      remarks: payload.remarks || `Released from Planning (${planOrderNumber})`,
      releasedBy: activeUser.name,
      createdAt: now,
    };

    const reserveResult = reserveRmForProductionOrder(
      store.materials,
      newProdOrder,
      store.bomItems,
      activeUser.name,
      now,
      createUniqueId
    );

    setStore((prev) => {
      const updatedReserve = reserveRmForProductionOrder(
        prev.materials,
        newProdOrder,
        prev.bomItems,
        activeUser.name,
        now,
        createUniqueId
      );
      return {
        ...prev,
        materials: updatedReserve.materials,
        plannedOrders: [newPlan, ...prev.plannedOrders],
        productionOrders: [newProdOrder, ...prev.productionOrders],
      };
    });

    const reserveSummary =
      reserveResult.reservedRmCount > 0
        ? ` · Reserved ${reserveResult.reservedRmCount} BOM RM(s) in Master Inventory`
        : '';
    pushToast(
      'success',
      `Production Order ${prodOrderNumber} Released`,
      `${payload.orderQty} ${fg.unit} of ${fg.sku} on ${payload.releaseDate}${reserveSummary}`
    );

    return { ok: true, prodOrderNumber, planOrderNumber };
  };

  const handlePostFgConfirmation = (
    payload: PostFgConfirmationPayload
  ): { ok: boolean; error?: string; confirmationNumber?: string } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'production')) {
      return {
        ok: false,
        error: 'Only Production Department or Admin can post CO11N FG Confirmations.',
      };
    }
    const prodOrder = store.productionOrders.find((p) => p.id === payload.productionOrderId);
    if (!prodOrder) {
      return { ok: false, error: 'Selected Production Order not found.' };
    }
    const fgMaterial = store.materials.find((m) => m.id === prodOrder.materialId);
    if (!fgMaterial || !isFinishedGood(fgMaterial)) {
      return {
        ok: false,
        error: `FG material ${prodOrder.sku} not found in Master Inventory.`,
      };
    }

    const currentMetrics = computeProductionOrderMetrics(prodOrder, store.fgConfirmations);
    if (!Number.isFinite(payload.yieldQty) || payload.yieldQty <= 0) {
      return { ok: false, error: 'Good FG Yield Qty must be greater than zero.' };
    }
    if (payload.yieldQty > currentMetrics.pendingQty) {
      return {
        ok: false,
        error: `Yield Qty (${payload.yieldQty}) exceeds Production Order pending balance (${currentMetrics.pendingQty} ${prodOrder.unit}).`,
      };
    }

    const bomLines = payload.bomLines || [];
    const deductionByMatId = new Map<string, number>();
    for (let i = 0; i < bomLines.length; i += 1) {
      const line = bomLines[i];
      if (!Number.isFinite(line.requiredQty) || line.requiredQty < 0) {
        return { ok: false, error: `Invalid BOM required quantity for ${line.sku}.` };
      }
      if (line.requiredQty === 0) continue;
      deductionByMatId.set(
        line.materialId,
        Number(((deductionByMatId.get(line.materialId) || 0) + line.requiredQty).toFixed(4))
      );
    }

    const materialMap = new Map(store.materials.map((m) => [m.id, m]));
    for (const [matId, reqQty] of deductionByMatId.entries()) {
      const rmMat = materialMap.get(matId);
      if (!rmMat) {
        return { ok: false, error: 'One of the BOM RM items no longer exists in Master Inventory.' };
      }
      const mpkpAvail = rmMat.mpkpUnrestrictedQty || 0;
      if (reqQty > mpkpAvail + 0.0001) {
        return {
          ok: false,
          error: `Negative MPKP stock blocked for ${rmMat.sku} (${rmMat.name}): Required ${reqQty} ${rmMat.unit}, Available in MPKP ${mpkpAvail} ${rmMat.unit}.`,
        };
      }
    }

    const now = new Date();
    const chosenDate = payload.entryDate
      ? new Date(`${payload.entryDate}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();

    const confirmationNumber = nextSequentialOrderCode(
      'CNF',
      store.fgConfirmations.map((c) => c.confirmationNumber),
      7000
    );

    const newConfirmation: FgConfirmation = {
      id: createUniqueId('CNF'),
      confirmationNumber,
      productionOrderId: prodOrder.id,
      prodOrderNumber: prodOrder.prodOrderNumber,
      plannedOrderId: prodOrder.plannedOrderId,
      planOrderNumber: prodOrder.planOrderNumber,
      salesOrderId: prodOrder.salesOrderId,
      soNumber: prodOrder.soNumber,
      customer: prodOrder.customer,
      materialId: prodOrder.materialId,
      sku: prodOrder.sku,
      materialName: prodOrder.materialName,
      unit: prodOrder.unit,
      yieldQty: payload.yieldQty,
      scrapQty: payload.scrapQty || 0,
      entryDate: payload.entryDate,
      shift: payload.shift,
      productionLine: prodOrder.productionLine,
      batchOrLot: payload.batchOrLot,
      remarks: payload.remarks,
      operatorName: activeUser.name,
      timestamp,
      bomConsumption: bomLines,
    };

    const prevMpkpQi = fgMaterial.mpkpQualInsQty || 0;
    const nextMpkpQi = Number((prevMpkpQi + payload.yieldQty).toFixed(2));
    const prevMpkpBloc = fgMaterial.mpkpBlocLocQty || 0;
    const addedScrap = payload.scrapQty > 0 ? payload.scrapQty : 0;
    const nextMpkpBloc = Number((prevMpkpBloc + addedScrap).toFixed(2));

    const fgTxn: Transaction = {
      id: createUniqueId('TXN'),
      timestamp,
      type: 'FG_MOVEMENT',
      movementCode: '131',
      factoryLocation: 'MPKP',
      fromLocation: 'PRODUCTION LINE',
      toLocation: 'MPKP / QUAL INS',
      materialId: fgMaterial.id,
      sku: fgMaterial.sku,
      materialName: fgMaterial.name,
      quantity: payload.yieldQty,
      unit: fgMaterial.unit,
      previousStock: prevMpkpQi,
      resultingStock: nextMpkpQi,
      qiPrevious: prevMpkpQi,
      qiResulting: nextMpkpQi,
      ...(addedScrap > 0
        ? { blocLocPrevious: prevMpkpBloc, blocLocResulting: nextMpkpBloc }
        : {}),
      reference: `${prodOrder.prodOrderNumber} · ${confirmationNumber}`,
      counterparty:
        [prodOrder.productionLine, payload.shift].filter(Boolean).join(' · ') || 'Production Floor',
      batchOrLot: payload.batchOrLot.trim(),
      remarks: [
        `CO11N FG Confirmation against ${prodOrder.prodOrderNumber}`,
        prodOrder.soNumber ? `SO: ${prodOrder.soNumber}` : null,
        `Plan: ${prodOrder.planOrderNumber}`,
        bomLines.length > 0 ? `BOM Consumed (263): ${bomLines.length} RM(s) from MPKP` : null,
        addedScrap > 0 ? `Scrap logged to MPKP / BLOC LOC: ${addedScrap} ${fgMaterial.unit}` : null,
        payload.remarks || null,
      ]
        .filter(Boolean)
        .join(' · '),
      operatorName: activeUser.name,
      operatorRole: activeUser.role,
    };

    const rmConsumptionTxns: Transaction[] = [];
    for (const [matId, reqQty] of deductionByMatId.entries()) {
      const rmMat = materialMap.get(matId)!;
      const prevMpkp = rmMat.mpkpUnrestrictedQty || 0;
      const nextMpkp = Math.max(0, Number((prevMpkp - reqQty).toFixed(4)));
      rmConsumptionTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'OUTWARD',
        movementCode: '263',
        factoryLocation: 'MPKP',
        fromLocation: 'MPKP / UNRESTRICTED',
        toLocation: 'CO11N FG CONSUMPTION',
        materialId: rmMat.id,
        sku: rmMat.sku,
        materialName: rmMat.name,
        quantity: reqQty,
        unit: rmMat.unit,
        previousStock: prevMpkp,
        resultingStock: nextMpkp,
        reference: `${prodOrder.prodOrderNumber} · ${confirmationNumber}`,
        counterparty: prodOrder.productionLine
          ? `${fgMaterial.sku} (${prodOrder.productionLine})`
          : fgMaterial.sku,
        batchOrLot: payload.batchOrLot,
        remarks: `BOM consumption (263) for CO11N ${confirmationNumber} (${payload.yieldQty} good${
          addedScrap > 0 ? ` + ${addedScrap} scrap` : ''
        } ${fgMaterial.unit})`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    }

    let nextBomItems = store.bomItems;
    const totalProdQty = Number((payload.yieldQty + addedScrap).toFixed(4));
    const fgHasActiveSfgBom =
      getSfgBomRowsForFg(store.sfgBomItems || [], fgMaterial.sku, fgMaterial.id).length > 0;
    const canApplyMasterBomSync =
      payload.syncMasterBom &&
      !Array.isArray(prodOrder.customBom) &&
      !fgHasActiveSfgBom &&
      hasRoleOrAdmin(activeUser.roles, 'planning', 'director') &&
      totalProdQty > 0;
    if (canApplyMasterBomSync) {
      const remainingOtherFgs = store.bomItems.filter(
        (b) =>
          b.fgMaterialId !== fgMaterial.id &&
          b.fgCode.toUpperCase() !== fgMaterial.sku.toUpperCase()
      );
      const updatedFgRecipe: BomItem[] = bomLines
        .filter((l) => l.requiredQty > 0)
        .map((line) => {
          const existing = store.bomItems.find(
            (b) =>
              (b.fgMaterialId === fgMaterial.id ||
                b.fgCode.toUpperCase() === fgMaterial.sku.toUpperCase()) &&
              (b.rmMaterialId === line.materialId ||
                b.rmCode.toUpperCase() === line.sku.toUpperCase())
          );
          return {
            id: existing?.id || createUniqueId('BOM'),
            fgMaterialId: fgMaterial.id,
            fgCode: fgMaterial.sku,
            fgDescription: fgMaterial.name,
            rmMaterialId: line.materialId,
            rmCode: line.sku,
            rmDescription: line.materialName,
            qtyPerUnit: Number((line.requiredQty / totalProdQty).toFixed(4)),
            uom: line.unit,
            updatedBy: activeUser.name,
            updatedAt: timestamp,
          };
        });
      nextBomItems = [...updatedFgRecipe, ...remainingOtherFgs];
    }

    let nextSfgBomItemsFromFgSync = store.sfgBomItems || [];
    let sfgSyncedFromFgCount = 0;
    if (canApplyMasterBomSync && nextSfgBomItemsFromFgSync.length > 0) {
      for (const line of bomLines) {
        if (line.requiredQty <= 0) continue;
        const syncRes = syncMasterBomChangeToSfgBom({
          fgCode: fgMaterial.sku,
          rmCode: line.sku,
          newQtyPerUnit: Number((line.requiredQty / totalProdQty).toFixed(4)),
          newUom: line.unit,
          sfgBomItems: nextSfgBomItemsFromFgSync,
          userName: activeUser.name,
          now: timestamp,
        });
        nextSfgBomItemsFromFgSync = syncRes.nextSfgBomItems;
        sfgSyncedFromFgCount += syncRes.updatedCount;
      }
    }

    const pendingAfter = Math.max(
      0,
      Number((currentMetrics.pendingQty - payload.yieldQty).toFixed(2))
    );
    const isProdOrderFullyCompleted = pendingAfter <= 0.0001;

    setStore((prev) => ({
      ...prev,
      fgConfirmations: [newConfirmation, ...prev.fgConfirmations],
      bomItems: nextBomItems,
      sfgBomItems: sfgSyncedFromFgCount > 0 ? nextSfgBomItemsFromFgSync : prev.sfgBomItems,
      materials: prev.materials.map((m) => {
        const deducted = deductionByMatId.get(m.id);
        const reducedReserve = reduceRmReserveForFgEntry(
          m,
          prodOrder.id,
          totalProdQty,
          deducted,
          isProdOrderFullyCompleted,
          activeUser.name,
          timestamp
        );

        if (m.id === fgMaterial.id) {
          return {
            ...m,
            mpkpQualInsQty: nextMpkpQi,
            mpkpBlocLocQty: nextMpkpBloc,
            ...(reducedReserve || {}),
            lastUpdatedBy: activeUser.name,
            lastUpdatedAt: timestamp,
          };
        }
        if (deducted !== undefined || reducedReserve) {
          const prevMpkp = m.mpkpUnrestrictedQty || 0;
          return {
            ...m,
            ...(deducted !== undefined
              ? { mpkpUnrestrictedQty: Math.max(0, Number((prevMpkp - deducted).toFixed(4))) }
              : {}),
            ...(reducedReserve || {}),
            lastUpdatedBy: activeUser.name,
            lastUpdatedAt: timestamp,
          };
        }
        return m;
      }),
      transactions: [fgTxn, ...rmConsumptionTxns, ...prev.transactions],
    }));

    pushToast(
      'success',
      `CO11N ${confirmationNumber} Posted → MPKP / QUAL INS (131)`,
      `+${payload.yieldQty} ${prodOrder.unit} ${prodOrder.sku}${
        deductionByMatId.size > 0
          ? ` · Consumed ${deductionByMatId.size} RM(s) & reduced RM Reserve`
          : ' · RM Reserve updated'
      } · Order pending: ${pendingAfter} ${prodOrder.unit}`
    );

    return { ok: true, confirmationNumber };
  };

  // --- SFG Bill of Material (CS12) Handlers with Strict Unique SFG Codes & Master BOM Sync ---
  const handleSaveSfgBomItem = (
    payload: SaveSfgBomRowPayload
  ): { ok: boolean; error?: string; masterBomSynced?: number } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return {
        ok: false,
        error: 'Only Admin can edit the SFG Bill of Material.',
      };
    }

    const cleanFg = payload.fgCode.trim().toUpperCase();
    const cleanPolished = payload.polishedSfgCode.trim().toUpperCase();
    const cleanPressed = payload.pressedSfgCode.trim().toUpperCase();
    const cleanRm = (payload.rmCode || '').trim().toUpperCase();
    const hasRmStage = cleanRm.length > 0;

    if (!cleanFg || !cleanPolished || !cleanPressed) {
      return { ok: false, error: 'FG Code, Polished SFG Code, and Pressed SFG / Stage-2 Code are required.' };
    }

    const uniqueness = validateUniqueSfgCodes([payload], store.sfgBomItems || [], {
      editingId: payload.id,
      mode: 'upsert',
    });
    if (!uniqueness.ok) {
      return {
        ok: false,
        error: uniqueness.errors[0] || 'Conflicting SFG code usage is not allowed.',
      };
    }

    const [resolvedPayload] = resolveSharedSfgDescriptions(
      [payload],
      (store.sfgBomItems || []).filter((row) => row.id !== payload.id)
    );

    const now = new Date().toISOString();
    const nextMaterials = [...store.materials];
    let catalogChanged = false;

    const fgSync = upsertCatalogMaterialFromBom(nextMaterials, {
      code: cleanFg,
      description: resolvedPayload.fgDescription,
      category: 'FG',
      uom: 'Pcs',
      userName: activeUser.name,
      now,
    });
    if (fgSync.changed) catalogChanged = true;

    const polSync = upsertCatalogMaterialFromBom(nextMaterials, {
      code: cleanPolished,
      description: resolvedPayload.polishedSfgDescription,
      category: 'SFG',
      uom: payload.polishedUnit,
      userName: activeUser.name,
      now,
    });
    if (polSync.changed) catalogChanged = true;

    const pressedSync = upsertCatalogMaterialFromBom(nextMaterials, {
      code: cleanPressed,
      description: resolvedPayload.pressedSfgDescription,
      category: hasRmStage ? 'SFG' : 'RM',
      uom: payload.pressedUnit,
      userName: activeUser.name,
      now,
    });
    if (pressedSync.changed) catalogChanged = true;

    let rmSync: { material: RawMaterial; changed: boolean } | null = null;
    if (hasRmStage) {
      rmSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: cleanRm,
        description: resolvedPayload.rmCode ? resolvedPayload.rmDescription || cleanRm : cleanRm,
        category: 'RM',
        uom: payload.rmUnit || 'Kg',
        userName: activeUser.name,
        now,
      });
      if (rmSync.changed) catalogChanged = true;
    }

    const nextRow: SfgBomItem = {
      id: payload.id || createUniqueId('SFGB'),
      fgMaterialId: fgSync.material.id,
      fgCode: fgSync.material.sku,
      fgDescription: resolvedPayload.fgDescription.trim() || fgSync.material.name,
      polishedSfgMaterialId: polSync.material.id,
      polishedSfgCode: polSync.material.sku,
      polishedSfgDescription: resolvedPayload.polishedSfgDescription.trim() || polSync.material.name,
      polishedQtyPerPiece: Number(payload.polishedQtyPerPiece.toFixed(4)),
      polishedUnit: payload.polishedUnit,
      pressedSfgMaterialId: pressedSync.material.id,
      pressedSfgCode: pressedSync.material.sku,
      pressedSfgDescription: resolvedPayload.pressedSfgDescription.trim() || pressedSync.material.name,
      pressedQtyPerPiece: Number(payload.pressedQtyPerPiece.toFixed(4)),
      pressedUnit: payload.pressedUnit,
      ...(hasRmStage && rmSync
        ? {
            rmMaterialId: rmSync.material.id,
            rmCode: rmSync.material.sku,
            rmDescription: (payload.rmDescription || '').trim() || rmSync.material.name,
            rmQtyPerPiece: Number((payload.rmQtyPerPiece || 0).toFixed(4)),
            rmUnit: payload.rmUnit || 'Kg',
          }
        : {}),
      updatedBy: activeUser.name,
      updatedAt: now,
    };

    const baseNextSfgBomItems = payload.id
      ? (store.sfgBomItems || []).map((r) => (r.id === payload.id ? nextRow : r))
      : [...(store.sfgBomItems || []), nextRow];
    const nextSfgBomItems = baseNextSfgBomItems.map((row) => ({
      ...row,
      ...(row.polishedSfgCode.trim().toUpperCase() === cleanPolished
        ? { polishedSfgDescription: nextRow.polishedSfgDescription }
        : {}),
      ...(row.pressedSfgCode.trim().toUpperCase() === cleanPressed
        ? { pressedSfgDescription: nextRow.pressedSfgDescription }
        : {}),
      updatedBy: activeUser.name,
      updatedAt: now,
    }));

    // Interconnect SFG BOM -> Master BOM (CS03)
    const masterSync = syncSfgBomChangesToMasterBom({
      affectedFgCodes: [nextRow.fgCode],
      sfgBomItems: nextSfgBomItems,
      masterBomItems: store.bomItems,
      userName: activeUser.name,
      now,
    });

    setStore((prev) => ({
      ...prev,
      materials: catalogChanged ? nextMaterials : prev.materials,
      sfgBomItems: nextSfgBomItems,
      bomItems: masterSync.updatedCount > 0 ? masterSync.nextBomItems : prev.bomItems,
    }));

    pushToast(
      'success',
      payload.id ? 'SFG BOM Line Updated' : 'SFG BOM Line Added',
      `${nextRow.fgCode} → ${nextRow.polishedSfgCode} ← ${nextRow.pressedSfgCode}${nextRow.rmCode ? ` ← ${nextRow.rmCode}` : ''}${
        masterSync.updatedCount > 0
          ? ` · Auto-updated ${masterSync.updatedCount} Master BOM RM line(s)`
          : ''
      }`
    );
    return { ok: true, masterBomSynced: masterSync.updatedCount };
  };

  const handleDeleteSfgBomItem = (id: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    setStore((prev) => ({
      ...prev,
      sfgBomItems: (prev.sfgBomItems || []).filter((r) => r.id !== id),
    }));
    pushToast('info', 'SFG BOM Line Removed');
  };

  const handleDeleteSfgBomByFg = (fgCode: string) => {
    if (!activeUser || !activeUser.roles.includes('admin')) return;
    const target = fgCode.trim().toUpperCase();
    setStore((prev) => ({
      ...prev,
      sfgBomItems: (prev.sfgBomItems || []).filter(
        (r) => r.fgCode.trim().toUpperCase() !== target
      ),
    }));
    pushToast('info', `Deleted SFG BOM for ${target}`);
  };

  const handleBulkImportSfgBom = (
    rows: SaveSfgBomRowPayload[],
    fileName: string,
    options?: { mode?: 'add_new' | 'upsert'; syncToMasterBom?: boolean }
  ): {
    ok: boolean;
    error?: string;
    added?: number;
    updated?: number;
    materialsCreated?: number;
    masterBomSynced?: number;
  } => {
    if (!activeUser || !activeUser.roles.includes('admin')) {
      return {
        ok: false,
        error: 'Only Admin can upload the SFG Bill of Material.',
      };
    }

    const mode = options?.mode ?? 'upsert';
    const uniqueness = validateUniqueSfgCodes(rows, store.sfgBomItems || [], { mode });
    if (!uniqueness.ok) {
      return {
        ok: false,
        error:
          uniqueness.errors[0] ||
          'Duplicate mapping or conflicting SFG code usage found.',
      };
    }
    const resolvedRows = resolveSharedSfgDescriptions(rows, store.sfgBomItems || []);

    const now = new Date().toISOString();
    const initialMatCount = store.materials.length;
    const nextMaterials = [...store.materials];
    let catalogChanged = false;

    const existingMap = new Map<string, SfgBomItem>();
    (store.sfgBomItems || []).forEach((r) => {
      const key = `${r.fgCode.trim().toUpperCase()}|${r.polishedSfgCode.trim().toUpperCase()}|${r.pressedSfgCode.trim().toUpperCase()}|${(r.rmCode || '').trim().toUpperCase()}`;
      existingMap.set(key, r);
    });

    let added = 0;
    let updated = 0;
    const affectedFgSet = new Set<string>();

    for (const payload of resolvedRows) {
      const cleanFg = payload.fgCode.trim().toUpperCase();
      const cleanPolished = payload.polishedSfgCode.trim().toUpperCase();
      const cleanPressed = payload.pressedSfgCode.trim().toUpperCase();
      const cleanRm = (payload.rmCode || '').trim().toUpperCase();
      const hasRmStage = cleanRm.length > 0;
      if (!cleanFg || !cleanPolished || !cleanPressed) continue;
      affectedFgSet.add(cleanFg);

      const fgSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: cleanFg,
        description: payload.fgDescription,
        category: 'FG',
        uom: 'Pcs',
        userName: activeUser.name,
        now,
      });
      if (fgSync.changed) catalogChanged = true;

      const polSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: cleanPolished,
        description: payload.polishedSfgDescription,
        category: 'SFG',
        uom: payload.polishedUnit,
        userName: activeUser.name,
        now,
      });
      if (polSync.changed) catalogChanged = true;

      const pressedSync = upsertCatalogMaterialFromBom(nextMaterials, {
        code: cleanPressed,
        description: payload.pressedSfgDescription,
        category: hasRmStage ? 'SFG' : 'RM',
        uom: payload.pressedUnit,
        userName: activeUser.name,
        now,
      });
      if (pressedSync.changed) catalogChanged = true;

      let rmSync: { material: RawMaterial; changed: boolean } | null = null;
      if (hasRmStage) {
        rmSync = upsertCatalogMaterialFromBom(nextMaterials, {
          code: cleanRm,
          description: payload.rmDescription || cleanRm,
          category: 'RM',
          uom: payload.rmUnit || 'Kg',
          userName: activeUser.name,
          now,
        });
        if (rmSync.changed) catalogChanged = true;
      }

      const key = `${cleanFg}|${cleanPolished}|${cleanPressed}|${cleanRm}`;
      const existing = existingMap.get(key);
      if (existing) updated += 1;
      else added += 1;

      existingMap.set(key, {
        id: existing?.id || createUniqueId('SFGB'),
        fgMaterialId: fgSync.material.id,
        fgCode: fgSync.material.sku,
        fgDescription: payload.fgDescription.trim() || fgSync.material.name,
        polishedSfgMaterialId: polSync.material.id,
        polishedSfgCode: polSync.material.sku,
        polishedSfgDescription: payload.polishedSfgDescription.trim() || polSync.material.name,
        polishedQtyPerPiece: Number(payload.polishedQtyPerPiece.toFixed(4)),
        polishedUnit: payload.polishedUnit,
        pressedSfgMaterialId: pressedSync.material.id,
        pressedSfgCode: pressedSync.material.sku,
        pressedSfgDescription: payload.pressedSfgDescription.trim() || pressedSync.material.name,
        pressedQtyPerPiece: Number(payload.pressedQtyPerPiece.toFixed(4)),
        pressedUnit: payload.pressedUnit,
        ...(hasRmStage && rmSync
          ? {
              rmMaterialId: rmSync.material.id,
              rmCode: rmSync.material.sku,
              rmDescription: (payload.rmDescription || '').trim() || rmSync.material.name,
              rmQtyPerPiece: Number((payload.rmQtyPerPiece || 0).toFixed(4)),
              rmUnit: payload.rmUnit || 'Kg',
            }
          : {}),
        updatedBy: activeUser.name,
        updatedAt: now,
      });
    }

    const materialsCreated = Math.max(0, nextMaterials.length - initialMatCount);
    const nextSfgBomItemsBase = Array.from(existingMap.values());
    const canonicalPolishedDescriptions = new Map<string, string>();
    const canonicalPressedDescriptions = new Map<string, string>();
    for (const item of nextSfgBomItemsBase) {
      const polishedCode = item.polishedSfgCode.trim().toUpperCase();
      const pressedCode = item.pressedSfgCode.trim().toUpperCase();
      if (polishedCode && !canonicalPolishedDescriptions.has(polishedCode)) {
        canonicalPolishedDescriptions.set(polishedCode, item.polishedSfgDescription.trim());
      }
      if (pressedCode && !canonicalPressedDescriptions.has(pressedCode)) {
        canonicalPressedDescriptions.set(pressedCode, item.pressedSfgDescription.trim());
      }
    }
    const nextSfgBomItems = nextSfgBomItemsBase.map((item) => {
      const polishedCode = item.polishedSfgCode.trim().toUpperCase();
      const pressedCode = item.pressedSfgCode.trim().toUpperCase();
      return {
        ...item,
        polishedSfgDescription:
          canonicalPolishedDescriptions.get(polishedCode) || item.polishedSfgDescription,
        pressedSfgDescription:
          canonicalPressedDescriptions.get(pressedCode) || item.pressedSfgDescription,
      };
    });

    // Interconnect SFG BOM -> Master BOM (CS03)
    const shouldSyncMaster = options?.syncToMasterBom !== false;
    const masterSync = shouldSyncMaster
      ? syncSfgBomChangesToMasterBom({
          affectedFgCodes: Array.from(affectedFgSet),
          sfgBomItems: nextSfgBomItems,
          masterBomItems: store.bomItems,
          userName: activeUser.name,
          now,
        })
      : { nextBomItems: store.bomItems, updatedCount: 0 };

    setStore((prev) => ({
      ...prev,
      materials: catalogChanged ? nextMaterials : prev.materials,
      sfgBomItems: nextSfgBomItems,
      bomItems: masterSync.updatedCount > 0 ? masterSync.nextBomItems : prev.bomItems,
    }));

    pushToast(
      'success',
      `SFG BOM Imported (${fileName})`,
      `${added} added, ${updated} updated, ${materialsCreated} new codes registered${
        masterSync.updatedCount > 0 ? ` · ${masterSync.updatedCount} Master BOM RM line(s) synced` : ''
      }.`
    );

    return {
      ok: true,
      added,
      updated,
      materialsCreated,
      masterBomSynced: masterSync.updatedCount,
    };
  };

  // --- SFG Production Entry Confirmation (Single or Multi-SFG Combo · Stage 1 Pressed & Stage 2 Polished) ---
  const handlePostSfgConfirmation = (
    payload: PostSfgConfirmationPayload
  ): { ok: boolean; error?: string; confirmationNumber?: string; confirmationNumbers?: string[] } => {
    if (!activeUser || !hasRoleOrAdmin(activeUser.roles, 'production')) {
      return {
        ok: false,
        error: 'Only Production Department or Admin can post SFG Entries.',
      };
    }

    const prodOrder = store.productionOrders.find((p) => p.id === payload.productionOrderId);
    if (!prodOrder) {
      return { ok: false, error: 'Selected Production Order not found.' };
    }

    if (!payload.outputs || payload.outputs.length === 0) {
      return { ok: false, error: 'Enter Good SFG Qty for at least one SFG item.' };
    }

    const materialMap = new Map(store.materials.map((m) => [m.id, m]));
    const resolvedOutputs: Array<{
      targetMat: RawMaterial;
      yieldQty: number;
      scrapQty: number;
      batchOrLot: string;
    }> = [];

    for (const out of payload.outputs) {
      const targetSfg =
        materialMap.get(out.sfgMaterialId) ||
        store.materials.find((m) => m.sku.trim().toUpperCase() === out.sfgCode.trim().toUpperCase());
      if (!targetSfg) {
        return { ok: false, error: `SFG material ${out.sfgCode} not found in Materials List.` };
      }
      if (!Number.isFinite(out.yieldQty) || out.yieldQty <= 0) {
        return { ok: false, error: `Good SFG Qty for ${out.sfgCode} must be greater than zero.` };
      }
      if (!Number.isFinite(out.scrapQty) || out.scrapQty < 0) {
        return { ok: false, error: `Scrap Qty for ${out.sfgCode} cannot be negative.` };
      }
      resolvedOutputs.push({
        targetMat: targetSfg,
        yieldQty: Number(out.yieldQty.toFixed(4)),
        scrapQty: Number((out.scrapQty || 0).toFixed(4)),
        batchOrLot: (out.batchOrLot || '').trim().toUpperCase(),
      });
    }

    const deductionByMatId = new Map<string, number>();
    for (const line of payload.bomLines) {
      if (!Number.isFinite(line.requiredQty) || line.requiredQty < 0) {
        return { ok: false, error: `Invalid consumption quantity for ${line.sku}.` };
      }
      if (line.requiredQty === 0) continue;
      deductionByMatId.set(
        line.materialId,
        Number(((deductionByMatId.get(line.materialId) || 0) + line.requiredQty).toFixed(4))
      );
    }

    for (const [matId, reqQty] of deductionByMatId.entries()) {
      const inpMat = materialMap.get(matId);
      if (!inpMat) {
        return { ok: false, error: 'One of the required SFG/RM inputs is missing from Materials List.' };
      }
      const mpkpAvail = inpMat.mpkpUnrestrictedQty || 0;
      if (reqQty > mpkpAvail + 0.0001) {
        return {
          ok: false,
          error: `Negative MPKP stock blocked for ${inpMat.sku} (${inpMat.name}): Required ${reqQty} ${inpMat.unit}, Available in MPKP ${mpkpAvail} ${inpMat.unit}.`,
        };
      }
    }

    const now = new Date();
    const chosenDate = payload.entryDate
      ? new Date(`${payload.entryDate}T${now.toTimeString().slice(0, 8)}`)
      : now;
    const timestamp = Number.isNaN(chosenDate.getTime()) ? now.toISOString() : chosenDate.toISOString();
    const stageLabel = payload.stage === 'PRESSED' ? 'Stage 1 · Pressed SFG' : 'Stage 2 · Polished SFG';

    const existingConfNums = (store.sfgConfirmations || []).map((c) => c.confirmationNumber);
    const confirmationNumbers: string[] = [];
    const newSfgConfs: SfgConfirmation[] = [];
    const sfgReceiptTxns: Transaction[] = [];

    const additionByMatId = new Map<string, number>();
    const scrapByMatId = new Map<string, number>();
    const runningMpkpByMatId = new Map<string, number>();
    const runningBlocByMatId = new Map<string, number>();

    resolvedOutputs.forEach((out, idx) => {
      const confNum = nextSequentialOrderCode('SFG', [...existingConfNums, ...confirmationNumbers], 1);
      confirmationNumbers.push(confNum);

      const prevMpkp =
        runningMpkpByMatId.get(out.targetMat.id) ?? (out.targetMat.mpkpUnrestrictedQty || 0);
      const nextMpkp = Number((prevMpkp + out.yieldQty).toFixed(4));
      runningMpkpByMatId.set(out.targetMat.id, nextMpkp);

      const prevBloc =
        runningBlocByMatId.get(out.targetMat.id) ?? (out.targetMat.mpkpBlocLocQty || 0);
      const nextBloc = Number((prevBloc + out.scrapQty).toFixed(4));
      runningBlocByMatId.set(out.targetMat.id, nextBloc);

      additionByMatId.set(
        out.targetMat.id,
        Number(((additionByMatId.get(out.targetMat.id) || 0) + out.yieldQty).toFixed(4))
      );
      if (out.scrapQty > 0) {
        scrapByMatId.set(
          out.targetMat.id,
          Number(((scrapByMatId.get(out.targetMat.id) || 0) + out.scrapQty).toFixed(4))
        );
      }

      newSfgConfs.push({
        id: createUniqueId('SFC'),
        confirmationNumber: confNum,
        stage: payload.stage,
        productionOrderId: prodOrder.id,
        prodOrderNumber: prodOrder.prodOrderNumber,
        fgMaterialId: prodOrder.materialId,
        fgSku: prodOrder.sku,
        fgName: prodOrder.materialName,
        sfgMaterialId: out.targetMat.id,
        sfgCode: out.targetMat.sku,
        sfgDescription: out.targetMat.name,
        unit: out.targetMat.unit,
        yieldQty: out.yieldQty,
        scrapQty: out.scrapQty,
        entryDate: payload.entryDate,
        shift: payload.shift,
        batchOrLot: out.batchOrLot,
        remarks: payload.remarks,
        operatorName: activeUser.name,
        timestamp,
        bomConsumption: idx === 0 ? payload.bomLines : [],
      });

      sfgReceiptTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'FG_MOVEMENT',
        movementCode: '131',
        factoryLocation: 'MPKP',
        fromLocation: payload.stage === 'PRESSED' ? 'PRESSING LINE' : 'POLISHING LINE',
        toLocation: 'MPKP / UNRESTRICTED',
        materialId: out.targetMat.id,
        sku: out.targetMat.sku,
        materialName: out.targetMat.name,
        quantity: out.yieldQty,
        unit: out.targetMat.unit,
        previousStock: prevMpkp,
        resultingStock: nextMpkp,
        ...(out.scrapQty > 0
          ? { blocLocPrevious: prevBloc, blocLocResulting: nextBloc }
          : {}),
        reference: `${prodOrder.prodOrderNumber} · ${confNum}`,
        counterparty: `${prodOrder.sku} (${stageLabel})`,
        batchOrLot: out.batchOrLot,
        productionOrderId: prodOrder.id,
        prodOrderNumber: prodOrder.prodOrderNumber,
        fgSku: prodOrder.sku,
        remarks: [
          `CO11N-SFG ${stageLabel} Receipt against ${prodOrder.prodOrderNumber} (FG: ${prodOrder.sku})`,
          resolvedOutputs.length > 1
            ? `Combo Batch (${resolvedOutputs.length} SFGs)`
            : null,
          payload.bomLines.length > 0
            ? `Consumed (263): ${payload.bomLines.length} input(s) from MPKP`
            : null,
          out.scrapQty > 0
            ? `Scrap logged to MPKP / BLOC LOC: ${out.scrapQty} ${out.targetMat.unit}`
            : null,
          payload.remarks || null,
        ]
          .filter(Boolean)
          .join(' · '),
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    });

    const outputsLabel = resolvedOutputs
      .map((o) => `${o.targetMat.sku} (${o.yieldQty} ${o.targetMat.unit})`)
      .join(', ');
    const refConfStr =
      confirmationNumbers.length === 1
        ? confirmationNumbers[0]
        : `${confirmationNumbers[0]}–${confirmationNumbers[confirmationNumbers.length - 1]}`;

    const consumptionTxns: Transaction[] = [];
    for (const [matId, reqQty] of deductionByMatId.entries()) {
      const inpMat = materialMap.get(matId)!;
      const prevMpkp = inpMat.mpkpUnrestrictedQty || 0;
      const nextMpkp = Math.max(0, Number((prevMpkp - reqQty).toFixed(4)));
      consumptionTxns.push({
        id: createUniqueId('TXN'),
        timestamp,
        type: 'OUTWARD',
        movementCode: '263',
        factoryLocation: 'MPKP',
        fromLocation: 'MPKP / UNRESTRICTED',
        toLocation:
          payload.stage === 'PRESSED'
            ? 'CO11N-SFG PRESSED CONSUMPTION'
            : 'CO11N-SFG POLISHED CONSUMPTION',
        materialId: inpMat.id,
        sku: inpMat.sku,
        materialName: inpMat.name,
        quantity: reqQty,
        unit: inpMat.unit,
        previousStock: prevMpkp,
        resultingStock: nextMpkp,
        reference: `${prodOrder.prodOrderNumber} · ${refConfStr}`,
        counterparty: `${outputsLabel} (FG: ${prodOrder.sku})`,
        batchOrLot: resolvedOutputs[0]?.batchOrLot || '',
        productionOrderId: prodOrder.id,
        prodOrderNumber: prodOrder.prodOrderNumber,
        fgSku: prodOrder.sku,
        remarks: `${stageLabel} consumption (263) for ${refConfStr} → ${outputsLabel}`,
        operatorName: activeUser.name,
        operatorRole: activeUser.role,
      });
    }

    setStore((prev) => ({
      ...prev,
      sfgConfirmations: [...newSfgConfs, ...(prev.sfgConfirmations || [])],
      materials: prev.materials.map((m) => {
        const deducted = deductionByMatId.get(m.id) || 0;
        const added = additionByMatId.get(m.id) || 0;
        const addedScrap = scrapByMatId.get(m.id) || 0;
        if (deducted === 0 && added === 0 && addedScrap === 0) return m;
        const nextMpkp = Math.max(
          0,
          Number(((m.mpkpUnrestrictedQty || 0) - deducted + added).toFixed(4))
        );
        const nextBloc = Number(((m.mpkpBlocLocQty || 0) + addedScrap).toFixed(4));
        return {
          ...m,
          mpkpUnrestrictedQty: nextMpkp,
          ...(addedScrap > 0 ? { mpkpBlocLocQty: nextBloc } : {}),
          lastUpdatedBy: activeUser.name,
          lastUpdatedAt: timestamp,
        };
      }),
      transactions: [...sfgReceiptTxns, ...consumptionTxns, ...prev.transactions],
    }));

    pushToast(
      'success',
      `${refConfStr} Posted (${stageLabel})`,
      `${outputsLabel} → MPKP / UNRESTRICTED · Consumed ${deductionByMatId.size} input(s)`
    );
    return {
      ok: true,
      confirmationNumber: confirmationNumbers[0],
      confirmationNumbers,
    };
  };

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-[#F5F6F7] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DCE3EC] rounded-2xl px-8 py-7 text-center max-w-sm w-full shadow-[0_8px_28px_rgba(0,20,74,0.08)]">
          <div className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-white border border-[#DCE3EC] mb-3.5 shadow-2xs">
            <img
              src="/assets/aistudio/master_logo_red_text.png"
              alt="Master Serve Love"
              className="h-9 w-auto object-contain"
            />
          </div>
          <div className="text-sm font-semibold text-[#1D2D3E] font-display">
            Loading Mpee Kitchenette ERP
          </div>
          <div className="text-xs text-[#556B82] mt-1">
            Preparing plant ledgers, stock balances &amp; order workspace...
          </div>
          <div className="mt-4 h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-[#0070F2] rounded-full animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!activeUser) {
    return (
      <>
        {requiresInitialAdminSetup ? (
          <InitialAdminSetup onCreateAdmin={handleCreateInitialAdmin} />
        ) : (
          <LoginModal
            currentUserId={null}
            isOpen={true}
            onLoginUser={handleLoginUser}
            onCredentialLogin={handleCredentialLogin}
            onChangePasswordByUsername={handleChangePasswordByUsername}
          />
        )}
        <ToastViewport />
      </>
    );
  }

  const role = activeUser.role;
  const activeRoles = activeUser.roles;
  const isAdmin = activeRoles.includes('admin');
  const isAdminOrDirector = hasRole(activeRoles, 'admin', 'director');
  const canAccessNotifications = hasRole(activeRoles, 'admin', 'director', 'planning');
  const canApprovePo = isAdminOrDirector;
  const canApproveQuality = canUserApproveQuality(activeUser);
  const visibleNotifications = store.notifications.filter(
    (n) =>
      canRoleSeeNotification(n, activeRoles) &&
      !isNotificationDismissedForUser(n, activeUser.id)
  );
  const unreadPasswordNotificationCount = visibleNotifications.filter(
    (n) => n.type === 'PASSWORD_CHANGED' && !isNotificationReadForUser(n, activeUser.id)
  ).length;
  const unreadVisibleNotificationCount = visibleNotifications.filter(
    (n) => !isNotificationReadForUser(n, activeUser.id)
  ).length;
  const unreadLoggedMslMaterialIds = new Set(
    store.notifications
      .filter(
        (n) =>
          canRoleSeeNotification(n, activeRoles) &&
          n.type === 'STOCK_BELOW_MSL' &&
          !n.mslResolved &&
          n.materialId &&
          (isNotificationDismissedForUser(n, activeUser.id) ||
            !isNotificationReadForUser(n, activeUser.id))
      )
      .map((n) => n.materialId as string)
  );
  const unloggedBelowMslCount = liveBelowMslItems.filter(
    ({ mat }) => !unreadLoggedMslMaterialIds.has(mat.id)
  ).length;
  const pendingPoApprovalCount = poCounts.pendingApproval;
  const pendingPoDeleteCount = poCounts.pendingDeleteApproval;
  const unreadNotificationCount =
    unreadVisibleNotificationCount +
    unloggedBelowMslCount +
    (isAdminOrDirector ? catalogMismatches.length : 0);
  const openPoCount = poCounts.openPo;
  const pendingPoLineCount = poCounts.pendingLines;
  const { openSalesOrderCount, pendingPlanOrderCount, pendingProdOrderCount } = orderBadgeCounts;

  const singleRole = activeRoles.length === 1 ? activeRoles[0] : null;
  const movementNavLabel =
    singleRole === 'quality'
      ? 'Quality Gate (321/350)'
      : singleRole === 'production'
        ? 'Production (MPKP)'
        : singleRole === 'warehouse'
          ? 'Warehouse (MPKW)'
          : singleRole === 'store'
            ? 'Store (MPKS)'
            : 'ERP Movements';

  type NavGroupKey =
    | 'Executive'
    | 'Store & Inventory'
    | 'Planning & Production'
    | 'Engineering & Procurement'
    | 'Finance, Audit & Admin';

  const navItems: Array<{
    id: AppTab;
    group: NavGroupKey;
    tcode: string;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
    badge?: number;
  }> = [
    {
      id: 'director_dashboard',
      group: 'Executive',
      tcode: 'EXEC',
      label: 'Director Dashboard',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
      visible: hasRole(activeRoles, 'admin', 'director'),
    },
    {
      id: 'inventory',
      group: 'Store & Inventory',
      tcode: 'MMBE',
      label: 'Master Inventory',
      icon: <Boxes className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'materials_list',
      group: 'Store & Inventory',
      tcode: 'MM60',
      label: 'Materials List',
      icon: <List className="w-4 h-4 shrink-0" />,
      visible: true,
      badge:
        canAccessNotifications && catalogMismatches.length > 0
          ? catalogMismatches.length
          : undefined,
    },
    {
      id: 'store_movement',
      group: 'Store & Inventory',
      tcode: singleRole === 'quality' ? 'QA32' : 'MIGO',
      label: movementNavLabel,
      icon:
        singleRole === 'quality' ? (
          <ClipboardCheck className="w-4 h-4 shrink-0" />
        ) : singleRole === 'warehouse' ? (
          <Warehouse className="w-4 h-4 shrink-0" />
        ) : (
          <ArrowLeftRight className="w-4 h-4 shrink-0" />
        ),
      visible: hasRoleOrAdmin(activeRoles, 'store', 'quality', 'production', 'warehouse'),
      badge: hasRoleOrAdmin(activeRoles, 'quality') ? pendingQiCount : undefined,
    },
    {
      id: 'planning',
      group: 'Planning & Production',
      tcode: 'CO09',
      label: 'Planning',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning'),
    },
    {
      id: 'sales_orders',
      group: 'Planning & Production',
      tcode: 'VA01',
      label: 'Sales Orders',
      icon: <ShoppingBag className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning', 'production', 'warehouse', 'viewer'),
      badge: openSalesOrderCount,
    },
    {
      id: 'planned_orders',
      group: 'Planning & Production',
      tcode: 'MD04',
      label: 'Planned Orders',
      icon: <Layers className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning', 'production', 'store', 'viewer'),
      badge: pendingPlanOrderCount,
    },
    {
      id: 'fg_entry',
      group: 'Planning & Production',
      tcode: 'CO11N',
      label: 'FG Entry',
      icon: <PackageCheck className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(
        activeRoles,
        'director',
        'production',
        'planning',
        'quality',
        'warehouse',
        'viewer'
      ),
      badge: pendingProdOrderCount,
    },
    {
      id: 'order_monitor',
      group: 'Planning & Production',
      tcode: 'COOIS',
      label: 'Order Monitor',
      icon: <Activity className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'bom',
      group: 'Engineering & Procurement',
      tcode: 'CS03',
      label: 'Bill of Material',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
      visible: true,
      badge: store.bomItems.length,
    },
    {
      id: 'sfg_bom',
      group: 'Engineering & Procurement',
      tcode: 'CS12',
      label: 'SFG Bill of Material',
      icon: <GitBranch className="w-4 h-4 shrink-0" />,
      visible: true,
      badge: (store.sfgBomItems || []).length,
    },
    {
      id: 'planning_po',
      group: 'Engineering & Procurement',
      tcode: 'ME21N',
      label: 'Purchase Order',
      icon: <CalendarRange className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning', 'store'),
      badge: openPoCount,
    },
    {
      id: 'po_tracker',
      group: 'Engineering & Procurement',
      tcode: 'ME2N',
      label: 'PO Delivery Tracker',
      icon: <Truck className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning', 'store', 'viewer'),
      badge: pendingPoLineCount,
    },
    {
      id: 'ledger',
      group: 'Finance, Audit & Admin',
      tcode: 'MB51',
      label: 'Transaction Ledger',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'valuation',
      group: 'Finance, Audit & Admin',
      tcode: 'MB52',
      label: 'Valuation & Variance',
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
      visible: hasRoleOrAdmin(activeRoles, 'director', 'planning'),
    },
    {
      id: 'notifications',
      group: 'Finance, Audit & Admin',
      tcode: 'ALRT',
      label: 'Notification Center',
      icon: <Bell className="w-4 h-4 shrink-0" />,
      visible: canAccessNotifications,
      badge: unreadNotificationCount + (isAdminOrDirector ? pendingPoApprovalCount : 0),
    },
    {
      id: 'users',
      group: 'Finance, Audit & Admin',
      tcode: 'SU01',
      label: 'User & Login Access',
      icon: <UserCog className="w-4 h-4 shrink-0" />,
      visible: isAdmin,
      badge: unreadPasswordNotificationCount,
    },
    {
      id: 'settings',
      group: 'Finance, Audit & Admin',
      tcode: 'CONF',
      label: 'System Settings',
      icon: <Settings className="w-4 h-4 shrink-0" />,
      visible: isAdmin,
    },
  ];

  const navGroupsOrder: NavGroupKey[] = [
    'Executive',
    'Store & Inventory',
    'Planning & Production',
    'Engineering & Procurement',
    'Finance, Audit & Admin',
  ];

  const navigateToTabClean = (tabId: AppTab) => {
    if (tabId === 'store_movement') {
      if (singleRole === 'quality') {
        setStoreMovementMode('quality_approval');
      } else if (singleRole === 'production') {
        setStoreMovementMode('fg_transfer');
      } else if (singleRole === 'warehouse') {
        setStoreMovementMode('warehouse_ops');
      } else if (
        hasRole(activeRoles, 'store') &&
        !isAdmin &&
        !hasRole(activeRoles, 'quality', 'production', 'warehouse') &&
        (storeMovementMode === 'quality_approval' ||
          storeMovementMode === 'fg_transfer' ||
          storeMovementMode === 'warehouse_ops' ||
          storeMovementMode === 'scrap')
      ) {
        setStoreMovementMode('inward');
      }
    }
    if (tabId === 'sales_orders') {
      setSalesOrderJumpTarget(null);
    } else if (tabId === 'planned_orders') {
      setPlanOrderJumpFilter('');
    } else if (tabId === 'order_monitor') {
      setMonitorJumpFilter('');
    } else if (tabId === 'fg_entry') {
      setFgEntryJumpProdNumber(undefined);
    }
    setActiveTab(tabId);
    setIsSidebarOpen(false);
  };

  const handleDirectTcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tcodeInput
      .trim()
      .toUpperCase()
      .replace(/^\/[NO]\s*/i, '');
    if (!cleaned) {
      setCommandPaletteSeedQuery('');
      setIsCommandPaletteOpen(true);
      return;
    }

    const tabLookup: Record<string, AppTab> = {
      EXEC: 'director_dashboard',
      MMBE: 'inventory',
      MM60: 'materials_list',
      CO09: 'planning',
      MD07: 'planning',
      VA01: 'sales_orders',
      VA05: 'sales_orders',
      MD04: 'planned_orders',
      CO40: 'planned_orders',
      CO11N: 'fg_entry',
      COOIS: 'order_monitor',
      CS03: 'bom',
      CS01: 'bom',
      CS12: 'sfg_bom',
      SFGB: 'sfg_bom',
      ME21N: 'planning_po',
      ME22N: 'planning_po',
      ME23N: 'planning_po',
      ME2N: 'po_tracker',
      MIGO: 'store_movement',
      MB51: 'ledger',
      MB52: 'valuation',
      ALRT: 'notifications',
      SU01: 'users',
      CONF: 'settings',
    };

    const mvtLookup: Record<string, StoreMovementMode> = {
      '101': 'inward',
      '321': 'quality_approval',
      '350': 'quality_approval',
      QA32: 'quality_approval',
      '261': 'outward',
      '262': 'outward',
      '131': 'fg_transfer',
      '311': 'fg_transfer',
      '601': 'warehouse_ops',
      '651': 'warehouse_ops',
      '263': 'warehouse_rework',
      RWK: 'warehouse_rework',
      '344': 'internal_bloc',
      '343': 'internal_bloc',
      '122': 'supplier_return',
      '551': 'scrap',
    };

    if (mvtLookup[cleaned]) {
      const mvtAllowed = hasRoleOrAdmin(activeRoles, 'store', 'quality', 'production', 'warehouse');
      if (!mvtAllowed) {
        pushToast('warning', `Access Restricted · ${cleaned}`, 'Your operator role does not have shop-floor movement access.');
        return;
      }
      setPrefilledPo(null);
      setPreselectedMatId(undefined);
      setStoreMovementMode(mvtLookup[cleaned]);
      setActiveTab('store_movement');
      setTcodeInput('');
      return;
    }

    const targetTab = tabLookup[cleaned];
    if (targetTab) {
      const navEntry = navItems.find((item) => item.id === targetTab);
      if (!navEntry || !navEntry.visible) {
        pushToast('warning', `Access Restricted · ${cleaned}`, 'This transaction code is not authorized for your active role.');
        return;
      }
      navigateToTabClean(targetTab);
      setTcodeInput('');
      return;
    }

    setCommandPaletteSeedQuery(tcodeInput.trim());
    setTcodeInput('');
    setIsCommandPaletteOpen(true);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#00144A] via-[#061D55] to-[#0A192F] text-slate-100 select-none">
      {/* SAP Horizon Architectural Masthead */}
      <div className="relative px-4 pt-3.5 pb-3 border-b border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent flex flex-col items-center justify-center shrink-0">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(false)}
          className="absolute right-2.5 top-2.5 p-1.5 text-sky-200/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          aria-label="Close navigation menu"
          title="Close menu"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="px-5 py-2 rounded-xl bg-white ring-1 ring-white/40 shadow-[0_6px_20px_rgba(0,10,38,0.35)] flex items-center justify-center">
          {!logoError ? (
            <img
              src="/assets/aistudio/master_logo_red_text.png"
              alt="Master Serve Love logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-8 w-auto object-contain block mx-auto"
            />
          ) : (
            <span className="text-base font-extrabold italic tracking-tight text-[#D61F26]">
              Master
            </span>
          )}
        </div>

        <span className="mt-2 text-[9.5px] font-mono font-semibold tracking-[0.22em] uppercase text-sky-200/70 text-center">
          Mpee Kitchenette · ERP
        </span>
      </div>

      {/* Quick T-Code Search Trigger inside Rail */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            setIsSidebarOpen(false);
            setIsCommandPaletteOpen(true);
          }}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs text-sky-100 bg-white/8 hover:bg-white/14 border border-white/12 hover:border-sky-300/35 rounded-lg transition-colors"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="truncate text-[11.5px] text-sky-100/80">Jump to T-Code / Order...</span>
          </span>
          <kbd className="font-mono text-[10px] font-semibold text-sky-200 px-1.5 py-0.5 bg-[#00144A]/80 border border-white/15 rounded shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Grouped Navigation Rail */}
      <nav
        className="flex-1 px-2.5 py-2.5 space-y-4 overflow-y-auto erp-sidebar-scroll"
        aria-label="Primary navigation"
      >
        {navGroupsOrder.map((groupName) => {
          const groupItems = navItems.filter((item) => item.visible && item.group === groupName);
          if (groupItems.length === 0) return null;

          return (
            <div key={groupName}>
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-200/50">
                {groupName}
              </div>
              <div className="space-y-0.5">
                {groupItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToTabClean(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[13px] font-medium rounded-lg transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0070F2] text-white shadow-[0_2px_10px_rgba(0,112,242,0.45)]'
                          : 'text-sky-100/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={isActive ? 'text-white' : 'text-sky-300/75'}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {typeof item.badge === 'number' && item.badge > 0 ? (
                          <span
                            className={`font-mono text-[11px] font-semibold tabular-nums ${
                              isActive ? 'text-white' : 'text-amber-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : (
                          <span
                            className={`font-mono text-[10.5px] font-medium tracking-tight ${
                              isActive ? 'text-sky-100' : 'text-sky-200/45'
                            }`}
                          >
                            {item.tcode}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Compact Active Operator Footer Strip */}
      <div className="px-3.5 py-3 border-t border-white/10 bg-[#00103B]/70 shrink-0">
        <div className="text-[12px] font-semibold text-white truncate">{activeUser.name}</div>
        <div className="text-[10.5px] font-mono text-sky-200/70 truncate mt-0.5">
          {activeUser.employeeCode} · {activeRoles.map((r) => ROLE_META[r].shortLabel).join('+')}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen bg-[#F5F6F7] flex ${
        tableDensity === 'compact' ? 'erp-density-compact' : ''
      }`}
    >
      {/* Navigation Drawer (Hidden Behind 3-Bar Menu by Default) */}
      {isSidebarOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#00144A]/45 backdrop-blur-[2px]"
            onClick={() => setIsSidebarOpen(false)}
          />
          <aside className="relative z-50 w-68 max-w-[85vw] h-full border-r border-white/10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* SAP Horizon Shell Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#DCE3EC] border-t-2 border-t-[#0070F2] px-3 sm:px-5 h-14 flex items-center justify-between gap-2.5 shadow-[0_1px_4px_rgba(0,20,74,0.04)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((prev) => !prev)}
              className="p-2 -ml-1 text-[#1D2D3E] hover:text-[#0070F2] rounded-lg hover:bg-[#EAF4FF] transition-colors shrink-0"
              aria-label="Toggle navigation menu"
              aria-expanded={isSidebarOpen}
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#556B82] hidden sm:inline whitespace-nowrap text-xs font-semibold tracking-tight">
                Mpee ERP
              </span>
              <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-bold text-[#1D2D3E] text-[15px] truncate">
                {TAB_TITLES[activeTab]}
              </h1>
              <span className="hidden md:inline font-mono text-[11px] font-semibold text-[#0070F2] bg-[#EAF4FF] border border-[#C6E2FF] px-1.5 py-0.5 rounded shrink-0">
                {TAB_TCODES[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Unified SAP T-Code & Global Search Bar */}
            <form
              onSubmit={handleDirectTcodeSubmit}
              className="hidden lg:flex items-center gap-1.5 bg-[#F5F7FA] hover:bg-white focus-within:bg-white border border-[#D4DEE9] focus-within:border-[#0070F2] rounded-lg px-2.5 py-1 transition-all w-52 xl:w-64"
            >
              <Search className="w-3.5 h-3.5 text-[#556B82] shrink-0" />
              <input
                type="text"
                value={tcodeInput}
                onChange={(e) => setTcodeInput(e.target.value)}
                placeholder="Search or /n T-Code..."
                aria-label="Search SKU, order, or SAP Transaction Code"
                title="Type a T-Code (MMBE, ME21N, 261) or any search query and press Enter"
                className="w-full min-w-0 bg-transparent text-xs text-[#1D2D3E] placeholder:text-[#7B8FA3] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setCommandPaletteSeedQuery(tcodeInput.trim());
                  setTcodeInput('');
                  setIsCommandPaletteOpen(true);
                }}
                aria-label="Open command launcher"
                title="Open Command & Search Launcher (Ctrl+K / Cmd+K)"
                className="font-mono text-[10px] font-semibold text-[#556B82] hover:text-[#0070F2] px-1 py-0.2 bg-white border border-[#D4DEE9] hover:border-[#9CC8FF] rounded shrink-0"
              >
                ⌘K
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setCommandPaletteSeedQuery('');
                setIsCommandPaletteOpen(true);
              }}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1D2D3E] bg-[#F5F7FA] hover:bg-[#EAF4FF] hover:text-[#0070F2] border border-[#D4DEE9] hover:border-[#9CC8FF] rounded-lg transition-colors whitespace-nowrap shrink-0"
              aria-label="Open T-Code and command launcher"
              title="Jump to SAP T-Code, SKU, or Order (Ctrl+K / Cmd+K)"
            >
              <Search className="w-3.5 h-3.5 text-[#556B82]" />
              <kbd className="hidden sm:inline font-mono text-[10px] font-semibold text-[#556B82] px-1 py-0.2 bg-white border border-[#D4DEE9] rounded">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTableDensity}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tableDensity === 'compact'
                  ? 'bg-[#EAF4FF] text-[#0057D2] border-[#9CC8FF]'
                  : 'bg-white text-[#556B82] border-[#D4DEE9] hover:bg-[#F5F7FA] hover:text-[#1D2D3E]'
              }`}
              title={
                tableDensity === 'compact'
                  ? 'Compact SAP High-Density Grid active — click for Comfortable view'
                  : 'Comfortable Horizon Grid active — click for Compact SAP High-Density view'
              }
              aria-label="Toggle table density"
            >
              {tableDensity === 'compact' ? (
                <Rows4 className="w-3.5 h-3.5" />
              ) : (
                <Rows3 className="w-3.5 h-3.5" />
              )}
              <span className="hidden 2xl:inline">
                {tableDensity === 'compact' ? 'Compact' : 'Standard'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleRefreshApp}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white hover:bg-[#F5F7FA] border border-[#D4DEE9] hover:border-[#B6C6D8] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              aria-label="Refresh application"
              title="Refresh ERP workspace"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#556B82] ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">Refresh</span>
            </button>

            {canAccessNotifications && (
              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsNotificationsOpen((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    unreadNotificationCount > 0 || (isAdminOrDirector && pendingPoApprovalCount > 0)
                      ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                      : 'bg-white text-[#1D2D3E] border-[#D4DEE9] hover:bg-[#F5F7FA]'
                  }`}
                  aria-label={`Notification Center (${unreadNotificationCount} unread)`}
                  title={
                    isAdminOrDirector
                      ? 'Notification Center — Below-MSL stock alerts, PO discrepancies & approvals'
                      : 'Notification Center — Low-stock Minimum Stock Level (MSL) alerts'
                  }
                >
                  <Bell
                    className={`w-4 h-4 ${
                      unreadNotificationCount > 0 || (isAdminOrDirector && pendingPoApprovalCount > 0)
                        ? 'text-amber-700'
                        : 'text-[#556B82]'
                    }`}
                  />
                  {unreadNotificationCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold bg-[#0070F2] text-white rounded tabular-nums">
                      {unreadNotificationCount}
                    </span>
                  )}
                </button>

                {isNotificationsOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-[420px] bg-white border border-[#DCE3EC] rounded-xl shadow-[0_12px_36px_rgba(0,20,74,0.14)] z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#DCE3EC] flex items-center justify-between gap-2 bg-[#F8FAFC]">
                      <div>
                        <div className="text-xs font-display font-bold text-[#1D2D3E]">
                          Notification Center
                        </div>
                        <div className="text-[11px] text-[#556B82]">
                          {isAdminOrDirector
                            ? 'Below-MSL alerts, PO discrepancies & approvals'
                            : 'Minimum Stock Level (MSL) low-stock alerts'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {unreadVisibleNotificationCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllNotificationsRead}
                            className="px-2 py-1 text-[11px] font-semibold text-[#0070F2] hover:bg-[#EAF4FF] rounded whitespace-nowrap"
                          >
                            Mark all read
                          </button>
                        )}
                        {visibleNotifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleClearNotifications()}
                            title="Clears notifications for your account only — other operators keep theirs"
                            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded whitespace-nowrap"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {liveBelowMslItems.length > 0 && (
                      <div className="border-b border-rose-200 bg-rose-50/80 px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-rose-950">
                            {liveBelowMslItems.length} Stock
                            {liveBelowMslItems.length > 1 ? 's' : ''} Below MSL
                          </div>
                          <div className="text-[11px] text-rose-800 truncate font-mono">
                            {liveBelowMslItems
                              .slice(0, 3)
                              .map((b) => b.mat.sku)
                              .join(', ')}
                            {liveBelowMslItems.length > 3
                              ? ` +${liveBelowMslItems.length - 3} more`
                              : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNotificationsOpen(false);
                            setActiveTab('notifications');
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded whitespace-nowrap shrink-0"
                        >
                          Review MSL
                        </button>
                      </div>
                    )}

                    {isAdminOrDirector && pendingPoApprovalCount > 0 && (
                      <div className="border-b border-amber-200 bg-amber-50/70 px-4 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-amber-950">
                          {pendingPoApprovalCount} PO{pendingPoApprovalCount > 1 ? 's' : ''}{' '}
                          awaiting Admin / Director confirmation
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const firstPending = store.purchaseOrders.find(
                              (po) => po.approvalStatus === 'PENDING_ADMIN'
                            );
                            setIsNotificationsOpen(false);
                            if (firstPending) {
                              setInspectingPoIdForNav(firstPending.id);
                              setActiveTab('planning_po');
                            } else {
                              setActiveTab('notifications');
                            }
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
                        >
                          View &amp; Approve
                        </button>
                      </div>
                    )}

                    {isAdmin && pendingPoDeleteCount > 0 && (
                      <div className="border-b border-red-200 bg-red-50/80 px-4 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-red-950">
                          {pendingPoDeleteCount} PO delete request
                          {pendingPoDeleteCount > 1 ? 's' : ''} awaiting Admin approval
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNotificationsOpen(false);
                            setActiveTab('notifications');
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded whitespace-nowrap"
                        >
                          Review Delete
                        </button>
                      </div>
                    )}

                    {isAdminOrDirector && catalogMismatches.length > 0 && (
                      <div className="border-b border-amber-200 bg-amber-50/50 px-4 py-2.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>
                            {catalogMismatches.length} RM/FG Catalog Mismatch
                            {catalogMismatches.length > 1 ? 'es' : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNotificationsOpen(false);
                            setActiveTab('materials_list');
                          }}
                          className="text-[11px] font-medium text-red-700 hover:underline whitespace-nowrap"
                        >
                          Review
                        </button>
                      </div>
                    )}

                    {visibleNotifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        {isAdminOrDirector
                          ? 'No discrepancy or MSL alerts logged yet.'
                          : 'No below-MSL stock alerts logged yet.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {visibleNotifications.slice(0, 15).map((ntf) => {
                          const isRead = isNotificationReadForUser(ntf, activeUser.id);
                          const tagLabel =
                            ntf.type === 'STOCK_BELOW_MSL'
                              ? ntf.mslResolved
                                ? 'REPLENISHED'
                                : (ntf.currentStockQty ?? 1) <= 0
                                  ? 'OUT OF STOCK'
                                  : 'BELOW MSL'
                              : ntf.type === 'PO_PRICE_MISMATCH'
                                ? 'PO PRICE DIFF'
                                : ntf.type === 'PO_QTY_MISMATCH'
                                  ? 'PO QTY DIFF'
                                  : ntf.type === 'WITHOUT_PO_INWARD'
                                    ? 'WITHOUT PO'
                                    : ntf.type === 'PO_PENDING_APPROVAL'
                                      ? 'PO APPROVAL'
                                      : ntf.type === 'PO_DELETE_APPROVAL'
                                        ? 'DELETE APPROVAL'
                                        : 'PASSWORD';
                          const tagClass =
                            ntf.type === 'STOCK_BELOW_MSL'
                              ? ntf.mslResolved
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                              : ntf.type === 'PO_PRICE_MISMATCH'
                                ? 'bg-red-100 text-red-800'
                                : ntf.type === 'PO_QTY_MISMATCH'
                                  ? 'bg-amber-100 text-amber-900'
                                  : ntf.type === 'WITHOUT_PO_INWARD'
                                    ? 'bg-orange-100 text-orange-900'
                                    : ntf.type === 'PO_PENDING_APPROVAL'
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : ntf.type === 'PO_DELETE_APPROVAL'
                                        ? 'bg-rose-100 text-rose-900'
                                        : 'bg-slate-100 text-slate-700';

                          return (
                            <div
                              key={ntf.id}
                              className={`px-4 py-2.5 flex items-start justify-between gap-2.5 ${
                                !isRead ? 'bg-amber-50/40' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-900">
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-mono font-semibold rounded ${tagClass}`}
                                  >
                                    {tagLabel}
                                  </span>
                                  {!isRead && (
                                    <span className="text-[10px] font-semibold text-red-700">
                                      New
                                    </span>
                                  )}
                                  <span className="font-semibold truncate">
                                    {ntf.title || `${ntf.userName} changed password`}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                                  {ntf.detail ||
                                    `${ntf.username} (${ntf.userPosition}) changed login password`}
                                </div>
                                <div className="font-mono text-[10px] text-slate-400 mt-1 tabular-nums">
                                  {formatTimestamp(ntf.timestamp)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {!isRead && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkNotificationRead(ntf.id)}
                                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Read
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDismissNotification(ntf.id)}
                                  title="Clear for your account only"
                                  aria-label="Clear notification"
                                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {visibleNotifications.length} logged alert(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          setActiveTab('notifications');
                        }}
                        className="text-xs font-semibold text-[#0070F2] hover:underline whitespace-nowrap"
                      >
                        Open Notification Center
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEditingMaterial(null);
                  setIsMaterialModalOpen(true);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-lg shadow-[0_1px_3px_rgba(0,112,242,0.3)] transition-colors whitespace-nowrap shrink-0"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>Add Material</span>
              </button>
            )}

            {!isAdmin && hasRole(activeRoles, 'store') && (
              <button
                type="button"
                onClick={() => {
                  setPreselectedMatId(undefined);
                  setPrefilledPo(null);
                  setStoreMovementMode('inward');
                  setActiveTab('store_movement');
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-lg shadow-[0_1px_3px_rgba(0,112,242,0.3)] transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Store Movement</span>
              </button>
            )}

            {!isAdmin && hasRole(activeRoles, 'quality') && !hasRole(activeRoles, 'store') && (
              <button
                type="button"
                onClick={() => {
                  setPreselectedMatId(undefined);
                  setStoreMovementMode('quality_approval');
                  setActiveTab('store_movement');
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Quality Gate{pendingQiCount > 0 ? ` (${pendingQiCount})` : ''}</span>
              </button>
            )}

            {!isAdmin &&
              hasRole(activeRoles, 'production') &&
              !hasRole(activeRoles, 'store', 'quality') && (
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedMatId(undefined);
                    setStoreMovementMode('fg_transfer');
                    setActiveTab('store_movement');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Factory className="w-3.5 h-3.5" />
                  <span>Production (MPKP)</span>
                </button>
              )}

            {!isAdmin &&
              hasRole(activeRoles, 'planning') &&
              !hasRole(activeRoles, 'store', 'quality', 'production') && (
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedMatId(undefined);
                    setActiveTab('planning_po');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Create PO</span>
                </button>
              )}

            {!isAdmin &&
              hasRole(activeRoles, 'warehouse') &&
              !hasRole(activeRoles, 'store', 'quality', 'production', 'planning') && (
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedMatId(undefined);
                    setStoreMovementMode('warehouse_ops');
                    setActiveTab('store_movement');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Warehouse className="w-3.5 h-3.5" />
                  <span>Warehouse (MPKW)</span>
                </button>
              )}

            {singleRole === 'viewer' && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>Read-Only</span>
              </span>
            )}

            {/* Top-Right Compact Account Icon & Popover */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setIsNotificationsOpen(false);
                  setIsAccountMenuOpen((v) => !v);
                }}
                className={`w-9 h-9 inline-flex items-center justify-center rounded-full border transition-colors shrink-0 ${
                  isAccountMenuOpen
                    ? 'bg-[#00144A] text-white border-[#00144A]'
                    : 'bg-[#F5F7FA] text-[#1D2D3E] border-[#D4DEE9] hover:bg-[#EAF4FF] hover:text-[#0070F2] hover:border-[#9CC8FF]'
                }`}
                aria-label={`Account menu (${activeUser.name})`}
                aria-expanded={isAccountMenuOpen}
                aria-haspopup="menu"
                title={`${activeUser.name} · ${activeUser.employeeCode}`}
              >
                <UserCircle2 className="w-5 h-5" />
              </button>

              {isAccountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-white border border-[#DCE3EC] rounded-xl shadow-[0_12px_36px_rgba(0,20,74,0.14)] z-40 overflow-hidden"
                >
                  <div className="px-4 py-3.5 bg-gradient-to-r from-[#00144A] to-[#002A86] text-slate-100">
                    <div className="text-[11px] font-mono font-medium text-sky-200/80 truncate">
                      {activeUser.employeeCode} ·{' '}
                      {activeRoles.map((r) => ROLE_META[r].shortLabel.toUpperCase()).join(' + ')}
                    </div>
                    <div className="text-sm font-display font-bold text-white mt-0.5 truncate">
                      {activeUser.name}
                    </div>
                    <div className="text-xs text-sky-100/85 truncate">{activeUser.title}</div>
                    {activeUser.department && (
                      <div className="text-[11px] text-sky-200/70 mt-0.5 truncate">
                        {activeUser.department}
                      </div>
                    )}
                    {activeRoles.length > 1 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {activeRoles.map((r) => (
                          <span
                            key={r}
                            className="px-1.5 py-0.5 text-[10px] font-mono font-medium bg-white/12 text-sky-100 border border-white/15 rounded"
                          >
                            {ROLE_META[r].deptLabel}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-3 bg-white space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        setIsChangePasswordOpen(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1D2D3E] bg-[#F5F7FA] hover:bg-[#EAF4FF] hover:text-[#0070F2] border border-[#DCE3EC] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#556B82]" />
                      <span>Change Password</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          setIsRoleSwitcherOpen(true);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1D2D3E] bg-white hover:bg-[#F5F7FA] border border-[#D4DEE9] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Users className="w-3.5 h-3.5 text-[#556B82]" />
                        <span>Switch</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50/70 hover:bg-red-100/80 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Module Viewport (Code-Split Suspense Boundary) */}
        <main className="flex-1 p-3 sm:p-4 lg:p-5 max-w-[1460px] w-full mx-auto">
          <Suspense fallback={<ModuleSkeleton />}>
          {activeTab === 'director_dashboard' && hasRole(activeRoles, 'admin', 'director') && (
            <DirectorDashboard
              materials={store.materials}
              salesOrders={store.salesOrders}
              plannedOrders={store.plannedOrders}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              sfgConfirmations={store.sfgConfirmations || []}
              purchaseOrders={store.purchaseOrders}
              transactions={store.transactions}
              notifications={store.notifications}
              role={role}
              roles={activeRoles}
              onNavigateTab={navigateToTabClean}
              onJumpToMonitor={(q) => {
                setMonitorJumpFilter(q);
                setActiveTab('order_monitor');
              }}
              onJumpToPo={(poId) => {
                setPreselectedMatId(undefined);
                setEditingPoIdForNav(null);
                setInspectingPoIdForNav(poId);
                setActiveTab(canApprovePo ? 'planning_po' : 'po_tracker');
              }}
              onNavigateQualityGate={() => {
                if (hasRoleOrAdmin(activeRoles, 'quality')) {
                  setPreselectedMatId(undefined);
                  setInitialQualityLocation('MPKS');
                  setStoreMovementMode('quality_approval');
                  setActiveTab('store_movement');
                } else {
                  setActiveTab('inventory');
                }
              }}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryTable
              materials={store.materials}
              bomItems={store.bomItems}
              salesOrders={store.salesOrders}
              transactions={store.transactions}
              role={role}
              roles={activeRoles}
              canApproveQuality={canApproveQuality}
              onAddMaterial={() => {
                setEditingMaterial(null);
                setIsMaterialModalOpen(true);
              }}
              onEditMaterial={(mat) => {
                setEditingMaterial(mat);
                setIsMaterialModalOpen(true);
              }}
              onDeleteMaterial={(mat) => setDeletingMaterial(mat)}
              onApproveQuality={(mat, location) =>
                setApprovingQualityTarget({ material: mat, location })
              }
              onRejectMaterial={(mat) => setRejectingMaterial(mat)}
              onReturnToSupplier={(mat) => setReturningMaterial(mat)}
              onManageMpkwReserve={(mat) => setReservingMaterialId(mat.id)}
              onManageRmReserve={(mat, loc) =>
                setRmReserveModalTarget({ materialId: mat.id, location: loc })
              }
              onQuickInward={(matId) => {
                setPrefilledPo(null);
                setPreselectedMatId(matId);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
              onQuickOutward={(matId) => {
                setPrefilledPo(null);
                setPreselectedMatId(matId);
                setStoreMovementMode('outward');
                setActiveTab('store_movement');
              }}
              onNavigateInward={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
              onNavigateQualityApproval={(loc) => {
                setPreselectedMatId(undefined);
                setInitialQualityLocation(loc === 'MPKP' ? 'MPKP' : 'MPKS');
                setStoreMovementMode('quality_approval');
                setActiveTab('store_movement');
              }}
              onNavigateOutward={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('outward');
                setActiveTab('store_movement');
              }}
              onNavigateStoreMovement={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
              onNavigateFgTransfer={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('fg_transfer');
                setActiveTab('store_movement');
              }}
              onNavigateWarehouseOps={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('warehouse_ops');
                setActiveTab('store_movement');
              }}
              onNavigateWarehouseRework={() => {
                setPrefilledPo(null);
                setPreselectedMatId(undefined);
                setStoreMovementMode('warehouse_rework');
                setActiveTab('store_movement');
              }}
              onNavigatePlanningPo={(matId) => {
                setPreselectedMatId(matId);
                setActiveTab('planning_po');
              }}
              onBulkPriceUpdate={handleBulkPriceUpdate}
              onBulkStockUpdate={handleBulkStockUpdate}
              onRequestClearAllData={() => setIsClearDataConfirmOpen(true)}
              onSyncMasterDescToBom={handleSyncMasterDescToBom}
              onUpdateMsl={handleUpdateMaterialMsl}
            />
          )}

          {activeTab === 'sales_orders' && (
            <SalesOrderPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              salesOrders={store.salesOrders}
              plannedOrders={store.plannedOrders}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              customerProfiles={store.customerProfiles}
              initialJumpSo={salesOrderJumpTarget}
              onCreateSalesOrder={handleCreateSalesOrder}
              onSaveCustomerProfile={handleSaveCustomerProfile}
              onDeleteCustomerProfile={handleDeleteCustomerProfile}
              onOpenInPlannedOrders={(soNum) => {
                setPlanOrderJumpFilter(soNum);
                setActiveTab('planned_orders');
              }}
              onOpenInMonitor={(soNum) => {
                setMonitorJumpFilter(soNum);
                setActiveTab('order_monitor');
              }}
            />
          )}

          {activeTab === 'planning' && (
            <PlanningShortagePanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              sfgBomItems={store.sfgBomItems || []}
              plannedOrders={store.plannedOrders}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              purchaseOrders={store.purchaseOrders}
              onDirectReleaseProductionOrder={handleDirectReleaseProductionOrder}
              onOpenInPlannedOrders={(q) => {
                setPlanOrderJumpFilter(q);
                setActiveTab('planned_orders');
              }}
              onOpenInFgEntry={(prodNum) => {
                setFgEntryJumpProdNumber(prodNum);
                setActiveTab('fg_entry');
              }}
              onOpenInOrderMonitor={(q) => {
                setMonitorJumpFilter(q);
                setActiveTab('order_monitor');
              }}
            />
          )}

          {activeTab === 'planned_orders' && (
            <PlannedOrderPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              plannedOrders={store.plannedOrders}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              initialSearchFilter={planOrderJumpFilter}
              onCreatePlannedOrder={handleCreatePlannedOrder}
              onUpdatePlannedOrder={handleUpdatePlannedOrder}
              onReleaseToProduction={handleReleaseToProduction}
              onShortCloseProductionOrder={handleShortCloseProductionOrder}
              onOpenInSalesOrder={(soNum) => {
                setSalesOrderJumpTarget({ soNumber: soNum, nonce: Date.now() });
                setActiveTab('sales_orders');
              }}
              onOpenInFgEntry={(prodNum) => {
                setFgEntryJumpProdNumber(prodNum);
                setActiveTab('fg_entry');
              }}
            />
          )}

          {activeTab === 'fg_entry' && (
            <FgProductionEntryPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              sfgBomItems={store.sfgBomItems || []}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              sfgConfirmations={store.sfgConfirmations || []}
              initialProdOrderNumber={fgEntryJumpProdNumber}
              onPostFgConfirmation={handlePostFgConfirmation}
              onPostSfgConfirmation={handlePostSfgConfirmation}
              onShortCloseProductionOrder={handleShortCloseProductionOrder}
              onOpenInMonitor={(q) => {
                setMonitorJumpFilter(q);
                setActiveTab('order_monitor');
              }}
              onOpenSfgBomTab={() => setActiveTab('sfg_bom')}
            />
          )}

          {activeTab === 'order_monitor' && (
            <OrderMonitorPanel
              salesOrders={store.salesOrders}
              plannedOrders={store.plannedOrders}
              productionOrders={store.productionOrders}
              fgConfirmations={store.fgConfirmations}
              sfgConfirmations={store.sfgConfirmations || []}
              initialSearchFilter={monitorJumpFilter}
              onJumpToPlannedOrders={(q) => {
                setPlanOrderJumpFilter(q);
                setActiveTab('planned_orders');
              }}
              onJumpToFgEntry={(prodNum) => {
                setFgEntryJumpProdNumber(prodNum);
                setActiveTab('fg_entry');
              }}
            />
          )}

          {activeTab === 'bom' && (
            <BillOfMaterialPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              onSaveBomItem={handleSaveBomItem}
              onUpdateBomDescription={handleUpdateBomDescription}
              onDeleteBomItem={handleDeleteBomItem}
              onBulkImportBom={handleBulkImportBom}
              onEditMaterial={(mat) => {
                setEditingMaterial(mat);
                setIsMaterialModalOpen(true);
              }}
              onSyncMasterDescToBom={handleSyncMasterDescToBom}
            />
          )}

          {activeTab === 'sfg_bom' && (
            <SfgBillOfMaterialPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              bomItems={store.bomItems}
              sfgBomItems={store.sfgBomItems || []}
              onSaveSfgBomItem={handleSaveSfgBomItem}
              onDeleteSfgBomItem={handleDeleteSfgBomItem}
              onDeleteSfgBomByFg={handleDeleteSfgBomByFg}
              onBulkImportSfgBom={handleBulkImportSfgBom}
            />
          )}

          {activeTab === 'planning_po' && (
            <PlanningOrdersPanel
              role={role}
              roles={activeRoles}
              materials={store.materials}
              purchaseOrders={store.purchaseOrders}
              supplierProfiles={store.supplierProfiles}
              poRetentionMonths={store.poRetentionMonths ?? DEFAULT_PO_RETENTION_MONTHS}
              poAutoDeleteEnabled={store.poAutoDeleteEnabled !== false}
              lastPoCleanupAt={store.lastPoCleanupAt}
              lastPoCleanupCount={store.lastPoCleanupCount}
              preselectedMaterialId={preselectedMatId}
              initialEditPoId={editingPoIdForNav}
              initialInspectPoId={inspectingPoIdForNav}
              onClearInspectPo={() => setInspectingPoIdForNav(null)}
              onClearEditPo={() => setEditingPoIdForNav(null)}
              onCreatePo={handleCreatePo}
              onUpdatePo={handleUpdatePo}
              onApprovePo={handleApprovePo}
              onShortClosePo={handleShortClosePo}
              onDeletePo={handleDeletePo}
              onRequestDeletePo={handleRequestPoDelete}
              onRejectDeletePo={handleRejectPoDelete}
              onRunPoCleanup={handleRunPoRetentionCleanup}
              onSaveSupplierProfile={handleSaveSupplierProfile}
              onDeleteSupplierProfile={handleDeleteSupplierProfile}
              onOpenPoTracker={() => setActiveTab('po_tracker')}
              onReceivePoToInward={(po) => {
                setPreselectedMatId(undefined);
                setPrefilledPo(po);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
            />
          )}

          {activeTab === 'po_tracker' && (
            <PoDeliveryTrackerPanel
              role={role}
              roles={activeRoles}
              purchaseOrders={store.purchaseOrders}
              transactions={store.transactions}
              onViewAndApprovePo={(po) => {
                setPreselectedMatId(undefined);
                setEditingPoIdForNav(null);
                setInspectingPoIdForNav(po.id);
                setActiveTab('planning_po');
              }}
              onReceivePoToInward={(po) => {
                setPreselectedMatId(undefined);
                setPrefilledPo(po);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
              onEditPo={(po) => {
                setPreselectedMatId(undefined);
                setEditingPoIdForNav(po.id);
                setActiveTab('planning_po');
              }}
              onShortClosePo={handleShortClosePo}
              onDeletePo={handleDeletePo}
              onRequestDeletePo={handleRequestPoDelete}
              onRejectDeletePo={handleRejectPoDelete}
            />
          )}

          {activeTab === 'materials_list' && (
            <MaterialsList
              materials={store.materials}
              bomItems={store.bomItems}
              salesOrders={store.salesOrders}
              transactions={store.transactions}
              role={role}
              roles={activeRoles}
              onAddMaterial={() => {
                setEditingMaterial(null);
                setIsMaterialModalOpen(true);
              }}
              onEditMaterial={(mat) => {
                setEditingMaterial(mat);
                setIsMaterialModalOpen(true);
              }}
              onDeleteMaterial={(mat) => setDeletingMaterial(mat)}
              onQuickInward={(matId) => {
                setPrefilledPo(null);
                setPreselectedMatId(matId);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              }}
              onSyncMasterDescToBom={handleSyncMasterDescToBom}
              onUpdateMsl={handleUpdateMaterialMsl}
            />
          )}

          {activeTab === 'store_movement' && (
            <StoreMovementWorkflow
              role={role}
              roles={activeRoles}
              canApproveQuality={canApproveQuality}
              materials={store.materials}
              purchaseOrders={store.purchaseOrders}
              salesOrders={store.salesOrders}
              productionOrders={store.productionOrders}
              bomItems={store.bomItems}
              fgConfirmations={store.fgConfirmations}
              transactions={store.transactions}
              preselectedMaterialId={preselectedMatId}
              initialQualityLocation={initialQualityLocation}
              prefilledPo={prefilledPo}
              onClearPrefills={() => {
                setPrefilledPo(null);
              }}
              mode={storeMovementMode}
              onModeChange={setStoreMovementMode}
              onSubmitInwardOutward={handlePostMovement}
              onSubmitWarehouseInward={handleWarehouseInward}
              onSubmitQualityApproval={handleQualityApproval}
              onSubmitFgMovement={handleFgMovement}
              onSubmitWarehouseMovement={handleWarehouseMovement}
              onSubmitWarehouseRework={handleWarehouseRework}
              onSubmitInternalMove={handleStoreMoveToBlocLoc}
              onSubmitSupplierReturn={handleReturnToSupplier}
              onSubmitScrap={handlePostScrap}
            />
          )}

          {activeTab === 'ledger' && (
            <AuditLedger
              transactions={store.transactions}
              txnRetentionMonths={store.txnRetentionMonths ?? DEFAULT_TXN_RETENTION_MONTHS}
              txnAutoDeleteEnabled={store.txnAutoDeleteEnabled !== false}
              lastTxnCleanupAt={store.lastTxnCleanupAt}
              lastTxnCleanupCount={store.lastTxnCleanupCount}
              canRunTxnCleanup={isAdmin}
              onRunTxnCleanup={handleRunTxnRetentionCleanup}
            />
          )}

          {activeTab === 'valuation' && (
            <ValuationReport
              materials={store.materials}
              salesOrders={store.salesOrders}
              transactions={store.transactions}
              role={role}
              roles={activeRoles}
            />
          )}

          {activeTab === 'notifications' && canAccessNotifications && (
            <AdminNotificationCenter
              activeRoles={activeRoles}
              activeUserId={activeUser.id}
              materials={store.materials}
              notifications={visibleNotifications}
              purchaseOrders={store.purchaseOrders}
              catalogMismatches={isAdminOrDirector ? catalogMismatches : []}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onClearNotifications={() => handleClearNotifications()}
              onDismissNotification={handleDismissNotification}
              onViewAndApprovePo={(po) => {
                setPreselectedMatId(undefined);
                setEditingPoIdForNav(null);
                setInspectingPoIdForNav(po.id);
                setActiveTab('planning_po');
              }}
              onApproveDeletePo={handleDeletePo}
              onRejectDeletePo={handleRejectPoDelete}
              onRaisePoForMaterial={(matId) => {
                setEditingPoIdForNav(null);
                setInspectingPoIdForNav(null);
                setPreselectedMatId(matId);
                setActiveTab('planning_po');
              }}
              onOpenInventory={() => setActiveTab('inventory')}
              onOpenPlanning={canAccessNotifications ? () => setActiveTab('planning') : undefined}
              onOpenAuditLedger={() => setActiveTab('ledger')}
              onOpenMaterialsList={() => setActiveTab('materials_list')}
              onOpenBom={() => setActiveTab('bom')}
              onOpenUsers={isAdmin ? () => setActiveTab('users') : undefined}
            />
          )}

          {activeTab === 'users' && (
            <UserManagement
              role={role}
              roles={activeRoles}
              currentUserId={activeUser.id}
              users={store.users}
              notifications={visibleNotifications}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onClearNotifications={() => handleClearNotifications(['PASSWORD_CHANGED'])}
              onCreateUser={handleCreateUser}
              onUpdateUser={handleUpdateUser}
              onToggleActive={handleToggleUserActive}
              onDeleteUser={(user) => setDeletingUser(user)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              role={role}
              roles={activeRoles}
              storeState={store}
              onRestoreBackup={handleRestoreBackup}
              onRequestReset={() => setIsResetConfirmOpen(true)}
              onRequestClearAllData={() => setIsClearDataConfirmOpen(true)}
              onRunPoCleanup={handleRunPoRetentionCleanup}
              onUpdatePoRetentionPolicy={handleUpdatePoRetentionPolicy}
              onRunTxnCleanup={handleRunTxnRetentionCleanup}
              onUpdateTxnRetentionPolicy={handleUpdateTxnRetentionPolicy}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Role & Operator Switcher Modal */}
      <LoginModal
        currentUserId={activeUser.id}
        isOpen={isRoleSwitcherOpen}
        onLoginUser={handleLoginUser}
        onCredentialLogin={handleCredentialLogin}
        onChangePasswordByUsername={handleChangePasswordByUsername}
        onClose={() => setIsRoleSwitcherOpen(false)}
      />

      {/* Self-Service Change Password Modal (All Roles) */}
      {activeAccount && isChangePasswordOpen && (
        <Suspense fallback={null}>
          <ChangePasswordModal
            isOpen={isChangePasswordOpen}
            user={activeAccount}
            onChangePassword={handleChangePassword}
            onClose={() => setIsChangePasswordOpen(false)}
          />
        </Suspense>
      )}

      {/* Admin Add / Edit / Override Modal */}
      {isMaterialModalOpen && (
        <Suspense fallback={null}>
          <MaterialModal
            isOpen={isMaterialModalOpen}
            editingMaterial={editingMaterial}
            existingSkus={store.materials.map((m) => m.sku)}
            existingMaterials={store.materials}
            bomItems={store.bomItems}
            onSave={handleSaveMaterial}
            onClose={() => {
              setIsMaterialModalOpen(false);
              setEditingMaterial(null);
            }}
          />
        </Suspense>
      )}

      {/* Quality Inspection Approval Modal (SAP 321 / 350 · MPKS & MPKP) */}
      {approvingQualityTarget && (
        <Suspense fallback={null}>
          <QualityApprovalModal
            material={approvingQualityTarget.material}
            location={approvingQualityTarget.location}
            existingReferences={store.transactions.map((t) => t.reference)}
            onConfirmApproval={handleQualityApproval}
            onClose={() => setApprovingQualityTarget(null)}
          />
        </Suspense>
      )}

      {/* Move Rejected Material to Bloc Loc Modal */}
      {rejectingMaterial && (
        <Suspense fallback={null}>
          <RejectModal
            material={rejectingMaterial}
            onConfirmReject={handleConfirmRejectMaterial}
            onClose={() => setRejectingMaterial(null)}
          />
        </Suspense>
      )}

      {/* Return Rejected Material to Supplier Modal */}
      {returningMaterial && (
        <Suspense fallback={null}>
          <ReturnSupplierModal
            material={returningMaterial}
            onConfirmReturn={(payload) => {
              const res = handleReturnToSupplier(payload);
              if (res.ok) {
                setReturningMaterial(null);
              }
            }}
            onClose={() => setReturningMaterial(null)}
          />
        </Suspense>
      )}

      {/* MPKW Warehouse FG Reserve Area Modal (Editable Party Reservations) */}
      {(() => {
        const reservingMaterial = reservingMaterialId
          ? store.materials.find((m) => m.id === reservingMaterialId) || null
          : null;
        if (!reservingMaterial) return null;
        return (
          <Suspense fallback={null}>
            <MpkwReserveModal
              material={reservingMaterial}
              customerSuggestions={Array.from(
                new Set([
                  ...APPROVED_CUSTOMERS,
                  ...store.customerProfiles.map((c) => c.customerName),
                  ...store.salesOrders.map((s) => s.customer),
                ])
              ).filter(Boolean)}
              onReserve={handleCreateMpkwReservation}
              onUpdateReservation={handleUpdateMpkwReservation}
              onReleaseReservation={handleReleaseMpkwReservation}
              onClose={() => setReservingMaterialId(null)}
            />
          </Suspense>
        );
      })()}

      {/* MPKS / MPKP Production RM Reserve Modal (Admin-Editable) */}
      {(() => {
        const targetMat = rmReserveModalTarget
          ? store.materials.find((m) => m.id === rmReserveModalTarget.materialId) || null
          : null;
        if (!targetMat || !rmReserveModalTarget) return null;
        return (
          <Suspense fallback={null}>
            <RmReserveModal
              material={targetMat}
              location={rmReserveModalTarget.location}
              isAdmin={isAdmin}
              productionOrders={store.productionOrders}
              onCreateReservation={handleCreateRmReservation}
              onUpdateReservation={handleUpdateRmReservation}
              onRemoveReservation={handleRemoveRmReservation}
              onClose={() => setRmReserveModalTarget(null)}
            />
          </Suspense>
        );
      })()}

      {/* Confirm Delete RM Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingMaterial)}
        title="Delete Raw Material"
        message={
          deletingMaterial
            ? `Remove ${deletingMaterial.sku} (${deletingMaterial.name}) from the Master Inventory? Existing audit ledger history will remain preserved.`
            : ''
        }
        confirmLabel="Delete Raw Material"
        variant="danger"
        onConfirm={handleConfirmDeleteMaterial}
        onCancel={() => setDeletingMaterial(null)}
      />

      {/* Confirm Delete User Account Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingUser)}
        title="Delete Operator Login Account"
        message={
          deletingUser
            ? `Delete login access for ${deletingUser.name} (${deletingUser.username} · ${deletingUser.position})? Historical audit entries created by this operator will remain preserved.`
            : ''
        }
        confirmLabel="Delete Account"
        variant="danger"
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeletingUser(null)}
      />

      {/* Confirm Factory Reset Modal */}
      <ConfirmModal
        isOpen={isResetConfirmOpen}
        title="Reset Store Data to Factory Baseline"
        message="This will replace all current stock quantities and transaction logs in browser storage with the initial 12 pressure cooker raw materials."
        confirmLabel="Reset Store Data"
        variant="danger"
        onConfirm={handleResetFactoryData}
        onCancel={() => setIsResetConfirmOpen(false)}
      />

      {/* Confirm Delete All Old Company Data Modal (Go-Live Wipe) */}
      <ConfirmModal
        isOpen={isClearDataConfirmOpen}
        title="Delete All Old Company Data"
        message="This will permanently delete all existing materials and stock balances across MPKS (Store), MPKP (Production), and MPKW (Warehouse), along with all BOM items, Purchase Orders, Sales Orders, Planned Orders, Production Orders, CO11N Confirmations, Supplier/Customer Profiles, and Audit Ledger entries. Operator login accounts will be preserved so you can immediately import fresh data for all locations."
        confirmLabel="Delete All Old Data"
        variant="danger"
        onConfirm={handleClearCompanyData}
        onCancel={() => setIsClearDataConfirmOpen(false)}
      />

      {/* SAP-Grade Command & T-Code Launcher (Ctrl+K / Cmd+K) */}
      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={isCommandPaletteOpen}
            initialQuery={commandPaletteSeedQuery}
            onClose={() => {
              setIsCommandPaletteOpen(false);
              setCommandPaletteSeedQuery('');
            }}
            activeRoles={activeRoles}
            canApproveQuality={canApproveQuality}
            materials={store.materials}
            salesOrders={store.salesOrders}
            plannedOrders={store.plannedOrders}
            productionOrders={store.productionOrders}
            purchaseOrders={store.purchaseOrders}
            onNavigateTab={(tab) => navigateToTabClean(tab)}
            onNavigateMovementMode={(mvtMode, materialId) => {
              setPrefilledPo(null);
              setPreselectedMatId(materialId);
              setStoreMovementMode(mvtMode);
              setActiveTab('store_movement');
            }}
            onJumpToPlannedOrders={(q) => {
              setPlanOrderJumpFilter(q);
              setActiveTab('planned_orders');
            }}
            onJumpToFgEntry={(prodNum) => {
              setFgEntryJumpProdNumber(prodNum);
              setActiveTab('fg_entry');
            }}
            onJumpToMonitor={(q) => {
              setMonitorJumpFilter(q);
              setActiveTab('order_monitor');
            }}
            onJumpToPo={(poId) => {
              setPreselectedMatId(undefined);
              if (hasRoleOrAdmin(activeRoles, 'planning', 'director')) {
                setInspectingPoIdForNav(null);
                setEditingPoIdForNav(poId);
              } else {
                setEditingPoIdForNav(null);
                setInspectingPoIdForNav(poId);
              }
              setActiveTab('planning_po');
            }}
            onQuickMaterialAction={(mat) => {
              if (hasRole(activeRoles, 'admin', 'store')) {
                setPrefilledPo(null);
                setPreselectedMatId(mat.id);
                setStoreMovementMode('inward');
                setActiveTab('store_movement');
              } else if (hasRole(activeRoles, 'planning', 'director')) {
                setPreselectedMatId(mat.id);
                setActiveTab('planning_po');
              } else {
                setActiveTab('inventory');
              }
            }}
          />
        </Suspense>
      )}

      {/* Isolated Toast Notifications (zero App re-renders on show/dismiss) */}
      <ToastViewport />
    </div>
  );
}
