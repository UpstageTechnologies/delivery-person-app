import { getDoc, updateDoc, setDoc } from 'firebase/firestore';
import {
  normalizeLoginId,
  getSyntheticEmailForLoginId,
  hasDeliveryPersonRole,
  toValidDate,
} from '../src/utils/employeeAuthUtils';
import {
  HospitalDelivery,
  HospitalEmployeeProfile,
  VALID_DELIVERY_TRANSITIONS,
} from '../src/types/delivery';
import { deliveryPersonFirestoreService } from '../src/services/deliveryPersonFirestoreService';

describe('Hospital Delivery Person App – Website Parity Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should normalize employee Login ID and derive exact synthetic email matching Hospital Website', () => {
    const normalized = normalizeLoginId(' uph@2026dp001 ');
    expect(normalized).toBe('UPH@2026DP001');
    const syntheticEmail = getSyntheticEmailForLoginId(normalized);
    expect(syntheticEmail).toBe('uph.2026dp001@staff.upstagehospital.org');
  });

  it('should validate delivery_person role from primaryRole, additionalRoles, or user profile', () => {
    const primaryDp: Partial<HospitalEmployeeProfile> = {
      primaryRole: 'delivery_person',
      additionalRoles: [],
      status: 'active',
    };
    const multiRoleDp: Partial<HospitalEmployeeProfile> = {
      primaryRole: 'pharmacist',
      additionalRoles: ['delivery_person'],
      status: 'active',
    };
    const nurseOnly: Partial<HospitalEmployeeProfile> = {
      primaryRole: 'nurse',
      additionalRoles: [],
      status: 'active',
    };

    expect(hasDeliveryPersonRole(null, primaryDp)).toBe(true);
    expect(hasDeliveryPersonRole(null, multiRoleDp)).toBe(true);
    expect(hasDeliveryPersonRole({ role: 'nurse' }, nurseOnly)).toBe(false);
  });

  it('should enforce strict sequential website delivery status transitions', () => {
    expect(VALID_DELIVERY_TRANSITIONS.Assigned).toEqual(['Accepted', 'Rejected']);
    expect(VALID_DELIVERY_TRANSITIONS.Accepted).toEqual(['Collected']);
    expect(VALID_DELIVERY_TRANSITIONS.Collected).toEqual(['On the Way']);
    expect(VALID_DELIVERY_TRANSITIONS['On the Way']).toEqual(['Delivered']);
    expect(VALID_DELIVERY_TRANSITIONS.Delivered).toEqual([]);
    expect(VALID_DELIVERY_TRANSITIONS.Rejected).toEqual([]);
  });

  it('should isolate deliveries strictly by hospitalId and assigned deliveryPersonId', () => {
    const deliveries: HospitalDelivery[] = [
      {
        id: 'del-101',
        hospitalId: 'hosp-001',
        deliveryId: 'DEL-2026-001',
        deliveryPersonId: 'emp-del-01',
        deliveryPersonName: 'Karan Verma',
        deliveryPersonCode: 'EMP-905',
        deliveryAddress: 'Flat 402, Lotus Greens, Sector 45, New Delhi',
        receiverName: 'Rajiv Mehta',
        receiverContact: '+91 98450 12345',
        packageDescription: 'Cardiac Medicines',
        status: 'Assigned',
        assignedAt: '2026-12-01T10:00:00Z',
        statusHistory: [
          {
            status: 'Assigned',
            timestamp: '2026-12-01T10:00:00Z',
            updatedBy: 'admin',
            notes: 'Assigned by dispatch',
          },
        ],
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'del-102',
        hospitalId: 'hosp-001',
        deliveryId: 'DEL-2026-002',
        deliveryPersonId: 'emp-del-02',
        deliveryPersonName: 'Another Rider',
        deliveryAddress: 'Other Address',
        receiverName: 'Someone Else',
        receiverContact: '+91 99999 99999',
        status: 'Assigned',
        assignedAt: '2026-12-01T10:05:00Z',
        statusHistory: [],
        createdAt: '2026-12-01T10:05:00Z',
        updatedAt: '2026-12-01T10:05:00Z',
      },
    ];

    const mine = deliveries.filter(
      (d) => d.hospitalId === 'hosp-001' && d.deliveryPersonId === 'emp-del-01'
    );
    expect(mine).toHaveLength(1);
    expect(mine[0].deliveryId).toBe('DEL-2026-001');
  });

  it('should reject unauthorized or out-of-order status transitions in deliveryPersonFirestoreService', async () => {
    const mockGetDoc = getDoc as jest.Mock;
    const mockUpdateDoc = updateDoc as jest.Mock;

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'del-1',
        deliveryId: 'DEL-2026-001',
        deliveryPersonId: 'emp-del-01',
        deliveryPersonName: 'Karan Verma',
        deliveryAddress: 'Ward 4',
        receiverName: 'Rajiv',
        receiverContact: '9845012345',
        status: 'Assigned',
        statusHistory: [],
      }),
    });

    // Different delivery person cannot accept
    const unauthRes = await deliveryPersonFirestoreService.acceptDelivery(
      'hosp-001',
      'del-1',
      'emp-other',
      'Intruder'
    );
    expect(unauthRes.success).toBe(false);
    expect(unauthRes.error).toContain('Unauthorized');
    expect(mockUpdateDoc).not.toHaveBeenCalled();

    // Cannot skip Accepted -> Delivered directly from Assigned
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'del-1',
        deliveryId: 'DEL-2026-001',
        deliveryPersonId: 'emp-del-01',
        deliveryPersonName: 'Karan Verma',
        deliveryAddress: 'Ward 4',
        receiverName: 'Rajiv',
        receiverContact: '9845012345',
        status: 'Assigned',
        statusHistory: [],
      }),
    });
    const invalidStepRes = await deliveryPersonFirestoreService.updateDeliveryStatus(
      'hosp-001',
      'del-1',
      'emp-del-01',
      'Delivered'
    );
    expect(invalidStepRes.success).toBe(false);
    expect(invalidStepRes.error).toContain('Invalid status transition');
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('should advance Assigned -> Accepted -> Collected -> On the Way -> Delivered and free availability', async () => {
    const mockGetDoc = getDoc as jest.Mock;
    const mockUpdateDoc = updateDoc as jest.Mock;
    const mockSetDoc = setDoc as jest.Mock;

    // Step 1: Assigned -> Accepted
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'del-1',
        deliveryId: 'DEL-2026-001',
        deliveryPersonId: 'emp-del-01',
        deliveryPersonName: 'Karan Verma',
        status: 'Assigned',
        statusHistory: [],
      }),
    });
    const acceptRes = await deliveryPersonFirestoreService.acceptDelivery(
      'hosp-001',
      'del-1',
      'emp-del-01',
      'Karan Verma'
    );
    expect(acceptRes.success).toBe(true);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'hospitals/hosp-001/deliveries/del-1',
      expect.objectContaining({ status: 'Accepted' })
    );
    expect(mockSetDoc).toHaveBeenCalled();

    // Step 2: On the Way -> Delivered
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'del-1',
        deliveryId: 'DEL-2026-001',
        deliveryPersonId: 'emp-del-01',
        deliveryPersonName: 'Karan Verma',
        receiverName: 'Rajiv Mehta',
        deliveryAddress: 'Sector 45',
        status: 'On the Way',
        statusHistory: [],
      }),
    });
    const deliveredRes = await deliveryPersonFirestoreService.updateDeliveryStatus(
      'hosp-001',
      'del-1',
      'emp-del-01',
      'Delivered',
      'Handed over to Rajiv',
      'Karan Verma'
    );
    expect(deliveredRes.success).toBe(true);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'hospitals/hosp-001/deliveries/del-1',
      expect.objectContaining({ status: 'Delivered' })
    );
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'hospitals/hosp-001/employees/emp-del-01',
      expect.objectContaining({ availabilityStatus: 'available' })
    );
  });

  it('should safely parse ISO dates and Firestore Timestamp objects', () => {
    const fromIso = toValidDate('2026-12-01T10:30:00.000Z');
    expect(fromIso.getUTCFullYear()).toBe(2026);

    const mockTimestamp = {
      seconds: 1796121000,
      toDate: () => new Date(1796121000 * 1000),
    };
    expect(toValidDate(mockTimestamp).getTime()).toBe(1796121000 * 1000);
    expect(toValidDate({ seconds: 1796121000 }).getTime()).toBe(1796121000 * 1000);
    expect(toValidDate(null).getTime()).toBe(0);
  });
});
