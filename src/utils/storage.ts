import type { WorkSheet } from 'xlsx';
import {
  INITIAL_BOM_ITEMS,
  INITIAL_CUSTOMER_PROFILES,
  INITIAL_FG_CONFIRMATIONS,
  INITIAL_MATERIALS,
  INITIAL_PLANNED_ORDERS,
  INITIAL_PRODUCTION_ORDERS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_SALES_ORDERS,
  INITIAL_SUPPLIER_PROFILES,
  INITIAL_TRANSACTIONS,
  INITIAL_USERS,
} from '../data/seedData';
import {
  AdminNotification,
  BomItem,
  CustomerProfile,
  FactoryLocationCode,
  FgConfirmation,
  PersistedStoreState,
  PlannedOrder,
  ProductionOrder,
  PurchaseOrder,
  RawMaterial,
  Role,
  SalesOrder,
  SfgBomItem,
  SfgConfirmation,
  SupplierProfile,
  Transaction,
  UnitType,
  UserAccount,
} from '../types/inventory';
import {
  buildLocationAgingMap,
  formatAgingSummaryText,
  getMaterialLocationAging,
  LocationAgingRow,
} from './aging';
import { FACTORY_LOCATIONS, getLocationQty, isFinishedGood } from './locations';
import { evaluateMaterialMsl } from './msl';
import { resolveTransactionMovementMeta } from './movementCodes';
import {
  buildLatestFgSalesPriceMap,
  buildLatestInwardPriceMap,
  resolveMaterialUnitPrice,
} from './valuation';
import {
  computePlannedOrderMetrics,
  computeProductionOrderMetrics,
  computeSalesOrderMetrics,
} from './orderMetrics';
import { compactLegacyOrderNumbers } from './orderNumbers';
import {
  getPolishedSfgRecipesForFg,
  getPressedSfgRecipesForFg,
  getSfgReplacedRmCodesForFg,
} from './sfgBom';
import { mergeConcurrentStoreStates } from './stateMerge';

function mergeDefaultFgMaterials(existing: RawMaterial[]): {
  materials: RawMaterial[];
  changed: boolean;
} {
  const existingSkus = new Set(existing.map((m) => m.sku.trim().toUpperCase()));
  const missingFgs = INITIAL_MATERIALS.filter(
    (m) => m.materialCategory === 'FG' && !existingSkus.has(m.sku.trim().toUpperCase())
  );
  if (missingFgs.length === 0) return { materials: existing, changed: false };
  return { materials: [...existing, ...missingFgs], changed: true };
}

const LEGACY_STORAGE_KEY = 'apex_cookware_rms_v1';
const IDB_NAME = 'mpee_kitchenette_rms_db';
const IDB_VERSION = 1;

const STORE_MATERIALS = 'materials';
const STORE_TRANSACTIONS = 'transactions';
const STORE_USERS = 'users';
const STORE_META = 'meta';

let idSeqCounter = 0;

export function createUniqueId(prefix: string): string {
  idSeqCounter = (idSeqCounter + 1) % 1_000_000;
  const timePart = Date.now().toString(36).toUpperCase();
  const seqPart = idSeqCounter.toString(36).toUpperCase().padStart(3, '0');
  const randPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${timePart}-${seqPart}${randPart}`;
}

export interface StorageStats {
  engine: 'IndexedDB' | 'localStorage';
  usageBytes: number | null;
  quotaBytes: number | null;
  persistent: boolean;
}

function normalizeMaterial(m: RawMaterial): RawMaterial {
  const safeNum = (v: unknown) => (typeof v === 'number' && !Number.isNaN(v) ? v : 0);
  const category =
    m.materialCategory === 'FG' ||
    m.materialCategory === 'SFG' ||
    m.materialCategory === 'RM' ||
    m.materialCategory === 'CONSUMABLES'
      ? m.materialCategory
      : m.sku.trim().toUpperCase().startsWith('FG-')
        ? 'FG'
        : 'RM';
  const normalizedMsl =
    typeof m.minReorderLevel === 'number' &&
    !Number.isNaN(m.minReorderLevel) &&
    m.minReorderLevel > 0
      ? Number(m.minReorderLevel.toFixed(2))
      : undefined;
  return {
    ...m,
    materialCategory: category,
    minReorderLevel: normalizedMsl,
    currentStock: safeNum(m.currentStock),
    mpksReserveQty: safeNum(m.mpksReserveQty),
    mpksReservations: Array.isArray(m.mpksReservations) ? m.mpksReservations : [],
    qualityInspectionQty: safeNum(m.qualityInspectionQty),
    blocLocQty: safeNum(m.blocLocQty),
    mpkpUnrestrictedQty: safeNum(m.mpkpUnrestrictedQty),
    mpkpReserveQty: safeNum(m.mpkpReserveQty),
    mpkpReservations: Array.isArray(m.mpkpReservations) ? m.mpkpReservations : [],
    mpkpQualInsQty: safeNum(m.mpkpQualInsQty),
    mpkpBlocLocQty: safeNum(m.mpkpBlocLocQty),
    mpkwUnrestrictedQty: safeNum(m.mpkwUnrestrictedQty),
    mpkwReserveQty: safeNum(m.mpkwReserveQty),
    mpkwReservations: Array.isArray(m.mpkwReservations) ? m.mpkwReservations : [],
    mpkwBlocLocQty: safeNum(m.mpkwBlocLocQty),
    mpkwReturnQty: safeNum(m.mpkwReturnQty),
    mpkwReworkQty: safeNum(m.mpkwReworkQty),
    unitPrice: safeNum(m.unitPrice),
  };
}

export const DEFAULT_PO_RETENTION_MONTHS = 5;
export const DEFAULT_TXN_RETENTION_MONTHS = 5;

function normalizeRetentionMonths(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return fallback;
}

function computeRetentionCutoffIso(
  months: number,
  fallbackMonths: number,
  now: Date = new Date()
): string {
  const safeMonths = normalizeRetentionMonths(months, fallbackMonths);
  if (safeMonths === 0) return '';
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  const totalMonths = year * 12 + month - safeMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(day, daysInTargetMonth);

  const mm = String(targetMonth + 1).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export function getPoRetentionCutoffIso(
  months = DEFAULT_PO_RETENTION_MONTHS,
  now: Date = new Date()
): string {
  return computeRetentionCutoffIso(months, DEFAULT_PO_RETENTION_MONTHS, now);
}

export function getTxnRetentionCutoffIso(
  months = DEFAULT_TXN_RETENTION_MONTHS,
  now: Date = new Date()
): string {
  return computeRetentionCutoffIso(months, DEFAULT_TXN_RETENTION_MONTHS, now);
}

export function getPoEffectiveDateIso(po: PurchaseOrder): string {
  const rawOrderDate = (po.orderDate || '').trim();
  const match = rawOrderDate.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const rawCreated = (po.createdAt || '').trim();
  const createdMatch = rawCreated.match(/^(\d{4}-\d{2}-\d{2})/);
  if (createdMatch) return createdMatch[1];
  return new Date().toISOString().slice(0, 10);
}

export function getTxnEffectiveDateIso(txn: Transaction): string {
  const rawDocDate = (txn.documentDate || '').trim();
  const docMatch = rawDocDate.match(/^(\d{4}-\d{2}-\d{2})/);
  if (docMatch) return docMatch[1];
  const rawTs = (txn.timestamp || '').trim();
  const tsMatch = rawTs.match(/^(\d{4}-\d{2}-\d{2})/);
  if (tsMatch) return tsMatch[1];
  return new Date().toISOString().slice(0, 10);
}

export function isPoExpiredByRetention(
  po: PurchaseOrder,
  months = DEFAULT_PO_RETENTION_MONTHS,
  now: Date = new Date()
): boolean {
  const cutoffIso = getPoRetentionCutoffIso(months, now);
  if (!cutoffIso) return false;
  return getPoEffectiveDateIso(po) < cutoffIso;
}

export function isTxnExpiredByRetention(
  txn: Transaction,
  months = DEFAULT_TXN_RETENTION_MONTHS,
  now: Date = new Date()
): boolean {
  const cutoffIso = getTxnRetentionCutoffIso(months, now);
  if (!cutoffIso) return false;
  return getTxnEffectiveDateIso(txn) < cutoffIso;
}

export function pruneExpiredPurchaseOrders(
  state: PersistedStoreState,
  options?: { now?: Date; force?: boolean; months?: number }
): {
  state: PersistedStoreState;
  removedPos: PurchaseOrder[];
  cutoffIso: string;
  changed: boolean;
} {
  const now = options?.now ?? new Date();
  const months =
    options?.months !== undefined
      ? normalizeRetentionMonths(options.months, DEFAULT_PO_RETENTION_MONTHS)
      : normalizeRetentionMonths(state.poRetentionMonths, DEFAULT_PO_RETENTION_MONTHS);
  const autoDeleteEnabled = state.poAutoDeleteEnabled !== false;
  const cutoffIso = getPoRetentionCutoffIso(months, now);

  if (months === 0 || !cutoffIso || (!options?.force && !autoDeleteEnabled)) {
    const needsDefaults =
      state.poRetentionMonths !== months || state.poAutoDeleteEnabled === undefined;
    return {
      state: needsDefaults
        ? {
            ...state,
            poRetentionMonths: months,
            poAutoDeleteEnabled: autoDeleteEnabled,
          }
        : state,
      removedPos: [],
      cutoffIso,
      changed: false,
    };
  }

  const keptPos: PurchaseOrder[] = [];
  const removedPos: PurchaseOrder[] = [];

  for (let i = 0; i < state.purchaseOrders.length; i += 1) {
    const po = state.purchaseOrders[i];
    if (getPoEffectiveDateIso(po) < cutoffIso) {
      removedPos.push(po);
    } else {
      keptPos.push(po);
    }
  }

  if (removedPos.length === 0) {
    const needsDefaults =
      state.poRetentionMonths !== months || state.poAutoDeleteEnabled === undefined;
    return {
      state: needsDefaults
        ? {
            ...state,
            poRetentionMonths: months,
            poAutoDeleteEnabled: autoDeleteEnabled,
          }
        : state,
      removedPos: [],
      cutoffIso,
      changed: false,
    };
  }

  // Preserve the latest noted PO unit price from soon-to-be-deleted POs onto RawMaterial
  const latestRemovedPriceByMat = new Map<
    string,
    { unitPrice: number; poNumber: string; orderDate: string; supplier: string }
  >();
  const sortedRemoved = [...removedPos].sort(
    (a, b) =>
      getPoEffectiveDateIso(b).localeCompare(getPoEffectiveDateIso(a)) ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  sortedRemoved.forEach((po) => {
    const effDate = getPoEffectiveDateIso(po);
    po.items.forEach((it) => {
      if (!Number.isFinite(it.unitPrice) || it.unitPrice < 0) return;
      if (!latestRemovedPriceByMat.has(it.materialId)) {
        latestRemovedPriceByMat.set(it.materialId, {
          unitPrice: it.unitPrice,
          poNumber: po.poNumber,
          orderDate: effDate,
          supplier: po.supplier,
        });
      }
    });
  });

  let materialsUpdated = false;
  const nextMaterials = state.materials.map((mat) => {
    const fallbackNote = latestRemovedPriceByMat.get(mat.id);
    if (!fallbackNote) return mat;
    const hasNewerOrEqual =
      typeof mat.lastPoPrice === 'number' &&
      !Number.isNaN(mat.lastPoPrice) &&
      (!mat.lastPoDate || mat.lastPoDate >= fallbackNote.orderDate);
    if (hasNewerOrEqual) return mat;
    materialsUpdated = true;
    return {
      ...mat,
      lastPoPrice: fallbackNote.unitPrice,
      lastPoNumber: fallbackNote.poNumber,
      lastPoDate: fallbackNote.orderDate,
      lastPoSupplier: fallbackNote.supplier,
    };
  });

  return {
    state: {
      ...state,
      materials: materialsUpdated ? nextMaterials : state.materials,
      purchaseOrders: keptPos,
      poRetentionMonths: months,
      poAutoDeleteEnabled: autoDeleteEnabled,
      lastPoCleanupAt: now.toISOString(),
      lastPoCleanupCount: removedPos.length,
    },
    removedPos,
    cutoffIso,
    changed: true,
  };
}

export function pruneExpiredTransactions(
  state: PersistedStoreState,
  options?: { now?: Date; force?: boolean; months?: number }
): {
  state: PersistedStoreState;
  removedTxns: Transaction[];
  cutoffIso: string;
  changed: boolean;
} {
  const now = options?.now ?? new Date();
  const months =
    options?.months !== undefined
      ? normalizeRetentionMonths(options.months, DEFAULT_TXN_RETENTION_MONTHS)
      : normalizeRetentionMonths(state.txnRetentionMonths, DEFAULT_TXN_RETENTION_MONTHS);
  const autoDeleteEnabled = state.txnAutoDeleteEnabled !== false;
  const cutoffIso = getTxnRetentionCutoffIso(months, now);

  if (months === 0 || !cutoffIso || (!options?.force && !autoDeleteEnabled)) {
    const needsDefaults =
      state.txnRetentionMonths !== months || state.txnAutoDeleteEnabled === undefined;
    return {
      state: needsDefaults
        ? {
            ...state,
            txnRetentionMonths: months,
            txnAutoDeleteEnabled: autoDeleteEnabled,
          }
        : state,
      removedTxns: [],
      cutoffIso,
      changed: false,
    };
  }

  const keptTxns: Transaction[] = [];
  const removedTxns: Transaction[] = [];

  for (let i = 0; i < state.transactions.length; i += 1) {
    const txn = state.transactions[i];
    if (getTxnEffectiveDateIso(txn) < cutoffIso) {
      removedTxns.push(txn);
    } else {
      keptTxns.push(txn);
    }
  }

  if (removedTxns.length === 0) {
    const needsDefaults =
      state.txnRetentionMonths !== months || state.txnAutoDeleteEnabled === undefined;
    return {
      state: needsDefaults
        ? {
            ...state,
            txnRetentionMonths: months,
            txnAutoDeleteEnabled: autoDeleteEnabled,
          }
        : state,
      removedTxns: [],
      cutoffIso,
      changed: false,
    };
  }

  return {
    state: {
      ...state,
      transactions: keptTxns,
      txnRetentionMonths: months,
      txnAutoDeleteEnabled: autoDeleteEnabled,
      lastTxnCleanupAt: now.toISOString(),
      lastTxnCleanupCount: removedTxns.length,
    },
    removedTxns,
    cutoffIso,
    changed: true,
  };
}

function createInitialState(): PersistedStoreState {
  return {
    materials: INITIAL_MATERIALS,
    transactions: INITIAL_TRANSACTIONS,
    users: INITIAL_USERS,
    notifications: [],
    purchaseOrders: INITIAL_PURCHASE_ORDERS,
    salesOrders: INITIAL_SALES_ORDERS,
    plannedOrders: INITIAL_PLANNED_ORDERS,
    productionOrders: INITIAL_PRODUCTION_ORDERS,
    fgConfirmations: INITIAL_FG_CONFIRMATIONS,
    sfgConfirmations: [],
    customerProfiles: INITIAL_CUSTOMER_PROFILES,
    supplierProfiles: INITIAL_SUPPLIER_PROFILES,
    bomItems: INITIAL_BOM_ITEMS,
    sfgBomItems: [],
    activeRole: null,
    activeUserId: null,
    poRetentionMonths: DEFAULT_PO_RETENTION_MONTHS,
    poAutoDeleteEnabled: true,
    txnRetentionMonths: DEFAULT_TXN_RETENTION_MONTHS,
    txnAutoDeleteEnabled: true,
  };
}

function createUnauthenticatedState(): PersistedStoreState {
  return {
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
}

function readLegacyLocalStorage(): PersistedStoreState | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedStoreState>;
    const materials: RawMaterial[] = Array.isArray(parsed.materials)
      ? parsed.materials.map((m) => normalizeMaterial(m))
      : INITIAL_MATERIALS;
    const transactions = Array.isArray(parsed.transactions)
      ? parsed.transactions
      : INITIAL_TRANSACTIONS;
    const rawUsers: UserAccount[] =
      Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : INITIAL_USERS;
    const users = rawUsers;
    const notifications: AdminNotification[] = Array.isArray(parsed.notifications)
      ? parsed.notifications
      : [];
    const purchaseOrders: PurchaseOrder[] = Array.isArray(parsed.purchaseOrders)
      ? parsed.purchaseOrders
      : INITIAL_PURCHASE_ORDERS;
    const salesOrders: SalesOrder[] = Array.isArray(parsed.salesOrders)
      ? parsed.salesOrders
      : INITIAL_SALES_ORDERS;
    const plannedOrders: PlannedOrder[] = Array.isArray(parsed.plannedOrders)
      ? parsed.plannedOrders
      : INITIAL_PLANNED_ORDERS;
    const productionOrders: ProductionOrder[] = Array.isArray(parsed.productionOrders)
      ? parsed.productionOrders
      : INITIAL_PRODUCTION_ORDERS;
    const fgConfirmations: FgConfirmation[] = Array.isArray(parsed.fgConfirmations)
      ? parsed.fgConfirmations
      : INITIAL_FG_CONFIRMATIONS;
    const sfgConfirmations: SfgConfirmation[] = Array.isArray(parsed.sfgConfirmations)
      ? parsed.sfgConfirmations
      : [];
    const customerProfiles: CustomerProfile[] = Array.isArray(parsed.customerProfiles)
      ? parsed.customerProfiles
      : INITIAL_CUSTOMER_PROFILES;
    const supplierProfiles: SupplierProfile[] = Array.isArray(parsed.supplierProfiles)
      ? parsed.supplierProfiles
      : INITIAL_SUPPLIER_PROFILES;
    const bomItems: BomItem[] = Array.isArray(parsed.bomItems)
      ? parsed.bomItems
      : INITIAL_BOM_ITEMS;
    const sfgBomItems: SfgBomItem[] = Array.isArray(parsed.sfgBomItems)
      ? parsed.sfgBomItems
      : [];
    const rawState: PersistedStoreState = {
      materials,
      transactions,
      users,
      notifications,
      purchaseOrders,
      salesOrders,
      plannedOrders,
      productionOrders,
      fgConfirmations,
      sfgConfirmations,
      customerProfiles,
      supplierProfiles,
      bomItems,
      sfgBomItems,
      activeRole: null,
      activeUserId: null,
      skipDemoSeed: Boolean(parsed.skipDemoSeed),
      poRetentionMonths: normalizeRetentionMonths(
        parsed.poRetentionMonths,
        DEFAULT_PO_RETENTION_MONTHS
      ),
      poAutoDeleteEnabled:
        typeof parsed.poAutoDeleteEnabled === 'boolean' ? parsed.poAutoDeleteEnabled : true,
      lastPoCleanupAt:
        typeof parsed.lastPoCleanupAt === 'string' ? parsed.lastPoCleanupAt : undefined,
      lastPoCleanupCount:
        typeof parsed.lastPoCleanupCount === 'number' ? parsed.lastPoCleanupCount : undefined,
      txnRetentionMonths: normalizeRetentionMonths(
        parsed.txnRetentionMonths,
        DEFAULT_TXN_RETENTION_MONTHS
      ),
      txnAutoDeleteEnabled:
        typeof parsed.txnAutoDeleteEnabled === 'boolean' ? parsed.txnAutoDeleteEnabled : true,
      lastTxnCleanupAt:
        typeof parsed.lastTxnCleanupAt === 'string' ? parsed.lastTxnCleanupAt : undefined,
      lastTxnCleanupCount:
        typeof parsed.lastTxnCleanupCount === 'number' ? parsed.lastTxnCleanupCount : undefined,
    };
    const compacted = compactLegacyOrderNumbers(rawState);
    const poPruned = pruneExpiredPurchaseOrders(compacted.state);
    return pruneExpiredTransactions(poPruned.state).state;
  } catch {
    return null;
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;
let writeQueue: Promise<{ ok: boolean; error?: string; state?: PersistedStoreState }> =
  Promise.resolve({ ok: true });
let serverRevision: string | null = null;
let serverSnapshot: PersistedStoreState | null = null;

function parseServerRevision(value: unknown): string | null {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return null;
}

function updateServerRevision(value: unknown): boolean {
  const revision = parseServerRevision(value);
  if (!revision) return false;
  serverRevision = revision;
  return true;
}

async function fetchLatestServerSnapshot(): Promise<{
  ok: boolean;
  state?: PersistedStoreState;
  error?: string;
}> {
  const response = await fetch('/api/state', { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, error: body.error || 'Unable to refresh the latest ERP data.' };
  }
  if (!updateServerRevision(body.revision)) {
    return { ok: false, error: 'The ERP server returned an invalid state revision.' };
  }
  const state = body.state as PersistedStoreState;
  const sessionUserId = typeof body.session?.userId === 'string' ? body.session.userId : null;
  const sessionUser = state.users.find((user) => user.id === sessionUserId && user.isActive);
  if (!sessionUser) {
    return { ok: false, error: 'Could not verify your session while refreshing ERP data.' };
  }
  const stateForUser: PersistedStoreState = {
    ...state,
    activeRole: sessionUser.role,
    activeUserId: sessionUser.id,
  };
  serverSnapshot = stateForUser;
  return { ok: true, state: stateForUser };
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MATERIALS)) {
        db.createObjectStore(STORE_MATERIALS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TRANSACTIONS)) {
        db.createObjectStore(STORE_TRANSACTIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_USERS)) {
        db.createObjectStore(STORE_USERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB database.'));
    };
  });
  return dbPromise;
}

function idbRequestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed.'));
  });
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

function reorderBySavedIds<T extends { id: string }>(items: T[], savedOrder?: string[]): T[] {
  if (!savedOrder || savedOrder.length === 0) return items;
  const byId = new Map<string, T>();
  items.forEach((item) => byId.set(item.id, item));
  const ordered: T[] = [];
  for (let i = 0; i < savedOrder.length; i += 1) {
    const found = byId.get(savedOrder[i]);
    if (found) {
      ordered.push(found);
      byId.delete(savedOrder[i]);
    }
  }
  byId.forEach((leftover) => ordered.push(leftover));
  return ordered;
}

async function replaceAllInDatabase(state: PersistedStoreState): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORE_MATERIALS, STORE_TRANSACTIONS, STORE_USERS, STORE_META],
    'readwrite'
  );
  const matStore = tx.objectStore(STORE_MATERIALS);
  const txnStore = tx.objectStore(STORE_TRANSACTIONS);
  const usrStore = tx.objectStore(STORE_USERS);
  const metaStore = tx.objectStore(STORE_META);

  matStore.clear();
  txnStore.clear();
  usrStore.clear();

  for (let i = 0; i < state.materials.length; i += 1) {
    matStore.put(state.materials[i]);
  }
  for (let i = 0; i < state.transactions.length; i += 1) {
    txnStore.put(state.transactions[i]);
  }
  for (let i = 0; i < state.users.length; i += 1) {
    usrStore.put(state.users[i]);
  }

  metaStore.put({ key: 'initialized', value: true });
  metaStore.put({ key: 'skipDemoSeed', value: Boolean(state.skipDemoSeed) });
  metaStore.put({
    key: 'notifications',
    items: state.notifications,
  });
  metaStore.put({
    key: 'purchaseOrders',
    items: state.purchaseOrders,
  });
  metaStore.put({
    key: 'salesOrders',
    items: state.salesOrders,
  });
  metaStore.put({
    key: 'plannedOrders',
    items: state.plannedOrders,
  });
  metaStore.put({
    key: 'productionOrders',
    items: state.productionOrders,
  });
  metaStore.put({
    key: 'fgConfirmations',
    items: state.fgConfirmations,
  });
  metaStore.put({
    key: 'sfgConfirmations',
    items: state.sfgConfirmations || [],
  });
  metaStore.put({
    key: 'customerProfiles',
    items: state.customerProfiles,
  });
  metaStore.put({
    key: 'supplierProfiles',
    items: state.supplierProfiles,
  });
  metaStore.put({
    key: 'bomItems',
    items: state.bomItems,
  });
  metaStore.put({
    key: 'sfgBomItems',
    items: state.sfgBomItems || [],
  });
  metaStore.put({
    key: 'poRetentionPolicy',
    poRetentionMonths: normalizeRetentionMonths(
      state.poRetentionMonths,
      DEFAULT_PO_RETENTION_MONTHS
    ),
    poAutoDeleteEnabled: state.poAutoDeleteEnabled !== false,
    lastPoCleanupAt: state.lastPoCleanupAt,
    lastPoCleanupCount: state.lastPoCleanupCount,
  });
  metaStore.put({
    key: 'txnRetentionPolicy',
    txnRetentionMonths: normalizeRetentionMonths(
      state.txnRetentionMonths,
      DEFAULT_TXN_RETENTION_MONTHS
    ),
    txnAutoDeleteEnabled: state.txnAutoDeleteEnabled !== false,
    lastTxnCleanupAt: state.lastTxnCleanupAt,
    lastTxnCleanupCount: state.lastTxnCleanupCount,
  });
  metaStore.put({
    key: 'order',
    materials: state.materials.map((m) => m.id),
    transactions: state.transactions.map((t) => t.id),
    users: state.users.map((u) => u.id),
  });

  await idbTransactionDone(tx);
}

function diffByReference<T extends { id: string }>(prev: T[], next: T[]) {
  const prevMap = new Map<string, T>();
  for (let i = 0; i < prev.length; i += 1) {
    prevMap.set(prev[i].id, prev[i]);
  }
  const nextIds = new Set<string>();
  const upserts: T[] = [];
  for (let i = 0; i < next.length; i += 1) {
    const item = next[i];
    nextIds.add(item.id);
    if (prevMap.get(item.id) !== item) {
      upserts.push(item);
    }
  }
  const deletes: string[] = [];
  for (let i = 0; i < prev.length; i += 1) {
    if (!nextIds.has(prev[i].id)) {
      deletes.push(prev[i].id);
    }
  }
  return { upserts, deletes };
}

async function applyIncrementalSync(
  prev: PersistedStoreState,
  next: PersistedStoreState
): Promise<void> {
  const db = await openDatabase();
  const materialsChanged = prev.materials !== next.materials;
  const transactionsChanged = prev.transactions !== next.transactions;
  const usersChanged = prev.users !== next.users;
  const notificationsChanged = prev.notifications !== next.notifications;
  const purchaseOrdersChanged = prev.purchaseOrders !== next.purchaseOrders;
  const salesOrdersChanged = prev.salesOrders !== next.salesOrders;
  const plannedOrdersChanged = prev.plannedOrders !== next.plannedOrders;
  const productionOrdersChanged = prev.productionOrders !== next.productionOrders;
  const fgConfirmationsChanged = prev.fgConfirmations !== next.fgConfirmations;
  const sfgConfirmationsChanged = prev.sfgConfirmations !== next.sfgConfirmations;
  const customerProfilesChanged = prev.customerProfiles !== next.customerProfiles;
  const supplierProfilesChanged = prev.supplierProfiles !== next.supplierProfiles;
  const bomItemsChanged = prev.bomItems !== next.bomItems;
  const sfgBomItemsChanged = prev.sfgBomItems !== next.sfgBomItems;
  const skipDemoSeedChanged = Boolean(prev.skipDemoSeed) !== Boolean(next.skipDemoSeed);
  const poRetentionChanged =
    prev.poRetentionMonths !== next.poRetentionMonths ||
    prev.poAutoDeleteEnabled !== next.poAutoDeleteEnabled ||
    prev.lastPoCleanupAt !== next.lastPoCleanupAt ||
    prev.lastPoCleanupCount !== next.lastPoCleanupCount;
  const txnRetentionChanged =
    prev.txnRetentionMonths !== next.txnRetentionMonths ||
    prev.txnAutoDeleteEnabled !== next.txnAutoDeleteEnabled ||
    prev.lastTxnCleanupAt !== next.lastTxnCleanupAt ||
    prev.lastTxnCleanupCount !== next.lastTxnCleanupCount;
  if (
    !materialsChanged &&
    !transactionsChanged &&
    !usersChanged &&
    !notificationsChanged &&
    !purchaseOrdersChanged &&
    !salesOrdersChanged &&
    !plannedOrdersChanged &&
    !productionOrdersChanged &&
    !fgConfirmationsChanged &&
    !sfgConfirmationsChanged &&
    !customerProfilesChanged &&
    !supplierProfilesChanged &&
    !bomItemsChanged &&
    !sfgBomItemsChanged &&
    !skipDemoSeedChanged &&
    !poRetentionChanged &&
    !txnRetentionChanged
  ) {
    return;
  }

  const storesToOpen: string[] = [STORE_META];
  if (materialsChanged) storesToOpen.push(STORE_MATERIALS);
  if (transactionsChanged) storesToOpen.push(STORE_TRANSACTIONS);
  if (usersChanged) storesToOpen.push(STORE_USERS);

  const tx = db.transaction(storesToOpen, 'readwrite');
  const metaStore = tx.objectStore(STORE_META);

  if (materialsChanged) {
    const matStore = tx.objectStore(STORE_MATERIALS);
    const { upserts, deletes } = diffByReference(prev.materials, next.materials);
    for (let i = 0; i < upserts.length; i += 1) matStore.put(upserts[i]);
    for (let i = 0; i < deletes.length; i += 1) matStore.delete(deletes[i]);
  }

  if (transactionsChanged) {
    const txnStore = tx.objectStore(STORE_TRANSACTIONS);
    const { upserts, deletes } = diffByReference(prev.transactions, next.transactions);
    for (let i = 0; i < upserts.length; i += 1) txnStore.put(upserts[i]);
    for (let i = 0; i < deletes.length; i += 1) txnStore.delete(deletes[i]);
  }

  if (usersChanged) {
    const usrStore = tx.objectStore(STORE_USERS);
    const { upserts, deletes } = diffByReference(prev.users, next.users);
    for (let i = 0; i < upserts.length; i += 1) usrStore.put(upserts[i]);
    for (let i = 0; i < deletes.length; i += 1) usrStore.delete(deletes[i]);
  }

  if (materialsChanged || transactionsChanged || usersChanged) {
    metaStore.put({
      key: 'order',
      materials: next.materials.map((m) => m.id),
      transactions: next.transactions.map((t) => t.id),
      users: next.users.map((u) => u.id),
    });
  }

  if (notificationsChanged) {
    metaStore.put({
      key: 'notifications',
      items: next.notifications,
    });
  }

  if (purchaseOrdersChanged) {
    metaStore.put({
      key: 'purchaseOrders',
      items: next.purchaseOrders,
    });
  }

  if (salesOrdersChanged) {
    metaStore.put({
      key: 'salesOrders',
      items: next.salesOrders,
    });
  }

  if (plannedOrdersChanged) {
    metaStore.put({
      key: 'plannedOrders',
      items: next.plannedOrders,
    });
  }

  if (productionOrdersChanged) {
    metaStore.put({
      key: 'productionOrders',
      items: next.productionOrders,
    });
  }

  if (fgConfirmationsChanged) {
    metaStore.put({
      key: 'fgConfirmations',
      items: next.fgConfirmations,
    });
  }

  if (sfgConfirmationsChanged) {
    metaStore.put({
      key: 'sfgConfirmations',
      items: next.sfgConfirmations || [],
    });
  }

  if (customerProfilesChanged) {
    metaStore.put({
      key: 'customerProfiles',
      items: next.customerProfiles,
    });
  }

  if (supplierProfilesChanged) {
    metaStore.put({
      key: 'supplierProfiles',
      items: next.supplierProfiles,
    });
  }

  if (bomItemsChanged) {
    metaStore.put({
      key: 'bomItems',
      items: next.bomItems,
    });
  }

  if (sfgBomItemsChanged) {
    metaStore.put({
      key: 'sfgBomItems',
      items: next.sfgBomItems || [],
    });
  }

  if (skipDemoSeedChanged) {
    metaStore.put({
      key: 'skipDemoSeed',
      value: Boolean(next.skipDemoSeed),
    });
  }

  if (poRetentionChanged) {
    metaStore.put({
      key: 'poRetentionPolicy',
      poRetentionMonths: normalizeRetentionMonths(
        next.poRetentionMonths,
        DEFAULT_PO_RETENTION_MONTHS
      ),
      poAutoDeleteEnabled: next.poAutoDeleteEnabled !== false,
      lastPoCleanupAt: next.lastPoCleanupAt,
      lastPoCleanupCount: next.lastPoCleanupCount,
    });
  }

  if (txnRetentionChanged) {
    metaStore.put({
      key: 'txnRetentionPolicy',
      txnRetentionMonths: normalizeRetentionMonths(
        next.txnRetentionMonths,
        DEFAULT_TXN_RETENTION_MONTHS
      ),
      txnAutoDeleteEnabled: next.txnAutoDeleteEnabled !== false,
      lastTxnCleanupAt: next.lastTxnCleanupAt,
      lastTxnCleanupCount: next.lastTxnCleanupCount,
    });
  }

  await idbTransactionDone(tx);
}

async function initBrowserStoreStateAsync(): Promise<PersistedStoreState> {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => undefined);
  }

  if (!isIndexedDbAvailable()) {
    const fallback = readLegacyLocalStorage();
    return fallback || createInitialState();
  }

  try {
    const db = await openDatabase();
    const tx = db.transaction(
      [STORE_MATERIALS, STORE_TRANSACTIONS, STORE_USERS, STORE_META],
      'readonly'
    );

    const [
      initMeta,
      skipDemoSeedMeta,
      orderMeta,
      notificationsMeta,
      purchaseOrdersMeta,
      salesOrdersMeta,
      plannedOrdersMeta,
      productionOrdersMeta,
      fgConfirmationsMeta,
      sfgConfirmationsMeta,
      customerProfilesMeta,
      supplierProfilesMeta,
      bomItemsMeta,
      sfgBomItemsMeta,
      poRetentionMeta,
      txnRetentionMeta,
      rawMaterials,
      rawTransactions,
      rawUsers,
    ] = await Promise.all([
      idbRequestToPromise<{ key: string; value?: boolean } | undefined>(
        tx.objectStore(STORE_META).get('initialized')
      ),
      idbRequestToPromise<{ key: string; value?: boolean } | undefined>(
        tx.objectStore(STORE_META).get('skipDemoSeed')
      ),
      idbRequestToPromise<
        | {
            key: string;
            materials?: string[];
            transactions?: string[];
            users?: string[];
          }
        | undefined
      >(tx.objectStore(STORE_META).get('order')),
      idbRequestToPromise<{ key: string; items?: AdminNotification[] } | undefined>(
        tx.objectStore(STORE_META).get('notifications')
      ),
      idbRequestToPromise<{ key: string; items?: PurchaseOrder[] } | undefined>(
        tx.objectStore(STORE_META).get('purchaseOrders')
      ),
      idbRequestToPromise<{ key: string; items?: SalesOrder[] } | undefined>(
        tx.objectStore(STORE_META).get('salesOrders')
      ),
      idbRequestToPromise<{ key: string; items?: PlannedOrder[] } | undefined>(
        tx.objectStore(STORE_META).get('plannedOrders')
      ),
      idbRequestToPromise<{ key: string; items?: ProductionOrder[] } | undefined>(
        tx.objectStore(STORE_META).get('productionOrders')
      ),
      idbRequestToPromise<{ key: string; items?: FgConfirmation[] } | undefined>(
        tx.objectStore(STORE_META).get('fgConfirmations')
      ),
      idbRequestToPromise<{ key: string; items?: SfgConfirmation[] } | undefined>(
        tx.objectStore(STORE_META).get('sfgConfirmations')
      ),
      idbRequestToPromise<{ key: string; items?: CustomerProfile[] } | undefined>(
        tx.objectStore(STORE_META).get('customerProfiles')
      ),
      idbRequestToPromise<{ key: string; items?: SupplierProfile[] } | undefined>(
        tx.objectStore(STORE_META).get('supplierProfiles')
      ),
      idbRequestToPromise<{ key: string; items?: BomItem[] } | undefined>(
        tx.objectStore(STORE_META).get('bomItems')
      ),
      idbRequestToPromise<{ key: string; items?: SfgBomItem[] } | undefined>(
        tx.objectStore(STORE_META).get('sfgBomItems')
      ),
      idbRequestToPromise<
        | {
            key: string;
            poRetentionMonths?: number;
            poAutoDeleteEnabled?: boolean;
            lastPoCleanupAt?: string;
            lastPoCleanupCount?: number;
          }
        | undefined
      >(tx.objectStore(STORE_META).get('poRetentionPolicy')),
      idbRequestToPromise<
        | {
            key: string;
            txnRetentionMonths?: number;
            txnAutoDeleteEnabled?: boolean;
            lastTxnCleanupAt?: string;
            lastTxnCleanupCount?: number;
          }
        | undefined
      >(tx.objectStore(STORE_META).get('txnRetentionPolicy')),
      idbRequestToPromise<RawMaterial[]>(tx.objectStore(STORE_MATERIALS).getAll()),
      idbRequestToPromise<Transaction[]>(tx.objectStore(STORE_TRANSACTIONS).getAll()),
      idbRequestToPromise<UserAccount[]>(tx.objectStore(STORE_USERS).getAll()),
    ]);

    if (!initMeta?.value) {
      const legacy = readLegacyLocalStorage();
      const seed = legacy || createInitialState();
      await replaceAllInDatabase(seed);
      if (legacy) {
        try {
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      return seed;
    }

    const skipDemoSeed = Boolean(skipDemoSeedMeta?.value);
    const orderedMaterials = reorderBySavedIds(
      (rawMaterials || []).map((m) => normalizeMaterial(m)),
      orderMeta?.materials
    );
    const mergedMaterialsRes = skipDemoSeed
      ? { materials: orderedMaterials, changed: false }
      : mergeDefaultFgMaterials(orderedMaterials);
    const materials = mergedMaterialsRes.materials;

    const transactions = reorderBySavedIds(
      rawTransactions || [],
      orderMeta?.transactions
    );

    const orderedUsers = reorderBySavedIds(
      rawUsers && rawUsers.length > 0 ? rawUsers : INITIAL_USERS,
      orderMeta?.users
    );
    const users = orderedUsers;

    const notifications: AdminNotification[] = Array.isArray(notificationsMeta?.items)
      ? notificationsMeta.items
      : [];

    const purchaseOrders: PurchaseOrder[] = Array.isArray(purchaseOrdersMeta?.items)
      ? purchaseOrdersMeta.items
      : INITIAL_PURCHASE_ORDERS;

    const salesOrders: SalesOrder[] = Array.isArray(salesOrdersMeta?.items)
      ? salesOrdersMeta.items
      : INITIAL_SALES_ORDERS;

    const plannedOrders: PlannedOrder[] = Array.isArray(plannedOrdersMeta?.items)
      ? plannedOrdersMeta.items
      : INITIAL_PLANNED_ORDERS;

    const productionOrders: ProductionOrder[] = Array.isArray(productionOrdersMeta?.items)
      ? productionOrdersMeta.items
      : INITIAL_PRODUCTION_ORDERS;

    const fgConfirmations: FgConfirmation[] = Array.isArray(fgConfirmationsMeta?.items)
      ? fgConfirmationsMeta.items
      : INITIAL_FG_CONFIRMATIONS;

    const sfgConfirmations: SfgConfirmation[] = Array.isArray(sfgConfirmationsMeta?.items)
      ? sfgConfirmationsMeta.items
      : [];

    const customerProfiles: CustomerProfile[] = Array.isArray(customerProfilesMeta?.items)
      ? customerProfilesMeta.items
      : INITIAL_CUSTOMER_PROFILES;

    const supplierProfiles: SupplierProfile[] = Array.isArray(supplierProfilesMeta?.items)
      ? supplierProfilesMeta.items
      : INITIAL_SUPPLIER_PROFILES;

    const bomItems: BomItem[] = Array.isArray(bomItemsMeta?.items)
      ? bomItemsMeta.items
      : INITIAL_BOM_ITEMS;

    const sfgBomItems: SfgBomItem[] = Array.isArray(sfgBomItemsMeta?.items)
      ? sfgBomItemsMeta.items
      : [];

    const rawLoadedState: PersistedStoreState = {
      materials,
      transactions,
      users,
      notifications,
      purchaseOrders,
      salesOrders,
      plannedOrders,
      productionOrders,
      fgConfirmations,
      sfgConfirmations,
      customerProfiles,
      supplierProfiles,
      bomItems,
      sfgBomItems,
      activeRole: null,
      activeUserId: null,
      skipDemoSeed,
      poRetentionMonths: normalizeRetentionMonths(
        poRetentionMeta?.poRetentionMonths,
        DEFAULT_PO_RETENTION_MONTHS
      ),
      poAutoDeleteEnabled:
        typeof poRetentionMeta?.poAutoDeleteEnabled === 'boolean'
          ? poRetentionMeta.poAutoDeleteEnabled
          : true,
      lastPoCleanupAt:
        typeof poRetentionMeta?.lastPoCleanupAt === 'string'
          ? poRetentionMeta.lastPoCleanupAt
          : undefined,
      lastPoCleanupCount:
        typeof poRetentionMeta?.lastPoCleanupCount === 'number'
          ? poRetentionMeta.lastPoCleanupCount
          : undefined,
      txnRetentionMonths: normalizeRetentionMonths(
        txnRetentionMeta?.txnRetentionMonths,
        DEFAULT_TXN_RETENTION_MONTHS
      ),
      txnAutoDeleteEnabled:
        typeof txnRetentionMeta?.txnAutoDeleteEnabled === 'boolean'
          ? txnRetentionMeta.txnAutoDeleteEnabled
          : true,
      lastTxnCleanupAt:
        typeof txnRetentionMeta?.lastTxnCleanupAt === 'string'
          ? txnRetentionMeta.lastTxnCleanupAt
          : undefined,
      lastTxnCleanupCount:
        typeof txnRetentionMeta?.lastTxnCleanupCount === 'number'
          ? txnRetentionMeta.lastTxnCleanupCount
          : undefined,
    };

    const compacted = compactLegacyOrderNumbers(rawLoadedState);
    const poPruned = pruneExpiredPurchaseOrders(compacted.state);
    const txnPruned = pruneExpiredTransactions(poPruned.state);
    const loadedState = txnPruned.state;

    if (
      compacted.changed ||
      poPruned.changed ||
      txnPruned.changed ||
      mergedMaterialsRes.changed ||
      !purchaseOrdersMeta?.items ||
      !salesOrdersMeta?.items ||
      !plannedOrdersMeta?.items ||
      !productionOrdersMeta?.items ||
      !fgConfirmationsMeta?.items ||
      !customerProfilesMeta?.items ||
      !supplierProfilesMeta?.items ||
      !bomItemsMeta?.items ||
      !poRetentionMeta ||
      !txnRetentionMeta
    ) {
      replaceAllInDatabase(loadedState).catch(() => undefined);
    }

    return loadedState;
  } catch {
    const fallback = readLegacyLocalStorage();
    return fallback || createInitialState();
  }
}

export async function loginToServer(
  username: string,
  password: string
): Promise<{ ok: boolean; user?: UserAccount; state?: PersistedStoreState; error?: string }> {
  try {
    const loginResponse = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ username, password }),
    });
    const loginBody = await loginResponse.json().catch(() => ({}));
    if (!loginResponse.ok) {
      return { ok: false, error: loginBody.error || 'Invalid username or password.' };
    }
    const stateResponse = await fetch('/api/state', {
      credentials: 'include',
    });
    const stateBody = await stateResponse.json().catch(() => ({}));
    if (!stateResponse.ok) {
      return { ok: false, error: stateBody.error || 'Unable to load central ERP data.' };
    }
    if (!updateServerRevision(stateBody.revision)) {
      return { ok: false, error: 'The ERP server returned an invalid state revision.' };
    }
    serverSnapshot = stateBody.state as PersistedStoreState;
    return {
      ok: true,
      user: loginBody.user as UserAccount,
      state: serverSnapshot,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'ERP server is unavailable.',
    };
  }
}

export async function changePasswordOnServer(
  currentPassword: string,
  newPassword: string,
  username?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ currentPassword, newPassword, ...(username ? { username } : {}) }),
    });
    const body = await response.json().catch(() => ({}));
    return response.ok
      ? { ok: true }
      : { ok: false, error: body.error || 'Unable to change password.' };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'ERP server is unavailable.',
    };
  }
}

export async function checkCloudSession(): Promise<{
  ok: boolean;
  authenticated: boolean;
  error?: string;
}> {
  try {
    const response = await fetch('/api/session/heartbeat', {
      credentials: 'include',
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      return {
        ok: false,
        authenticated: false,
        error: body.error || 'Your ERP session has expired.',
      };
    }
    return response.ok
      ? { ok: true, authenticated: true }
      : {
          ok: false,
          authenticated: true,
          error: body.error || 'Unable to reach the ERP cloud service.',
        };
  } catch (error) {
    return {
      ok: false,
      authenticated: true,
      error: error instanceof Error ? error.message : 'Unable to reach the ERP cloud service.',
    };
  }
}

export async function logoutFromServer(): Promise<void> {
  serverRevision = null;
  serverSnapshot = null;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // The browser session will be cleared locally even if the server is unreachable.
  }
}

export async function getServerSetupRequired(): Promise<boolean | null> {
  try {
    const response = await fetch('/api/bootstrap', { credentials: 'include' });
    if (!response.ok) return null;
    const body = await response.json();
    return body.setupRequired === true;
  } catch {
    return null;
  }
}

export async function createInitialAdmin(
  state: PersistedStoreState,
  details: { name: string; username: string; password: string }
): Promise<{ ok: boolean; user?: UserAccount; state?: PersistedStoreState; error?: string }> {
  try {
    const stateForSetup: PersistedStoreState = {
      ...state,
      users: [],
      activeRole: null,
      activeUserId: null,
    };
    const response = await fetch('/api/setup/initial-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ ...details, state: stateForSetup }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: body.error || 'Unable to create the initial administrator.' };
    }
    if (!updateServerRevision(body.revision)) {
      return { ok: false, error: 'The ERP server returned an invalid state revision.' };
    }
    serverSnapshot = body.state as PersistedStoreState;
    return {
      ok: true,
      user: body.user as UserAccount,
      state: serverSnapshot,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'ERP server is unavailable.',
    };
  }
}

export async function initStoreStateAsync(
  knownActiveUserId?: string
): Promise<PersistedStoreState> {
  try {
    const bootstrapResponse = await fetch('/api/bootstrap', { credentials: 'include' });
    if (!bootstrapResponse.ok) {
      console.error(`ERP bootstrap request failed with status ${bootstrapResponse.status}.`);
      return createUnauthenticatedState();
    }
    const bootstrap = await bootstrapResponse.json();
    if (bootstrap.setupRequired) {
      const browserState = await initBrowserStoreStateAsync();
      return { ...browserState, activeRole: null, activeUserId: null };
    }
    if (!bootstrap.initialized) {
      console.error('ERP initialization has not been completed.');
      return createUnauthenticatedState();
    }

    const stateResponse = await fetch('/api/state', { credentials: 'include' });
    if (!stateResponse.ok) {
      if (stateResponse.status !== 401) {
        console.error(`ERP state request failed with status ${stateResponse.status}.`);
      }
      return createUnauthenticatedState();
    }
    const body = await stateResponse.json();
    if (!updateServerRevision(body.revision)) {
      throw new Error('The ERP server returned an invalid state revision.');
    }
    const state = body.state as PersistedStoreState;
    const sessionUserId =
      typeof body.session?.userId === 'string'
        ? body.session.userId
        : knownActiveUserId || null;
    const sessionUser = sessionUserId
      ? state.users.find((user) => user.id === sessionUserId && user.isActive)
      : null;
    if (!sessionUser) {
      throw new Error('The ERP server returned an invalid authenticated session.');
    }
    serverSnapshot = state;
    return {
      ...state,
      activeRole: sessionUser.role,
      activeUserId: sessionUser.id,
    };
  } catch (error) {
    console.error('ERP state initialization failed.', error);
    return createUnauthenticatedState();
  }
}

export async function refreshStoreStateAsync(
  knownActiveUserId?: string
): Promise<{ ok: boolean; state?: PersistedStoreState; error?: string }> {
  await writeQueue;

  const state = await initStoreStateAsync(knownActiveUserId);
  if (!state.activeUserId) {
    return {
      ok: false,
      error: 'Could not verify your signed-in session or load the latest ERP data.',
    };
  }
  return { ok: true, state };
}

export function syncStoreStateAsync(
  prev: PersistedStoreState,
  next: PersistedStoreState
): Promise<{ ok: boolean; error?: string; state?: PersistedStoreState }> {
  writeQueue = writeQueue
    .then(async () => {
      try {
        if (!serverRevision) {
          return { ok: false, error: 'Sign in again before saving to the central ERP database.' };
        }
        let stateToSave = next;
        if (serverSnapshot) {
          let rebased = mergeConcurrentStoreStates(prev, next, serverSnapshot);
          if (!rebased.ok) {
            const latest = await fetchLatestServerSnapshot();
            if (!latest.ok || !latest.state) {
              return { ok: false, error: latest.error || rebased.error };
            }
            rebased = mergeConcurrentStoreStates(prev, next, latest.state);
            if (!rebased.ok) {
              return {
                ok: false,
                error: `This entry overlaps newer ERP data and was not saved. Verify the latest stock and re-enter it. ${rebased.error}`,
                state: latest.state,
              };
            }
          }
          stateToSave = rebased.state;
        }

        for (let attempt = 0; attempt < 2; attempt += 1) {
          const response = await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ state: stateToSave, expectedRevision: serverRevision }),
          });
          const body = await response.json().catch(() => ({}));
          if (response.ok) {
            if (!updateServerRevision(body.revision)) {
              return { ok: false, error: 'The ERP server returned an invalid state revision.' };
            }
            serverSnapshot = stateToSave;
            await replaceAllInDatabase(stateToSave).catch(() => undefined);
            return { ok: true };
          }
          if (response.status === 401) {
            return { ok: false, error: 'Session expired. Sign in again to save changes.' };
          }
          if (response.status === 409 && attempt === 0) {
            const latest = await fetchLatestServerSnapshot();
            if (!latest.ok || !latest.state) {
              return {
                ok: false,
                error: latest.error || 'Unable to refresh ERP data after a save conflict.',
              };
            }
            const rebased = mergeConcurrentStoreStates(prev, next, latest.state);
            if (!rebased.ok) {
              return {
                ok: false,
                error: `This entry overlaps newer ERP data and was not saved. Verify the latest stock and re-enter it. ${rebased.error}`,
                state: latest.state,
              };
            }
            stateToSave = rebased.state;
            continue;
          }
          return {
            ok: false,
            error:
              body.error ||
              (response.status === 409
                ? 'ERP data changed again while saving. Refresh and retry this entry.'
                : 'Unable to save data to the central ERP database.'),
          };
        }
        return {
          ok: false,
          error: 'ERP data changed again while saving. Refresh and retry this entry.',
        };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'ERP server is unavailable.',
        };
      }
    });

  return writeQueue;
}

export async function replaceStoreStateAsync(
  next: PersistedStoreState
): Promise<{ ok: boolean; error?: string }> {
  writeQueue = writeQueue
    .then(async () => {
      try {
        if (!serverRevision) {
          return { ok: false, error: 'Sign in again before saving to the central ERP database.' };
        }
        const response = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ state: next, expectedRevision: serverRevision }),
        });
        if (response.ok) {
          const body = await response.json().catch(() => ({}));
          if (!updateServerRevision(body.revision)) {
            return { ok: false, error: 'The ERP server returned an invalid state revision.' };
          }
          serverSnapshot = next;
          await replaceAllInDatabase(next).catch(() => undefined);
          return { ok: true };
        }
        const body = await response.json().catch(() => ({}));
        if (response.status === 409) {
          return {
            ok: false,
            error:
              body.error ||
              'Another user saved newer ERP data. Your changes were not saved; reload and reapply them.',
          };
        }
        return {
          ok: false,
          error: body.error || 'Unable to write data to the central ERP database.',
        };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'ERP server is unavailable.',
        };
      }
    });
  return writeQueue;
}

export async function resetStoreStateAsync(
  keepRole: Role | null,
  keepUserId?: string | null
): Promise<PersistedStoreState> {
  const matchedUser =
    (keepUserId && INITIAL_USERS.find((u) => u.id === keepUserId)) ||
    (keepRole ? INITIAL_USERS.find((u) => u.role === keepRole) : null);
  const next: PersistedStoreState = {
    materials: INITIAL_MATERIALS,
    transactions: INITIAL_TRANSACTIONS,
    users: INITIAL_USERS,
    notifications: [],
    purchaseOrders: INITIAL_PURCHASE_ORDERS,
    salesOrders: INITIAL_SALES_ORDERS,
    plannedOrders: INITIAL_PLANNED_ORDERS,
    productionOrders: INITIAL_PRODUCTION_ORDERS,
    fgConfirmations: INITIAL_FG_CONFIRMATIONS,
    sfgConfirmations: [],
    customerProfiles: INITIAL_CUSTOMER_PROFILES,
    supplierProfiles: INITIAL_SUPPLIER_PROFILES,
    bomItems: INITIAL_BOM_ITEMS,
    sfgBomItems: [],
    activeRole: matchedUser ? matchedUser.role : keepRole,
    activeUserId: matchedUser ? matchedUser.id : null,
    skipDemoSeed: false,
    poRetentionMonths: DEFAULT_PO_RETENTION_MONTHS,
    poAutoDeleteEnabled: true,
    txnRetentionMonths: DEFAULT_TXN_RETENTION_MONTHS,
    txnAutoDeleteEnabled: true,
  };
  await replaceStoreStateAsync(next);
  return next;
}

export async function clearCompanyDataAsync(
  currentUsers: UserAccount[],
  keepRole: Role | null,
  keepUserId?: string | null
): Promise<PersistedStoreState> {
  const preservedUsers = currentUsers.length > 0 ? currentUsers : INITIAL_USERS;
  const matchedUser =
    (keepUserId && preservedUsers.find((u) => u.id === keepUserId)) ||
    (keepRole ? preservedUsers.find((u) => u.role === keepRole) : null);

  const next: PersistedStoreState = {
    materials: [],
    transactions: [],
    users: preservedUsers,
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
    activeRole: matchedUser ? matchedUser.role : keepRole,
    activeUserId: matchedUser ? matchedUser.id : null,
    skipDemoSeed: true,
    poRetentionMonths: DEFAULT_PO_RETENTION_MONTHS,
    poAutoDeleteEnabled: true,
    txnRetentionMonths: DEFAULT_TXN_RETENTION_MONTHS,
    txnAutoDeleteEnabled: true,
  };
  await replaceStoreStateAsync(next);
  return next;
}

export async function getStorageStats(): Promise<StorageStats> {
  const engine: StorageStats['engine'] = isIndexedDbAvailable() ? 'IndexedDB' : 'localStorage';
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persistent = false;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
    }
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      persistent = await navigator.storage.persisted();
    }
  } catch {
    // ignore browser estimate errors
  }

  return { engine, usageBytes, quotaBytes, persistent };
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || Number.isNaN(bytes)) return 'N/A';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function exportStoreBackupJson(state: PersistedStoreState): void {
  const payload = {
    app: 'Mpee Kitchenette RMS',
    version: 3,
    exportedAt: new Date().toISOString(),
    materials: state.materials,
    transactions: state.transactions,
    users: state.users,
    notifications: state.notifications,
    purchaseOrders: state.purchaseOrders,
    salesOrders: state.salesOrders,
    plannedOrders: state.plannedOrders,
    productionOrders: state.productionOrders,
    fgConfirmations: state.fgConfirmations,
    sfgConfirmations: state.sfgConfirmations || [],
    customerProfiles: state.customerProfiles,
    supplierProfiles: state.supplierProfiles,
    bomItems: state.bomItems,
    sfgBomItems: state.sfgBomItems || [],
    poRetentionMonths: state.poRetentionMonths ?? DEFAULT_PO_RETENTION_MONTHS,
    poAutoDeleteEnabled: state.poAutoDeleteEnabled !== false,
    lastPoCleanupAt: state.lastPoCleanupAt,
    lastPoCleanupCount: state.lastPoCleanupCount,
    txnRetentionMonths: state.txnRetentionMonths ?? DEFAULT_TXN_RETENTION_MONTHS,
    txnAutoDeleteEnabled: state.txnAutoDeleteEnabled !== false,
    lastTxnCleanupAt: state.lastTxnCleanupAt,
    lastTxnCleanupCount: state.lastTxnCleanupCount,
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `mpee-kitchenette-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseStoreBackupJson(
  rawText: string,
  currentSession: { activeRole: Role | null; activeUserId: string | null }
): { ok: true; state: PersistedStoreState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as {
      materials?: unknown;
      transactions?: unknown;
      users?: unknown;
      notifications?: unknown;
      purchaseOrders?: unknown;
      salesOrders?: unknown;
      plannedOrders?: unknown;
      productionOrders?: unknown;
      fgConfirmations?: unknown;
      sfgConfirmations?: unknown;
      customerProfiles?: unknown;
      supplierProfiles?: unknown;
      bomItems?: unknown;
      sfgBomItems?: unknown;
      poRetentionMonths?: unknown;
      poAutoDeleteEnabled?: unknown;
      lastPoCleanupAt?: unknown;
      lastPoCleanupCount?: unknown;
      txnRetentionMonths?: unknown;
      txnAutoDeleteEnabled?: unknown;
      lastTxnCleanupAt?: unknown;
      lastTxnCleanupCount?: unknown;
    };
    if (!Array.isArray(parsed.materials) || !Array.isArray(parsed.transactions)) {
      return {
        ok: false,
        error: 'Invalid backup file. Missing materials or transactions arrays.',
      };
    }

    const validUnits = new Set<UnitType>(['Kg', 'Pcs', 'Nos', 'Sets']);
    const materials: RawMaterial[] = parsed.materials
      .filter((item): item is RawMaterial => Boolean(item && typeof item === 'object'))
      .map((m, idx) =>
        normalizeMaterial({
          id: typeof m.id === 'string' && m.id.trim() ? m.id : createUniqueId(`MAT-${idx}`),
          sku: String(m.sku ?? '').trim(),
          name: String(m.name ?? '').trim(),
          grade: String(m.grade ?? ''),
          materialCategory:
            m.materialCategory === 'FG' ||
            m.materialCategory === 'SFG' ||
            m.materialCategory === 'CONSUMABLES'
              ? m.materialCategory
              : 'RM',
          currentStock: Number(m.currentStock) || 0,
          mpksReserveQty: Number(m.mpksReserveQty) || 0,
          mpksReservations: Array.isArray(m.mpksReservations) ? m.mpksReservations : [],
          mpkpUnrestrictedQty: Number(m.mpkpUnrestrictedQty) || 0,
          mpkpReserveQty: Number(m.mpkpReserveQty) || 0,
          mpkpReservations: Array.isArray(m.mpkpReservations) ? m.mpkpReservations : [],
          mpkpQualInsQty: Number(m.mpkpQualInsQty) || 0,
          mpkpBlocLocQty: Number(m.mpkpBlocLocQty) || 0,
          mpkwUnrestrictedQty: Number(m.mpkwUnrestrictedQty) || 0,
          mpkwReserveQty: Number(m.mpkwReserveQty) || 0,
          mpkwReservations: Array.isArray(m.mpkwReservations) ? m.mpkwReservations : [],
          mpkwBlocLocQty: Number(m.mpkwBlocLocQty) || 0,
          mpkwReturnQty: Number(m.mpkwReturnQty) || 0,
          mpkwReworkQty: Number(m.mpkwReworkQty) || 0,
          unit: validUnits.has(m.unit) ? m.unit : 'Kg',
          minReorderLevel:
            typeof m.minReorderLevel === 'number' && m.minReorderLevel > 0
              ? Number(m.minReorderLevel.toFixed(2))
              : undefined,
          binLocation: String(m.binLocation ?? ''),
          qualityInspectionQty: Number(m.qualityInspectionQty) || 0,
          blocLocQty: Number(m.blocLocQty) || 0,
          unitPrice: Number(m.unitPrice) || 0,
          lastUpdatedBy: String(m.lastUpdatedBy ?? 'Backup Restore'),
          lastUpdatedAt: String(m.lastUpdatedAt ?? new Date().toISOString()),
        })
      )
      .filter((m) => m.sku.length > 0 && m.name.length > 0);

    const transactions: Transaction[] = parsed.transactions
      .filter((item): item is Transaction => Boolean(item && typeof item === 'object'))
      .map((t, idx) => ({
        ...t,
        id: typeof t.id === 'string' && t.id.trim() ? t.id : createUniqueId(`TXN-${idx}`),
      }));

    const users: UserAccount[] =
      Array.isArray(parsed.users) && parsed.users.length > 0
        ? (parsed.users as UserAccount[])
        : INITIAL_USERS;

    const notifications: AdminNotification[] = Array.isArray(parsed.notifications)
      ? (parsed.notifications as AdminNotification[])
      : [];

    const purchaseOrders: PurchaseOrder[] = Array.isArray(parsed.purchaseOrders)
      ? (parsed.purchaseOrders as PurchaseOrder[])
      : [];

    const salesOrders: SalesOrder[] = Array.isArray(parsed.salesOrders)
      ? (parsed.salesOrders as SalesOrder[])
      : [];

    const plannedOrders: PlannedOrder[] = Array.isArray(parsed.plannedOrders)
      ? (parsed.plannedOrders as PlannedOrder[])
      : [];

    const productionOrders: ProductionOrder[] = Array.isArray(parsed.productionOrders)
      ? (parsed.productionOrders as ProductionOrder[])
      : [];

    const fgConfirmations: FgConfirmation[] = Array.isArray(parsed.fgConfirmations)
      ? (parsed.fgConfirmations as FgConfirmation[])
      : [];

    const sfgConfirmations: SfgConfirmation[] = Array.isArray(parsed.sfgConfirmations)
      ? (parsed.sfgConfirmations as SfgConfirmation[])
      : [];

    const customerProfiles: CustomerProfile[] = Array.isArray(parsed.customerProfiles)
      ? (parsed.customerProfiles as CustomerProfile[])
      : INITIAL_CUSTOMER_PROFILES;

    const supplierProfiles: SupplierProfile[] = Array.isArray(parsed.supplierProfiles)
      ? (parsed.supplierProfiles as SupplierProfile[])
      : INITIAL_SUPPLIER_PROFILES;

    const bomItems: BomItem[] = Array.isArray(parsed.bomItems)
      ? (parsed.bomItems as BomItem[])
      : INITIAL_BOM_ITEMS;

    const sfgBomItems: SfgBomItem[] = Array.isArray(parsed.sfgBomItems)
      ? (parsed.sfgBomItems as SfgBomItem[])
      : [];

    const rawRestored: PersistedStoreState = {
      materials,
      transactions,
      users,
      notifications,
      purchaseOrders,
      salesOrders,
      plannedOrders,
      productionOrders,
      fgConfirmations,
      sfgConfirmations,
      customerProfiles,
      supplierProfiles,
      bomItems,
      sfgBomItems,
      activeRole: currentSession.activeRole,
      activeUserId: currentSession.activeUserId,
      poRetentionMonths: normalizeRetentionMonths(
        parsed.poRetentionMonths,
        DEFAULT_PO_RETENTION_MONTHS
      ),
      poAutoDeleteEnabled:
        typeof parsed.poAutoDeleteEnabled === 'boolean' ? parsed.poAutoDeleteEnabled : true,
      lastPoCleanupAt:
        typeof parsed.lastPoCleanupAt === 'string' ? parsed.lastPoCleanupAt : undefined,
      lastPoCleanupCount:
        typeof parsed.lastPoCleanupCount === 'number' ? parsed.lastPoCleanupCount : undefined,
      txnRetentionMonths: normalizeRetentionMonths(
        parsed.txnRetentionMonths,
        DEFAULT_TXN_RETENTION_MONTHS
      ),
      txnAutoDeleteEnabled:
        typeof parsed.txnAutoDeleteEnabled === 'boolean' ? parsed.txnAutoDeleteEnabled : true,
      lastTxnCleanupAt:
        typeof parsed.lastTxnCleanupAt === 'string' ? parsed.lastTxnCleanupAt : undefined,
      lastTxnCleanupCount:
        typeof parsed.lastTxnCleanupCount === 'number' ? parsed.lastTxnCleanupCount : undefined,
    };

    const poPruned = pruneExpiredPurchaseOrders(rawRestored);
    const txnPruned = pruneExpiredTransactions(poPruned.state);

    return {
      ok: true,
      state: txnPruned.state,
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to parse backup JSON file. Verify the file is a valid Mpee Kitchenette backup.',
    };
  }
}

export function formatCurrencyINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${sign}₹${formatted}`;
}

export function formatNumber(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export interface ExcelSheetInput {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  currencyCols?: number[];
}

function buildWorksheet(
  XLSX: typeof import('xlsx'),
  headers: string[],
  rows: Array<Array<string | number>>,
  currencyCols?: number[]
): WorkSheet {
  const aoa: Array<Array<string | number>> = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const currencyColSet = new Set(currencyCols || []);

  if (currencyColSet.size > 0) {
    for (let r = 1; r < aoa.length; r += 1) {
      currencyColSet.forEach((colIdx) => {
        const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
        const cell = ws[cellRef];
        if (cell && cell.t === 'n') {
          cell.z = '"₹"#,##0.00';
        }
      });
    }
  }

  const sampleLimit = Math.min(aoa.length, 500);
  ws['!cols'] = headers.map((header, colIdx) => {
    let maxLen = header.length;
    const isCurrency = currencyColSet.has(colIdx);
    for (let r = 1; r < sampleLimit; r += 1) {
      const val = aoa[r]?.[colIdx];
      const len =
        isCurrency && typeof val === 'number'
          ? formatCurrencyINR(val).length + 2
          : String(val ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
  });
  return ws;
}

export function downloadExcelWorkbook(filename: string, sheets: ExcelSheetInput[]): void {
  void (async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    sheets.forEach((sheet) => {
      const ws = buildWorksheet(XLSX, sheet.headers, sheet.rows, sheet.currencyCols);
      const safeName = sheet.name.slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, safeName);
    });
    const finalName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
    XLSX.writeFile(wb, finalName);
  })();
}

function buildMaterialsSheet(
  materials: RawMaterial[],
  includeValuation: boolean,
  salesOrders?: SalesOrder[]
): ExcelSheetInput {
  const fgSalesPriceMap = buildLatestFgSalesPriceMap(salesOrders);
  const headers = includeValuation
    ? [
        'RM/FG Code',
        'Type',
        'Description',
        'Unit',
        'MSL (Min Stock)',
        'Unit Price (INR)',
        'MPKS Unrestricted',
        'MPKS Qual Ins',
        'MPKS Bloc Loc',
        'MPKP Unrestricted',
        'MPKP Qual Ins (FG)',
        'MPKP Bloc Loc',
        'MPKW Unrestricted',
        'MPKW Reserve',
        'MPKW Reserve Party',
        'MPKW Bloc Loc',
        'MPKW Return (Cust.)',
        'MPKW Rework',
        'Last Updated By',
        'Last Updated At',
      ]
    : [
        'RM/FG Code',
        'Type',
        'Description',
        'Unit',
        'MSL (Min Stock)',
        'MPKS Unrestricted',
        'MPKS Qual Ins',
        'MPKS Bloc Loc',
        'MPKP Unrestricted',
        'MPKP Qual Ins (FG)',
        'MPKP Bloc Loc',
        'MPKW Unrestricted',
        'MPKW Reserve',
        'MPKW Reserve Party',
        'MPKW Bloc Loc',
        'MPKW Return (Cust.)',
        'MPKW Rework',
        'Last Updated By',
        'Last Updated At',
      ];

  const rows = materials.map((m) => {
    const cat = m.materialCategory || (m.sku.toUpperCase().startsWith('FG-') ? 'FG' : 'RM');
    const mslCell = m.minReorderLevel && m.minReorderLevel > 0 ? m.minReorderLevel : '';
    const effectivePrice = resolveMaterialUnitPrice(m, fgSalesPriceMap);
    const reserveSummary = (m.mpkwReservations || [])
      .filter((r) => r.qty > 0)
      .map((r) => `${r.customer}: ${r.qty}${r.soNumber ? ` (${r.soNumber})` : ''}`)
      .join('; ');
    return includeValuation
      ? [
          m.sku,
          cat,
          m.name,
          m.unit,
          mslCell,
          effectivePrice,
          m.currentStock || 0,
          m.qualityInspectionQty || 0,
          m.blocLocQty || 0,
          m.mpkpUnrestrictedQty || 0,
          m.mpkpQualInsQty || 0,
          m.mpkpBlocLocQty || 0,
          m.mpkwUnrestrictedQty || 0,
          m.mpkwReserveQty || 0,
          reserveSummary,
          m.mpkwBlocLocQty || 0,
          m.mpkwReturnQty || 0,
          m.mpkwReworkQty || 0,
          m.lastUpdatedBy,
          m.lastUpdatedAt,
        ]
      : [
          m.sku,
          cat,
          m.name,
          m.unit,
          mslCell,
          m.currentStock || 0,
          m.qualityInspectionQty || 0,
          m.blocLocQty || 0,
          m.mpkpUnrestrictedQty || 0,
          m.mpkpQualInsQty || 0,
          m.mpkpBlocLocQty || 0,
          m.mpkwUnrestrictedQty || 0,
          m.mpkwReserveQty || 0,
          reserveSummary,
          m.mpkwBlocLocQty || 0,
          m.mpkwReturnQty || 0,
          m.mpkwReworkQty || 0,
          m.lastUpdatedBy,
          m.lastUpdatedAt,
        ];
  });

  return { name: 'Master Stock', headers, rows };
}

function toLocalPostingDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildTransactionsSheet(transactions: Transaction[]): ExcelSheetInput {
  const headers = [
    'Transaction ID',
    'Posting Date',
    'Timestamp',
    'SAP Mvt Code',
    'Mvt Description',
    'Factory Loc',
    'From Location',
    'To Location',
    'Type',
    'Material Code',
    'Description',
    'Quantity',
    'Unit',
    'Previous Stock',
    'Resulting Stock',
    'Reference',
    'Counterparty / Line',
    'Batch / Lot',
    'Unit Price (INR)',
    'Total Value (INR)',
    'Transportation',
    'LR No.',
    'Remarks',
    'Operator Name',
    'Operator Role',
  ];
  const rows = transactions.map((t) => {
    const mvt = resolveTransactionMovementMeta(t);
    const hasUnitPrice = typeof t.unitPrice === 'number' && Number.isFinite(t.unitPrice);
    const totalVal = hasUnitPrice ? Number((t.quantity * t.unitPrice!).toFixed(2)) : '';
    const transporter = t.transporterName || t.extraDetails?.['Transportation'] || '';
    const lrNo = t.lrNumber || t.extraDetails?.['LR No.'] || '';
    return [
      t.id,
      toLocalPostingDate(t.timestamp),
      formatTimestamp(t.timestamp),
      mvt.code,
      mvt.shortLabel,
      t.factoryLocation || 'MPKS',
      t.fromLocation || '',
      t.toLocation || '',
      t.type,
      t.sku,
      t.materialName,
      t.quantity,
      t.unit,
      t.previousStock,
      t.resultingStock,
      t.reference,
      t.counterparty,
      t.batchOrLot,
      hasUnitPrice ? t.unitPrice! : '',
      totalVal,
      transporter,
      lrNo,
      t.remarks,
      t.operatorName,
      t.operatorRole,
    ];
  });
  return { name: 'Audit Ledger', headers, rows };
}

export function exportPriceTemplateExcel(materials: RawMaterial[]): void {
  const headers = ['RM Code', 'Description', 'Unit', 'Unit Price (INR)'];
  const rows = materials.map((m) => [m.sku, m.name, m.unit, m.unitPrice]);
  downloadExcelWorkbook(
    `mpee-kitchenette-price-sheet-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: 'Price Sheet', headers, rows }]
  );
}

export function exportStockTemplateExcel(materials: RawMaterial[]): void {
  const headers = [
    'RM/FG Code',
    'Description',
    'Category (RM/FG)',
    'Unit',
    'MSL (Min Stock)',
    'Unit Price (INR)',
    'MPKS Unrestricted',
    'MPKS Qual Ins',
    'MPKS Bloc Loc',
    'MPKP Unrestricted',
    'MPKP Qual Ins',
    'MPKP Bloc Loc',
    'MPKW Unrestricted',
    'MPKW Bloc Loc',
    'MPKW Return',
  ];
  const rows = materials.map((m) => [
    m.sku,
    m.name,
    m.materialCategory || (m.sku.toUpperCase().startsWith('FG-') ? 'FG' : 'RM'),
    m.unit,
    m.minReorderLevel && m.minReorderLevel > 0 ? m.minReorderLevel : '',
    m.unitPrice,
    m.currentStock || 0,
    m.qualityInspectionQty || 0,
    m.blocLocQty || 0,
    m.mpkpUnrestrictedQty || 0,
    m.mpkpQualInsQty || 0,
    m.mpkpBlocLocQty || 0,
    m.mpkwUnrestrictedQty || 0,
    m.mpkwBlocLocQty || 0,
    m.mpkwReturnQty || 0,
  ]);
  downloadExcelWorkbook(
    `mpee-kitchenette-all-locations-stock-template-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: 'All Locations Stock', headers, rows }]
  );
}

export function exportMaterialsExcel(
  materials: RawMaterial[],
  includeValuation: boolean,
  salesOrders?: SalesOrder[]
): void {
  downloadExcelWorkbook(
    `mpee-kitchenette-master-stock-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [buildMaterialsSheet(materials, includeValuation, salesOrders)]
  );
}

export function exportLocationInventoryExcel(
  materials: RawMaterial[],
  location: FactoryLocationCode,
  salesOrders?: SalesOrder[],
  transactions?: Transaction[]
): void {
  const fgSalesPriceMap = buildLatestFgSalesPriceMap(salesOrders);
  const agingMap = buildLocationAgingMap(materials, transactions || []);
  const today = new Date().toISOString().slice(0, 10);
  const locMeta = FACTORY_LOCATIONS[location];

  let headers: string[];
  let currencyCols: number[];

  if (location === 'MPKW') {
    headers = [
      'Code',
      'Description',
      'UOM',
      'MPKW · Unrestricted',
      'Current Value',
      'MPKW · Reserve (Party)',
      'MPKW · Rework',
      'Rework Value',
      'MPKW · Bloc Loc',
      'Bloc Loc Value',
      'MPKW · Return (Cust)',
      'Return Value',
      'MSL (Optional)',
      'Aging (Not Moved)',
      'Last Updated By',
    ];
    currencyCols = [4, 7, 9, 11];
  } else {
    headers = [
      'Code',
      'Description',
      'UOM',
      `${location} · Unrestricted`,
      'Current Value',
      `${location} · Reserve (Prod)`,
      location === 'MPKP' ? 'Qual Ins (FG Only)' : 'Qual Ins Qty',
      'Qual Ins Value',
      'Bloc Loc',
      'Bloc Loc Value',
      'MSL (Optional)',
      'Aging (Not Moved)',
      'Last Updated By',
    ];
    currencyCols = [4, 7, 9];
  }

  const rows: Array<Array<string | number>> = materials.map((mat) => {
    const isFg = isFinishedGood(mat);
    const effectiveUnitPrice = resolveMaterialUnitPrice(mat, fgSalesPriceMap);
    const mslStatus = evaluateMaterialMsl(mat);
    const agingInfo = getMaterialLocationAging(agingMap, mat, location);
    const agingDisplay = formatAgingSummaryText(agingInfo);
    const unrestrictedQty = Number(getLocationQty(mat, location, 'UNRESTRICTED').toFixed(4));
    const unrestrictedValue = Number((unrestrictedQty * effectiveUnitPrice).toFixed(2));
    const blocQty = Number(getLocationQty(mat, location, 'BLOC_LOC').toFixed(4));
    const blocValue = Number((blocQty * effectiveUnitPrice).toFixed(2));
    const mslDisplay: string | number =
      mslStatus.hasMsl && mslStatus.msl !== undefined
        ? Number(mslStatus.msl.toFixed(4))
        : 'Optional';
    const updatedByDisplay = `${mat.lastUpdatedBy} · ${formatTimestamp(mat.lastUpdatedAt)}`;

    if (location === 'MPKW') {
      const reserveQty = Number(getLocationQty(mat, 'MPKW', 'RESERVE').toFixed(4));
      const reservations = (mat.mpkwReservations || []).filter((r) => r.qty > 0);
      const reserveDisplay: string | number =
        reservations.length > 0
          ? `${formatNumber(reserveQty)} (${reservations
              .map(
                (r) =>
                  `${r.customer}: ${formatNumber(r.qty)}${r.soNumber ? ` · ${r.soNumber}` : ''}`
              )
              .join(', ')})`
          : reserveQty;
      const reworkQty = Number(getLocationQty(mat, 'MPKW', 'REWORK').toFixed(4));
      const reworkValue = Number((reworkQty * effectiveUnitPrice).toFixed(2));
      const returnQty = Number(getLocationQty(mat, 'MPKW', 'RETURN').toFixed(4));
      const returnValue = Number((returnQty * effectiveUnitPrice).toFixed(2));

      return [
        mat.sku,
        mat.name,
        mat.unit,
        unrestrictedQty,
        unrestrictedValue,
        reserveDisplay,
        reworkQty,
        reworkValue,
        blocQty,
        blocValue,
        returnQty,
        returnValue,
        mslDisplay,
        agingDisplay,
        updatedByDisplay,
      ];
    }

    const rmReserveQty = Number(getLocationQty(mat, location, 'RESERVE').toFixed(4));
    const rmReservations = (
      location === 'MPKS' ? mat.mpksReservations || [] : mat.mpkpReservations || []
    ).filter((r) => r.qty > 0);
    const rmReserveDisplay: string | number =
      rmReservations.length > 0
        ? `${formatNumber(rmReserveQty)} (${rmReservations
            .map((r) => `${r.prodOrderNumber} · ${r.fgSku}: ${formatNumber(r.qty)}`)
            .join(', ')})`
        : rmReserveQty;

    const qiQty = Number(getLocationQty(mat, location, 'QUAL_INS').toFixed(4));
    const qiValue = Number((qiQty * effectiveUnitPrice).toFixed(2));
    const qiQtyDisplay: string | number = location === 'MPKP' && !isFg ? '—' : qiQty;
    const qiValDisplay: string | number = location === 'MPKP' && !isFg ? '—' : qiValue;

    return [
      mat.sku,
      mat.name,
      mat.unit,
      unrestrictedQty,
      unrestrictedValue,
      rmReserveDisplay,
      qiQtyDisplay,
      qiValDisplay,
      blocQty,
      blocValue,
      mslDisplay,
      agingDisplay,
      updatedByDisplay,
    ];
  });

  downloadExcelWorkbook(`mpee-kitchenette-${location.toLowerCase()}-inventory-${today}.xlsx`, [
    {
      name: `${location} - ${locMeta.department}`,
      headers,
      rows,
      currencyCols,
    },
  ]);
}

export function exportAgingStockExcel(rows: LocationAgingRow[]): void {
  const today = new Date().toISOString().slice(0, 10);
  const headers = [
    'Code',
    'Type',
    'Description',
    'Location',
    'UOM',
    'Stock Qty',
    'Stock Value (INR)',
    'Last Moved',
    'Not Moved (Days)',
    'Aging Bucket',
  ];
  const excelRows: Array<Array<string | number>> = rows.map((r) => [
    r.sku,
    r.category,
    r.name,
    `${r.location} · ${r.locationDepartment}`,
    r.unit,
    Number(r.totalQty.toFixed(4)),
    Number(r.stockValue.toFixed(2)),
    formatTimestamp(r.lastMovedAt),
    r.daysIdle,
    `${r.bucketLabel} (${r.statusText})`,
  ]);

  downloadExcelWorkbook(`mpee-kitchenette-stock-aging-${today}.xlsx`, [
    {
      name: 'Stock Aging (MPKS-MPKP-MPKW)',
      headers,
      rows: excelRows,
      currencyCols: [6],
    },
  ]);
}

export function exportMaterialsListExcel(
  materials: RawMaterial[],
  salesOrders?: SalesOrder[],
  bomItems?: BomItem[],
  transactions?: Transaction[]
): void {
  const fgSalesPriceMap = buildLatestFgSalesPriceMap(salesOrders);
  const inwardPriceMap = buildLatestInwardPriceMap(transactions);
  const allBomItems = bomItems || [];
  const headers = [
    'RM / FG Code',
    'Material Type',
    'Description',
    'UOM',
    'Unit Price (INR)',
    'MSL Basis Stock',
    'Customer Return (MPKW)',
    'MSL (Min Stock)',
    'Quality Insp.',
    'Bloc Loc',
    'BOM Usage',
    'Last Updated By',
  ];
  const rows: Array<Array<string | number>> = materials.map((mat) => {
    const isFg = isFinishedGood(mat);
    const mslStatus = evaluateMaterialMsl(mat);
    const effectiveUnitPrice = Number(
      resolveMaterialUnitPrice(mat, fgSalesPriceMap, inwardPriceMap).toFixed(2)
    );
    const qiQty = Number((mat.qualityInspectionQty || 0).toFixed(4));
    const blocQty = Number((mat.blocLocQty || 0).toFixed(4));
    const matSkuUpper = mat.sku.toUpperCase();
    const linkedBoms = allBomItems.filter((b) =>
      isFg
        ? b.fgMaterialId === mat.id || b.fgCode.toUpperCase() === matSkuUpper
        : b.rmMaterialId === mat.id || b.rmCode.toUpperCase() === matSkuUpper
    );
    const bomUsageDisplay =
      linkedBoms.length === 0
        ? '—'
        : isFg
          ? `${linkedBoms.length} RM component${linkedBoms.length > 1 ? 's' : ''}`
          : linkedBoms
              .map((b) => `${b.fgCode}: ${Number(b.qtyPerUnit.toFixed(4))} ${b.uom}`)
              .join(', ');

    return [
      mat.sku,
      isFg
        ? 'FG'
        : mat.materialCategory === 'SFG'
          ? 'SFG'
          : mat.materialCategory === 'CONSUMABLES'
            ? 'CONSUMABLES'
            : 'RM',
      mat.name,
      mat.unit,
      effectiveUnitPrice,
      Number(mslStatus.basisStock.toFixed(4)),
      Number((mat.mpkwReturnQty || 0).toFixed(4)),
      mslStatus.hasMsl && mslStatus.msl !== undefined
        ? Number(mslStatus.msl.toFixed(4))
        : 'Optional',
      qiQty,
      blocQty,
      bomUsageDisplay,
      `${mat.lastUpdatedBy} · ${formatTimestamp(mat.lastUpdatedAt)}`,
    ];
  });
  downloadExcelWorkbook(
    `mpee-kitchenette-materials-list-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: 'Materials List', headers, rows, currencyCols: [3] }]
  );
}

export function exportBomExcel(bomItems: BomItem[]): void {
  const headers = [
    'FG_Code',
    'FG_Description',
    'RM_Code',
    'RM_Description',
    'Qty',
    'UOM',
  ];
  const rows = bomItems.map((b) => [
    b.fgCode,
    b.fgDescription,
    b.rmCode,
    b.rmDescription,
    Number(b.qtyPerUnit.toFixed(4)),
    b.uom,
  ]);
  downloadExcelWorkbook(
    `mpee-kitchenette-bill-of-materials-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: 'Bill of Materials', headers, rows }]
  );
}

export function exportSfgBomExcel(sfgBomItems: SfgBomItem[]): void {
  const headers = [
    'FG CODE',
    'DESCRIPTION',
    'POLISHED SFG CODE',
    'POLISHED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'PRESSED SFG CODE',
    'PRESSED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'RM CODE',
    'RM DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
  ];
  const rows = sfgBomItems.map((item) => [
    item.fgCode,
    item.fgDescription,
    item.polishedSfgCode,
    item.polishedSfgDescription,
    Number(item.polishedQtyPerPiece.toFixed(4)),
    item.polishedUnit,
    item.pressedSfgCode,
    item.pressedSfgDescription,
    Number(item.pressedQtyPerPiece.toFixed(4)),
    item.pressedUnit,
    item.rmCode || '',
    item.rmDescription || '',
    item.rmCode && typeof item.rmQtyPerPiece === 'number'
      ? Number(item.rmQtyPerPiece.toFixed(4))
      : '',
    item.rmCode ? item.rmUnit || 'Kg' : '',
  ]);
  downloadExcelWorkbook(
    `mpee-kitchenette-sfg-bill-of-materials-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: 'SFG Bill of Material', headers, rows }]
  );
}

export function exportCompleteBomWithSfgExcel(
  bomItems: BomItem[],
  sfgBomItems: SfgBomItem[],
  materials: RawMaterial[] = []
): void {
  const materialByCode = new Map<string, RawMaterial>();
  for (const mat of materials) {
    materialByCode.set(mat.sku.trim().toUpperCase(), mat);
  }

  const masterByFg = new Map<string, BomItem[]>();
  for (const item of bomItems) {
    const key = item.fgCode.trim().toUpperCase();
    if (!key) continue;
    const list = masterByFg.get(key) || [];
    list.push(item);
    masterByFg.set(key, list);
  }

  const sfgByFg = new Map<string, SfgBomItem[]>();
  for (const item of sfgBomItems) {
    const key = item.fgCode.trim().toUpperCase();
    if (!key) continue;
    const list = sfgByFg.get(key) || [];
    list.push(item);
    sfgByFg.set(key, list);
  }

  const allFgCodes = Array.from(new Set<string>([...masterByFg.keys(), ...sfgByFg.keys()])).sort(
    (a, b) => a.localeCompare(b)
  );

  const unifiedHeaders = [
    'FG Code',
    'FG Description',
    'BOM Flow',
    'Production Stage',
    'Parent Code',
    'Parent Description',
    'Component Type',
    'Component Code',
    'Component Description',
    'Consumption Per Parent',
    'Consumption Per FG Piece',
    'UOM',
    'Flow Note',
  ];

  const unifiedRows: Array<Array<string | number>> = [];

  for (const fgCode of allFgCodes) {
    const fgMasterRows = (masterByFg.get(fgCode) || []).slice().sort((a, b) =>
      a.rmCode.localeCompare(b.rmCode)
    );
    const fgSfgRows = sfgByFg.get(fgCode) || [];
    const fgDescription =
      fgMasterRows[0]?.fgDescription ||
      fgSfgRows[0]?.fgDescription ||
      materialByCode.get(fgCode)?.name ||
      fgCode;

    if (fgSfgRows.length > 0) {
      const polishedRecipes = getPolishedSfgRecipesForFg(fgSfgRows);
      const pressedRecipes = getPressedSfgRecipesForFg(fgSfgRows);
      const replacedRmCodes = getSfgReplacedRmCodesForFg(fgSfgRows);
      const polishedCodeSet = new Set(
        polishedRecipes.map((p) => p.polishedSfgCode.trim().toUpperCase())
      );

      // Final FG Assembly: Polished SFGs + remaining direct RMs
      for (const polished of polishedRecipes) {
        const qtyPerFg = Number(polished.qtyPerFg.toFixed(4));
        unifiedRows.push([
          fgCode,
          fgDescription,
          'SFG + FG',
          'Final FG Assembly',
          fgCode,
          fgDescription,
          'Polished SFG',
          polished.polishedSfgCode,
          polished.polishedSfgDescription,
          qtyPerFg,
          qtyPerFg,
          polished.unit,
          'Consumed at Final FG (replaces SFG-stage RMs)',
        ]);
      }

      for (const rm of fgMasterRows) {
        const rmUpper = rm.rmCode.trim().toUpperCase();
        if (replacedRmCodes.has(rmUpper) || polishedCodeSet.has(rmUpper)) continue;
        const qtyPerFg = Number(rm.qtyPerUnit.toFixed(4));
        unifiedRows.push([
          fgCode,
          fgDescription,
          'SFG + FG',
          'Final FG Assembly',
          fgCode,
          fgDescription,
          'Direct FG RM',
          rm.rmCode,
          rm.rmDescription,
          qtyPerFg,
          qtyPerFg,
          rm.uom,
          'Consumed at Final FG',
        ]);
      }

      // Stage 2: Polished SFG <- Pressed SFG + Direct Polishing RMs
      for (const polished of polishedRecipes) {
        for (const inp of polished.inputs) {
          const qtyPerParent = Number(inp.qtyPerPolished.toFixed(4));
          const qtyPerFg = Number((inp.qtyPerPolished * polished.qtyPerFg).toFixed(4));
          unifiedRows.push([
            fgCode,
            fgDescription,
            'SFG + FG',
            'Stage 2 · Polished SFG',
            polished.polishedSfgCode,
            polished.polishedSfgDescription,
            inp.inputKind === 'PRESSED_SFG' ? 'Pressed SFG' : 'SFG Stage RM',
            inp.code,
            inp.description,
            qtyPerParent,
            qtyPerFg,
            inp.unit,
            inp.inputKind === 'PRESSED_SFG'
              ? 'Consumed at Polishing'
              : 'Direct Polishing / Brazing RM',
          ]);
        }
      }

      // Stage 1: Pressed SFG <- Circle / Press RM
      for (const pressed of pressedRecipes) {
        for (const rmInp of pressed.rmInputs) {
          const qtyPerParent = Number(rmInp.qtyPerPressed.toFixed(4));
          const qtyPerFg = Number((rmInp.qtyPerPressed * pressed.qtyPerFg).toFixed(4));
          unifiedRows.push([
            fgCode,
            fgDescription,
            'SFG + FG',
            'Stage 1 · Pressed SFG',
            pressed.pressedSfgCode,
            pressed.pressedSfgDescription,
            'Circle / Press RM',
            rmInp.rmCode,
            rmInp.rmDescription,
            qtyPerParent,
            qtyPerFg,
            rmInp.unit,
            'Consumed at Pressing',
          ]);
        }
      }
    } else {
      for (const rm of fgMasterRows) {
        const qtyPerFg = Number(rm.qtyPerUnit.toFixed(4));
        unifiedRows.push([
          fgCode,
          fgDescription,
          'Standard FG',
          'Final FG Assembly',
          fgCode,
          fgDescription,
          'Direct FG RM',
          rm.rmCode,
          rm.rmDescription,
          qtyPerFg,
          qtyPerFg,
          rm.uom,
          'Standard Master BOM',
        ]);
      }
    }
  }

  const masterHeaders = [
    'FG_Code',
    'FG_Description',
    'RM_Code',
    'RM_Description',
    'Consumption_Per_Piece',
    'UOM',
    'Updated_By',
    'Updated_At',
  ];
  const masterRows = bomItems
    .slice()
    .sort((a, b) => a.fgCode.localeCompare(b.fgCode) || a.rmCode.localeCompare(b.rmCode))
    .map((b) => [
      b.fgCode,
      b.fgDescription,
      b.rmCode,
      b.rmDescription,
      Number(b.qtyPerUnit.toFixed(4)),
      b.uom,
      b.updatedBy || '',
      b.updatedAt ? formatTimestamp(b.updatedAt) : '',
    ]);

  const sfgHeaders = [
    'FG CODE',
    'DESCRIPTION',
    'POLISHED SFG CODE',
    'POLISHED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'PRESSED SFG CODE',
    'PRESSED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'RM CODE',
    'RM DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
  ];
  const sfgRows = sfgBomItems
    .slice()
    .sort(
      (a, b) =>
        a.fgCode.localeCompare(b.fgCode) ||
        a.polishedSfgCode.localeCompare(b.polishedSfgCode) ||
        a.pressedSfgCode.localeCompare(b.pressedSfgCode)
    )
    .map((item) => [
      item.fgCode,
      item.fgDescription,
      item.polishedSfgCode,
      item.polishedSfgDescription,
      Number(item.polishedQtyPerPiece.toFixed(4)),
      item.polishedUnit,
      item.pressedSfgCode,
      item.pressedSfgDescription,
      Number(item.pressedQtyPerPiece.toFixed(4)),
      item.pressedUnit,
      item.rmCode || '',
      item.rmDescription || '',
      item.rmCode && typeof item.rmQtyPerPiece === 'number'
        ? Number(item.rmQtyPerPiece.toFixed(4))
        : '',
      item.rmCode ? item.rmUnit || 'Kg' : '',
    ]);

  downloadExcelWorkbook(
    `mpee-kitchenette-complete-bom-with-sfg-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [
      { name: 'Complete BOM (FG + SFG)', headers: unifiedHeaders, rows: unifiedRows },
      { name: 'Master FG BOM', headers: masterHeaders, rows: masterRows },
      { name: 'SFG BOM (Multi-Stage)', headers: sfgHeaders, rows: sfgRows },
    ]
  );
}

export interface Mb51ExportFilterMeta {
  locations?: string[];
  movementCodes?: string[];
  materialCodes?: string[];
  dateMode?: 'range' | 'multiple';
  dateFrom?: string;
  dateTo?: string;
  specificDates?: string[];
  searchQuery?: string;
}

export function exportTransactionsExcel(
  transactions: Transaction[],
  filterMeta?: Mb51ExportFilterMeta
): void {
  const today = new Date().toISOString().slice(0, 10);
  const hasFilters = Boolean(
    filterMeta &&
      ((filterMeta.locations && filterMeta.locations.length > 0) ||
        (filterMeta.movementCodes && filterMeta.movementCodes.length > 0) ||
        (filterMeta.materialCodes && filterMeta.materialCodes.length > 0) ||
        filterMeta.dateFrom ||
        filterMeta.dateTo ||
        (filterMeta.specificDates && filterMeta.specificDates.length > 0) ||
        (filterMeta.searchQuery && filterMeta.searchQuery.trim()))
  );

  const sheets: ExcelSheetInput[] = [buildTransactionsSheet(transactions)];

  if (hasFilters && filterMeta) {
    const summaryRows: Array<Array<string | number>> = [
      ['Exported At', formatTimestamp(new Date().toISOString())],
      ['Matching Rows Exported', transactions.length],
      [
        'Locations Selected',
        filterMeta.locations && filterMeta.locations.length > 0
          ? filterMeta.locations.join(', ')
          : 'ALL (MPKS, MPKP, MPKW)',
      ],
      [
        'SAP Movement Types',
        filterMeta.movementCodes && filterMeta.movementCodes.length > 0
          ? filterMeta.movementCodes.join(', ')
          : 'ALL Movement Types',
      ],
      [
        'Material Codes',
        filterMeta.materialCodes && filterMeta.materialCodes.length > 0
          ? filterMeta.materialCodes.join(', ')
          : 'ALL Material Codes',
      ],
      [
        'Date Selection',
        filterMeta.dateMode === 'multiple'
          ? filterMeta.specificDates && filterMeta.specificDates.length > 0
            ? `Custom Dates (${filterMeta.specificDates.join(', ')})`
            : 'ALL Dates'
          : filterMeta.dateFrom || filterMeta.dateTo
            ? `${filterMeta.dateFrom || 'Start'} to ${filterMeta.dateTo || 'Latest'}`
            : 'ALL Dates',
      ],
      ['Search Query', filterMeta.searchQuery?.trim() || '—'],
    ];
    sheets.push({
      name: 'MB51 Filter Summary',
      headers: ['Filter Criterion', 'Applied Value'],
      rows: summaryRows,
    });
  }

  downloadExcelWorkbook(
    hasFilters
      ? `mpee-kitchenette-mb51-filtered-${today}.xlsx`
      : `mpee-kitchenette-mb51-audit-ledger-${today}.xlsx`,
    sheets
  );
}

export function exportFullStoreWorkbookExcel(
  materials: RawMaterial[],
  transactions: Transaction[]
): void {
  downloadExcelWorkbook(
    `mpee-kitchenette-store-workbook-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [buildMaterialsSheet(materials, true), buildTransactionsSheet(transactions)]
  );
}

export type CooisExportCategory = 'chain' | 'planned' | 'production' | 'fg_done' | 'sales' | 'all';

export interface CooisExportOptions {
  category?: CooisExportCategory;
  filteredSoIds?: Set<string>;
  filteredPlanIds?: Set<string>;
  filteredProdIds?: Set<string>;
  filteredConfIds?: Set<string>;
}

export function exportCooisExcel(
  salesOrders: SalesOrder[],
  plannedOrders: PlannedOrder[],
  productionOrders: ProductionOrder[],
  fgConfirmations: FgConfirmation[],
  options?: CooisExportOptions
): void {
  const category: CooisExportCategory = options?.category || 'all';
  const today = new Date().toISOString().slice(0, 10);

  const visibleSos = options?.filteredSoIds
    ? salesOrders.filter((s) => options.filteredSoIds!.has(s.id))
    : salesOrders;
  const visiblePlans = options?.filteredPlanIds
    ? plannedOrders.filter((p) => options.filteredPlanIds!.has(p.id))
    : plannedOrders;
  const visibleProds = options?.filteredProdIds
    ? productionOrders.filter((p) => options.filteredProdIds!.has(p.id))
    : productionOrders;
  const visibleConfs = options?.filteredConfIds
    ? fgConfirmations.filter((c) => options.filteredConfIds!.has(c.id))
    : fgConfirmations;

  const fullChainSheet: ExcelSheetInput = {
    name: 'Full Chain',
    headers: [
      'Sales Order',
      'Item',
      'Customer',
      'FG SKU',
      'Description',
      'Plan Order(s)',
      'Prod Order(s)',
      'Delivery Date',
      'SO Qty',
      'Issued Qty',
      'Plan Pending',
      'FG Done',
      'Scrap',
      'FG Pending',
      'Short-Closed Qty',
      'Status',
    ],
    rows: visibleSos.map((so) => {
      const m = computeSalesOrderMetrics(so, plannedOrders, productionOrders, fgConfirmations);
      return [
        so.soNumber,
        so.itemNo,
        so.customer,
        so.sku,
        so.materialName,
        m.linkedPlanOrders.map((p) => p.planOrderNumber).join(', ') || '-',
        m.linkedProdOrders.map((p) => p.prodOrderNumber).join(', ') || '-',
        so.deliveryDate,
        so.orderedQty,
        m.releasedQty,
        m.pendingPlanReleaseQty,
        m.fgCompletedQty,
        m.fgScrapQty,
        m.pendingFgQty,
        m.shortClosedQty,
        m.status,
      ];
    }),
  };

  const planSheet: ExcelSheetInput = {
    name: 'MD04 Plan',
    headers: [
      'Plan Order #',
      'Linked SO #',
      'Customer',
      'FG SKU',
      'Description',
      'SO Delivery Date',
      'Planned Date',
      'Planned Qty',
      'Issued to Prod',
      'Pending Release',
      'FG Done',
      'Scrap',
      'FG Pending',
      'Short-Closed Qty',
      'Status',
      'Short-Close Reason',
    ],
    rows: visiblePlans.map((po) => {
      const m = computePlannedOrderMetrics(po, productionOrders, fgConfirmations);
      return [
        po.planOrderNumber,
        po.soNumber || 'MTS (Manual)',
        po.customer || 'Internal Stock',
        po.sku,
        po.materialName,
        po.soDeliveryDate || '-',
        po.plannedDate,
        po.plannedQty,
        m.releasedQty,
        m.pendingReleaseQty,
        m.fgCompletedQty,
        m.fgScrapQty,
        m.fgPendingQty,
        m.shortClosedQty,
        m.status,
        po.shortCloseNote || '',
      ];
    }),
  };

  const prodSheet: ExcelSheetInput = {
    name: 'Prod Orders',
    headers: [
      'Prod Order #',
      'Plan Order #',
      'Sales Order #',
      'Customer',
      'FG SKU',
      'Description',
      'Release Date',
      'Due Date',
      'Line',
      'Issued Qty',
      'FG Done',
      'Scrap Qty',
      'Pending Qty',
      'Short-Closed Qty',
      'Status',
      'Short-Closed By',
      'Short-Close Reason',
    ],
    rows: visibleProds.map((prod) => {
      const m = computeProductionOrderMetrics(prod, fgConfirmations);
      return [
        prod.prodOrderNumber,
        prod.planOrderNumber,
        prod.soNumber || 'MTS',
        prod.customer || 'Internal Stock',
        prod.sku,
        prod.materialName,
        prod.releaseDate,
        prod.dueDate,
        prod.productionLine || '-',
        prod.orderQty,
        m.completedQty,
        m.scrapQty,
        m.pendingQty,
        m.shortClosedQty,
        m.status,
        prod.shortClosedBy || '',
        prod.shortCloseNote || '',
      ];
    }),
  };

  const fgDoneSheet: ExcelSheetInput = {
    name: 'FG Done Log (CO11N)',
    headers: [
      'Confirmation #',
      'Entry Date',
      'Shift',
      'Prod Order #',
      'Plan Order #',
      'Sales Order #',
      'Customer',
      'FG SKU',
      'Description',
      'Batch / Lot #',
      'FG Done',
      'Scrap',
      'Unit',
      'Operator',
      'Line',
      'Remarks',
    ],
    rows: visibleConfs.map((c) => [
      c.confirmationNumber,
      c.entryDate,
      c.shift || '-',
      c.prodOrderNumber,
      c.planOrderNumber,
      c.soNumber || 'MTS',
      c.customer || 'Internal Stock',
      c.sku,
      c.materialName,
      c.batchOrLot || '-',
      c.yieldQty,
      c.scrapQty || 0,
      c.unit,
      c.operatorName,
      c.productionLine || '-',
      c.remarks || '-',
    ]),
  };

  const soSheet: ExcelSheetInput = {
    name: 'SO Fulfillment (VA05)',
    headers: [
      'SO Number',
      'Item',
      'Customer',
      'Customer PO Ref',
      'FG SKU',
      'Description',
      'Order Date',
      'Delivery Date',
      'Ordered Qty',
      'Planned Qty',
      'Released Qty',
      'FG Completed',
      'SO Pending',
      'Status',
    ],
    rows: visibleSos.map((so) => {
      const m = computeSalesOrderMetrics(so, plannedOrders, productionOrders, fgConfirmations);
      return [
        so.soNumber,
        so.itemNo,
        so.customer,
        so.customerPoRef,
        so.sku,
        so.materialName,
        so.orderDate,
        so.deliveryDate,
        so.orderedQty,
        m.plannedQty,
        m.releasedQty,
        m.fgCompletedQty,
        m.pendingFgQty,
        m.status,
      ];
    }),
  };

  switch (category) {
    case 'chain':
      downloadExcelWorkbook(`mpee-kitchenette-coois-full-chain-${today}.xlsx`, [fullChainSheet]);
      return;
    case 'planned':
      downloadExcelWorkbook(`mpee-kitchenette-coois-md04-plan-${today}.xlsx`, [planSheet]);
      return;
    case 'production':
      downloadExcelWorkbook(`mpee-kitchenette-coois-prod-orders-${today}.xlsx`, [prodSheet]);
      return;
    case 'fg_done':
      downloadExcelWorkbook(`mpee-kitchenette-coois-fg-done-co11n-${today}.xlsx`, [fgDoneSheet]);
      return;
    case 'sales':
      downloadExcelWorkbook(`mpee-kitchenette-coois-so-fulfillment-${today}.xlsx`, [soSheet]);
      return;
    default:
      downloadExcelWorkbook(`mpee-kitchenette-coois-all-categories-${today}.xlsx`, [
        fullChainSheet,
        planSheet,
        prodSheet,
        fgDoneSheet,
        soSheet,
      ]);
  }
}
