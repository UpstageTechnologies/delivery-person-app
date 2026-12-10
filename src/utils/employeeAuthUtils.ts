import { HospitalEmployeeProfile } from '../types/delivery';
import { UserProfileDoc } from '../types/auth';

/**
 * Normalizes input Login ID to match Hospital Website (`employeeIdGenerator.ts`):
 * e.g. "rio@2026dp001 " -> "RIO@2026DP001"
 */
export function normalizeLoginId(rawId: string): string {
  return (rawId || '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Generates deterministic synthetic authentication email from the employee's Login ID.
 * Matches Hospital Website `getSyntheticEmailForLoginId`:
 * e.g. "RIO@2026DP001" -> "rio.2026dp001@staff.upstagehospital.org"
 */
export function getSyntheticEmailForLoginId(loginId: string): string {
  const normalized = (loginId || '')
    .trim()
    .toLowerCase()
    .replace('@', '.')
    .replace(/[^a-z0-9.]/g, '');
  return `${normalized}@staff.upstagehospital.org`;
}

/**
 * Validates whether the authenticated user has the delivery_person role
 * either in their user profile, primaryRole, or additionalRoles.
 */
export function hasDeliveryPersonRole(
  profile?: Partial<UserProfileDoc> | null,
  employee?: Partial<HospitalEmployeeProfile> | null
): boolean {
  if (employee) {
    if (employee.primaryRole === 'delivery_person') return true;
    if (Array.isArray(employee.additionalRoles) && employee.additionalRoles.includes('delivery_person')) {
      return true;
    }
  }
  if (profile?.role === 'delivery_person') return true;
  return false;
}

/**
 * Safely converts an ISO string, epoch number, or Firestore Timestamp ({ seconds, toDate })
 * into a valid JS Date. Returns current Date if missing/invalid.
 */
export function toValidDate(val: any): Date {
  if (!val) return new Date(0);
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date(0) : val;
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    const d = val.toDate();
    return isNaN(d.getTime()) ? new Date(0) : d;
  }
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000);
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date(0) : d;
}

export function formatShortTime(val: any): string {
  const d = toValidDate(val);
  if (d.getTime() === 0) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(val: any): string {
  const d = toValidDate(val);
  if (d.getTime() === 0) return 'N/A';
  return d.toLocaleString();
}
