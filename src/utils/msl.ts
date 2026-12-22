import { AdminNotification, RawMaterial, Role } from '../types/inventory';
import { isFinishedGood } from './locations';

export interface MaterialMslStatus {
  isFg: boolean;
  hasMsl: boolean;
  msl: number | undefined;
  basisLocation: 'MPKS' | 'MPKW';
  basisLabel: string;
  basisStock: number;
  isBelowMsl: boolean;
  shortageQty: number;
}

/**
 * Evaluates optional Minimum Stock Level (MSL):
 * - Raw Materials (RM): measured against Store Unrestricted stock (MPKS)
 * - Finished Goods (FG): measured against Warehouse Unrestricted stock (MPKW)
 */
export function evaluateMaterialMsl(mat: RawMaterial): MaterialMslStatus {
  const isFg = isFinishedGood(mat);
  const rawMsl = mat.minReorderLevel;
  const hasMsl = typeof rawMsl === 'number' && Number.isFinite(rawMsl) && rawMsl > 0;
  const msl = hasMsl ? Number(rawMsl.toFixed(2)) : undefined;

  const basisLocation: 'MPKS' | 'MPKW' = isFg ? 'MPKW' : 'MPKS';
  const basisLabel = isFg ? 'MPKW · Warehouse' : 'MPKS · Store';
  const basisStock = Number((isFg ? mat.mpkwUnrestrictedQty || 0 : mat.currentStock || 0).toFixed(2));

  const isBelowMsl = hasMsl && msl !== undefined && basisStock < msl;
  const shortageQty =
    isBelowMsl && msl !== undefined ? Math.max(0, Number((msl - basisStock).toFixed(2))) : 0;

  return {
    isFg,
    hasMsl,
    msl,
    basisLocation,
    basisLabel,
    basisStock,
    isBelowMsl,
    shortageQty,
  };
}

/**
 * Determines whether a user with the given roles should see a notification.
 * - Admin & Director see all ERP notifications (including STOCK_BELOW_MSL).
 * - Planner sees STOCK_BELOW_MSL (and any notification explicitly targeting 'planning').
 */
export function canRoleSeeNotification(ntf: AdminNotification, roles: Role[]): boolean {
  if (ntf.type === 'PO_DELETE_APPROVAL') return roles.includes('admin');
  if (roles.includes('admin') || roles.includes('director')) return true;
  if (roles.includes('planning')) {
    return ntf.type === 'STOCK_BELOW_MSL' || Boolean(ntf.targetRoles?.includes('planning'));
  }
  return false;
}

/**
 * Checks whether a notification has been cleared/dismissed by the specified operator.
 * Dismissing a notification only hides it for that operator — everyone else keeps it.
 */
export function isNotificationDismissedForUser(
  ntf: AdminNotification,
  userId?: string
): boolean {
  if (!userId || !Array.isArray(ntf.dismissedByUserIds)) return false;
  return ntf.dismissedByUserIds.includes(userId);
}

/**
 * Checks whether a notification has been read by the specified user.
 * All multi-operator notifications track read & dismissed state per user so
 * one operator reading or clearing alerts never clears them for others.
 */
export function isNotificationReadForUser(ntf: AdminNotification, userId?: string): boolean {
  if (isNotificationDismissedForUser(ntf, userId)) return true;
  if (ntf.type === 'STOCK_BELOW_MSL' && ntf.mslResolved) return true;
  if (ntf.read) return true;
  if (userId && Array.isArray(ntf.readByUserIds)) {
    return ntf.readByUserIds.includes(userId);
  }
  return false;
}
