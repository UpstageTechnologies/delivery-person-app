import { HospitalEmployeeProfile, DeliveryStatus } from '../types/delivery';
import { UserProfileDoc } from '../types/auth';

const SALT_PREFIX = 'kadai_salt_v1_';

function simpleSha256(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i: number, j: number;
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  let hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 300; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  hash = hash.slice(0, 8);

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
      w[i] = i < 16 ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0;

      const s1_maj = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25);
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const temp1 = (hash[7] + s1_maj + ch + k[i] + w[i]) | 0;
      const s0_maj = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const temp2 = (s0_maj + maj) | 0;

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export function hashPasswordSync(password: string): string {
  if (!password) return '';
  const trimmed = String(password).trim();
  const hash = simpleSha256(SALT_PREFIX + trimmed);
  return `kadai_v1$${hash}`;
}

export function verifyPasswordSync(
  enteredPassword: string,
  storedHash?: string | null,
  legacyPlaintext?: string | null
): boolean {
  if (!enteredPassword) return false;
  const trimmedEntered = String(enteredPassword).trim();

  if (storedHash) {
    if (storedHash.startsWith('kadai_v1$')) {
      if (hashPasswordSync(trimmedEntered) === storedHash) return true;
    }
    if (simpleSha256(trimmedEntered).toLowerCase() === storedHash.toLowerCase()) return true;
    if (simpleSha256(SALT_PREFIX + trimmedEntered).toLowerCase() === storedHash.toLowerCase()) {
      return true;
    }
  }

  if (
    legacyPlaintext !== undefined &&
    legacyPlaintext !== null &&
    String(legacyPlaintext).trim() !== ''
  ) {
    return String(legacyPlaintext).trim() === trimmedEntered;
  }

  return false;
}

export function normalizePhoneLast10(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeLoginId(rawId: string): string {
  return (rawId || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function getSyntheticEmailForLoginId(loginId: string): string {
  const normalized = (loginId || '')
    .trim()
    .toLowerCase()
    .replace('@', '.')
    .replace(/[^a-z0-9.]/g, '');
  return `${normalized}@staff.upstagehospital.org`;
}

/**
 * Validates whether the authenticated user has a delivery role
 * (`delivery` from Kadai-webApp / Upstagekadai, or `delivery_person`).
 */
export function hasDeliveryPersonRole(
  profile?: Partial<UserProfileDoc> | null,
  employee?: Partial<HospitalEmployeeProfile> | null
): boolean {
  const isDeliveryRole = (role?: string | null) => {
    const r = String(role || '').trim().toLowerCase();
    return r === 'delivery' || r === 'delivery_person' || r === 'delivery_boy' || r === 'driver';
  };

  if (employee) {
    if (isDeliveryRole(employee.role)) return true;
    if (isDeliveryRole(employee.primaryRole)) return true;
    if (
      Array.isArray(employee.additionalRoles) &&
      employee.additionalRoles.some((r) => isDeliveryRole(r))
    ) {
      return true;
    }
  }
  if (isDeliveryRole(profile?.role)) return true;
  return false;
}

export function mapFirestoreDeliveryStatus(rawStatus?: string | null): DeliveryStatus {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'accepted') return 'Accepted';
  if (s === 'collected' || s === 'picked_up') return 'Collected';
  if (s === 'on_the_way' || s === 'out_for_delivery' || s === 'out for delivery' || s === 'on the way') {
    return 'On the Way';
  }
  if (s === 'delivered') return 'Delivered';
  if (s === 'rejected' || s === 'declined') return 'Rejected';
  return 'Assigned';
}

export function toFirestoreDeliveryStatus(status: DeliveryStatus): string {
  switch (status) {
    case 'Accepted':
      return 'accepted';
    case 'Collected':
      return 'collected';
    case 'On the Way':
      return 'on_the_way';
    case 'Delivered':
      return 'delivered';
    case 'Rejected':
      return 'rejected';
    case 'Assigned':
    default:
      return 'assigned';
  }
}

/**
 * Safely converts an ISO string, epoch number, or Firestore Timestamp ({ seconds, toDate })
 * into a valid JS Date. Returns epoch 0 if missing/invalid.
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
