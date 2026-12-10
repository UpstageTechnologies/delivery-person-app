import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Modal,
  Alert,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { spacing, shadows } from '../../theme/spacing';
import { useDeliveryAuth } from '../../context/DeliveryAuthContext';
import { normalizeLoginId } from '../../utils/employeeAuthUtils';
import {
  Truck,
  ShieldCheck,
  Eye,
  EyeOff,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  X,
} from 'lucide-react-native';

export const DeliveryLoginScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { login, resetPassword, isLoading, error, clearError } = useDeliveryAuth();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetInput, setResetInput] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const handleLogin = async () => {
    const cleanId = normalizeLoginId(userId);
    if (!cleanId || !password) return;
    await login(cleanId, password);
  };

  const handleResetPassword = async () => {
    if (!resetInput.trim()) {
      Alert.alert('Required', 'Please enter your registered work email address.');
      return;
    }
    setResetLoading(true);
    try {
      await resetPassword(resetInput.trim());
      Alert.alert(
        'Reset Email Sent',
        'If an account exists for that email, a password reset link has been sent.'
      );
      setShowForgotModal(false);
      setResetInput('');
    } catch (err: any) {
      Alert.alert('Reset Failed', err?.message || 'Unable to send password reset email.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#0F172A' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Brand Header (Matches Website StaffLoginPage.tsx) */}
        <View style={styles.brandHeader}>
          <View style={styles.brandIconWrap}>
            <Truck size={32} color="#0F172A" />
          </View>
          <View style={styles.brandTitleRow}>
            <Text style={styles.brandTitle}>UPSTAGE HOSPITAL</Text>
            <View style={styles.portalBadge}>
              <Text style={styles.portalBadgeText}>DELIVERY PORTAL</Text>
            </View>
          </View>
          <Text style={styles.brandSubtitle}>
            Hospital Delivery Partner Authentication & Live Fulfillment Sync
          </Text>
        </View>

        {/* White Login Card (Matches Website StaffLoginPage Card) */}
        <View style={styles.loginCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Delivery Staff Sign In</Text>
            <Text style={styles.cardSubtitle}>
              Sign in with your assigned Employee Login ID (e.g.{' '}
              <Text style={styles.codeInline}>UPH@2026DP001</Text> or{' '}
              <Text style={styles.codeInline}>RIO@2026DP001</Text>)
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <AlertCircle size={18} color="#E11D48" style={{ marginRight: 8, marginTop: 1 }} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            {/* Employee User ID */}
            <Text style={styles.label}>Employee User ID *</Text>
            <View style={styles.inputWrap}>
              <User size={16} color="#94A3B8" style={styles.inputIcon} />
              <TextInput
                style={styles.inputMono}
                placeholder="e.g. UPH@2026DP001 or work email"
                placeholderTextColor="#94A3B8"
                value={userId}
                onChangeText={(txt) => {
                  setUserId(txt);
                  if (error) clearError();
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>
            <Text style={styles.helperText}>
              Case-insensitive. Created in Hospital Website Employee Management.
            </Text>

            {/* Password */}
            <View style={styles.passwordLabelRow}>
              <Text style={styles.label}>Password *</Text>
              <TouchableOpacity onPress={() => setShowForgotModal(true)}>
                <Text style={styles.forgotLink}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.inputWrap}>
              <Lock size={16} color="#94A3B8" style={styles.inputIcon} />
              <TextInput
                style={styles.inputPassword}
                placeholder="••••••••••••"
                placeholderTextColor="#94A3B8"
                value={password}
                onChangeText={(txt) => {
                  setPassword(txt);
                  if (error) clearError();
                }}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeBtn}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff size={17} color="#64748B" />
                ) : (
                  <Eye size={17} color="#64748B" />
                )}
              </TouchableOpacity>
            </View>

            {/* Submit Button */}
            <TouchableOpacity
              onPress={handleLogin}
              disabled={isLoading || !userId.trim() || !password}
              activeOpacity={0.85}
              style={[
                styles.loginBtn,
                (isLoading || !userId.trim() || !password) && styles.loginBtnDisabled,
              ]}
            >
              {isLoading ? (
                <View style={styles.btnInnerRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.loginBtnText}>Verifying Staff Credentials...</Text>
                </View>
              ) : (
                <View style={styles.btnInnerRow}>
                  <Text style={styles.loginBtnText}>Sign In to Delivery Workspace</Text>
                  <ArrowRight size={17} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Security Footer */}
        <View style={styles.footer}>
          <ShieldCheck size={16} color="#34D399" />
          <Text style={styles.footerText}>
            Multi-Tenant Isolated Authentication & Real-Time Hospital Sync
          </Text>
        </View>
      </ScrollView>

      {/* Forgot Password Modal */}
      <Modal
        visible={showForgotModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowForgotModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset Password</Text>
              <TouchableOpacity onPress={() => setShowForgotModal(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalDesc}>
              Enter your registered work email address to receive a password reset link, or ask your Hospital Admin to reset your temporary password.
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="employee@hospital.org"
              placeholderTextColor="#94A3B8"
              value={resetInput}
              onChangeText={setResetInput}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={handleResetPassword}
              disabled={resetLoading}
              style={styles.modalSubmitBtn}
            >
              {resetLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.modalSubmitText}>Send Reset Link</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    flexGrow: 1,
    justifyContent: 'center',
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  brandIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    ...shadows.lg,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  portalBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.4)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  portalBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6EE7B7',
  },
  brandSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 6,
  },
  loginCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    ...shadows.lg,
  },
  cardHeader: {
    marginBottom: spacing.lg,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  codeInline: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: '#047857',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#9F1239',
    lineHeight: 17,
    fontWeight: '600',
  },
  form: {
    gap: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  forgotLink: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
  },
  inputIcon: {
    marginRight: 8,
  },
  inputMono: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#0F172A',
  },
  inputPassword: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#0F172A',
  },
  helperText: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 4,
    marginBottom: 4,
  },
  eyeBtn: {
    padding: 6,
  },
  loginBtn: {
    backgroundColor: colors.accent,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  loginBtnDisabled: {
    opacity: 0.5,
  },
  btnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xl,
  },
  footerText: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: spacing.xl,
    ...shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 14,
  },
  modalSubmitBtn: {
    backgroundColor: colors.accent,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
