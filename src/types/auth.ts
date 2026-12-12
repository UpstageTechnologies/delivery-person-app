import { HospitalEmployeeProfile } from './delivery';

export interface UserProfileDoc {
  uid: string;
  name: string;
  email: string;
  loginId?: string;
  syntheticEmail?: string;
  hospitalId: string;
  role: string;
  status: 'active' | 'pending_approval' | 'rejected' | 'suspended' | 'inactive';
  employeeId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface HospitalInfo {
  hospitalId: string;
  hospitalName: string;
  code: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface DeliveryAuthUser extends HospitalEmployeeProfile {
  uid: string;
  token?: string;
  userProfile?: UserProfileDoc;
}

export interface AuthState {
  user: DeliveryAuthUser | null;
  hospital: HospitalInfo | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}
