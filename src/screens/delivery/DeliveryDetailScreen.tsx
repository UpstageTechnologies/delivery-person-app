import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  TextInput,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors } from '../../theme/colors';
import { spacing, shadows } from '../../theme/spacing';
import { HospitalDelivery, DeliveryStatus } from '../../types/delivery';
import { deliveryPersonFirestoreService } from '../../services/deliveryPersonFirestoreService';
import { useDeliveryAuth } from '../../context/DeliveryAuthContext';
import { ConfirmDeliveryModal } from './ConfirmDeliveryModal';
import { formatDateTime } from '../../utils/employeeAuthUtils';
import {
  ArrowLeft,
  Package,
  PhoneCall,
  MapPin,
  User,
  Clock,
  CheckCircle2,
  XCircle,
  Truck,
  Navigation,
  ArrowRight,
  Building2,
} from 'lucide-react-native';

const STEP_ORDER: DeliveryStatus[] = ['Assigned', 'Accepted', 'Collected', 'On the Way', 'Delivered'];

function getStatusColors(status: DeliveryStatus) {
  switch (status) {
    case 'Delivered':
      return { bg: colors.deliveredBg, text: colors.deliveredText, border: colors.deliveredBorder };
    case 'On the Way':
      return { bg: colors.onTheWayBg, text: colors.onTheWayText, border: colors.onTheWayBorder };
    case 'Collected':
      return { bg: colors.collectedBg, text: colors.collectedText, border: colors.collectedBorder };
    case 'Accepted':
      return { bg: colors.acceptedBg, text: colors.acceptedText, border: colors.acceptedBorder };
    case 'Assigned':
      return { bg: colors.assignedBg, text: colors.assignedText, border: colors.assignedBorder };
    default:
      return { bg: colors.rejectedBg, text: colors.rejectedText, border: colors.rejectedBorder };
  }
}

export const DeliveryDetailScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, hospital } = useDeliveryAuth();

  const { deliveryId, delivery: initialDelivery } = route.params || {};

  const [delivery, setDelivery] = useState<HospitalDelivery | null>(initialDelivery || null);
  const [loading, setLoading] = useState(!initialDelivery);
  const [actionLoading, setActionLoading] = useState(false);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const hospitalId = user?.hospitalId || '';
  const deliveryPersonId = user?.id || '';
  const deliveryPersonPhone = user?.phone || user?.mobile || '';
  const deliveryPersonName = user?.name || 'Delivery Partner';

  useEffect(() => {
    if (!deliveryId || !hospitalId || !deliveryPersonId) return;

    const unsub = deliveryPersonFirestoreService.subscribeDeliveryById(
      initialDelivery?.shopId || hospitalId,
      deliveryId,
      deliveryPersonId,
      (data) => {
        setDelivery(data);
        setLoading(false);
      },
      () => setLoading(false),
      deliveryPersonPhone
    );

    return () => unsub();
  }, [deliveryId, hospitalId, deliveryPersonId, deliveryPersonPhone, initialDelivery?.shopId]);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading delivery order details...</Text>
      </View>
    );
  }

  if (!delivery) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top }]}>
        <Text style={styles.notFoundTitle}>Delivery Not Available</Text>
        <Text style={styles.loadingText}>
          This delivery record was not found or is not assigned to your account.
        </Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backFallbackBtn}>
          <Text style={styles.backFallbackText}>Back to Deliveries</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleCall = (number: string) => {
    const clean = (number || '').replace(/[^0-9+]/g, '');
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {
      Alert.alert('Receiver Phone', `Dial: ${number}`);
    });
  };

  const handleOpenMaps = (
    address: string,
    lat?: number | null,
    lng?: number | null,
    fallbackUrl?: string
  ) => {
    let url = fallbackUrl || '';
    if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      url = `https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}`;
    } else if (!url && address && address !== 'Address not provided') {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
    }
    if (!url) {
      Alert.alert('Location Unavailable', 'No address or GPS coordinates available.');
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Location Address', address || url);
    });
  };

  const handleAccept = async () => {
    setActionLoading(true);
    try {
      const res = await deliveryPersonFirestoreService.acceptDelivery(
        delivery.shopId || hospitalId,
        delivery.id,
        deliveryPersonId,
        deliveryPersonName,
        deliveryPersonPhone
      );
      if (!res.success) {
        Alert.alert('Cannot Accept', res.error || 'Failed to accept delivery.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    setActionLoading(true);
    try {
      const res = await deliveryPersonFirestoreService.rejectDelivery(
        delivery.shopId || hospitalId,
        delivery.id,
        deliveryPersonId,
        rejectReason.trim() || 'Unavailable at this time',
        deliveryPersonName,
        deliveryPersonPhone
      );
      if (res.success) {
        navigation.goBack();
      } else {
        Alert.alert('Error', res.error || 'Could not decline delivery.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdvanceStatus = async (nextStatus: DeliveryStatus, notes?: string) => {
    setActionLoading(true);
    try {
      const res = await deliveryPersonFirestoreService.updateDeliveryStatus(
        delivery.shopId || hospitalId,
        delivery.id,
        deliveryPersonId,
        nextStatus,
        notes,
        deliveryPersonName,
        deliveryPersonPhone
      );
      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update delivery status.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const statusColor = getStatusColors(delivery.status);
  const currentStepIndex = STEP_ORDER.indexOf(delivery.status);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Bar */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Order {delivery.deliveryId || delivery.id}</Text>
          <Text style={styles.headerSubtitle}>
            {delivery.shopName || hospital?.hospitalName || 'Kadai Store'}
          </Text>
        </View>
        <View
          style={[
            styles.statusPill,
            { backgroundColor: statusColor.bg, borderColor: statusColor.border },
          ]}
        >
          <Text style={[styles.statusPillText, { color: statusColor.text }]}>
            {delivery.status}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Sequential Milestone Stepper (Assigned -> Accepted -> Collected -> On the Way -> Delivered) */}
        {delivery.status !== 'Rejected' && (
          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>DELIVERY MILESTONES</Text>
            <View style={styles.stepperRow}>
              {STEP_ORDER.map((step, idx) => {
                const isDone = currentStepIndex >= idx;
                return (
                  <View key={step} style={styles.stepItem}>
                    <View
                      style={[
                        styles.stepCircle,
                        isDone ? styles.stepCircleActive : styles.stepCircleInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepNum,
                          isDone ? { color: '#FFFFFF' } : { color: '#94A3B8' },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.stepLabel,
                        isDone ? { color: '#0F172A', fontWeight: '700' } : { color: '#94A3B8' },
                      ]}
                      numberOfLines={1}
                    >
                      {step}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Order Items & Payment Collection Info */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>ORDER ITEMS &amp; COLLECTION</Text>
          <View style={styles.itemRow}>
            <View style={styles.itemIconBox}>
              <Package size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemDesc}>
                {delivery.packageDescription || 'Online Store Delivery'}
              </Text>
              <Text style={styles.itemMeta}>
                Order Code: {delivery.deliveryId || delivery.id}
              </Text>
            </View>
          </View>

          {Array.isArray(delivery.items) && delivery.items.length > 0 && (
            <View style={styles.itemsListBox}>
              {delivery.items.map((it, idx) => {
                const qty = Number(it?.qty ?? it?.quantity ?? 1) || 1;
                const price = Number(it?.price ?? it?.salesPrice ?? 0) || 0;
                return (
                  <View key={idx} style={styles.itemLineRow}>
                    <Text style={styles.itemLineName} numberOfLines={1}>
                      • {it?.itemName || it?.name || 'Item'}
                    </Text>
                    <Text style={styles.itemLinePrice}>
                      {qty} × ₹{price.toFixed(2)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          <View
            style={[
              styles.paymentBanner,
              String(delivery.paymentMode || 'COD').toUpperCase() === 'COD'
                ? styles.paymentBannerCod
                : styles.paymentBannerPaid,
            ]}
          >
            <Text style={styles.paymentBannerLabel}>
              {String(delivery.paymentMode || 'COD').toUpperCase() === 'COD'
                ? '💵 Cash to Collect (COD)'
                : `✅ Prepaid (${delivery.paymentMode || 'ONLINE'})`}
            </Text>
            <Text style={styles.paymentBannerAmt}>
              ₹{Number(delivery.totalAmount || 0).toFixed(2)}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.metaGrid}>
            <View style={styles.metaRow}>
              <Text style={styles.metaKey}>Pickup Store</Text>
              <Text style={styles.metaVal}>
                {delivery.shopName || hospital?.hospitalName || 'Store Pickup'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaKey}>Assigned Rider</Text>
              <Text style={styles.metaVal}>
                {delivery.deliveryPersonName}
                {delivery.deliveryPersonCode ? ` (${delivery.deliveryPersonCode})` : ''}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaKey}>Assigned At</Text>
              <Text style={styles.metaVal}>{formatDateTime(delivery.assignedAt)}</Text>
            </View>
            {delivery.deliveredAt ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Delivered At</Text>
                <Text style={[styles.metaVal, { color: '#059669' }]}>
                  {formatDateTime(delivery.deliveredAt)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Pickup Store Location Card */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>PICKUP LOCATION (STORE)</Text>
          <View style={styles.infoBlock}>
            <View style={styles.infoLabelRow}>
              <Building2 size={13} color="#059669" />
              <Text style={styles.infoLabel}>STORE NAME &amp; ADDRESS</Text>
            </View>
            <Text style={styles.infoValueBold}>
              {delivery.shopName || hospital?.hospitalName || 'Store Pickup'}
            </Text>
            <Text style={styles.addressText}>
              {delivery.shopAddress || hospital?.address || 'Store address not configured'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {(delivery.shopAddress || delivery.shopMapUrl || delivery.shopLatitude != null) && (
                <TouchableOpacity
                  onPress={() =>
                    handleOpenMaps(
                      delivery.shopAddress || delivery.shopName || '',
                      delivery.shopLatitude,
                      delivery.shopLongitude,
                      delivery.shopMapUrl
                    )
                  }
                  style={[styles.mapsBtn, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}
                >
                  <Navigation size={13} color="#059669" />
                  <Text style={[styles.mapsBtnText, { color: '#059669' }]}>
                    Navigate to Store
                  </Text>
                </TouchableOpacity>
              )}
              {(delivery.shopPhone || hospital?.phone) ? (
                <TouchableOpacity
                  onPress={() => handleCall(delivery.shopPhone || hospital?.phone || '')}
                  style={[styles.callBtn, { backgroundColor: '#059669' }]}
                >
                  <PhoneCall size={13} color="#FFFFFF" />
                  <Text style={styles.callBtnText}>Call Store</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>

        {/* Customer & Destination Address Card */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>DROP LOCATION &amp; CUSTOMER</Text>

          <View style={styles.infoBlock}>
            <View style={styles.infoLabelRow}>
              <User size={13} color={colors.primary} />
              <Text style={styles.infoLabel}>CUSTOMER NAME</Text>
            </View>
            <Text style={styles.infoValueBold}>{delivery.receiverName}</Text>
          </View>

          <View style={styles.infoBlock}>
            <View style={styles.infoLabelRow}>
              <PhoneCall size={13} color={colors.primary} />
              <Text style={styles.infoLabel}>CUSTOMER CONTACT NUMBER</Text>
            </View>
            <View style={styles.phoneActionRow}>
              <Text style={styles.phoneText}>{delivery.receiverContact || 'N/A'}</Text>
              {delivery.receiverContact ? (
                <TouchableOpacity
                  onPress={() => handleCall(delivery.receiverContact)}
                  style={styles.callBtn}
                >
                  <PhoneCall size={13} color="#FFFFFF" />
                  <Text style={styles.callBtnText}>Call Customer</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <View style={styles.infoBlock}>
            <View style={styles.infoLabelRow}>
              <MapPin size={13} color="#E11D48" />
              <Text style={styles.infoLabel}>CUSTOMER DROP ADDRESS</Text>
            </View>
            <Text style={styles.addressText}>{delivery.deliveryAddress}</Text>
            <TouchableOpacity
              onPress={() =>
                handleOpenMaps(
                  delivery.deliveryAddress,
                  delivery.deliveryLatitude,
                  delivery.deliveryLongitude,
                  delivery.customerMapUrl
                )
              }
              style={styles.mapsBtn}
            >
              <Navigation size={13} color={colors.primary} />
              <Text style={styles.mapsBtnText}>Navigate to Customer in Maps</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Complete Delivery Status History */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>
            STATUS HISTORY ({delivery.statusHistory?.length || 0} LOGS)
          </Text>
          {(delivery.statusHistory || []).map((step, idx) => (
            <View key={idx} style={styles.timelineRow}>
              <View style={styles.timelineDot} />
              <View style={{ flex: 1 }}>
                <View style={styles.timelineTopRow}>
                  <Text style={styles.timelineStatus}>{step.status}</Text>
                  <Text style={styles.timelineTime}>{formatDateTime(step.timestamp)}</Text>
                </View>
                {step.notes ? <Text style={styles.timelineNote}>{step.notes}</Text> : null}
                {step.updatedByName ? (
                  <Text style={styles.timelineActor}>Updated by {step.updatedByName}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>

        {/* Decline Input Section (When Assigned & Decline Clicked) */}
        {delivery.status === 'Assigned' && showRejectInput && (
          <View style={styles.declineBox}>
            <Text style={styles.declineTitle}>Reason for Declining Assignment</Text>
            <TextInput
              style={styles.declineInput}
              placeholder="e.g. Currently on another delivery run"
              placeholderTextColor="#94A3B8"
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
            />
            <View style={styles.declineBtnsRow}>
              <TouchableOpacity
                onPress={() => setShowRejectInput(false)}
                style={styles.declineCancelBtn}
              >
                <Text style={styles.declineCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleReject}
                disabled={actionLoading}
                style={styles.declineConfirmBtn}
              >
                <Text style={styles.declineConfirmText}>Confirm Decline</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Sequential Action Bar */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {delivery.status === 'Assigned' && (
          <View style={styles.actionBtnRow}>
            <TouchableOpacity
              onPress={() => setShowRejectInput(true)}
              disabled={actionLoading}
              style={styles.rejectBtn}
            >
              <XCircle size={16} color="#E11D48" />
              <Text style={styles.rejectBtnText}>Decline</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleAccept}
              disabled={actionLoading}
              style={styles.acceptBtn}
            >
              {actionLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <CheckCircle2 size={17} color="#FFFFFF" />
                  <Text style={styles.primaryActionText}>Accept Assignment</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {delivery.status === 'Accepted' && (
          <TouchableOpacity
            onPress={() => handleAdvanceStatus('Collected')}
            disabled={actionLoading}
            style={[styles.primaryActionButton, { backgroundColor: '#4F46E5' }]}
          >
            {actionLoading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Package size={17} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Mark as Collected</Text>
                <ArrowRight size={17} color="#FFFFFF" />
              </>
            )}
          </TouchableOpacity>
        )}

        {delivery.status === 'Collected' && (
          <TouchableOpacity
            onPress={() => handleAdvanceStatus('On the Way')}
            disabled={actionLoading}
            style={[styles.primaryActionButton, { backgroundColor: '#9333EA' }]}
          >
            {actionLoading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Navigation size={17} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Start Delivery • On the Way</Text>
                <ArrowRight size={17} color="#FFFFFF" />
              </>
            )}
          </TouchableOpacity>
        )}

        {delivery.status === 'On the Way' && (
          <TouchableOpacity
            onPress={() => setShowConfirmModal(true)}
            disabled={actionLoading}
            style={[styles.primaryActionButton, { backgroundColor: '#059669' }]}
          >
            <CheckCircle2 size={18} color="#FFFFFF" />
            <Text style={styles.primaryActionText}>Confirm Delivered & Hand Over</Text>
          </TouchableOpacity>
        )}

        {delivery.status === 'Delivered' && (
          <View style={styles.completedBar}>
            <CheckCircle2 size={18} color="#059669" />
            <Text style={styles.completedBarText}>
              Delivered at {formatDateTime(delivery.deliveredAt)}
            </Text>
          </View>
        )}

        {delivery.status === 'Rejected' && (
          <View style={styles.rejectedBar}>
            <XCircle size={18} color="#E11D48" />
            <Text style={styles.rejectedBarText}>
              Declined: {delivery.rejectionReason || 'Unavailable'}
            </Text>
          </View>
        )}
      </View>

      <ConfirmDeliveryModal
        visible={showConfirmModal}
        delivery={delivery}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={async (notes) => {
          await handleAdvanceStatus('Delivered', notes);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  notFoundTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  backFallbackBtn: {
    marginTop: 18,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: colors.primary,
    borderRadius: 12,
  },
  backFallbackText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  content: {
    padding: spacing.md,
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    ...shadows.sm,
  },
  cardSectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepItem: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleActive: {
    backgroundColor: colors.primary,
  },
  stepCircleInactive: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepNum: {
    fontSize: 11,
    fontWeight: '800',
  },
  stepLabel: {
    fontSize: 9.5,
    textAlign: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  itemIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemDesc: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  itemMeta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  itemsListBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    gap: 5,
  },
  itemLineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  itemLineName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1E293B',
  },
  itemLinePrice: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  paymentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  paymentBannerCod: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  paymentBannerPaid: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  paymentBannerLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  paymentBannerAmt: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 2,
  },
  metaGrid: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaKey: {
    fontSize: 12,
    color: '#64748B',
  },
  metaVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
    textAlign: 'right',
  },
  infoBlock: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 12,
    gap: 6,
  },
  infoLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  infoValueBold: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  phoneActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  phoneText: {
    fontSize: 13.5,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#0F172A',
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    gap: 5,
  },
  callBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  addressText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
    lineHeight: 19,
  },
  mapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    gap: 5,
    marginTop: 2,
  },
  mapsBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    marginTop: 5,
  },
  timelineTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineStatus: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  timelineTime: {
    fontSize: 10.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#94A3B8',
  },
  timelineNote: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  timelineActor: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  declineBox: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 18,
    padding: spacing.md,
    gap: 8,
  },
  declineTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#9F1239',
  },
  declineInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 12,
    padding: 10,
    fontSize: 12.5,
    color: '#0F172A',
    minHeight: 60,
    textAlignVertical: 'top',
  },
  declineBtnsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  declineCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  declineCancelText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  declineConfirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#E11D48',
    borderRadius: 10,
  },
  declineConfirmText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    ...shadows.lg,
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    gap: 6,
  },
  rejectBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E11D48',
  },
  acceptBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#059669',
    gap: 6,
    ...shadows.md,
  },
  primaryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    ...shadows.md,
  },
  primaryActionText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  completedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  completedBarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  rejectedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  rejectedBarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E11D48',
  },
});
