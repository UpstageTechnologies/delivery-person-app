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

export interface DeliveryOrderItem {
  id?: string;
  name?: string;
  itemName?: string;
  qty?: number;
  quantity?: number;
  price?: number;
  salesPrice?: number;
}

export interface HospitalDelivery {
  id: string;
  hospitalId: string; // Shop UID in Kadai ecosystem
  shopId?: string;
  shopName?: string;
  shopAddress?: string;
  shopPhone?: string;
  shopLatitude?: number | null;
  shopLongitude?: number | null;
  shopMapUrl?: string;

  deliveryId: string; // Human-friendly code e.g. "#KADAI-820981"
  orderId?: string;
  orderDocId?: string;
  orderNumber?: string;
  orderMode?: 'local' | 'global' | string;
  subCollection?: 'local_orders' | 'global_orders' | 'orders' | string;

  // Assigned Delivery Person fields
  deliveryPersonId: string;
  deliveryPersonName: string;
  deliveryPersonPhone?: string;
  deliveryPersonCode?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedStaffPhone?: string;

  // Essential Delivery & Receiver Fields
  deliveryAddress: string;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  customerMapUrl?: string;
  receiverName: string;
  receiverContact: string;
  customerName?: string;
  customerPhone?: string;
  customerUid?: string;

  // Order Items & Payment
  items?: DeliveryOrderItem[];
  itemCount?: number;
  totalAmount?: number;
  paymentMode?: string;
  paymentStatus?: string;

  // Contextual package / order description
  packageDescription?: string;

  // Status and Timestamps
  status: DeliveryStatus;
  deliveryStatus?: string;
  assignedAt: any;
  acceptedAt?: any;
  collectedAt?: any;
  onTheWayAt?: any;
  deliveredAt?: any;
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
  staffId?: string;
  hospitalId: string; // Shop UID
  shopId?: string;
  hospitalName?: string;
  employeeCode: string;
  employeeLoginId?: string;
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
  role?: string;
  primaryRole: string;
  additionalRoles: string[];
  status: EmployeeStatus;
  isActive?: boolean;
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
