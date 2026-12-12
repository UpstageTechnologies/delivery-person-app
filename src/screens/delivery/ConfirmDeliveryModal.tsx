import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { colors } from '../../theme/colors';
import { borderRadius, spacing, shadows } from '../../theme/spacing';
import { HospitalDelivery } from '../../types/delivery';
import { CheckCircle2, X, User, ShieldCheck } from 'lucide-react-native';

interface Props {
  visible: boolean;
  delivery: HospitalDelivery | null;
  onClose: () => void;
  onConfirm: (notes: string) => Promise<void>;
}

export const ConfirmDeliveryModal: React.FC<Props> = ({
  visible,
  delivery,
  onClose,
  onConfirm,
}) => {
  const [receiverName, setReceiverName] = useState(delivery?.receiverName || '');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (delivery) {
      setReceiverName(delivery.receiverName || '');
      setNotes('');
    }
  }, [delivery]);

  if (!delivery) return null;

  const handleComplete = async () => {
    const cleanReceiver = receiverName.trim() || delivery.receiverName;
    const handoverNote = notes.trim()
      ? `Delivered and handed over to ${cleanReceiver} — ${notes.trim()}`
      : `Delivered and handed over to ${cleanReceiver}`;

    setLoading(true);
    try {
      await onConfirm(handoverNote);
      onClose();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not confirm delivery.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <CheckCircle2 size={22} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Confirm Delivered & Hand Over</Text>
              <Text style={styles.subtitle}>Order {delivery.deliveryId || delivery.id}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color="#64748B" />
            </TouchableOpacity>
          </View>

          <View style={styles.content}>
            <Text style={styles.itemName}>
              {delivery.packageDescription || 'Online Store Delivery'}
            </Text>
            <Text style={styles.itemDest} numberOfLines={2}>
              Destination: {delivery.deliveryAddress}
            </Text>
            {String(delivery.paymentMode || 'COD').toUpperCase() === 'COD' && Number(delivery.totalAmount || 0) > 0 && (
              <View style={styles.codAlert}>
                <Text style={styles.codAlertText}>
                  💵 Collect ₹{Number(delivery.totalAmount || 0).toFixed(2)} Cash (COD) from Customer
                </Text>
              </View>
            )}

            <View style={styles.divider} />

            <Text style={styles.label}>RECEIVED BY *</Text>
            <View style={styles.inputWrap}>
              <User size={16} color="#94A3B8" style={{ marginRight: 8 }} />
              <TextInput
                style={styles.input}
                placeholder="Receiver Name"
                placeholderTextColor="#94A3B8"
                value={receiverName}
                onChangeText={setReceiverName}
              />
            </View>

            <Text style={styles.label}>HANDOVER NOTES (OPTIONAL)</Text>
            <TextInput
              style={styles.textArea}
              placeholder="e.g. Handed over directly to recipient at main gate"
              placeholderTextColor="#94A3B8"
              value={notes}
              onChangeText={setNotes}
              multiline
            />

            <View style={styles.actionsRow}>
              <TouchableOpacity
                onPress={onClose}
                disabled={loading}
                style={styles.cancelBtn}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleComplete}
                disabled={loading}
                activeOpacity={0.8}
                style={[styles.confirmBtn, loading && { opacity: 0.6 }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <ShieldCheck size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.confirmBtnText}>Confirm Delivered</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadows.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
  },
  content: {
    padding: spacing.lg,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  itemDest: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 3,
    lineHeight: 17,
  },
  codAlert: {
    marginTop: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  codAlertText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#B45309',
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    height: 42,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  textArea: {
    minHeight: 70,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: '#0F172A',
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  confirmBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: colors.accent,
    ...shadows.sm,
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
