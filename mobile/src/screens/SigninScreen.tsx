import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import type { TenantMembership } from '../types';

type Props = {
  email: string;
  password: string;
  loading: boolean;
  info: string;
  error: string;
  tenantChoices: TenantMembership[];
  onChangeEmail: (value: string) => void;
  onChangePassword: (value: string) => void;
  onSignIn: () => Promise<void> | void;
  onSelectTenant: (tenantId: string) => Promise<void> | void;
};

const COLORS = {
  blue600: '#2563eb',
  blue700: '#1d4ed8',
  blue50: '#eff6ff',
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray300: '#d1d5db',
  gray400: '#9ca3af',
  gray500: '#6b7280',
  gray700: '#374151',
  gray800: '#1f2937',
  gray900: '#111827',
  red50: '#fef2f2',
  red200: '#fecaca',
  red600: '#dc2626',
  green50: '#f0fdf4',
  green100: '#dcfce7',
  green600: '#16a34a',
  white: '#ffffff'
};

type AuthMethod = 'OTP' | 'PASSWORD';

export function SigninScreen({
  email,
  password,
  loading,
  info,
  error,
  tenantChoices,
  onChangeEmail,
  onChangePassword,
  onSignIn,
  onSelectTenant
}: Props) {
  const [authMethod, setAuthMethod] = useState<AuthMethod>('PASSWORD');
  const [showPassword, setShowPassword] = useState(false);

  return (
    <View style={styles.wrapper}>
      {/* Card container matching client gray-50 rounded container */}
      <View style={styles.card}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to your account to continue</Text>
        </View>

        {/* Auth Method Tabs */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tab, authMethod === 'OTP' && styles.tabActive]}
            onPress={() => setAuthMethod('OTP')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, authMethod === 'OTP' && styles.tabTextActive]}>
              OTP
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, authMethod === 'PASSWORD' && styles.tabActive]}
            onPress={() => setAuthMethod('PASSWORD')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, authMethod === 'PASSWORD' && styles.tabTextActive]}>
              Password
            </Text>
          </TouchableOpacity>
        </View>

        {/* Error */}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorIcon}>!</Text>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* Info */}
        {info ? (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{info}</Text>
          </View>
        ) : null}

        {/* OTP Form */}
        {authMethod === 'OTP' ? (
          <View style={styles.form}>
            <Text style={styles.sectionTitle}>Email Verification</Text>
            <Text style={styles.sectionDesc}>
              OTP login is coming soon. Use Password to sign in.
            </Text>
            <View style={styles.inputContainer}>
              <Text style={styles.inputIcon}>@</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={onChangeEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="name@company.com"
                placeholderTextColor={COLORS.gray400}
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryButton, styles.primaryButtonDisabled]}
              disabled
              activeOpacity={1}
            >
              <Text style={styles.buttonText}>Send Code</Text>
              <Text style={styles.buttonArrow}>→</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Password Form */
          <View style={styles.form}>
            <Text style={styles.sectionTitle}>Sign in with password</Text>
            <Text style={styles.sectionDesc}>
              Enter your credentials to access your account
            </Text>

            {/* Email */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.inputIcon}>@</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={onChangeEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="name@company.com"
                  placeholderTextColor={COLORS.gray400}
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.inputIcon}>*</Text>
                <TextInput
                  style={[styles.input, styles.inputWithToggle]}
                  value={password}
                  onChangeText={onChangePassword}
                  secureTextEntry={!showPassword}
                  placeholder="••••••••"
                  placeholderTextColor={COLORS.gray400}
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.eyeIcon}>{showPassword ? '◑' : '◐'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, loading && styles.primaryButtonLoading]}
              onPress={onSignIn}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.white} size="small" />
              ) : (
                <View style={styles.buttonContent}>
                  <Text style={styles.buttonText}>Sign In</Text>
                  <Text style={styles.buttonArrow}>→</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Tenant Selection */}
        {tenantChoices.length > 0 ? (
          <View style={styles.tenantSection}>
            <Text style={styles.tenantHelper}>
              This account has multiple tenants. Select one to continue:
            </Text>
            {tenantChoices.map((tenant) => (
              <TouchableOpacity
                key={tenant.id}
                style={styles.tenantButton}
                onPress={() => onSelectTenant(tenant.id)}
                disabled={loading}
                activeOpacity={0.7}
              >
                <Text style={styles.tenantButtonText}>
                  {tenant.name || tenant.id}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {/* Sign-up prompt */}
        <View style={styles.signupRow}>
          <Text style={styles.signupText}>Don't have an account? </Text>
          <Text style={styles.signupLink}>Sign up</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%'
  },
  card: {
    backgroundColor: COLORS.gray50,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 24,
    gap: 16
  },
  header: {
    alignItems: 'center',
    gap: 6
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.gray900
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.gray500
  },

  /* Tabs */
  tabRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.gray100,
    borderRadius: 10,
    padding: 3,
    gap: 2
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center'
  },
  tabActive: {
    backgroundColor: COLORS.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.gray500
  },
  tabTextActive: {
    color: COLORS.blue600
  },

  /* Error */
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.red50,
    borderWidth: 1,
    borderColor: COLORS.red200,
    borderRadius: 10,
    padding: 12,
    gap: 8
  },
  errorIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.red600,
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 20,
    overflow: 'hidden'
  },
  errorText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.red600,
    lineHeight: 20
  },

  /* Info */
  infoBox: {
    backgroundColor: COLORS.green50,
    borderWidth: 1,
    borderColor: COLORS.green100,
    borderRadius: 10,
    padding: 12
  },
  infoText: {
    fontSize: 14,
    color: COLORS.green600
  },

  /* Form */
  form: {
    gap: 12
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.gray800,
    textAlign: 'center'
  },
  sectionDesc: {
    fontSize: 13,
    color: COLORS.gray500,
    textAlign: 'center'
  },

  /* Fields */
  fieldGroup: {
    gap: 6
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.gray700
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.gray300,
    borderRadius: 10,
    backgroundColor: COLORS.white
  },
  inputIcon: {
    paddingLeft: 14,
    fontSize: 16,
    color: COLORS.gray400,
    fontWeight: '600',
    width: 42,
    textAlign: 'center'
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    paddingRight: 14,
    fontSize: 15,
    color: COLORS.gray900
  },
  inputWithToggle: {
    paddingRight: 4
  },
  eyeButton: {
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  eyeIcon: {
    fontSize: 18,
    color: COLORS.gray400
  },

  /* Primary Button */
  primaryButton: {
    backgroundColor: COLORS.blue600,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6
  },
  primaryButtonLoading: {
    opacity: 0.8
  },
  primaryButtonDisabled: {
    opacity: 0.5
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '600'
  },
  buttonArrow: {
    color: COLORS.white,
    fontSize: 16
  },

  /* Tenant */
  tenantSection: {
    gap: 10,
    paddingTop: 4
  },
  tenantHelper: {
    color: COLORS.gray700,
    fontSize: 13,
    fontWeight: '500'
  },
  tenantButton: {
    borderWidth: 1,
    borderColor: '#93c5fd',
    backgroundColor: COLORS.blue50,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14
  },
  tenantButtonText: {
    color: COLORS.blue700,
    fontWeight: '600',
    fontSize: 14
  },

  /* Sign-up */
  signupRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 4
  },
  signupText: {
    fontSize: 13,
    color: COLORS.gray500
  },
  signupLink: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.blue600
  }
});
