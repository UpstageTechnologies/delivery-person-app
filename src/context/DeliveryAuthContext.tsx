import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  updateDoc,
} from 'firebase/firestore';
import {
  getFirebaseAuth,
  getFirebaseFirestore,
  ensureFirebaseAuthSession,
} from '../config/firebase';
import {
  DeliveryAuthUser,
  AuthState,
  UserProfileDoc,
  HospitalInfo,
} from '../types/auth';
import {
  HospitalEmployeeProfile,
  AvailabilityStatus,
} from '../types/delivery';
import { deliveryPersonFirestoreService } from '../services/deliveryPersonFirestoreService';
import {
  normalizeLoginId,
  normalizePhoneLast10,
  verifyPasswordSync,
  hasDeliveryPersonRole,
} from '../utils/employeeAuthUtils';

const AUTH_STORAGE_KEY = '@kadai_delivery_auth_user_v1';

interface DeliveryAuthContextType extends AuthState {
  login: (staffIdOrPhone: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  resetPassword: (emailOrLoginId: string) => Promise<void>;
  setAvailabilityStatus: (status: AvailabilityStatus) => Promise<void>;
  clearError: () => void;
}

const DeliveryAuthContext = createContext<DeliveryAuthContextType | undefined>(undefined);

async function lookupStaffDoc(rawInput: string): Promise<{
  staffData: Record<string, any>;
  staffDocId: string;
} | null> {
  const db = getFirebaseFirestore();
  const trimmed = rawInput.trim();
  const upperId = normalizeLoginId(trimmed);

  // 1. Direct lookup in root `staffs` by uppercase Staff ID (e.g. DEL-101, 2026DEL001)
  if (upperId) {
    const upperSnap = await getDoc(doc(db, 'staffs', upperId));
    if (upperSnap.exists()) {
      return { staffData: upperSnap.data(), staffDocId: upperSnap.id };
    }
  }

  // 2. Exact-case lookup
  if (trimmed && trimmed !== upperId) {
    const exactSnap = await getDoc(doc(db, 'staffs', trimmed));
    if (exactSnap.exists()) {
      return { staffData: exactSnap.data(), staffDocId: exactSnap.id };
    }
  }

  // 3. Query by `staffId` field
  if (upperId) {
    const q = query(
      collection(db, 'staffs'),
      where('staffId', 'in', upperId !== trimmed ? [upperId, trimmed] : [upperId])
    );
    const qSnap = await getDocs(q);
    if (!qSnap.empty) {
      return { staffData: qSnap.docs[0].data(), staffDocId: qSnap.docs[0].id };
    }
  }

  // 4. Lookup by registered Mobile Number (for delivery boys auto-registered or logging in with phone)
  const phone10 = normalizePhoneLast10(trimmed);
  if (phone10.length >= 8) {
    const delSnap = await getDocs(
      query(collection(db, 'staffs'), where('role', '==', 'delivery'))
    );
    const matched = delSnap.docs.find((d) => {
      const data = d.data();
      const mob10 = normalizePhoneLast10(data.mobile || data.phone);
      return mob10 && mob10 === phone10;
    });
    if (matched) {
      return { staffData: matched.data(), staffDocId: matched.id };
    }
  }

  return null;
}

async function resolveShopAndStaff(
  staffData: Record<string, any>,
  staffDocId: string
): Promise<{
  profile: UserProfileDoc;
  employee: HospitalEmployeeProfile;
  shop: HospitalInfo;
}> {
  const db = getFirebaseFirestore();
  const staffId = String(staffData.staffId || staffDocId || '').trim();

  if (staffData.status === 'inactive' || staffData.isActive === false) {
    throw new Error('Your delivery partner account is inactive. Please contact your Store Owner.');
  }
  if (String(staffData.approvalStatus || 'approved').toLowerCase() === 'rejected') {
    throw new Error('Your staff account access was rejected by the Store Owner.');
  }

  let shopId = String(
    staffData.masterUid ||
      staffData.ownerUid ||
      staffData.shopId ||
      staffData.userId ||
      staffData.uid ||
      ''
  ).trim();

  // Auto-heal shopId if missing from root staffs mirror
  if (!shopId) {
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      for (const uDoc of usersSnap.docs) {
        const subSnap = await getDoc(doc(db, 'users', uDoc.id, 'staffs', staffId));
        if (subSnap.exists()) {
          shopId = uDoc.id;
          try {
            await updateDoc(doc(db, 'staffs', staffDocId), {
              masterUid: uDoc.id,
              shopId: uDoc.id,
            });
          } catch {}
          break;
        }
      }
    } catch {}
  }

  if (!shopId) {
    throw new Error('Store link missing for this staff account. Please ask your Store Owner to re-save it.');
  }

  // Verify authoritative subcollection staff doc if accessible
  let liveStaff = { ...staffData };
  try {
    const subSnap = await getDoc(doc(db, 'users', shopId, 'staffs', staffId));
    if (subSnap.exists()) {
      liveStaff = { ...liveStaff, ...subSnap.data() };
    }
  } catch {}

  if (liveStaff.status === 'inactive' || liveStaff.isActive === false) {
    throw new Error('Your delivery account has been deactivated by the Store Owner.');
  }

  // Fetch Shop metadata from `users/{shopId}`
  let shop: HospitalInfo = {
    hospitalId: shopId,
    hospitalName: 'Kadai Store',
    code: staffId,
  };
  try {
    const shopSnap = await getDoc(doc(db, 'users', shopId));
    if (shopSnap.exists()) {
      const sData = shopSnap.data();
      const rawAddr = sData.local_address || sData.global_address || sData.address || '';
      const shopAddr = typeof rawAddr === 'string' ? rawAddr : rawAddr?.fullAddress || '';
      shop = {
        hospitalId: shopId,
        hospitalName:
          sData.shopName ||
          sData.storeName ||
          sData.local_shopName ||
          sData.global_shopName ||
          sData.name ||
          'Kadai Store',
        code: sData.shopCode || 'STORE',
        address: shopAddr,
        city: sData.city,
        phone: sData.phone || sData.mobile || '',
        email: sData.email || '',
        latitude: sData.latitude ?? sData.lat ?? null,
        longitude: sData.longitude ?? sData.lng ?? null,
      };
    }
  } catch (e) {
    console.warn('Could not load store metadata:', e);
  }

  const employee: HospitalEmployeeProfile = {
    id: staffId,
    staffId,
    hospitalId: shopId,
    shopId,
    hospitalName: shop.hospitalName,
    employeeCode: staffId,
    employeeLoginId: staffId,
    loginId: staffId,
    name: String(liveStaff.name || 'Delivery Partner'),
    email: String(liveStaff.email || ''),
    phone: String(liveStaff.mobile || liveStaff.phone || ''),
    mobile: String(liveStaff.mobile || liveStaff.phone || ''),
    address: String(liveStaff.address || ''),
    departmentId: 'delivery',
    departmentName: 'Order Delivery & Dispatch',
    designation: 'Delivery Partner',
    joiningDate: '',
    role: String(liveStaff.role || 'delivery'),
    primaryRole: String(liveStaff.primaryRole || liveStaff.role || 'delivery'),
    additionalRoles: Array.isArray(liveStaff.additionalRoles) ? liveStaff.additionalRoles : [],
    status: liveStaff.status === 'inactive' || liveStaff.isActive === false ? 'inactive' : 'active',
    isActive: liveStaff.isActive !== false,
    availabilityStatus: liveStaff.availabilityStatus || 'available',
    lastAvailabilityUpdate: liveStaff.lastAvailabilityUpdate,
  };

  const profile: UserProfileDoc = {
    uid: shopId,
    name: employee.name,
    email: employee.email || '',
    loginId: staffId,
    hospitalId: shopId,
    role: employee.role || 'delivery',
    status: 'active',
    employeeId: staffId,
  };

  if (!hasDeliveryPersonRole(profile, employee)) {
    throw new Error('Access denied: This Staff ID is not assigned the Delivery Boy role.');
  }

  return { profile, employee, shop };
}

export const DeliveryAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<DeliveryAuthUser | null>(null);
  const [hospital, setHospital] = useState<HospitalInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Restore saved Delivery Partner session from AsyncStorage and subscribe to live staff status
  useEffect(() => {
    let staffUnsub: (() => void) | null = null;
    let isMounted = true;

    const restoreSession = async () => {
      try {
        await ensureFirebaseAuthSession();
        const storedRaw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
        if (!storedRaw) {
          if (isMounted) setIsLoading(false);
          return;
        }
        const savedUser = JSON.parse(storedRaw) as DeliveryAuthUser;
        const staffId = String(savedUser?.staffId || savedUser?.id || '').trim();
        const shopId = String(savedUser?.shopId || savedUser?.hospitalId || '').trim();
        if (!staffId || !shopId) {
          await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
          if (isMounted) setIsLoading(false);
          return;
        }

        const db = getFirebaseFirestore();
        const rootSnap = await getDoc(doc(db, 'staffs', staffId));
        if (!rootSnap.exists()) {
          await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
          if (isMounted) setIsLoading(false);
          return;
        }

        const { profile, employee, shop } = await resolveShopAndStaff(rootSnap.data(), rootSnap.id);
        const restoredUser: DeliveryAuthUser = {
          ...employee,
          uid: shopId,
          hospitalId: shopId,
          hospitalName: shop.hospitalName,
          userProfile: profile,
        };

        if (isMounted) {
          setUser(restoredUser);
          setHospital(shop);
          setToken(`staff:${staffId}`);
          setError(null);
          setIsLoading(false);
        }

        // Real-time staff status & availability listener
        staffUnsub = onSnapshot(doc(db, 'users', shopId, 'staffs', staffId), async (snap) => {
          if (!snap.exists()) return;
          const live = snap.data();
          if (live.status === 'inactive' || live.isActive === false) {
            setUser(null);
            setHospital(null);
            setToken(null);
            await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
            setError('Your delivery access has been deactivated by the Store Owner.');
            return;
          }
          setUser((prev) =>
            prev
              ? {
                  ...prev,
                  name: live.name || prev.name,
                  phone: live.mobile || live.phone || prev.phone,
                  mobile: live.mobile || live.phone || prev.mobile,
                  availabilityStatus: live.availabilityStatus || prev.availabilityStatus,
                }
              : prev
          );
        });
      } catch (err) {
        console.warn('Session restore notice:', err);
        if (isMounted) setIsLoading(false);
      }
    };

    restoreSession();

    return () => {
      isMounted = false;
      if (staffUnsub) staffUnsub();
    };
  }, []);

  const login = async (rawStaffIdOrPhone: string, password: string): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    const trimmed = (rawStaffIdOrPhone || '').trim();
    if (!trimmed) {
      setError('Please enter your Delivery Staff ID or registered Mobile Number.');
      setIsLoading(false);
      return false;
    }
    if (!password) {
      setError('Please enter your password.');
      setIsLoading(false);
      return false;
    }

    try {
      await ensureFirebaseAuthSession();

      const found = await lookupStaffDoc(trimmed);
      if (!found) {
        throw new Error('Delivery Staff ID or Mobile Number not found. Check with your Store Owner.');
      }

      const { staffData, staffDocId } = found;
      const isPwdOk = verifyPasswordSync(password, staffData.passwordHash, staffData.password);
      if (!isPwdOk) {
        throw new Error('Incorrect password. Please try again.');
      }

      const { profile, employee, shop } = await resolveShopAndStaff(staffData, staffDocId);
      const authUser: DeliveryAuthUser = {
        ...employee,
        uid: shop.hospitalId,
        hospitalId: shop.hospitalId,
        hospitalName: shop.hospitalName,
        userProfile: profile,
      };

      setUser(authUser);
      setHospital(shop);
      setToken(`staff:${employee.id}`);
      await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser)).catch(() => {});
      setIsLoading(false);
      return true;
    } catch (err: any) {
      setUser(null);
      setHospital(null);
      setToken(null);
      setError(err?.message || 'Sign in failed. Please verify your Staff ID and Password.');
      setIsLoading(false);
      return false;
    }
  };

  const resetPassword = async (_emailOrLoginId: string): Promise<void> => {
    throw new Error(
      'Please ask your Store Owner to update or reset your password in Store Staff Management.'
    );
  };

  const setAvailabilityStatus = async (status: AvailabilityStatus): Promise<void> => {
    if (!user) return;
    const prevStatus = user.availabilityStatus;
    setUser((prev) => (prev ? { ...prev, availabilityStatus: status } : prev));
    try {
      await deliveryPersonFirestoreService.updateAvailabilityStatus(
        user.hospitalId,
        user.id,
        status
      );
    } catch (err: any) {
      setUser((prev) => (prev ? { ...prev, availabilityStatus: prevStatus } : prev));
      throw err;
    }
  };

  const logout = async (): Promise<void> => {
    setIsLoading(true);
    try {
      await signOut(getFirebaseAuth());
    } catch {}
    setUser(null);
    setHospital(null);
    setToken(null);
    setError(null);
    await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
    setIsLoading(false);
  };

  const clearError = () => setError(null);

  return (
    <DeliveryAuthContext.Provider
      value={{
        user,
        hospital,
        token,
        isAuthenticated: !!user,
        isLoading,
        error,
        login,
        logout,
        resetPassword,
        setAvailabilityStatus,
        clearError,
      }}
    >
      {children}
    </DeliveryAuthContext.Provider>
  );
};

export const useDeliveryAuth = (): DeliveryAuthContextType => {
  const context = useContext(DeliveryAuthContext);
  if (!context) {
    throw new Error('useDeliveryAuth must be used within a DeliveryAuthProvider');
  }
  return context;
};
