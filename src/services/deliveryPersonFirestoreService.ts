import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirebaseFirestore } from '../config/firebase';
import {
  HospitalDelivery,
  DeliveryStatus,
  DeliveryStatusHistoryItem,
  AvailabilityStatus,
  VALID_DELIVERY_TRANSITIONS,
} from '../types/delivery';
import {
  toValidDate,
  mapFirestoreDeliveryStatus,
  toFirestoreDeliveryStatus,
  normalizePhoneLast10,
} from '../utils/employeeAuthUtils';

export interface IncomingDeliveryAlert {
  deliveryId: string;
  humanCode: string;
  packageDescription: string;
  receiverName: string;
  deliveryAddress: string;
}

function buildPackageDescription(data: Record<string, any>): string {
  if (data.packageDescription && String(data.packageDescription).trim()) {
    return String(data.packageDescription).trim();
  }
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) {
    return data.shopName ? `${data.shopName} Order` : 'Online Store Delivery';
  }
  const summary = items
    .slice(0, 3)
    .map((it: any) => {
      const name = String(it?.itemName || it?.name || 'Item').trim();
      const qty = Number(it?.qty ?? it?.quantity ?? 1) || 1;
      return `${name} ×${qty}`;
    })
    .join(', ');
  return items.length > 3 ? `${summary} +${items.length - 3} more` : summary;
}

function buildMapsUrl(address?: string, lat?: number | null, lng?: number | null): string {
  if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return `https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}`;
  }
  const clean = String(address || '').trim();
  if (!clean || clean === 'Address not provided') return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export function normalizeDeliveryOrder(docId: string, raw: Record<string, any>): HospitalDelivery {
  const shopId = String(raw.shopId || raw.hospitalId || '');
  const assignedId = String(raw.assignedStaffId || raw.deliveryPersonId || '');
  const assignedName = String(raw.assignedStaffName || raw.deliveryPersonName || 'Delivery Partner');
  const assignedPhone = String(raw.assignedStaffPhone || raw.deliveryPersonPhone || '');
  const orderCode = raw.orderId ? `#${String(raw.orderId).replace(/^#/, '')}` : raw.deliveryId || `#${docId.slice(-6).toUpperCase()}`;
  const deliveryAddress = String(raw.deliveryAddress || 'Address not provided');
  const dLat = raw.deliveryLatitude ?? null;
  const dLng = raw.deliveryLongitude ?? null;
  const sLat = raw.shopLatitude ?? null;
  const sLng = raw.shopLongitude ?? null;

  return {
    ...raw,
    id: docId,
    hospitalId: shopId,
    shopId,
    shopName: String(raw.shopName || 'Store Pickup'),
    shopAddress: String(raw.shopAddress || ''),
    shopPhone: String(raw.shopPhone || ''),
    shopLatitude: sLat,
    shopLongitude: sLng,
    shopMapUrl: raw.shopMapUrl || buildMapsUrl(raw.shopAddress || raw.shopName, sLat, sLng),
    deliveryId: orderCode,
    orderId: String(raw.orderId || docId),
    orderDocId: String(raw.orderDocId || docId),
    deliveryPersonId: assignedId,
    deliveryPersonName: assignedName,
    deliveryPersonPhone: assignedPhone,
    assignedStaffId: assignedId,
    assignedStaffName: assignedName,
    assignedStaffPhone: assignedPhone,
    deliveryPersonCode: raw.deliveryPersonCode || assignedId,
    deliveryAddress,
    deliveryLatitude: dLat,
    deliveryLongitude: dLng,
    customerMapUrl: raw.customerMapUrl || buildMapsUrl(deliveryAddress, dLat, dLng),
    receiverName: String(raw.customerName || raw.receiverName || 'Customer'),
    receiverContact: String(raw.customerPhone || raw.receiverContact || ''),
    customerName: String(raw.customerName || raw.receiverName || 'Customer'),
    customerPhone: String(raw.customerPhone || raw.receiverContact || ''),
    customerUid: String(raw.customerUid || ''),
    items: Array.isArray(raw.items) ? raw.items : [],
    itemCount: Number(raw.itemCount || (Array.isArray(raw.items) ? raw.items.length : 0)),
    totalAmount: Number(raw.totalAmount ?? raw.total ?? 0) || 0,
    paymentMode: String(raw.paymentMode || 'COD').toUpperCase(),
    paymentStatus: String(
      raw.paymentStatus || (String(raw.paymentMode || 'COD').toUpperCase() === 'COD' ? 'collect_cash' : 'paid')
    ),
    packageDescription: buildPackageDescription(raw),
    status: mapFirestoreDeliveryStatus(raw.status),
    deliveryStatus: String(raw.deliveryStatus || raw.status || 'assigned'),
    assignedAt: raw.assignedAt || raw.createdAt || '',
    statusHistory: Array.isArray(raw.statusHistory) ? raw.statusHistory : [],
    createdAt: raw.createdAt || raw.assignedAt || '',
    updatedAt: raw.updatedAt || raw.assignedAt || raw.createdAt || '',
  };
}

function isAssignedToDeliveryPartner(
  data: Record<string, any>,
  staffId: string,
  staffPhone?: string
): boolean {
  const recId = String(data.assignedStaffId || data.deliveryPersonId || '').trim().toUpperCase();
  const targetId = String(staffId || '').trim().toUpperCase();
  if (recId && targetId && recId === targetId) return true;

  const targetPhone = normalizePhoneLast10(staffPhone);
  const recPhone = normalizePhoneLast10(data.assignedStaffPhone || data.deliveryPersonPhone);
  if (targetPhone && recPhone && targetPhone === recPhone) return true;

  return false;
}

async function createShopOwnerNotification(
  shopId: string,
  params: {
    title: string;
    message: string;
    orderId: string;
    status: string;
  }
): Promise<void> {
  if (!shopId) return;
  try {
    const db = getFirebaseFirestore();
    await addDoc(collection(db, 'users', shopId, 'owner_notifications'), {
      type: 'delivery_update',
      title: params.title,
      body: params.message,
      orderId: params.orderId,
      deliveryStatus: params.status,
      isRead: false,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking
    console.warn('Could not write shop owner notification:', err);
  }
}

async function syncPosAndCustomerOrder(
  delivery: HospitalDelivery,
  posUpdates: Record<string, any>,
  customerUpdates: Record<string, any>,
  customerNotification?: { title: string; message: string; type: string }
): Promise<void> {
  const db = getFirebaseFirestore();
  const shopId = delivery.shopId || delivery.hospitalId;
  const orderId = delivery.orderDocId || delivery.id;

  // 1. Update POS shop order (`local_orders`, `global_orders`, or fallback `orders`)
  if (shopId && orderId) {
    const primarySubCol =
      delivery.subCollection ||
      (delivery.orderMode === 'global' ? 'global_orders' : 'local_orders');
    const subColCandidates = Array.from(
      new Set([primarySubCol, 'local_orders', 'global_orders', 'orders'])
    );

    for (const subCol of subColCandidates) {
      try {
        await updateDoc(doc(db, 'users', shopId, subCol, orderId), {
          ...posUpdates,
          updatedAt: serverTimestamp(),
        });
        break;
      } catch {
        // Try next candidate if doc isn't in this subcollection
      }
    }
  }

  // 2. Update Customer order (`customers/{customerUid}/orders/{orderId}`)
  const customerUid = delivery.customerUid;
  if (customerUid && orderId) {
    try {
      const custRef = doc(db, 'customers', customerUid, 'orders', orderId);
      const custSnap = await getDoc(custRef);
      if (custSnap.exists()) {
        const cData = custSnap.data() || {};
        const nextStatus = customerUpdates.status || cData.status;
        const updatedShops = Array.isArray(cData.orderedShops)
          ? cData.orderedShops.map((shop: any) =>
              shop?.shopId === shopId ? { ...shop, status: nextStatus } : shop
            )
          : cData.orderedShops;
        await updateDoc(custRef, {
          ...customerUpdates,
          ...(Array.isArray(updatedShops) ? { orderedShops: updatedShops } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Customer order sync notice:', err);
    }

    if (customerNotification) {
      try {
        await addDoc(collection(db, 'customers', customerUid, 'notifications'), {
          title: customerNotification.title,
          message: customerNotification.message,
          orderId,
          type: customerNotification.type,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Customer notification notice:', err);
      }
    }
  }
}

async function fetchDeliveryRecord(
  shopId: string,
  deliveryDocId: string
): Promise<{ raw: Record<string, any>; normalized: HospitalDelivery } | null> {
  const db = getFirebaseFirestore();
  try {
    const globalSnap = await getDoc(doc(db, 'delivery_orders', deliveryDocId));
    if (globalSnap.exists()) {
      const raw = globalSnap.data() as Record<string, any>;
      return { raw, normalized: normalizeDeliveryOrder(globalSnap.id, raw) };
    }
  } catch {
    // Fallback to shop-level delivery_orders
  }

  if (shopId) {
    const shopSnap = await getDoc(doc(db, 'users', shopId, 'delivery_orders', deliveryDocId));
    if (shopSnap.exists()) {
      const raw = shopSnap.data() as Record<string, any>;
      return { raw, normalized: normalizeDeliveryOrder(shopSnap.id, raw) };
    }
  }

  return null;
}

async function writeDeliveryDocUpdates(
  shopId: string,
  deliveryDocId: string,
  updates: Record<string, any>
): Promise<void> {
  const db = getFirebaseFirestore();
  let primarySucceeded = false;

  try {
    await updateDoc(doc(db, 'delivery_orders', deliveryDocId), updates);
    primarySucceeded = true;
  } catch (err) {
    console.warn('Global delivery_orders update notice:', err);
  }

  if (shopId) {
    try {
      await updateDoc(doc(db, 'users', shopId, 'delivery_orders', deliveryDocId), updates);
      primarySucceeded = true;
    } catch (err) {
      if (!primarySucceeded) {
        throw err;
      }
    }
  }

  if (!primarySucceeded) {
    throw new Error('Could not update delivery order in Firestore.');
  }
}

export const deliveryPersonFirestoreService = {
  /**
   * Real-time listener combining global `delivery_orders` and shop-scoped `users/{shopId}/delivery_orders`
   * so orders dispatched from BOTH Kadai-webApp and Upstagekadai Mobile POS arrive instantaneously.
   */
  subscribeMyDeliveries(
    shopId: string,
    deliveryPersonId: string,
    onData: (deliveries: HospitalDelivery[]) => void,
    onError?: (error: Error) => void,
    onNewAssignment?: (alert: IncomingDeliveryAlert) => void,
    deliveryPersonPhone?: string
  ) {
    const db = getFirebaseFirestore();
    const globalRef = collection(db, 'delivery_orders');
    const globalQuery = query(globalRef, where('assignedStaffId', '==', deliveryPersonId));
    const shopOrdersRef = shopId ? collection(db, 'users', shopId, 'delivery_orders') : null;

    let globalMap = new Map<string, HospitalDelivery>();
    let shopMap = new Map<string, HospitalDelivery>();
    let knownAssignedIds = new Set<string>();
    let initialGlobalDone = false;
    let initialShopDone = !shopOrdersRef;

    const emitMerged = () => {
      const merged = new Map<string, HospitalDelivery>();
      shopMap.forEach((v, k) => merged.set(k, v));
      globalMap.forEach((v, k) => merged.set(k, v));

      const list = Array.from(merged.values());
      list.sort((a, b) => {
        const timeB = toValidDate(b.updatedAt || b.assignedAt || b.createdAt).getTime();
        const timeA = toValidDate(a.updatedAt || a.assignedAt || a.createdAt).getTime();
        return timeB - timeA;
      });
      onData(list);
    };

    const unsubGlobal = onSnapshot(
      globalQuery,
      (snapshot) => {
        const nextMap = new Map<string, HospitalDelivery>();
        snapshot.forEach((docSnap) => {
          const raw = docSnap.data() as Record<string, any>;
          if (isAssignedToDeliveryPartner(raw, deliveryPersonId, deliveryPersonPhone)) {
            const norm = normalizeDeliveryOrder(docSnap.id, raw);
            nextMap.set(docSnap.id, norm);
            if (!initialGlobalDone && norm.status === 'Assigned' && !knownAssignedIds.has(docSnap.id)) {
              knownAssignedIds.add(docSnap.id);
              if (onNewAssignment) {
                onNewAssignment({
                  deliveryId: docSnap.id,
                  humanCode: norm.deliveryId,
                  packageDescription: norm.packageDescription || 'New Online Order',
                  receiverName: norm.receiverName,
                  deliveryAddress: norm.deliveryAddress,
                });
              }
            } else if (initialGlobalDone && norm.status === 'Assigned') {
              knownAssignedIds.add(docSnap.id);
            }
          }
        });
        initialGlobalDone = true;
        globalMap = nextMap;
        emitMerged();
      },
      (err) => {
        console.warn('Global delivery_orders listener notice:', err?.message);
        initialGlobalDone = true;
        if (!shopOrdersRef && onError) onError(err);
      }
    );

    let unsubShop = () => {};
    if (shopOrdersRef) {
      unsubShop = onSnapshot(
        shopOrdersRef,
        (snapshot) => {
          const nextMap = new Map<string, HospitalDelivery>();
          snapshot.forEach((docSnap) => {
            const raw = docSnap.data() as Record<string, any>;
            if (isAssignedToDeliveryPartner(raw, deliveryPersonId, deliveryPersonPhone)) {
              const norm = normalizeDeliveryOrder(docSnap.id, raw);
              nextMap.set(docSnap.id, norm);
              if (!initialShopDone && norm.status === 'Assigned' && !knownAssignedIds.has(docSnap.id)) {
                knownAssignedIds.add(docSnap.id);
                if (onNewAssignment) {
                  onNewAssignment({
                    deliveryId: docSnap.id,
                    humanCode: norm.deliveryId,
                    packageDescription: norm.packageDescription || 'New Online Order',
                    receiverName: norm.receiverName,
                    deliveryAddress: norm.deliveryAddress,
                  });
                }
              } else if (initialShopDone && norm.status === 'Assigned') {
                knownAssignedIds.add(docSnap.id);
              }
            }
          });
          initialShopDone = true;
          shopMap = nextMap;
          emitMerged();
        },
        (err) => {
          console.warn('Shop delivery_orders listener notice:', err?.message);
          initialShopDone = true;
          if (onError) onError(err);
        }
      );
    }

    return () => {
      unsubGlobal();
      unsubShop();
    };
  },

  /**
   * Real-time listener for a single delivery order
   */
  subscribeDeliveryById(
    shopId: string,
    deliveryDocId: string,
    expectedDeliveryPersonId: string,
    onData: (delivery: HospitalDelivery | null) => void,
    onError?: (error: Error) => void,
    expectedPhone?: string
  ) {
    const db = getFirebaseFirestore();
    const targetRef = shopId
      ? doc(db, 'users', shopId, 'delivery_orders', deliveryDocId)
      : doc(db, 'delivery_orders', deliveryDocId);

    return onSnapshot(
      targetRef,
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        const raw = snap.data() as Record<string, any>;
        if (!isAssignedToDeliveryPartner(raw, expectedDeliveryPersonId, expectedPhone)) {
          onData(null);
          return;
        }
        onData(normalizeDeliveryOrder(snap.id, raw));
      },
      (err) => {
        console.warn('Error listening to delivery detail:', err);
        if (onError) onError(err);
      }
    );
  },

  /**
   * 1. Accept Assigned Delivery (Assigned -> Accepted)
   */
  async acceptDelivery(
    shopId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    actorName?: string,
    deliveryPersonPhone?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const fetched = await fetchDeliveryRecord(shopId, deliveryDocId);
      if (!fetched) {
        return { success: false, error: 'Delivery order record not found.' };
      }

      const { raw, normalized: delivery } = fetched;
      if (!isAssignedToDeliveryPartner(raw, deliveryPersonId, deliveryPersonPhone)) {
        return {
          success: false,
          error: 'Unauthorized: You are not the assigned delivery partner for this order.',
        };
      }

      if (delivery.status !== 'Assigned') {
        return {
          success: false,
          error: `Invalid transition: Cannot accept an order with status "${delivery.status}".`,
        };
      }

      const effectiveShopId = delivery.shopId || shopId;
      const now = new Date().toISOString();
      const historyItem: DeliveryStatusHistoryItem = {
        status: 'Accepted',
        timestamp: now,
        updatedBy: deliveryPersonId,
        updatedByName: actorName || delivery.deliveryPersonName,
        notes: 'Order accepted by delivery partner',
      };

      await writeDeliveryDocUpdates(effectiveShopId, deliveryDocId, {
        status: 'accepted',
        deliveryStatus: 'accepted',
        acceptedAt: now,
        updatedAt: serverTimestamp(),
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      });

      await syncPosAndCustomerOrder(
        delivery,
        { deliveryStatus: 'accepted' },
        {
          deliveryStatus: 'accepted',
          deliveryBoyName: actorName || delivery.deliveryPersonName,
          deliveryBoyPhone: deliveryPersonPhone || delivery.deliveryPersonPhone || '',
        }
      );

      await createShopOwnerNotification(effectiveShopId, {
        title: `🛵 Order Accepted • ${delivery.deliveryId}`,
        message: `${actorName || delivery.deliveryPersonName} accepted delivery for ${delivery.receiverName}.`,
        orderId: delivery.orderDocId || deliveryDocId,
        status: 'accepted',
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to accept delivery.' };
    }
  },

  /**
   * 2. Decline Assigned Delivery (Assigned -> Rejected)
   */
  async rejectDelivery(
    shopId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    rejectionReason: string,
    actorName?: string,
    deliveryPersonPhone?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const fetched = await fetchDeliveryRecord(shopId, deliveryDocId);
      if (!fetched) {
        return { success: false, error: 'Delivery order record not found.' };
      }

      const { raw, normalized: delivery } = fetched;
      if (!isAssignedToDeliveryPartner(raw, deliveryPersonId, deliveryPersonPhone)) {
        return {
          success: false,
          error: 'Unauthorized: You are not the assigned delivery partner for this order.',
        };
      }

      if (delivery.status !== 'Assigned') {
        return {
          success: false,
          error: `Invalid transition: Cannot decline an order that is already ${delivery.status}.`,
        };
      }

      const effectiveShopId = delivery.shopId || shopId;
      const cleanReason = rejectionReason.trim() || 'Unavailable at this time';
      const now = new Date().toISOString();
      const historyItem: DeliveryStatusHistoryItem = {
        status: 'Rejected',
        timestamp: now,
        updatedBy: deliveryPersonId,
        updatedByName: actorName || delivery.deliveryPersonName,
        notes: `Declined by delivery partner: ${cleanReason}`,
      };

      await writeDeliveryDocUpdates(effectiveShopId, deliveryDocId, {
        status: 'rejected',
        deliveryStatus: 'rejected',
        rejectionReason: cleanReason,
        updatedAt: serverTimestamp(),
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      });

      // Reset POS order to Packed + deliveryStatus: 'rejected' so owner can immediately Reassign
      await syncPosAndCustomerOrder(
        delivery,
        {
          status: 'Packed',
          deliveryStatus: 'rejected',
          deliveryRejectionReason: cleanReason,
        },
        {
          deliveryStatus: 'rejected',
        }
      );

      if (effectiveShopId && deliveryPersonId) {
        const db = getFirebaseFirestore();
        try {
          await updateDoc(doc(db, 'users', effectiveShopId, 'staffs', deliveryPersonId), {
            availabilityStatus: 'available',
            lastAvailabilityUpdate: now,
          });
        } catch {}
      }

      await createShopOwnerNotification(effectiveShopId, {
        title: `⚠️ Delivery Declined • ${delivery.deliveryId}`,
        message: `${actorName || delivery.deliveryPersonName} declined order (${cleanReason}). Please reassign.`,
        orderId: delivery.orderDocId || deliveryDocId,
        status: 'rejected',
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to decline delivery.' };
    }
  },

  /**
   * 3. Sequential Delivery Status Progression (Accepted -> Collected -> On the Way -> Delivered)
   * Synchronizes real-time updates to `delivery_orders`, POS `local_orders`/`global_orders`, and Customer tracking.
   */
  async updateDeliveryStatus(
    shopId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    nextStatus: DeliveryStatus,
    notes?: string,
    actorName?: string,
    deliveryPersonPhone?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const fetched = await fetchDeliveryRecord(shopId, deliveryDocId);
      if (!fetched) {
        return { success: false, error: 'Delivery order record not found.' };
      }

      const { raw, normalized: delivery } = fetched;
      if (!isAssignedToDeliveryPartner(raw, deliveryPersonId, deliveryPersonPhone)) {
        return {
          success: false,
          error: 'Unauthorized: Only the assigned delivery partner can update this order.',
        };
      }

      if (delivery.status === 'Delivered') {
        return {
          success: false,
          error: 'Delivery has already been completed and confirmed.',
        };
      }

      const allowed = VALID_DELIVERY_TRANSITIONS[delivery.status] || [];
      if (!allowed.includes(nextStatus)) {
        return {
          success: false,
          error: `Invalid status transition: Cannot change status from "${delivery.status}" to "${nextStatus}". Next expected status is "${allowed.join(' or ')}".`,
        };
      }

      const effectiveShopId = delivery.shopId || shopId;
      const now = new Date().toISOString();
      const defaultNote =
        nextStatus === 'Collected'
          ? `Order picked up from ${delivery.shopName || 'Store'}`
          : nextStatus === 'On the Way'
          ? `Out for delivery to ${delivery.deliveryAddress}`
          : nextStatus === 'Delivered'
          ? `Delivered and handed over to ${delivery.receiverName}`
          : `Status updated to ${nextStatus}`;

      const historyItem: DeliveryStatusHistoryItem = {
        status: nextStatus,
        timestamp: now,
        updatedBy: deliveryPersonId,
        updatedByName: actorName || delivery.deliveryPersonName,
        notes: notes?.trim() || defaultNote,
      };

      const firestoreStatus = toFirestoreDeliveryStatus(nextStatus);
      const updates: Record<string, any> = {
        status: firestoreStatus,
        deliveryStatus: firestoreStatus,
        updatedAt: serverTimestamp(),
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      };

      const posUpdates: Record<string, any> = { deliveryStatus: firestoreStatus };
      const customerUpdates: Record<string, any> = { deliveryStatus: firestoreStatus };
      let customerNotification: { title: string; message: string; type: string } | undefined;

      if (nextStatus === 'Collected') {
        updates.collectedAt = now;
        posUpdates.status = 'Out For Delivery';
        customerUpdates.status = 'Out For Delivery';
      } else if (nextStatus === 'On the Way') {
        updates.onTheWayAt = now;
        posUpdates.status = 'Out For Delivery';
        customerUpdates.status = 'Out For Delivery';
        customerNotification = {
          title: '🛵 Rider is On the Way!',
          message: `${actorName || delivery.deliveryPersonName} picked up your order ${delivery.deliveryId} from ${delivery.shopName || 'store'} and is heading to your location.`,
          type: 'order_on_the_way',
        };
      } else if (nextStatus === 'Delivered') {
        updates.deliveredAt = now;
        updates.handoverNotes = notes?.trim() || defaultNote;
        posUpdates.status = 'Delivered';
        posUpdates.deliveredAt = serverTimestamp();
        customerUpdates.status = 'Delivered';
        customerUpdates.deliveredAt = serverTimestamp();
        customerNotification = {
          title: '🎉 Order Delivered!',
          message: `Your order ${delivery.deliveryId} from ${delivery.shopName || 'our store'} has been delivered. Thank you!`,
          type: 'order_delivered',
        };
      }

      await writeDeliveryDocUpdates(effectiveShopId, deliveryDocId, updates);
      await syncPosAndCustomerOrder(delivery, posUpdates, customerUpdates, customerNotification);

      if (nextStatus === 'Delivered' && effectiveShopId && deliveryPersonId) {
        const db = getFirebaseFirestore();
        try {
          await updateDoc(doc(db, 'users', effectiveShopId, 'staffs', deliveryPersonId), {
            availabilityStatus: 'available',
            lastAvailabilityUpdate: now,
          });
        } catch {}
      }

      await createShopOwnerNotification(effectiveShopId, {
        title: `📦 ${delivery.deliveryId} • ${nextStatus}`,
        message: `${actorName || delivery.deliveryPersonName} marked order "${nextStatus}".`,
        orderId: delivery.orderDocId || deliveryDocId,
        status: firestoreStatus,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update delivery status.' };
    }
  },

  /**
   * 4. Update Delivery Partner Availability Status ('available' | 'busy' | 'offline')
   */
  async updateAvailabilityStatus(
    shopId: string,
    staffId: string,
    status: AvailabilityStatus
  ): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();
    if (shopId) {
      await updateDoc(doc(db, 'users', shopId, 'staffs', staffId), {
        availabilityStatus: status,
        lastAvailabilityUpdate: now,
      });
    }
    try {
      await updateDoc(doc(db, 'staffs', staffId), {
        availabilityStatus: status,
        lastAvailabilityUpdate: now,
      });
    } catch {}
  },
};
