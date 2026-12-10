import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseFirestore } from '../config/firebase';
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
  getSyntheticEmailForLoginId,
  hasDeliveryPersonRole,
} from '../utils/employeeAuthUtils';

const AUTH_STORAGE_KEY = '@upstage_delivery_auth_user_v2';

interface DeliveryAuthContextType extends AuthState {
  login: (loginId: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  resetPassword: (emailOrLoginId: string) => Promise<void>;
  setAvailabilityStatus: (status: AvailabilityStatus) => Promise<void>;
  clearError: () => void;
}

const DeliveryAuthContext = createContext<DeliveryAuthContextType | undefined>(undefined);

async function resolveEmployeeAndHospital(
  fbUser: FirebaseUser
): Promise<{
  profile: UserProfileDoc;
  employee: HospitalEmployeeProfile;
  hospital: HospitalInfo;
}> {
  const db = getFirebaseFirestore();
  const userSnap = await getDoc(doc(db, 'users', fbUser.uid));

  if (!userSnap.exists()) {
    throw new Error('Staff profile not found in hospital directory. Please contact your Hospital Administrator.');
  }

  const profile = userSnap.data() as UserProfileDoc;

  if (profile.status === 'pending_approval') {
    throw new Error('Your account is awaiting Hospital Admin / Owner approval.');
  }
  if (profile.status === 'rejected') {
    throw new Error('Your staff registration request was rejected. Please contact your Hospital Administrator.');
  }
  if (profile.status === 'inactive' || profile.status === 'suspended') {
    throw new Error('Your hospital staff account has been deactivated. Please contact your Hospital Administrator.');
  }

  const hospitalId = profile.hospitalId;
  if (!hospitalId) {
    throw new Error('No hospital tenant assigned to your account.');
  }

  // Fetch hospital document
  let hospital: HospitalInfo = {
    hospitalId,
    hospitalName: 'Upstage Multi-Speciality Hospital',
    code: 'UPH-01',
  };
  try {
    const hospSnap = await getDoc(doc(db, 'hospitals', hospitalId));
    if (hospSnap.exists()) {
      const hData = hospSnap.data();
      hospital = {
        hospitalId,
        hospitalName: hData.hospitalName || hData.name || 'Upstage Multi-Speciality Hospital',
        code: hData.code || 'UPH-01',
        address: hData.address,
        city: hData.city,
        phone: hData.phone,
        email: hData.email,
      };
    }
  } catch (e) {
    console.warn('Could not load hospital metadata:', e);
  }

  // Resolve employee document from hospitals/{hospitalId}/employees
  let empData: HospitalEmployeeProfile | null = null;

  if (profile.employeeId) {
    const empSnap = await getDoc(doc(db, 'hospitals', hospitalId, 'employees', profile.employeeId));
    if (empSnap.exists()) {
      empData = { ...(empSnap.data() as HospitalEmployeeProfile), id: empSnap.id };
    }
  }

  if (!empData) {
    const allEmpsSnap = await getDocs(collection(db, 'hospitals', hospitalId, 'employees'));
    const userEmail = (fbUser.email || '').toLowerCase().trim();
    const profileLogin = (profile.loginId || '').toUpperCase().trim();

    const matchingDoc = allEmpsSnap.docs.find((d) => {
      const dData = d.data();
      if (dData.authUid && dData.authUid === fbUser.uid) return true;
      if (userEmail && dData.syntheticEmail && dData.syntheticEmail.toLowerCase().trim() === userEmail) return true;
      if (userEmail && dData.email && dData.email.toLowerCase().trim() === userEmail) return true;
      if (profileLogin && dData.employeeLoginId && dData.employeeLoginId.toUpperCase().trim() === profileLogin) return true;
      if (profileLogin && dData.loginId && dData.loginId.toUpperCase().trim() === profileLogin) return true;
      return false;
    });

    if (matchingDoc) {
      empData = { ...(matchingDoc.data() as HospitalEmployeeProfile), id: matchingDoc.id };
    }
  }

  if (!empData) {
    throw new Error('Employee record not found in your hospital roster. Please contact Hospital Administration.');
  }

  // Verify Employee Status & Approval
  if (empData.status === 'pending_approval') {
    throw new Error('Your employee profile is pending Admin/Owner approval.');
  }
  if (empData.status === 'rejected') {
    throw new Error('Your employee profile was rejected by Hospital Administration.');
  }
  if (empData.status !== 'active') {
    throw new Error('Your hospital staff account is inactive. Please contact Hospital Administration.');
  }

  // Verify Delivery Person Role
  if (!hasDeliveryPersonRole(profile, empData)) {
    throw new Error('Access denied: This account does not have the Delivery Person role.');
  }

  return { profile, employee: empData, hospital };
}

export const DeliveryAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<DeliveryAuthUser | null>(null);
  const [hospital, setHospital] = useState<HospitalInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Sync Firebase Auth session state
  useEffect(() => {
    const auth = getFirebaseAuth();
    let employeeUnsub: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (employeeUnsub) {
        employeeUnsub();
        employeeUnsub = null;
      }

      if (!fbUser) {
        setUser(null);
        setHospital(null);
        setToken(null);
        await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
        setIsLoading(false);
        return;
      }

      try {
        const { profile, employee, hospital: hospInfo } = await resolveEmployeeAndHospital(fbUser);
        const idToken = await fbUser.getIdToken();

        const authUser: DeliveryAuthUser = {
          ...employee,
          uid: fbUser.uid,
          hospitalId: hospInfo.hospitalId,
          hospitalName: hospInfo.hospitalName,
          token: idToken,
          userProfile: profile,
        };

        setUser(authUser);
        setHospital(hospInfo);
        setToken(idToken);
        setError(null);
        await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser)).catch(() => {});

        // Subscribe to real-time employee profile changes (status deactivation, availabilityStatus sync)
        const db = getFirebaseFirestore();
        const empRef = doc(db, 'hospitals', hospInfo.hospitalId, 'employees', employee.id);
        employeeUnsub = onSnapshot(empRef, async (snap) => {
          if (!snap.exists()) return;
          const liveEmp = { ...(snap.data() as HospitalEmployeeProfile), id: snap.id };
          if (liveEmp.status !== 'active' || !hasDeliveryPersonRole(profile, liveEmp)) {
            await signOut(auth).catch(() => {});
            setError('Your delivery access has been revoked or deactivated by Hospital Administration.');
            return;
          }
          setUser((prev) =>
            prev
              ? {
                  ...prev,
                  ...liveEmp,
                  uid: fbUser.uid,
                  hospitalId: hospInfo.hospitalId,
                  hospitalName: hospInfo.hospitalName,
                }
              : prev
          );
        });
      } catch (err: any) {
        console.warn('Auth session verification failed:', err);
        await signOut(auth).catch(() => {});
        setUser(null);
        setHospital(null);
        setToken(null);
        await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
        setError(err?.message || 'Authentication verification failed.');
      } finally {
        setIsLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (employeeUnsub) employeeUnsub();
    };
  }, []);

  const login = async (rawLoginId: string, password: string): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    const loginId = normalizeLoginId(rawLoginId);
    if (!loginId) {
      setError('Please enter your Employee User ID.');
      setIsLoading(false);
      return false;
    }
    if (!password) {
      setError('Please enter your password.');
      setIsLoading(false);
      return false;
    }

    const auth = getFirebaseAuth();
    const syntheticEmail = getSyntheticEmailForLoginId(loginId);

    try {
      let cred;
      try {
        cred = await signInWithEmailAndPassword(auth, syntheticEmail, password);
      } catch (err: any) {
        if (rawLoginId.includes('@') && rawLoginId.includes('.')) {
          try {
            cred = await signInWithEmailAndPassword(auth, rawLoginId.trim(), password);
          } catch {
            throw new Error('Invalid User ID or Password. Please verify your credentials.');
          }
        } else {
          if (
            err.code === 'auth/invalid-credential' ||
            err.code === 'auth/user-not-found' ||
            err.code === 'auth/wrong-password' ||
            err.code === 'auth/invalid-login-credentials'
          ) {
            throw new Error('Invalid User ID or Password. Please verify your credentials.');
          } else if (err.code === 'auth/too-many-requests') {
            throw new Error('Too many failed login attempts. Please wait a moment before trying again.');
          }
          throw new Error(err?.message || 'Authentication failed. Please verify your credentials.');
        }
      }

      // Immediately validate employee, role, and approval status before allowing navigation
      const { profile, employee, hospital: hospInfo } = await resolveEmployeeAndHospital(cred.user);
      const idToken = await cred.user.getIdToken();

      const authUser: DeliveryAuthUser = {
        ...employee,
        uid: cred.user.uid,
        hospitalId: hospInfo.hospitalId,
        hospitalName: hospInfo.hospitalName,
        token: idToken,
        userProfile: profile,
      };

      setUser(authUser);
      setHospital(hospInfo);
      setToken(idToken);
      await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser)).catch(() => {});
      setIsLoading(false);
      return true;
    } catch (err: any) {
      await signOut(auth).catch(() => {});
      setUser(null);
      setHospital(null);
      setToken(null);
      setError(err?.message || 'Authentication failed. Please verify your Employee User ID and Password.');
      setIsLoading(false);
      return false;
    }
  };

  const resetPassword = async (emailOrLoginId: string): Promise<void> => {
    const clean = emailOrLoginId.trim();
    if (!clean) {
      throw new Error('Please enter your registered work email address.');
    }
    const targetEmail =
      clean.includes('@') && clean.includes('.')
        ? clean
        : getSyntheticEmailForLoginId(normalizeLoginId(clean));
    await sendPasswordResetEmail(getFirebaseAuth(), targetEmail);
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
      // Revert optimistic update on error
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
