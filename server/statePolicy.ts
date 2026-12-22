type ErpRole =
  | 'admin'
  | 'director'
  | 'planning'
  | 'store'
  | 'quality'
  | 'production'
  | 'warehouse'
  | 'viewer';

type StateRecord = Record<string, unknown>;

const sectionRoles: Record<string, ErpRole[]> = {
  bomItems: ['planning', 'director'],
  customerProfiles: ['planning', 'director'],
  fgConfirmations: ['production'],
  plannedOrders: ['planning', 'director', 'production'],
  productionOrders: ['planning', 'director', 'production'],
  purchaseOrders: ['planning', 'director', 'store'],
  salesOrders: ['planning', 'director', 'production', 'warehouse'],
  sfgBomItems: ['planning', 'director'],
  sfgConfirmations: ['production'],
  supplierProfiles: ['planning', 'director'],
};

const materialFieldRoles: Record<string, ErpRole[]> = {
  binLocation: ['admin'],
  blocLocQty: ['store', 'quality'],
  currentStock: ['store', 'quality', 'production'],
  gstRate: ['admin'],
  grade: ['admin'],
  hsnCode: ['planning', 'director', 'store'],
  lastPoDate: ['planning', 'director', 'store'],
  lastPoNumber: ['planning', 'director', 'store'],
  lastPoPrice: ['planning', 'director', 'store'],
  lastPoSupplier: ['planning', 'director', 'store'],
  lastUpdatedAt: ['admin', 'planning', 'director', 'store', 'quality', 'production', 'warehouse'],
  lastUpdatedBy: ['admin', 'planning', 'director', 'store', 'quality', 'production', 'warehouse'],
  materialCategory: ['admin'],
  minReorderLevel: ['planning', 'director', 'store', 'warehouse'],
  mpkpBlocLocQty: ['quality', 'production'],
  mpkpQualInsQty: ['quality', 'production'],
  mpkpReserveQty: ['planning', 'director', 'production'],
  mpkpReservations: ['planning', 'director', 'production'],
  mpkpUnrestrictedQty: ['store', 'quality', 'production', 'warehouse'],
  mpksReserveQty: ['planning', 'director', 'production'],
  mpksReservations: ['planning', 'director', 'production'],
  mpkwBlocLocQty: ['quality', 'warehouse'],
  mpkwReworkQty: ['warehouse'],
  mpkwReservations: ['warehouse'],
  mpkwReserveQty: ['warehouse'],
  mpkwReturnQty: ['quality', 'warehouse'],
  mpkwUnrestrictedQty: ['quality', 'production', 'warehouse'],
  name: ['admin'],
  qualityInspectionQty: ['store', 'quality'],
  sku: ['admin'],
  unit: ['admin'],
  unitPrice: ['planning', 'director', 'store'],
};

const stockFields = new Set([
  'blocLocQty',
  'currentStock',
  'mpkpBlocLocQty',
  'mpkpQualInsQty',
  'mpkpUnrestrictedQty',
  'mpkwBlocLocQty',
  'mpkwReworkQty',
  'mpkwReturnQty',
  'mpkwUnrestrictedQty',
  'qualityInspectionQty',
]);

const movementCodeRoles: Record<string, ErpRole[]> = {
  '101': ['store'],
  '122': ['store'],
  '131': ['production'],
  '261': ['store'],
  '262': ['store', 'production'],
  '263': ['production', 'warehouse'],
  '311': ['production', 'warehouse'],
  '321': ['store', 'quality'],
  '343': ['store', 'quality', 'production', 'warehouse'],
  '344': ['store', 'quality', 'production', 'warehouse'],
  '350': ['store', 'quality'],
  '551': ['quality', 'production', 'warehouse'],
  '601': ['warehouse'],
  '651': ['warehouse'],
};

export interface StateActor {
  userId: string;
  name: string;
  roles: readonly string[];
}

export interface StatePolicyResult {
  allowed: boolean;
  error?: string;
}

export function validExpectedRevision(expected: unknown): expected is string {
  return typeof expected === 'string' && /^[1-9]\d*$/.test(expected);
}

export function revisionMatches(expected: string, actual: string | number | bigint): boolean {
  return expected === String(actual);
}

export function persistedStateMatches(current: unknown, incoming: unknown): boolean {
  return stableJson(current) === stableJson(incoming);
}

export function normalizeIp(address: string): string {
  return address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address;
}

export function isAllowedSetupIp(address: string, allowedIps: readonly string[]): boolean {
  const normalizedAddress = normalizeIp(address);
  return allowedIps.some((ip) => normalizeIp(ip) === normalizedAddress);
}

export function authorizeStateUpdate(
  currentValue: unknown,
  incomingValue: unknown,
  actor: StateActor
): StatePolicyResult {
  if (!isRecord(currentValue) || !isRecord(incomingValue)) {
    return { allowed: false, error: 'Valid ERP state is required.' };
  }
  const roles = new Set(actor.roles);
  if (roles.has('admin')) return { allowed: true };

  const changedSections = new Set<string>();
  const sectionNames = new Set([...Object.keys(currentValue), ...Object.keys(incomingValue)]);
  sectionNames.delete('activeRole');
  sectionNames.delete('activeUserId');

  for (const section of sectionNames) {
    if (stableJson(currentValue[section]) !== stableJson(incomingValue[section])) {
      changedSections.add(section);
    }
  }

  if (changedSections.has('users')) {
    return { allowed: false, error: 'Only an administrator can manage user accounts.' };
  }

  for (const section of changedSections) {
    if (section === 'materials') continue;
    if (section === 'transactions') continue;
    if (section === 'notifications') continue;
    if (
      ['poRetentionMonths', 'poAutoDeleteEnabled', 'txnRetentionMonths', 'txnAutoDeleteEnabled',
        'lastPoCleanupAt', 'lastPoCleanupCount', 'lastTxnCleanupAt', 'lastTxnCleanupCount',
        'skipDemoSeed'].includes(section)
    ) {
      return { allowed: false, error: 'Only an administrator can change ERP system settings.' };
    }
    const allowedRoles = sectionRoles[section];
    if (!allowedRoles || !allowedRoles.some((role) => roles.has(role))) {
      return { allowed: false, error: `Your account cannot change ${section}.` };
    }
  }

  const newTransactions = getNewTransactions(
    currentValue.transactions,
    incomingValue.transactions
  );
  const materialResult = authorizeMaterialChanges(
    currentValue.materials,
    incomingValue.materials,
    roles,
    changedSections,
    newTransactions
  );
  if (!materialResult.allowed) return materialResult;

  if (changedSections.has('transactions')) {
    const transactionResult = authorizeTransactions(
      currentValue.transactions,
      incomingValue.transactions,
      currentValue.materials,
      incomingValue.materials,
      actor,
      roles
    );
    if (!transactionResult.allowed) return transactionResult;
  }

  if (changedSections.has('notifications')) {
    const notificationResult = authorizeNotifications(
      currentValue.notifications,
      incomingValue.notifications,
      actor,
      roles
    );
    if (!notificationResult.allowed) return notificationResult;
  }

  return { allowed: true };
}

function authorizeMaterialChanges(
  currentValue: unknown,
  incomingValue: unknown,
  roles: Set<string>,
  changedSections: Set<string>,
  newTransactions: StateRecord[]
): StatePolicyResult {
  if (!changedSections.has('materials')) return { allowed: true };
  if (!Array.isArray(currentValue) || !Array.isArray(incomingValue)) {
    return { allowed: false, error: 'Material data must remain a list.' };
  }

  const currentById = new Map(
    currentValue.filter(isRecord).map((material) => [String(material.id || ''), material])
  );
  const incomingById = new Map(
    incomingValue.filter(isRecord).map((material) => [String(material.id || ''), material])
  );
  if (currentById.size !== currentValue.length || incomingById.size !== incomingValue.length) {
    return { allowed: false, error: 'Material IDs must be present and unique.' };
  }

  for (const [id, current] of currentById) {
    if (!incomingById.has(id)) {
      return { allowed: false, error: 'Only an administrator can remove master materials.' };
    }
    const incoming = incomingById.get(id)!;
    for (const field of new Set([...Object.keys(current), ...Object.keys(incoming)])) {
      if (stableJson(current[field]) === stableJson(incoming[field])) continue;
      const allowedRoles = materialFieldRoles[field];
      if (!allowedRoles || !allowedRoles.some((role) => roles.has(role))) {
        return { allowed: false, error: `Your account cannot change material field "${field}".` };
      }
      if (
        stockFields.has(field) &&
        !newTransactions.some((transaction) => String(transaction.materialId || '') === id)
      ) {
        return {
          allowed: false,
          error: 'Inventory balances must be updated with a matching movement transaction.',
        };
      }
    }
  }

  const bomChanged =
    changedSections.has('bomItems') || changedSections.has('sfgBomItems');
  for (const [id, material] of incomingById) {
    if (currentById.has(id)) continue;
    if (
      !bomChanged ||
      !['planning', 'director'].some((role) => roles.has(role)) ||
      [...stockFields].some((field) => Number(material[field] || 0) !== 0)
    ) {
      return { allowed: false, error: 'Only an administrator can add master materials.' };
    }
  }

  return { allowed: true };
}

function authorizeTransactions(
  currentValue: unknown,
  incomingValue: unknown,
  currentMaterials: unknown,
  incomingMaterials: unknown,
  actor: StateActor,
  roles: Set<string>
): StatePolicyResult {
  if (!Array.isArray(currentValue) || !Array.isArray(incomingValue)) {
    return { allowed: false, error: 'Transaction data must remain a list.' };
  }
  const currentById = new Map(
    currentValue.filter(isRecord).map((transaction) => [String(transaction.id || ''), transaction])
  );
  const incomingById = new Map(
    incomingValue.filter(isRecord).map((transaction) => [String(transaction.id || ''), transaction])
  );
  if (currentById.size !== currentValue.length || incomingById.size !== incomingValue.length) {
    return { allowed: false, error: 'Transaction IDs must be present and unique.' };
  }
  const changedMaterials = getChangedStockMaterialIds(currentMaterials, incomingMaterials);
  for (const [id, current] of currentById) {
    const incoming = incomingById.get(id);
    if (!incoming || stableJson(current) !== stableJson(incoming)) {
      return { allowed: false, error: 'Only an administrator can edit or remove ledger history.' };
    }
  }

  for (const [id, transaction] of incomingById) {
    if (currentById.has(id)) continue;
    const transactionRoles = movementCodeRoles[String(transaction.movementCode || '')];
    if (
      !id ||
      transaction.operatorName !== actor.name ||
      !roles.has(String(transaction.operatorRole || '')) ||
      !transactionRoles?.some((role) => roles.has(role)) ||
      !changedMaterials.has(String(transaction.materialId || ''))
    ) {
      return { allowed: false, error: 'The transaction is not authorized for this account.' };
    }
  }
  return { allowed: true };
}

function getChangedStockMaterialIds(currentValue: unknown, incomingValue: unknown): Set<string> {
  if (!Array.isArray(currentValue) || !Array.isArray(incomingValue)) return new Set();
  const currentById = new Map(
    currentValue.filter(isRecord).map((material) => [String(material.id || ''), material])
  );
  const incomingById = new Map(
    incomingValue.filter(isRecord).map((material) => [String(material.id || ''), material])
  );
  const changedIds = new Set<string>();
  for (const [id, current] of currentById) {
    const incoming = incomingById.get(id);
    if (
      incoming &&
      [...stockFields].some(
        (field) => stableJson(current[field]) !== stableJson(incoming[field])
      )
    ) {
      changedIds.add(id);
    }
  }
  return changedIds;
}

function getNewTransactions(currentValue: unknown, incomingValue: unknown): StateRecord[] {
  if (!Array.isArray(currentValue) || !Array.isArray(incomingValue)) return [];
  const currentIds = new Set(
    currentValue.filter(isRecord).map((transaction) => String(transaction.id || ''))
  );
  return incomingValue.filter(
    (transaction): transaction is StateRecord =>
      isRecord(transaction) && !currentIds.has(String(transaction.id || ''))
  );
}

function authorizeNotifications(
  currentValue: unknown,
  incomingValue: unknown,
  actor: StateActor,
  roles: Set<string>
): StatePolicyResult {
  if (!Array.isArray(currentValue) || !Array.isArray(incomingValue)) {
    return { allowed: false, error: 'Notification data must remain a list.' };
  }
  const currentById = new Map(
    currentValue.filter(isRecord).map((notification) => [String(notification.id || ''), notification])
  );
  const incomingById = new Map(
    incomingValue.filter(isRecord).map((notification) => [String(notification.id || ''), notification])
  );
  if (currentById.size !== currentValue.length || incomingById.size !== incomingValue.length) {
    return { allowed: false, error: 'Notification IDs must be present and unique.' };
  }
  const mutableFields = new Set([
    'dismissedByUserIds',
    'mslResolved',
    'read',
    'readByUserIds',
  ]);

  for (const [id, current] of currentById) {
    const incoming = incomingById.get(id);
    if (!incoming) {
      const replacementExists = [...incomingById.values()].some(
        (notification) =>
          current.type === 'STOCK_BELOW_MSL' &&
          notification.type === current.type &&
          notification.materialId === current.materialId
      );
      if (!replacementExists) {
        return { allowed: false, error: 'Only an administrator can remove notifications.' };
      }
      continue;
    }
    const currentCore = omitFields(current, mutableFields);
    const incomingCore = omitFields(incoming, mutableFields);
    if (stableJson(currentCore) !== stableJson(incomingCore)) {
      return { allowed: false, error: 'Notification details cannot be changed by this account.' };
    }
    for (const field of ['readByUserIds', 'dismissedByUserIds']) {
      const previousIds = stringArray(current[field]);
      const nextIds = stringArray(incoming[field]);
      if (
        previousIds.some((userId) => !nextIds.includes(userId)) ||
        nextIds.some((userId) => !previousIds.includes(userId) && userId !== actor.userId)
      ) {
        return { allowed: false, error: 'You can only update your own notification status.' };
      }
    }
    const resolvedMsl =
      current.type === 'STOCK_BELOW_MSL' &&
      !Boolean(current.mslResolved) &&
      Boolean(incoming.mslResolved) &&
      Boolean(incoming.read);
    if (
      Boolean(current.mslResolved) !== Boolean(incoming.mslResolved) &&
      !(!Boolean(current.mslResolved) && Boolean(incoming.mslResolved))
    ) {
      return { allowed: false, error: 'Resolved stock alerts cannot be reopened.' };
    }
    if (
      Boolean(current.read) !== Boolean(incoming.read) &&
      !(
        Boolean(incoming.read) &&
        !Boolean(current.read) &&
        (roles.has('admin') || roles.has('director') || resolvedMsl)
      )
    ) {
      return { allowed: false, error: 'Only an administrator or director can approve notifications.' };
    }
  }

  for (const [id, notification] of incomingById) {
    if (currentById.has(id)) continue;
    if (
      !id ||
      String(notification.userId || '') !== actor.userId ||
      String(notification.userName || '') !== actor.name
    ) {
      return { allowed: false, error: 'New notifications must be attributed to your account.' };
    }
  }
  return { allowed: true };
}

function omitFields(record: StateRecord, omittedFields: Set<string>): StateRecord {
  return Object.fromEntries(
    Object.entries(record).filter(([field]) => !omittedFields.has(field))
  );
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function isRecord(value: unknown): value is StateRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
