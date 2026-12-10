import React, { useEffect, useRef } from 'react';
import {
  Animated,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Vibration,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { borderRadius, shadows, spacing } from '../../theme/spacing';
import { Truck, ChevronRight, X } from 'lucide-react-native';
import { IncomingDeliveryAlert } from '../../services/deliveryPersonFirestoreService';

interface Props {
  alert: IncomingDeliveryAlert | null;
  onPress: (deliveryId: string) => void;
  onDismiss: () => void;
}

export const NotificationBanner: React.FC<Props> = ({ alert, onPress, onDismiss }) => {
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(-140)).current;

  useEffect(() => {
    if (alert) {
      try {
        Vibration.vibrate([0, 200, 100, 200]);
      } catch {}

      Animated.spring(slideAnim, {
        toValue: insets.top + 8,
        useNativeDriver: true,
        tension: 80,
        friction: 9,
      }).start();

      const timer = setTimeout(() => {
        handleDismiss();
      }, 7000);

      return () => clearTimeout(timer);
    } else {
      slideAnim.setValue(-140);
    }
  }, [alert]);

  const handleDismiss = () => {
    Animated.timing(slideAnim, {
      toValue: -140,
      duration: 240,
      useNativeDriver: true,
    }).start(() => {
      onDismiss();
    });
  };

  if (!alert) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => {
          handleDismiss();
          onPress(alert.deliveryId);
        }}
        style={styles.content}
      >
        <View style={styles.iconWrap}>
          <Truck size={20} color={colors.primary} />
        </View>

        <View style={styles.textWrap}>
          <View style={styles.topRow}>
            <Text style={styles.title}>NEW DELIVERY ASSIGNED • {alert.humanCode}</Text>
            <Text style={styles.timeText}>Just now</Text>
          </View>
          <Text style={styles.message} numberOfLines={1}>
            {alert.packageDescription} → {alert.receiverName}
          </Text>
          <Text style={styles.subMessage} numberOfLines={1}>
            {alert.deliveryAddress}
          </Text>
        </View>

        <TouchableOpacity onPress={handleDismiss} style={styles.dismissBtn}>
          <X size={16} color="#94A3B8" />
        </TouchableOpacity>
        <ChevronRight size={18} color={colors.primary} />
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 999,
    elevation: 12,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: '#C7D2FE',
    padding: spacing.md,
    ...shadows.lg,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textWrap: {
    flex: 1,
    marginRight: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
    letterSpacing: 0.3,
  },
  timeText: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
  },
  message: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  subMessage: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  dismissBtn: {
    padding: 4,
    marginRight: 2,
  },
});
