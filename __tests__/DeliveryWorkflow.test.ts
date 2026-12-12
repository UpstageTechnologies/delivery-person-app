import { getDoc, updateDoc, addDoc } from 'firebase/firestore';
import {
  normalizeLoginId,
  hashPasswordSync,
  verifyPasswordSync,
  hasDeliveryPersonRole,
  mapFirestoreDeliveryStatus,
  toValidDate,
} from '../src/utils/employeeAuthUtils';
import {
  HospitalDelivery,
  VALID_DELIVERY_TRANSITIONS,
} from '../src/types/delivery';
import {
  deliveryPersonFirestoreService,
  normalizeDeliveryOrder,
} from '../src/services/deliveryPersonFirestoreService';

describe('Kadai Delivery Person App – Web & Mobile POS Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should verify Kadai salted SHA-256 staff password hashes matching Kadai-webApp & Upstagekadai', () => {
    expect(normalizeLoginId(' del-101 ')).toBe('DEL-101');
    const hash = hashPasswordSync('579153');
    expect(hash.startsWith('kadai_v1$')).toBe(true);
    expect(verifyPasswordSync('579153', hash)).toBe(true);
    expect(verifyPasswordSync('wrong', hash)).toBe(false);
    expect(verifyPasswordSync('579153', null, '579153')).toBe(true);
  });

  it('should validate delivery role from Kadai POS staff records', () => {
    expect(hasDeliveryPersonRole(null, { role: 'delivery' })).toBe(true);
    expect(hasDeliveryPersonRole(null, { primaryRole: 'delivery_person' })).toBe(true);
    expect(hasDeliveryPersonRole({ role: 'cashier' }, { primaryRole: 'cashier', additionalRoles: [] })).toBe(false);
  });

  it('should map Firestore lowercase statuses to Swiggy/Zomato milestone states', () => {
    expect(mapFirestoreDeliveryStatus('assigned')).toBe('Assigned');
    expect(mapFirestoreDeliveryStatus('accepted')).toBe('Accepted');
    expect(mapFirestoreDeliveryStatus('collected')).toBe('Collected');
    expect(mapFirestoreDeliveryStatus('on_the_way')).toBe('On the Way');
    expect(mapFirestoreDeliveryStatus('out_for_delivery')).toBe('On the Way');
    expect(mapFirestoreDeliveryStatus('delivered')).toBe('Delivered');
    expect(mapFirestoreDeliveryStatus('rejected')).toBe('Rejected');

    expect(VALID_DELIVERY_TRANSITIONS.Assigned).toEqual(['Accepted', 'Rejected']);
    expect(VALID_DELIVERY_TRANSITIONS.Accepted).toEqual(['Collected']);
    expect(VALID_DELIVERY_TRANSITIONS.Collected).toEqual(['On the Way']);
    expect(VALID_DELIVERY_TRANSITIONS['On the Way']).toEqual(['Delivered']);
  });

  it('should normalize Kadai delivery_orders payload with pickup/drop locations and items', () => {
    const normalized: HospitalDelivery = normalizeDeliveryOrder('ord-123', {
      orderId: 'KADAI-820981',
      shopId: 'shop-001',
      shopName: 'Kadai Pro Store',
      shopAddress: 'Main Road, Sattur',
      customerName: 'Ebineser',
      customerPhone: '+911234567890',
      deliveryAddress: 'Padanthal, Sattur, Virudhunagar, Tamil Nadu',
      items: [{ itemName: 'Jeans (Momfit)', qty: 2, price: 1140 }],
      totalAmount: 2280,
      paymentMode: 'COD',
      assignedStaffId: '2026DEL001',
      assignedStaffName: 'Ramesh',
      assignedStaffPhone: '6379579153',
      status: 'assigned',
    });

    expect(normalized.deliveryId).toBe('#KADAI-820981');
    expect(normalized.status).toBe('Assigned');
    expect(normalized.customerMapUrl).toContain('google.com/maps');
    expect(normalized.shopMapUrl).toContain('google.com/maps');
    expect(normalized.packageDescription).toBe('Jeans (Momfit) ×2');
    expect(normalized.totalAmount).toBe(2280);
  });

  it('should reject unauthorized or out-of-order status transitions', async () => {
    const mockGetDoc = getDoc as jest.Mock;
    const mockUpdateDoc = updateDoc as jest.Mock;

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'ord-1',
        orderId: 'KADAI-100',
        shopId: 'shop-001',
        assignedStaffId: '2026DEL001',
        assignedStaffName: 'Ramesh',
        status: 'assigned',
        statusHistory: [],
      }),
    });

    const unauthRes = await deliveryPersonFirestoreService.acceptDelivery(
      'shop-001',
      'ord-1',
      'OTHER-STAFF',
      'Intruder'
    );
    expect(unauthRes.success).toBe(false);
    expect(unauthRes.error).toContain('Unauthorized');
    expect(mockUpdateDoc).not.toHaveBeenCalled();

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        id: 'ord-1',
        orderId: 'KADAI-100',
        shopId: 'shop-001',
        assignedStaffId: '2026DEL001',
        assignedStaffName: 'Ramesh',
        status: 'assigned',
        statusHistory: [],
      }),
    });
    const invalidStepRes = await deliveryPersonFirestoreService.updateDeliveryStatus(
      'shop-001',
      'ord-1',
      '2026DEL001',
      'Delivered'
    );
    expect(invalidStepRes.success).toBe(false);
    expect(invalidStepRes.error).toContain('Invalid status transition');
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('should sync Accepted and Delivered across delivery_orders, POS local_orders, and staff availability', async () => {
    const mockGetDoc = getDoc as jest.Mock;
    const mockUpdateDoc = updateDoc as jest.Mock;
    const mockAddDoc = addDoc as jest.Mock;

    // Step 1: assigned -> accepted
    mockGetDoc
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          id: 'ord-1',
          orderId: 'KADAI-820981',
          orderDocId: 'ord-1',
          shopId: 'shop-001',
          subCollection: 'local_orders',
          customerUid: 'cust-1',
          customerName: 'Ebineser',
          assignedStaffId: '2026DEL001',
          assignedStaffName: 'Ramesh',
          assignedStaffPhone: '6379579153',
          status: 'assigned',
          statusHistory: [],
        }),
      })
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ status: 'Out For Delivery', orderedShops: [] }),
      });

    const acceptRes = await deliveryPersonFirestoreService.acceptDelivery(
      'shop-001',
      'ord-1',
      '2026DEL001',
      'Ramesh',
      '6379579153'
    );
    expect(acceptRes.success).toBe(true);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'delivery_orders/ord-1',
      expect.objectContaining({ status: 'accepted', deliveryStatus: 'accepted' })
    );
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'users/shop-001/delivery_orders/ord-1',
      expect.objectContaining({ status: 'accepted', deliveryStatus: 'accepted' })
    );
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'users/shop-001/local_orders/ord-1',
      expect.objectContaining({ deliveryStatus: 'accepted' })
    );
    expect(mockAddDoc).toHaveBeenCalled();

    // Step 2: on_the_way -> delivered
    mockGetDoc
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          id: 'ord-1',
          orderId: 'KADAI-820981',
          orderDocId: 'ord-1',
          shopId: 'shop-001',
          subCollection: 'local_orders',
          customerUid: 'cust-1',
          customerName: 'Ebineser',
          deliveryAddress: 'Sattur',
          assignedStaffId: '2026DEL001',
          assignedStaffName: 'Ramesh',
          status: 'on_the_way',
          statusHistory: [],
        }),
      })
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ status: 'Out For Delivery', orderedShops: [] }),
      });

    const deliveredRes = await deliveryPersonFirestoreService.updateDeliveryStatus(
      'shop-001',
      'ord-1',
      '2026DEL001',
      'Delivered',
      'Handed over to Ebineser',
      'Ramesh'
    );
    expect(deliveredRes.success).toBe(true);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'delivery_orders/ord-1',
      expect.objectContaining({ status: 'delivered', deliveryStatus: 'delivered' })
    );
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'users/shop-001/local_orders/ord-1',
      expect.objectContaining({ status: 'Delivered', deliveryStatus: 'delivered' })
    );
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      'users/shop-001/staffs/2026DEL001',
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
