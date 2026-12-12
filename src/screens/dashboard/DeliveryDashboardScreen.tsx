import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Modal,
  Linking,
  Alert,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../../theme/colors';
import { borderRadius, spacing, shadows } from '../../theme/spacing';
import { useDeliveryAuth } from '../../context/DeliveryAuthContext';
import {
  deliveryPersonFirestoreService,
  IncomingDeliveryAlert,
} from '../../services/deliveryPersonFirestoreService';
import {
  HospitalDelivery,
  DeliveryStatus,
  AvailabilityStatus,
} from '../../types/delivery';
import { NotificationBanner } from '../../components/common/NotificationBanner';
import { ConfirmDeliveryModal } from '../delivery/ConfirmDeliveryModal';
import {
  formatShortTime,
  formatDateTime,
  toValidDate,
} from '../../utils/employeeAuthUtils';
import {
  Truck,
  Package,
  MapPin,
  User,
  Phone,
  PhoneCall,
  Clock,
  CheckCircle2,
  AlertCircle,
  XCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Navigation,
  Search,
  LogOut,
  ShieldCheck,
  Building2,
  History,
  LayoutDashboard,
} from 'lucide-react-native';

type NavTab = 'DASHBOARD' | 'HISTORY' | 'PROFILE';
type DeliveryFilterTab = 'active' | 'pending' | 'completed' | 'all';

function getStatusStyle(status: DeliveryStatus) {
  switch (status) {
    case 'Delivered':
      return {
        bg: colors.deliveredBg,
        text: colors.deliveredText,
        border: colors.deliveredBorder,
        dot: colors.deliveredDot,
      };
    case 'On the Way':
      return {
        bg: colors.onTheWayBg,
        text: colors.onTheWayText,
        border: colors.onTheWayBorder,
        dot: colors.onTheWayDot,
      };
    case 'Collected':
      return {
        bg: colors.collectedBg,
        text: colors.collectedText,
        border: colors.collectedBorder,
        dot: colors.collectedDot,
      };
    case 'Accepted':
      return {
        bg: colors.acceptedBg,
        text: colors.acceptedText,
        border: colors.acceptedBorder,
        dot: colors.acceptedDot,
      };
    case 'Assigned':
      return {
        bg: colors.assignedBg,
        text: colors.assignedText,
        border: colors.assignedBorder,
        dot: colors.assignedDot,
      };
    case 'Rejected':
    default:
      return {
        bg: colors.rejectedBg,
        text: colors.rejectedText,
        border: colors.rejectedBorder,
        dot: colors.rejectedDot,
      };
  }
}

export const DeliveryDashboardScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, hospital, setAvailabilityStatus, logout } = useDeliveryAuth();

  const hospitalId = user?.hospitalId || '';
  const deliveryPersonId = user?.id || '';
  const deliveryPersonPhone = user?.phone || user?.mobile || '';
  const deliveryPersonName = user?.name || 'Delivery Partner';
  const currentAvailability: AvailabilityStatus = user?.availabilityStatus || 'available';

  const [navTab, setNavTab] = useState<NavTab>('DASHBOARD');
  const [activeTab, setActiveTab] = useState<DeliveryFilterTab>('active');
  const [deliveries, setDeliveries] = useState<HospitalDelivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(null);
  const [isUpdatingId, setIsUpdatingId] = useState<string | null>(null);

  // Incoming notification banner
  const [incomingAlert, setIncomingAlert] = useState<IncomingDeliveryAlert | null>(null);

  // Reject confirmation modal (matching website DeliveryPersonDashboard)
  const [rejectModalDelivery, setRejectModalDelivery] = useState<HospitalDelivery | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Handover confirm modal
  const [confirmDeliveryTarget, setConfirmDeliveryTarget] = useState<HospitalDelivery | null>(null);

  useEffect(() => {
    if (!hospitalId || !deliveryPersonId) return;

    setLoading(true);
    const unsub = deliveryPersonFirestoreService.subscribeMyDeliveries(
      hospitalId,
      deliveryPersonId,
      (data) => {
        setDeliveries(data);
        setLoading(false);
        setRefreshing(false);
      },
      () => {
        setLoading(false);
        setRefreshing(false);
      },
      (alert) => {
        setIncomingAlert(alert);
      },
      deliveryPersonPhone
    );

    return () => unsub();
  }, [hospitalId, deliveryPersonId, deliveryPersonPhone]);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
  };

  // Strict per-delivery-person list (already matched by Staff ID / phone in subscribeMyDeliveries)
  const myDeliveries = useMemo(() => {
    return [...deliveries].sort(
      (a, b) =>
        toValidDate(b.updatedAt || b.assignedAt || b.createdAt).getTime() -
        toValidDate(a.updatedAt || a.assignedAt || a.createdAt).getTime()
    );
  }, [deliveries]);

  // Exact Website Statistics
  const pendingRequests = useMemo(
    () => myDeliveries.filter((d) => d.status === 'Assigned'),
    [myDeliveries]
  );
  const inTransitDeliveries = useMemo(
    () =>
      myDeliveries.filter(
        (d) =>
          d.status === 'Accepted' ||
          d.status === 'Collected' ||
          d.status === 'On the Way'
      ),
    [myDeliveries]
  );
  const completedDeliveries = useMemo(
    () => myDeliveries.filter((d) => d.status === 'Delivered'),
    [myDeliveries]
  );

  // Filtered list by tab & search query
  const filteredDeliveries = useMemo(() => {
    const base =
      navTab === 'HISTORY'
        ? myDeliveries.filter((d) => d.status === 'Delivered' || d.status === 'Rejected')
        : activeTab === 'pending'
        ? pendingRequests
        : activeTab === 'active'
        ? myDeliveries.filter(
            (d) =>
              d.status === 'Assigned' ||
              d.status === 'Accepted' ||
              d.status === 'Collected' ||
              d.status === 'On the Way'
          )
        : activeTab === 'completed'
        ? completedDeliveries
        : myDeliveries;

    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase().trim();
    return base.filter(
      (d) =>
        (d.deliveryId || '').toLowerCase().includes(q) ||
        (d.receiverName || '').toLowerCase().includes(q) ||
        (d.receiverContact || '').toLowerCase().includes(q) ||
        (d.deliveryAddress || '').toLowerCase().includes(q) ||
        (d.packageDescription || '').toLowerCase().includes(q)
    );
  }, [navTab, activeTab, myDeliveries, pendingRequests, completedDeliveries, searchQuery]);

  // Sequential Action Handlers
  const handleAccept = async (delivery: HospitalDelivery) => {
    setIsUpdatingId(delivery.id);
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
      setIsUpdatingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectModalDelivery) return;
    setIsUpdatingId(rejectModalDelivery.id);
    try {
      const res = await deliveryPersonFirestoreService.rejectDelivery(
        rejectModalDelivery.shopId || hospitalId,
        rejectModalDelivery.id,
        deliveryPersonId,
        rejectReason.trim() || 'Unavailable at this time',
        deliveryPersonName,
        deliveryPersonPhone
      );
      if (res.success) {
        setRejectModalDelivery(null);
        setRejectReason('');
      } else {
        Alert.alert('Error', res.error || 'Failed to decline delivery.');
      }
    } finally {
      setIsUpdatingId(null);
    }
  };

  const handleAdvanceStatus = async (
    delivery: HospitalDelivery,
    nextStatus: DeliveryStatus,
    notes?: string
  ) => {
    setIsUpdatingId(delivery.id);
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
      setIsUpdatingId(null);
    }
  };

  const handleToggleAvailability = async (status: AvailabilityStatus) => {
    try {
      await setAvailabilityStatus(status);
    } catch (err: any) {
      Alert.alert('Availability Error', err?.message || 'Could not update status.');
    }
  };

  const handleCallReceiver = (phone: string) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {
      Alert.alert('Contact Phone', `Phone: ${phone}`);
    });
  };

  const handleOpenMaps = (address?: string, lat?: number | null, lng?: number | null, fallbackUrl?: string) => {
    let url = fallbackUrl || '';
    if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      url = `https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}`;
    } else if (!url && address && address !== 'Address not provided') {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
    }
    if (!url) {
      Alert.alert('Location Unavailable', 'No address or GPS coordinates provided for this order.');
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Address', address || url);
    });
  };

  const handleOpenDetail = (delivery: HospitalDelivery) => {
    navigation.navigate('DeliveryDetail', {
      deliveryId: delivery.id,
      delivery,
    });
  };

  const renderDeliveryCard = (delivery: HospitalDelivery) => {
    const isAssigned = delivery.status === 'Assigned';
    const isAccepted = delivery.status === 'Accepted';
    const isCollected = delivery.status === 'Collected';
    const isOnTheWay = delivery.status === 'On the Way';
    const isDelivered = delivery.status === 'Delivered';
    const isRejected = delivery.status === 'Rejected';
    const isExpanded = expandedDeliveryId === delivery.id;
    const isBusyThis = isUpdatingId === delivery.id;
    const badgeStyle = getStatusStyle(delivery.status);

    return (
      <View
        key={delivery.id}
        style={[
          styles.deliveryCard,
          isAssigned
            ? styles.deliveryCardAssigned
            : isDelivered
            ? styles.deliveryCardDelivered
            : styles.deliveryCardDefault,
        ]}
      >
        {/* Top Row: Code, Description, Status Badge, Time */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleOpenDetail(delivery)}
          style={styles.cardTopRow}
        >
          <View style={styles.cardCodeGroup}>
            <View style={styles.codePill}>
              <Text style={styles.codePillText}>{delivery.deliveryId || delivery.id}</Text>
            </View>
            {delivery.packageDescription ? (
              <Text style={styles.packageTitle} numberOfLines={1}>
                {delivery.packageDescription}
              </Text>
            ) : null}
          </View>

          <View style={styles.cardStatusRight}>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: badgeStyle.bg, borderColor: badgeStyle.border },
              ]}
            >
              <View style={[styles.statusBadgeDot, { backgroundColor: badgeStyle.dot }]} />
              <Text style={[styles.statusBadgeText, { color: badgeStyle.text }]}>
                {delivery.status}
              </Text>
            </View>
            <Text style={styles.timeText}>
              {formatShortTime(delivery.updatedAt || delivery.createdAt)}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Essential Fields: Pickup Store, Customer Destination, Payment & Receiver */}
        <View style={styles.fieldsWrap}>
          {/* Amount & Payment Mode Pill */}
          <View style={styles.paymentRow}>
            <View
              style={[
                styles.paymentBadge,
                String(delivery.paymentMode || 'COD').toUpperCase() === 'COD'
                  ? styles.paymentBadgeCod
                  : styles.paymentBadgePaid,
              ]}
            >
              <Text
                style={[
                  styles.paymentBadgeText,
                  String(delivery.paymentMode || 'COD').toUpperCase() === 'COD'
                    ? { color: '#B45309' }
                    : { color: '#047857' },
                ]}
              >
                {String(delivery.paymentMode || 'COD').toUpperCase() === 'COD'
                  ? `💵 Collect ₹${Number(delivery.totalAmount || 0).toFixed(2)} (COD)`
                  : `✅ Paid Online • ₹${Number(delivery.totalAmount || 0).toFixed(2)}`}
              </Text>
            </View>
            {delivery.itemCount ? (
              <Text style={styles.itemCountPill}>{delivery.itemCount} item(s)</Text>
            ) : null}
          </View>

          {/* Store Pickup Location */}
          <View style={styles.fieldGroup}>
            <View style={styles.fieldLabelRow}>
              <Building2 size={12} color="#059669" />
              <Text style={styles.fieldLabel}>PICKUP FROM STORE</Text>
            </View>
            <View style={styles.addressActionBox}>
              <View style={{ flex: 1 }}>
                <Text style={styles.storeNameText} numberOfLines={1}>
                  {delivery.shopName || hospital?.hospitalName || 'Store Pickup'}
                </Text>
                {delivery.shopAddress ? (
                  <Text style={styles.storeSubAddress} numberOfLines={2}>
                    {delivery.shopAddress}
                  </Text>
                ) : null}
              </View>
              {(delivery.shopAddress || delivery.shopMapUrl || delivery.shopLatitude != null) && (
                <TouchableOpacity
                  onPress={() =>
                    handleOpenMaps(
                      delivery.shopAddress || delivery.shopName,
                      delivery.shopLatitude,
                      delivery.shopLongitude,
                      delivery.shopMapUrl
                    )
                  }
                  style={styles.mapChipBtn}
                >
                  <Navigation size={12} color="#059669" />
                  <Text style={[styles.mapChipText, { color: '#059669' }]}>Shop Map</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Destination Address */}
          <View style={styles.fieldGroup}>
            <View style={styles.fieldLabelRow}>
              <MapPin size={12} color="#E11D48" />
              <Text style={styles.fieldLabel}>DROP LOCATION (CUSTOMER ADDRESS)</Text>
            </View>
            <View style={styles.addressActionBox}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => handleOpenDetail(delivery)}
                style={{ flex: 1 }}
              >
                <Text style={styles.addressText}>{delivery.deliveryAddress}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  handleOpenMaps(
                    delivery.deliveryAddress,
                    delivery.deliveryLatitude,
                    delivery.deliveryLongitude,
                    delivery.customerMapUrl
                  )
                }
                style={[styles.mapChipBtn, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}
              >
                <Navigation size={12} color="#4F46E5" />
                <Text style={[styles.mapChipText, { color: '#4F46E5' }]}>Navigate</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Customer Name & Contact Side-by-Side */}
          <View style={styles.receiverGrid}>
            <View style={styles.receiverCol}>
              <View style={styles.fieldLabelRow}>
                <User size={12} color="#6366F1" />
                <Text style={styles.fieldLabel}>CUSTOMER NAME</Text>
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.receiverNameText} numberOfLines={1}>
                  {delivery.receiverName}
                </Text>
              </View>
            </View>

            <View style={styles.receiverCol}>
              <View style={styles.fieldLabelRow}>
                <Phone size={12} color="#6366F1" />
                <Text style={styles.fieldLabel}>CUSTOMER PHONE</Text>
              </View>
              <View style={styles.contactBox}>
                <Text style={styles.contactPhoneText} numberOfLines={1}>
                  {delivery.receiverContact || 'N/A'}
                </Text>
                {delivery.receiverContact ? (
                  <TouchableOpacity
                    onPress={() => handleCallReceiver(delivery.receiverContact)}
                    style={styles.callIconBtn}
                    accessibilityLabel="Call Customer"
                  >
                    <PhoneCall size={13} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>
        </View>

        {/* Footer: Status History Toggle + Sequential Action Controls */}
        <View style={styles.cardFooter}>
          <View style={styles.footerTopLinks}>
            <TouchableOpacity
              onPress={() => setExpandedDeliveryId(isExpanded ? null : delivery.id)}
              style={styles.historyToggleBtn}
            >
              <Text style={styles.historyToggleText}>
                Status History ({delivery.statusHistory?.length || 1} logs)
              </Text>
              {isExpanded ? (
                <ChevronUp size={14} color="#64748B" />
              ) : (
                <ChevronDown size={14} color="#64748B" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handleOpenDetail(delivery)}
              style={styles.viewDetailsLink}
            >
              <Text style={styles.viewDetailsText}>Full Details</Text>
              <ArrowRight size={12} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {/* Action Controls */}
          <View style={styles.actionControlsRow}>
            {isAssigned && (
              <View style={styles.acceptRejectRow}>
                <TouchableOpacity
                  disabled={isBusyThis}
                  onPress={() => setRejectModalDelivery(delivery)}
                  style={styles.declineBtn}
                  activeOpacity={0.8}
                >
                  <XCircle size={15} color="#E11D48" />
                  <Text style={styles.declineBtnText}>Decline</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isBusyThis}
                  onPress={() => handleAccept(delivery)}
                  style={styles.acceptBtn}
                  activeOpacity={0.85}
                >
                  {isBusyThis ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <CheckCircle2 size={15} color="#FFFFFF" />
                      <Text style={styles.acceptBtnText}>Accept Assignment</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {isAccepted && (
              <TouchableOpacity
                disabled={isBusyThis}
                onPress={() => handleAdvanceStatus(delivery, 'Collected')}
                style={styles.collectBtn}
                activeOpacity={0.85}
              >
                {isBusyThis ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Package size={15} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>
                      Mark as Collected (Package Picked Up)
                    </Text>
                    <ArrowRight size={15} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            )}

            {isCollected && (
              <TouchableOpacity
                disabled={isBusyThis}
                onPress={() => handleAdvanceStatus(delivery, 'On the Way')}
                style={styles.onTheWayBtn}
                activeOpacity={0.85}
              >
                {isBusyThis ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Navigation size={15} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Start Delivery • On the Way</Text>
                    <ArrowRight size={15} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            )}

            {isOnTheWay && (
              <TouchableOpacity
                disabled={isBusyThis}
                onPress={() => setConfirmDeliveryTarget(delivery)}
                style={styles.deliverBtn}
                activeOpacity={0.85}
              >
                {isBusyThis ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <CheckCircle2 size={16} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Confirm Delivered & Hand Over</Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            {isDelivered && (
              <View style={styles.completedPill}>
                <CheckCircle2 size={14} color="#059669" />
                <Text style={styles.completedPillText}>
                  Delivered at{' '}
                  {delivery.deliveredAt ? formatShortTime(delivery.deliveredAt) : 'Done'}
                </Text>
              </View>
            )}

            {isRejected && (
              <View style={styles.rejectedPill}>
                <XCircle size={14} color="#E11D48" />
                <Text style={styles.rejectedPillText}>
                  Declined ({delivery.rejectionReason || 'Unavailable'})
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Expandable Audit History Timeline */}
        {isExpanded && (
          <View style={styles.timelinePanel}>
            <Text style={styles.timelineHeading}>COMPLETE DELIVERY STATUS HISTORY</Text>
            {(delivery.statusHistory || []).map((step, idx) => (
              <View key={idx} style={styles.timelineItem}>
                <View style={styles.timelineDot} />
                <View style={{ flex: 1 }}>
                  <View style={styles.timelineRowTop}>
                    <Text style={styles.timelineStatusText}>{step.status}</Text>
                    <Text style={styles.timelineTimestamp}>
                      {formatDateTime(step.timestamp)}
                    </Text>
                  </View>
                  {step.notes ? <Text style={styles.timelineNotes}>{step.notes}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <NotificationBanner
        alert={incomingAlert}
        onPress={(id) => {
          const found = myDeliveries.find((d) => d.id === id);
          navigation.navigate('DeliveryDetail', { deliveryId: id, delivery: found });
        }}
        onDismiss={() => setIncomingAlert(null)}
      />

      {navTab === 'PROFILE' ? (
        /* ============================================================== */
        /* PROFILE & ACCOUNT SCREEN (Website Employee Schema Matched)     */
        /* ============================================================== */
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 84 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerCard}>
            <View style={styles.headerIdentityRow}>
              <View style={styles.headerIconBox}>
                <Truck size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.nameCodeRow}>
                  <Text style={styles.headerName}>{deliveryPersonName}</Text>
                  <View style={styles.empCodeBadge}>
                    <Text style={styles.empCodeText}>
                      {user?.employeeCode || 'DP-STAFF'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.headerSubtitle}>
                  {user?.designation || 'Delivery Partner'} • {hospital?.hospitalName || 'Kadai Store Delivery'}
                </Text>
              </View>
            </View>
          </View>

          {/* Employee & Tenant Info */}
          <View style={styles.sectionCard}>
            <View style={styles.profileSectionHeader}>
              <Building2 size={16} color={colors.primary} />
              <Text style={styles.profileSectionTitle}>DELIVERY PARTNER ACCOUNT</Text>
            </View>

            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Connected Store</Text>
              <Text style={styles.profileVal}>
                {hospital?.hospitalName || user?.hospitalName || 'Kadai Store'}
              </Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Delivery Staff ID</Text>
              <Text style={[styles.profileVal, styles.monoVal]}>
                {user?.employeeLoginId || user?.loginId || user?.staffId || 'N/A'}
              </Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Employee Code</Text>
              <Text style={[styles.profileVal, styles.monoVal]}>{user?.employeeCode}</Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Primary Role</Text>
              <Text style={styles.profileVal}>Delivery Person</Text>
            </View>
            {user?.additionalRoles && user.additionalRoles.length > 0 ? (
              <View style={styles.profileRow}>
                <Text style={styles.profileKey}>Additional Roles</Text>
                <Text style={styles.profileVal}>
                  {user.additionalRoles.map((r) => r.replace(/_/g, ' ')).join(', ')}
                </Text>
              </View>
            ) : null}
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Department</Text>
              <Text style={styles.profileVal}>{user?.departmentName || 'Support & Logistics'}</Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Phone / Mobile</Text>
              <Text style={styles.profileVal}>{user?.phone || user?.mobile || 'N/A'}</Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Email</Text>
              <Text style={styles.profileVal} numberOfLines={1}>
                {user?.email || 'N/A'}
              </Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Employment Type</Text>
              <Text style={styles.profileVal}>{user?.employmentType || 'Full-time'}</Text>
            </View>
            <View style={[styles.profileRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.profileKey}>Account Status</Text>
              <View style={styles.activeAccountBadge}>
                <ShieldCheck size={13} color="#059669" />
                <Text style={styles.activeAccountText}>
                  {(user?.status || 'active').toUpperCase()}
                </Text>
              </View>
            </View>
          </View>

          {/* Performance Summary */}
          <View style={styles.sectionCard}>
            <Text style={styles.profileSectionTitle}>DELIVERY FULFILLMENT SUMMARY</Text>
            <View style={[styles.profileRow, { marginTop: 8 }]}>
              <Text style={styles.profileKey}>Total Assigned</Text>
              <Text style={styles.profileVal}>{myDeliveries.length}</Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Completed Deliveries</Text>
              <Text style={[styles.profileVal, { color: '#059669' }]}>
                {completedDeliveries.length}
              </Text>
            </View>
            <View style={styles.profileRow}>
              <Text style={styles.profileKey}>Active In Transit</Text>
              <Text style={[styles.profileVal, { color: colors.primary }]}>
                {inTransitDeliveries.length}
              </Text>
            </View>
            <View style={[styles.profileRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.profileKey}>Pending Acceptance</Text>
              <Text style={[styles.profileVal, { color: '#D97706' }]}>
                {pendingRequests.length}
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={logout} activeOpacity={0.85} style={styles.logoutBtn}>
            <LogOut size={17} color="#E11D48" />
            <Text style={styles.logoutBtnText}>Sign Out of Delivery Portal</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        /* ============================================================== */
        /* MAIN DASHBOARD / DELIVERY HISTORY (Exact Website UX)           */
        /* ============================================================== */
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 84 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
            />
          }
        >
          {/* Top Header Card (Exact Match to DeliveryPersonDashboard.tsx) */}
          <View style={styles.headerCard}>
            <View style={styles.headerIdentityRow}>
              <View style={styles.headerIconBox}>
                <Truck size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.nameCodeRow}>
                  <Text style={styles.headerName} numberOfLines={1}>
                    {deliveryPersonName}
                  </Text>
                  <View style={styles.empCodeBadge}>
                    <Text style={styles.empCodeText}>
                      {user?.employeeCode || 'DP-STAFF'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.headerSubtitle} numberOfLines={2}>
                  {hospital?.hospitalName || 'Kadai Store'} • Live Order &amp; Location Sync
                </Text>
              </View>
            </View>

            {/* Live Availability Toggle (Available / Busy / Offline) */}
            <View style={styles.availabilityBar}>
              <Text style={styles.availabilityPrefix}>Status:</Text>
              <View style={styles.availabilityButtonsRow}>
                <TouchableOpacity
                  onPress={() => handleToggleAvailability('available')}
                  style={[
                    styles.availBtn,
                    currentAvailability === 'available' && styles.availBtnAvailable,
                  ]}
                >
                  <View style={[styles.availDot, { backgroundColor: '#34D399' }]} />
                  <Text
                    style={[
                      styles.availBtnText,
                      currentAvailability === 'available' && styles.availBtnTextActive,
                    ]}
                  >
                    Available
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleToggleAvailability('busy')}
                  style={[
                    styles.availBtn,
                    currentAvailability === 'busy' && styles.availBtnBusy,
                  ]}
                >
                  <View style={[styles.availDot, { backgroundColor: '#FBBF24' }]} />
                  <Text
                    style={[
                      styles.availBtnText,
                      currentAvailability === 'busy' && styles.availBtnTextActive,
                    ]}
                  >
                    Busy
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleToggleAvailability('offline')}
                  style={[
                    styles.availBtn,
                    currentAvailability === 'offline' && styles.availBtnOffline,
                  ]}
                >
                  <View style={[styles.availDot, { backgroundColor: '#94A3B8' }]} />
                  <Text
                    style={[
                      styles.availBtnText,
                      currentAvailability === 'offline' && styles.availBtnTextActive,
                    ]}
                  >
                    Offline
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* 4 Summary Metric Cards (2x2 Grid matching Website) */}
          {navTab === 'DASHBOARD' && (
            <View style={styles.kpiGrid}>
              {/* 1. New Requests */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('pending')}
                style={styles.kpiCard}
              >
                <View style={styles.kpiHeader}>
                  <Text style={[styles.kpiTitle, { color: '#B45309' }]}>NEW REQUESTS</Text>
                  <View style={[styles.kpiIconBox, { backgroundColor: '#FFFBEB' }]}>
                    <Clock size={15} color="#D97706" />
                  </View>
                </View>
                <Text style={styles.kpiValue}>{pendingRequests.length}</Text>
                <Text style={styles.kpiSub}>Awaiting accept/reject</Text>
              </TouchableOpacity>

              {/* 2. In Transit */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('active')}
                style={styles.kpiCard}
              >
                <View style={styles.kpiHeader}>
                  <Text style={[styles.kpiTitle, { color: '#4338CA' }]}>IN TRANSIT</Text>
                  <View style={[styles.kpiIconBox, { backgroundColor: '#EEF2FF' }]}>
                    <Truck size={15} color="#4F46E5" />
                  </View>
                </View>
                <Text style={styles.kpiValue}>{inTransitDeliveries.length}</Text>
                <Text style={[styles.kpiSub, { color: '#4F46E5', fontWeight: '600' }]}>
                  Accepted, Collected, Way
                </Text>
              </TouchableOpacity>

              {/* 3. Delivered */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('completed')}
                style={styles.kpiCard}
              >
                <View style={styles.kpiHeader}>
                  <Text style={[styles.kpiTitle, { color: '#047857' }]}>DELIVERED</Text>
                  <View style={[styles.kpiIconBox, { backgroundColor: '#ECFDF5' }]}>
                    <CheckCircle2 size={15} color="#059669" />
                  </View>
                </View>
                <Text style={[styles.kpiValue, { color: '#047857' }]}>
                  {completedDeliveries.length}
                </Text>
                <Text style={[styles.kpiSub, { color: '#047857', fontWeight: '600' }]}>
                  Successfully fulfilled
                </Text>
              </TouchableOpacity>

              {/* 4. Total Assigned */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('all')}
                style={styles.kpiCard}
              >
                <View style={styles.kpiHeader}>
                  <Text style={[styles.kpiTitle, { color: '#475569' }]}>TOTAL ASSIGNED</Text>
                  <View style={[styles.kpiIconBox, { backgroundColor: '#F1F5F9' }]}>
                    <Package size={15} color="#334155" />
                  </View>
                </View>
                <Text style={styles.kpiValue}>{myDeliveries.length}</Text>
                <Text style={styles.kpiSub}>All store trips</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Main Deliveries Section Card */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleBlock}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Truck size={18} color={colors.primary} />
                <Text style={styles.sectionMainTitle}>
                  {navTab === 'HISTORY'
                    ? 'Completed & Past Delivery History'
                    : 'Assigned Store Deliveries'}
                </Text>
              </View>
              <Text style={styles.sectionMainSubtitle}>
                Accept order, pick up from store, navigate to customer &amp; confirm handover
              </Text>
            </View>

            {/* Filter Tabs (Website Matched) */}
            {navTab === 'DASHBOARD' && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterTabsRow}
              >
                <TouchableOpacity
                  onPress={() => setActiveTab('active')}
                  style={[
                    styles.filterTab,
                    activeTab === 'active' && { backgroundColor: '#4F46E5' },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      activeTab === 'active' && styles.filterTabTextActive,
                    ]}
                  >
                    Active ({inTransitDeliveries.length + pendingRequests.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setActiveTab('pending')}
                  style={[
                    styles.filterTab,
                    activeTab === 'pending' && { backgroundColor: '#D97706' },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      activeTab === 'pending' && styles.filterTabTextActive,
                    ]}
                  >
                    New Requests ({pendingRequests.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setActiveTab('completed')}
                  style={[
                    styles.filterTab,
                    activeTab === 'completed' && { backgroundColor: '#059669' },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      activeTab === 'completed' && styles.filterTabTextActive,
                    ]}
                  >
                    Delivered ({completedDeliveries.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setActiveTab('all')}
                  style={[
                    styles.filterTab,
                    activeTab === 'all' && { backgroundColor: '#1E293B' },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      activeTab === 'all' && styles.filterTabTextActive,
                    ]}
                  >
                    All ({myDeliveries.length})
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            )}

            {/* Search Bar */}
            <View style={styles.searchBar}>
              <Search size={15} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search order ID, receiver, contact or address..."
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>

            {/* Deliveries List */}
            {loading ? (
              <View style={styles.emptyWrap}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.emptySub}>Syncing live store orders...</Text>
              </View>
            ) : filteredDeliveries.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Package size={42} color="#CBD5E1" />
                <Text style={styles.emptyTitle}>No deliveries found</Text>
                <Text style={styles.emptySub}>
                  {activeTab === 'pending'
                    ? 'No new delivery requests awaiting your response.'
                    : activeTab === 'active'
                    ? 'No active in-transit deliveries. New assignments from staff will appear here.'
                    : 'No delivery history recorded yet.'}
                </Text>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {filteredDeliveries.map((d) => renderDeliveryCard(d))}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* Bottom Navigation Bar */}
      <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <TouchableOpacity
          onPress={() => setNavTab('DASHBOARD')}
          style={styles.navItem}
          activeOpacity={0.8}
        >
          <View style={styles.navIconWrap}>
            <LayoutDashboard
              size={20}
              color={navTab === 'DASHBOARD' ? colors.primary : '#64748B'}
            />
            {pendingRequests.length + inTransitDeliveries.length > 0 && (
              <View style={styles.navBadge}>
                <Text style={styles.navBadgeText}>
                  {pendingRequests.length + inTransitDeliveries.length}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.navLabel, navTab === 'DASHBOARD' && styles.navLabelActive]}>
            Deliveries
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setNavTab('HISTORY')}
          style={styles.navItem}
          activeOpacity={0.8}
        >
          <History size={20} color={navTab === 'HISTORY' ? colors.primary : '#64748B'} />
          <Text style={[styles.navLabel, navTab === 'HISTORY' && styles.navLabelActive]}>
            History ({completedDeliveries.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setNavTab('PROFILE')}
          style={styles.navItem}
          activeOpacity={0.8}
        >
          <User size={20} color={navTab === 'PROFILE' ? colors.primary : '#64748B'} />
          <Text style={[styles.navLabel, navTab === 'PROFILE' && styles.navLabelActive]}>
            Profile
          </Text>
        </TouchableOpacity>
      </View>

      {/* Reject Confirmation Dialog (Exact Website Equivalent) */}
      <Modal
        visible={!!rejectModalDelivery}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModalDelivery(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.rejectModalIcon}>
                <AlertCircle size={20} color="#E11D48" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Decline Delivery Assignment</Text>
                <Text style={styles.modalSubtitle}>
                  Assignment: {rejectModalDelivery?.deliveryId || rejectModalDelivery?.id}
                </Text>
              </View>
            </View>

            <Text style={styles.rejectInputLabel}>Reason for Declining (Optional):</Text>
            <TextInput
              style={styles.rejectTextArea}
              placeholder="e.g. Currently on emergency medicine run, vehicle flat tire..."
              placeholderTextColor="#94A3B8"
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => {
                  setRejectModalDelivery(null);
                  setRejectReason('');
                }}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirmReject}
                disabled={isUpdatingId === rejectModalDelivery?.id}
                style={styles.modalRejectBtn}
              >
                {isUpdatingId === rejectModalDelivery?.id ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalRejectText}>Confirm Decline</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Handover / Delivery Completion Modal */}
      <ConfirmDeliveryModal
        visible={!!confirmDeliveryTarget}
        delivery={confirmDeliveryTarget}
        onClose={() => setConfirmDeliveryTarget(null)}
        onConfirm={async (notes) => {
          if (confirmDeliveryTarget) {
            await handleAdvanceStatus(confirmDeliveryTarget, 'Delivered', notes);
          }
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
  scrollContent: {
    padding: spacing.md,
    gap: 14,
  },

  /* Header Card */
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    ...shadows.sm,
  },
  headerIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconBox: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.md,
  },
  nameCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  headerName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  empCodeBadge: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  empCodeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4338CA',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },

  /* Availability Toggle */
  availabilityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  availabilityPrefix: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    paddingLeft: 6,
  },
  availabilityButtonsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  availBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 11,
    gap: 5,
  },
  availBtnAvailable: {
    backgroundColor: '#059669',
  },
  availBtnBusy: {
    backgroundColor: '#D97706',
  },
  availBtnOffline: {
    backgroundColor: '#334155',
  },
  availDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  availBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  availBtnTextActive: {
    color: '#FFFFFF',
  },

  /* 4 Summary Metric Cards */
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48.4%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadows.sm,
  },
  kpiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kpiTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  kpiIconBox: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 6,
  },
  kpiSub: {
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 2,
  },

  /* Section Container Card */
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    ...shadows.sm,
  },
  sectionTitleBlock: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 10,
  },
  sectionMainTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  sectionMainSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
  },

  /* Filter Tabs */
  filterTabsRow: {
    backgroundColor: '#F1F5F9',
    padding: 4,
    borderRadius: 14,
    gap: 4,
  },
  filterTab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  filterTabText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  filterTabTextActive: {
    color: '#FFFFFF',
  },

  /* Search */
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: '#0F172A',
  },

  /* Empty State */
  emptyWrap: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
    marginTop: 4,
  },
  emptySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 17,
  },

  /* Delivery Cards */
  deliveryCard: {
    borderRadius: 22,
    padding: spacing.md,
    borderWidth: 1,
    gap: 10,
  },
  deliveryCardAssigned: {
    backgroundColor: 'rgba(255, 251, 235, 0.7)',
    borderColor: '#FDE68A',
  },
  deliveryCardDelivered: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  deliveryCardDefault: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    ...shadows.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  cardCodeGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codePill: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
  },
  codePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  packageTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  cardStatusRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
    gap: 5,
  },
  statusBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  timeText: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#94A3B8',
  },

  /* Essential Fields inside Card */
  fieldsWrap: {
    gap: 8,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fieldLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  fieldBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 10,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  paymentBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  paymentBadgeCod: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  paymentBadgePaid: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  paymentBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  itemCountPill: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  addressActionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 10,
  },
  storeNameText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  storeSubAddress: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  mapChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  mapChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  addressText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1E293B',
    lineHeight: 17,
  },
  receiverGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  receiverCol: {
    flex: 1,
    gap: 4,
  },
  receiverNameText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  contactBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  contactPhoneText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#0F172A',
  },
  callIconBtn: {
    backgroundColor: '#4F46E5',
    padding: 6,
    borderRadius: 9,
    marginLeft: 4,
  },

  /* Footer & Action Controls */
  cardFooter: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 10,
  },
  footerTopLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  historyToggleText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  viewDetailsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewDetailsText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  actionControlsRow: {
    width: '100%',
  },
  acceptRejectRow: {
    flexDirection: 'row',
    gap: 8,
  },
  declineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: '#FFFFFF',
    gap: 5,
  },
  declineBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E11D48',
  },
  acceptBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: '#059669',
    gap: 6,
    ...shadows.sm,
  },
  acceptBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  collectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 11,
    backgroundColor: '#4F46E5',
    gap: 6,
    ...shadows.sm,
  },
  onTheWayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 11,
    backgroundColor: '#9333EA',
    gap: 6,
    ...shadows.sm,
  },
  deliverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: '#059669',
    gap: 6,
    ...shadows.md,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  completedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 11,
    paddingVertical: 8,
    gap: 6,
  },
  completedPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#047857',
  },
  rejectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 6,
  },
  rejectedPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9F1239',
  },

  /* Expandable Timeline */
  timelinePanel: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 14,
    gap: 8,
  },
  timelineHeading: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6366F1',
    marginTop: 4,
  },
  timelineRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  timelineStatusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  timelineTimestamp: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#94A3B8',
  },
  timelineNotes: {
    fontSize: 11,
    color: '#475569',
    marginTop: 1,
  },

  /* Profile Screen */
  profileSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  profileSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  profileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  profileKey: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '500',
  },
  profileVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
    textAlign: 'right',
  },
  monoVal: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  activeAccountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 4,
  },
  activeAccountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
  },
  logoutBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#E11D48',
  },

  /* Bottom Navigation */
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
    ...shadows.lg,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
  },
  navIconWrap: {
    position: 'relative',
  },
  navBadge: {
    position: 'absolute',
    top: -5,
    right: -10,
    backgroundColor: '#4F46E5',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  navBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  navLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 4,
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },

  /* Reject Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    ...shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rejectModalIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  rejectInputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  rejectTextArea: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    fontSize: 12.5,
    color: '#0F172A',
    minHeight: 70,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalCancelText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  modalRejectBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#E11D48',
    ...shadows.sm,
  },
  modalRejectText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
