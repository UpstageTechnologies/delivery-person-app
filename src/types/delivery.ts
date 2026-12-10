export type DeliveryStatus =
  | 'Assigned'
  | 'Accepted'
  | 'Collected'
  | 'On the Way'
  | 'Delivered'
  | 'Rejected';

export type AvailabilityStatus = 'available' | 'busy' | 'offline';

export interface DeliveryStatusHistoryItem {
  status: DeliveryStatus;
  timestamp: string;
  updatedBy: string;
  updatedByName?: string;
  notes?: string;
}

export interface HospitalDelivery {
  id: string; // e.g. "del-1732690000000"
  hospitalId: string;
  deliveryId: string; // Human-friendly code e.g. "DEL-2026-001"
  orderNumber?: string; // Optional alias if present

  // Assigned Delivery Person fields
  deliveryPersonId: string;
  deliveryPersonName: string;
  deliveryPersonCode?: string;

  // Essential Delivery & Receiver Fields
  deliveryAddress: string;
  receiverName: string;
  receiverContact: string;

  // Contextual package / order description
  packageDescription?: string;

  // Status and Timestamps
  status: DeliveryStatus;
  assignedAt: string;
  acceptedAt?: string;
  collectedAt?: string;
  onTheWayAt?: string;
  deliveredAt?: string;
  rejectionReason?: string;

  // Complete Audit History of Status Transitions
  statusHistory: DeliveryStatusHistoryItem[];

  // Server / ISO timestamps
  createdAt: any;
  updatedAt: any;
}

export type EmployeeStatus =
  | 'active'
  | 'pending_approval'
  | 'rejected'
  | 'inactive'
  | 'suspended';

export interface HospitalEmployeeProfile {
  id: string;
  hospitalId: string;
  hospitalName?: string;
  employeeCode: string; // e.g. EMP-905
  employeeLoginId?: string; // e.g. UPH@2026DP001
  loginId?: string;
  authUid?: string;
  syntheticEmail?: string;
  name: string;
  email?: string;
  phone: string;
  mobile?: string;
  address?: string;
  departmentId: string;
  departmentName: string;
  designation: string;
  joiningDate: string;
  employmentType?: 'Full-time' | 'Part-time' | 'Contract' | 'Probation';
  primaryRole: string;
  additionalRoles: string[];
  status: EmployeeStatus;
  availabilityStatus?: AvailabilityStatus;
  lastAvailabilityUpdate?: string;
  profilePhoto?: string;
  avatarUrl?: string;
}

export const VALID_DELIVERY_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  Assigned: ['Accepted', 'Rejected'],
  Accepted: ['Collected'],
  Collected: ['On the Way'],
  'On the Way': ['Delivered'],
  Delivered: [],
  Rejected: [],
};
