import type { PersistedStoreState, RawMaterial, Transaction } from '../types/inventory';

const stockFields = new Set([
  'blocLocQty',
  'currentStock',
  'mpkpBlocLocQty',
  'mpkpQualInsQty',
  'mpkpUnrestrictedQty',
  'mpkwBlocLocQty',
  'mpkwReworkQty',
  'mpkwReturnQty',
  'mpkwReserveQty',
  'mpkwUnrestrictedQty',
  'qualityInspectionQty',
]);

type StateRecord = Record<string, unknown>;

function isRecord(value: unknown): value is StateRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function equal(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => equal(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && equal(left[key], right[key]))
  );
}

function conflict(path: string): never {
  throw new Error(`Concurrent updates changed the same ERP data (${path}).`);
}

function mergeKeyedArray(
  base: unknown[],
  local: unknown[],
  remote: unknown[],
  path: string
): unknown[] {
  const toMap = (items: unknown[]) => {
    const map = new Map<string, unknown>();
    for (const item of items) {
      if (!isRecord(item) || typeof item.id !== 'string') return null;
      map.set(item.id, item);
    }
    return map;
  };
  const baseById = toMap(base);
  const localById = toMap(local);
  const remoteById = toMap(remote);
  if (!baseById || !localById || !remoteById) conflict(path);

  const merged = new Map(remoteById);
  for (const [id, baseItem] of baseById) {
    const localItem = localById.get(id);
    const remoteItem = remoteById.get(id);
    const itemPath = `${path}.${id}`;
    if (localItem === undefined) {
      if (remoteItem !== undefined && !equal(baseItem, remoteItem)) conflict(itemPath);
      merged.delete(id);
      continue;
    }
    if (remoteItem === undefined) {
      if (!equal(baseItem, localItem)) conflict(itemPath);
      continue;
    }
    merged.set(id, mergeValue(baseItem, localItem, remoteItem, itemPath));
  }

  for (const [id, localItem] of localById) {
    if (baseById.has(id)) continue;
    const remoteItem = remoteById.get(id);
    if (remoteItem !== undefined) {
      if (!equal(localItem, remoteItem)) conflict(`${path}.${id}`);
      continue;
    }
    if (path === 'state.transactions') continue;
    merged.set(id, localItem);
  }
  if (path === 'state.transactions') {
    const newLocalItems = Array.from(localById)
      .filter(([id]) => !baseById.has(id) && !remoteById.has(id))
      .map(([, item]) => item);
    return [...newLocalItems, ...merged.values()].sort((left, right) => {
      if (!isRecord(left) || !isRecord(right)) return 0;
      return String(right.timestamp || '').localeCompare(String(left.timestamp || ''));
    });
  }
  return Array.from(merged.values());
}

function mergeValue(base: unknown, local: unknown, remote: unknown, path: string): unknown {
  if (equal(base, local)) return remote;
  if (equal(base, remote)) return local;
  if (equal(local, remote)) return local;

  const lastKey = path.split('.').pop() || '';
  if (
    stockFields.has(lastKey) &&
    typeof base === 'number' &&
    typeof local === 'number' &&
    typeof remote === 'number'
  ) {
    const result = Number((remote + local - base).toFixed(4));
    if (result < 0) conflict(path);
    return result;
  }

  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
    return mergeKeyedArray(base, local, remote, path);
  }

  if (isRecord(base) && isRecord(local) && isRecord(remote)) {
    const merged: StateRecord = { ...remote };
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
      const value = mergeValue(base[key], local[key], remote[key], `${path}.${key}`);
      if (value === undefined) delete merged[key];
      else merged[key] = value;
    }
    return merged;
  }
  conflict(path);
}

function transactionStockField(transaction: Transaction): keyof RawMaterial | null {
  const location = transaction.movementCode === '651' ? transaction.toLocation : transaction.fromLocation;
  switch (location) {
    case 'MPKW / UNRESTRICTED':
      return 'mpkwUnrestrictedQty';
    case 'MPKW / RESERVE':
      return 'mpkwReserveQty';
    case 'MPKW / RETURN':
      return 'mpkwReturnQty';
    case 'MPKW / REWORK':
      return 'mpkwReworkQty';
    case 'MPKW / BLOC LOC':
      return 'mpkwBlocLocQty';
    case 'MPKP / UNRESTRICTED':
      return 'mpkpUnrestrictedQty';
    case 'MPKP / RESERVE':
      return 'mpkpReserveQty';
    case 'MPKP / QUAL INS':
      return 'mpkpQualInsQty';
    case 'MPKP / BLOC LOC':
      return 'mpkpBlocLocQty';
    case 'MPKS / UNRESTRICTED':
      return 'currentStock';
    case 'MPKS / QUAL INS':
      return 'qualityInspectionQty';
    case 'MPKS / BLOC LOC':
      return 'blocLocQty';
    default:
      return null;
  }
}

function adjustConcurrentMovementBalances(
  base: PersistedStoreState,
  local: PersistedStoreState,
  remote: PersistedStoreState,
  merged: PersistedStoreState
): void {
  const baseTransactionIds = new Set(base.transactions.map((transaction) => transaction.id));
  const remoteMaterials = new Map(remote.materials.map((material) => [material.id, material]));
  const baseMaterials = new Map(base.materials.map((material) => [material.id, material]));
  const mergedMaterials = new Map(merged.materials.map((material) => [material.id, material]));
  const cursorByMaterialAndField = new Map<string, number>();
  const adjustedTransactions = new Map<string, Transaction>();
  const newTransactions = local.transactions
    .filter((transaction) => !baseTransactionIds.has(transaction.id))
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));

  newTransactions.forEach((transaction) => {
    const field = transactionStockField(transaction);
    if (!field) return;
    const baseMaterial = baseMaterials.get(transaction.materialId);
    const remoteMaterial = remoteMaterials.get(transaction.materialId);
    const mergedMaterial = mergedMaterials.get(transaction.materialId);
    if (!baseMaterial || !remoteMaterial || !mergedMaterial) return;
    const baseQty = Number(baseMaterial[field] || 0);
    const remoteQty = Number(remoteMaterial[field] || 0);
    if (baseQty === remoteQty) return;

    const key = `${transaction.materialId}:${field}`;
    const currentQty = cursorByMaterialAndField.has(key)
      ? cursorByMaterialAndField.get(key)!
      : remoteQty;
    const localDelta = Number(transaction.resultingStock) - Number(transaction.previousStock);
    const resultingStock = Number((currentQty + localDelta).toFixed(4));
    cursorByMaterialAndField.set(key, resultingStock);
    adjustedTransactions.set(transaction.id, {
      ...transaction,
      previousStock: currentQty,
      resultingStock,
    });
  });
  merged.transactions = merged.transactions.map(
    (transaction) => adjustedTransactions.get(transaction.id) || transaction
  );
}

export function mergeConcurrentStoreStates(
  base: PersistedStoreState,
  local: PersistedStoreState,
  remote: PersistedStoreState
): { ok: true; state: PersistedStoreState } | { ok: false; error: string } {
  try {
    const state = mergeValue(base, local, remote, 'state') as PersistedStoreState;
    state.activeRole = local.activeRole;
    state.activeUserId = local.activeUserId;
    adjustConcurrentMovementBalances(base, local, remote, state);
    return { ok: true, state };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Concurrent updates could not be safely combined.',
    };
  }
}
