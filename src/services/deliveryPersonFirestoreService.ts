import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
} from 'firebase/firestore';
import { getFirebaseFirestore } from '../config/firebase';
import {
  HospitalDelivery,
  DeliveryStatus,
  DeliveryStatusHistoryItem,
  AvailabilityStatus,
  VALID_DELIVERY_TRANSITIONS,
} from '../types/delivery';
import { toValidDate } from '../utils/employeeAuthUtils';

export interface IncomingDeliveryAlert {
  deliveryId: string;
  humanCode: string;
  packageDescription: string;
  receiverName: string;
  deliveryAddress: string;
}

async function createHospitalNotification(
  hospitalId: string,
  params: {
    title: string;
    message: string;
    priority: 'normal' | 'high';
    relatedRecordId: string;
  }
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const notifId = `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const notifRef = doc(db, 'hospitals', hospitalId, 'notifications', notifId);
    await setDoc(notifRef, {
      id: notifId,
      hospitalId,
      title: params.title,
      message: params.message,
      category: 'delivery',
      priority: params.priority,
      targetRoles: ['owner', 'admin', 'pharmacist', 'pharmacy_staff'],
      targetTab: 'delivery_tracking',
      relatedRecordId: params.relatedRecordId,
      isRead: false,
      readBy: [],
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    // Notification creation is non-blocking
    console.warn('Could not write hospital notification:', err);
  }
}

export const deliveryPersonFirestoreService = {
  /**
   * Real-time listener for deliveries assigned ONLY to this Delivery Person
   * inside `hospitals/{hospitalId}/deliveries`.
   */
  subscribeMyDeliveries(
    hospitalId: string,
    deliveryPersonId: string,
    onData: (deliveries: HospitalDelivery[]) => void,
    onError?: (error: Error) => void,
    onNewAssignment?: (alert: IncomingDeliveryAlert) => void
  ) {
    const db = getFirebaseFirestore();
    const deliveriesRef = collection(db, 'hospitals', hospitalId, 'deliveries');
    const q = query(deliveriesRef, where('deliveryPersonId', '==', deliveryPersonId));

    let isInitialSnapshot = true;

    return onSnapshot(
      q,
      (snapshot) => {
        const list: HospitalDelivery[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as HospitalDelivery;
          if (data.deliveryPersonId === deliveryPersonId) {
            list.push({
              ...data,
              id: docSnap.id,
            });
          }
        });

        // Sort descending by updatedAt || createdAt (same as Website DeliveryPersonDashboard)
        list.sort((a, b) => {
          const timeB = toValidDate(b.updatedAt || b.createdAt).getTime();
          const timeA = toValidDate(a.updatedAt || a.createdAt).getTime();
          return timeB - timeA;
        });

        if (!isInitialSnapshot && onNewAssignment) {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const d = change.doc.data() as HospitalDelivery;
              if (d.status === 'Assigned' && d.deliveryPersonId === deliveryPersonId) {
                onNewAssignment({
                  deliveryId: change.doc.id,
                  humanCode: d.deliveryId || change.doc.id,
                  packageDescription: d.packageDescription || 'Hospital Medical Delivery',
                  receiverName: d.receiverName || 'Patient / Receiver',
                  deliveryAddress: d.deliveryAddress || '',
                });
              }
            }
          });
        }
        isInitialSnapshot = false;

        onData(list);
      },
      (err) => {
        console.warn('Error subscribing to hospital deliveries:', err);
        if (onError) onError(err);
      }
    );
  },

  /**
   * Real-time listener for a single delivery document
   */
  subscribeDeliveryById(
    hospitalId: string,
    deliveryDocId: string,
    expectedDeliveryPersonId: string,
    onData: (delivery: HospitalDelivery | null) => void,
    onError?: (error: Error) => void
  ) {
    const db = getFirebaseFirestore();
    const docRef = doc(db, 'hospitals', hospitalId, 'deliveries', deliveryDocId);

    return onSnapshot(
      docRef,
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        const data = snap.data() as HospitalDelivery;
        // Strict authorization guard: never expose another rider's delivery
        if (data.deliveryPersonId !== expectedDeliveryPersonId) {
          onData(null);
          return;
        }
        onData({ ...data, id: snap.id });
      },
      (err) => {
        console.warn('Error listening to delivery detail:', err);
        if (onError) onError(err);
      }
    );
  },

  /**
   * 1. Accept Assigned Delivery (Assigned -> Accepted)
   * Mirrors `firestoreService.acceptDelivery` on Hospital Website
   */
  async acceptDelivery(
    hospitalId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    actorName?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const db = getFirebaseFirestore();
      const docRef = doc(db, 'hospitals', hospitalId, 'deliveries', deliveryDocId);
      const snap = await getDoc(docRef);

      if (!snap.exists()) {
        return { success: false, error: 'Delivery record not found.' };
      }

      const delivery = snap.data() as HospitalDelivery;

      if (delivery.deliveryPersonId !== deliveryPersonId) {
        return {
          success: false,
          error: 'Unauthorized: You are not the assigned delivery person for this delivery.',
        };
      }

      if (delivery.status !== 'Assigned') {
        return {
          success: false,
          error: `Invalid transition: Cannot accept a delivery with status "${delivery.status}".`,
        };
      }

      const now = new Date().toISOString();
      const historyItem: DeliveryStatusHistoryItem = {
        status: 'Accepted',
        timestamp: now,
        updatedBy: deliveryPersonId,
        updatedByName: actorName || delivery.deliveryPersonName,
        notes: 'Delivery accepted by delivery partner',
      };

      await updateDoc(docRef, {
        status: 'Accepted',
        acceptedAt: now,
        updatedAt: now,
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      });

      await createHospitalNotification(hospitalId, {
        title: 'Delivery Order ACCEPTED',
        message: `Order #${delivery.deliveryId || deliveryDocId} accepted by ${actorName || delivery.deliveryPersonName}.`,
        priority: 'high',
        relatedRecordId: deliveryDocId,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to accept delivery.' };
    }
  },

  /**
   * 2. Reject/Decline Assigned Delivery (Assigned -> Rejected)
   * Mirrors `firestoreService.rejectDelivery` on Hospital Website
   */
  async rejectDelivery(
    hospitalId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    rejectionReason: string,
    actorName?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const db = getFirebaseFirestore();
      const docRef = doc(db, 'hospitals', hospitalId, 'deliveries', deliveryDocId);
      const snap = await getDoc(docRef);

      if (!snap.exists()) {
        return { success: false, error: 'Delivery record not found.' };
      }

      const delivery = snap.data() as HospitalDelivery;

      if (delivery.deliveryPersonId !== deliveryPersonId) {
        return {
          success: false,
          error: 'Unauthorized: You are not the assigned delivery person for this delivery.',
        };
      }

      if (delivery.status !== 'Assigned') {
        return {
          success: false,
          error: `Invalid transition: Cannot reject a delivery that is already ${delivery.status}.`,
        };
      }

      const cleanReason = rejectionReason.trim() || 'Unavailable at this time';
      const now = new Date().toISOString();
      const historyItem: DeliveryStatusHistoryItem = {
        status: 'Rejected',
        timestamp: now,
        updatedBy: deliveryPersonId,
        updatedByName: actorName || delivery.deliveryPersonName,
        notes: `Declined by delivery partner: ${cleanReason}`,
      };

      await updateDoc(docRef, {
        status: 'Rejected',
        rejectionReason: cleanReason,
        updatedAt: now,
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      });

      // Free the delivery person back to available
      try {
        await updateDoc(doc(db, 'hospitals', hospitalId, 'employees', deliveryPersonId), {
          availabilityStatus: 'available',
          lastAvailabilityUpdate: now,
        });
      } catch (e) {
        console.warn('Could not update availability after reject:', e);
      }

      await createHospitalNotification(hospitalId, {
        title: 'Delivery Assignment Declined',
        message: `Order #${delivery.deliveryId || deliveryDocId} declined by ${actorName || delivery.deliveryPersonName}: ${cleanReason}`,
        priority: 'high',
        relatedRecordId: deliveryDocId,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to decline delivery.' };
    }
  },

  /**
   * 3. Sequential Delivery Status Progression (Accepted -> Collected -> On the Way -> Delivered)
   * Mirrors `firestoreService.updateDeliveryStatus` on Hospital Website
   */
  async updateDeliveryStatus(
    hospitalId: string,
    deliveryDocId: string,
    deliveryPersonId: string,
    nextStatus: DeliveryStatus,
    notes?: string,
    actorName?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const db = getFirebaseFirestore();
      const docRef = doc(db, 'hospitals', hospitalId, 'deliveries', deliveryDocId);
      const snap = await getDoc(docRef);

      if (!snap.exists()) {
        return { success: false, error: 'Delivery record not found.' };
      }

      const delivery = snap.data() as HospitalDelivery;

      if (delivery.deliveryPersonId !== deliveryPersonId) {
        return {
          success: false,
          error: 'Unauthorized: Only the assigned delivery person can update this delivery.',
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

      const now = new Date().toISOString();
      const defaultNote =
        nextStatus === 'Collected'
          ? 'Package collected from hospital dispatch'
          : nextStatus === 'On the Way'
          ? `On the way to ${delivery.deliveryAddress}`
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

      const updates: Record<string, any> = {
        status: nextStatus,
        updatedAt: now,
        statusHistory: [...(delivery.statusHistory || []), historyItem],
      };

      if (nextStatus === 'Collected') {
        updates.collectedAt = now;
      } else if (nextStatus === 'On the Way') {
        updates.onTheWayAt = now;
      } else if (nextStatus === 'Delivered') {
        updates.deliveredAt = now;
      }

      await updateDoc(docRef, updates);

      // When delivered, free delivery person back to 'available'
      if (nextStatus === 'Delivered') {
        try {
          await updateDoc(doc(db, 'hospitals', hospitalId, 'employees', delivery.deliveryPersonId), {
            availabilityStatus: 'available',
            lastAvailabilityUpdate: now,
          });
        } catch (e) {
          console.warn('Could not reset availability after delivery:', e);
        }
      }

      await createHospitalNotification(hospitalId, {
        title: `Delivery Order ${nextStatus.toUpperCase()}`,
        message: `Order #${delivery.deliveryId || deliveryDocId} updated to "${nextStatus}" by ${actorName || delivery.deliveryPersonName}.`,
        priority: nextStatus === 'Delivered' ? 'normal' : 'high',
        relatedRecordId: deliveryDocId,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update delivery status.' };
    }
  },

  /**
   * 4. Update Delivery Person Availability Status ('available' | 'busy' | 'offline')
   * Stored directly on `hospitals/{hospitalId}/employees/{employeeId}` matching website
   */
  async updateAvailabilityStatus(
    hospitalId: string,
    employeeId: string,
    status: AvailabilityStatus
  ): Promise<void> {
    const db = getFirebaseFirestore();
    const empRef = doc(db, 'hospitals', hospitalId, 'employees', employeeId);
    await updateDoc(empRef, {
      availabilityStatus: status,
      lastAvailabilityUpdate: new Date().toISOString(),
    });
  },
};
