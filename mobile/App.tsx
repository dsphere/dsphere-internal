import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { mobileAuthApi, mobileApprovalApi, mobilePushApi } from './src/lib/api';
import { AiAssistantScreen } from './src/screens/AiAssistantScreen';
import { ApprovalScreen } from './src/screens/ApprovalScreen';
import { CustomerScreen } from './src/screens/CustomerScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RDProjectScreen } from './src/screens/RDProjectScreen';
import { SigninScreen } from './src/screens/SigninScreen';
import { TicketScreen } from './src/screens/TicketScreen';
import { colors, spacing, radii, typography, shadows } from './src/theme';
import { TicketIcon, BuildingIcon, BrainIcon, ClipboardCheckIcon, HomeIcon, LogoutIcon } from './src/theme/icons';
import type {
  AuthUser,
  MobileAuthTokens,
  TenantSelectionChallenge,
  TenantMembership
} from './src/types';

const REFRESH_TOKEN_KEY = 'dsphere_mobile_refresh_token';
const ACCESS_TOKEN_KEY = 'dsphere_mobile_access_token';
const DEVICE_ID_KEY = 'dsphere_mobile_device_id';
const APPROVAL_COUNT_POLL_INTERVAL = 60000;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function getOrCreateDeviceId(): Promise<string> {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = `${Device.modelName || 'device'}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    console.log('Push notifications only work on physical devices');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.log('Push notification permission denied');
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('approvals', {
      name: 'Approvals',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#4f46e5',
    });
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  return token.data;
}

type ModuleKey = 'ticket' | 'customer' | 'home' | 'approval' | 'ai';

const MODULE_ORDER: ModuleKey[] = ['ticket', 'customer', 'home', 'approval', 'ai'];

const MODULE_CONFIG: Record<ModuleKey, { label: string; icon: React.ReactNode }> = {
  ticket: { label: 'Tickets', icon: <TicketIcon size={22} color={colors.textMuted} /> },
  customer: { label: 'Customers', icon: <BuildingIcon size={22} color={colors.textMuted} /> },
  home: {
    label: 'Home',
    icon: <Image source={require('./assets/icon.png')} style={{ width: 28, height: 28, borderRadius: 14 }} resizeMode="cover" />,
  },
  approval: { label: 'Approvals', icon: <ClipboardCheckIcon size={22} color={colors.textMuted} /> },
  ai: { label: 'AI', icon: <BrainIcon size={22} color={colors.textMuted} /> },
};

const isTenantSelectionChallenge = (value: unknown): value is TenantSelectionChallenge => {
  if (!value || typeof value !== 'object') return false;
  return (value as TenantSelectionChallenge).requiresTenantSelection === true;
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const getInitials = (name?: string) => {
  if (!name) return '?';
  const parts = name.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
};

export default function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tokens, setTokens] = useState<MobileAuthTokens | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [tenantSelectionToken, setTenantSelectionToken] = useState('');
  const [tenantChoices, setTenantChoices] = useState<TenantMembership[]>([]);
  const [activeModule, setActiveModule] = useState<ModuleKey>('home');
  const [subScreen, setSubScreen] = useState<'rd' | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [approvalCount, setApprovalCount] = useState(0);
  const approvalCountIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  const loggedIn = Boolean(user && tokens);

  const withAutoRefresh = async <T,>(work: (accessToken: string) => Promise<T>): Promise<T> => {
    if (!tokens?.accessToken || !tokens.refreshToken) throw new Error('Not signed in');
    try {
      return await work(tokens.accessToken);
    } catch (e: any) {
      if (e?.status !== 401) throw e;
      const refreshed = await mobileAuthApi.refresh(tokens.refreshToken);
      setUser(refreshed.user);
      setTokens(refreshed.auth);
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, refreshed.auth.accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshed.auth.refreshToken);
      return work(refreshed.auth.accessToken);
    }
  };

  const restoreSession = async () => {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    if (!refreshToken) return;
    try {
      const refreshed = await mobileAuthApi.refresh(refreshToken);
      setUser(refreshed.user);
      setTokens(refreshed.auth);
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, refreshed.auth.accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshed.auth.refreshToken);
    } catch {
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    }
  };

  useEffect(() => {
    void restoreSession();
  }, []);

  const fetchApprovalCount = useCallback(async () => {
    if (!tokens?.accessToken) return;
    try {
      const count = await mobileApprovalApi.getTasksCount(tokens.accessToken);
      setApprovalCount(count);
    } catch {
      // Silently fail - badge just won't update
    }
  }, [tokens?.accessToken]);

  useEffect(() => {
    if (!loggedIn) {
      setApprovalCount(0);
      return;
    }
    void fetchApprovalCount();
    approvalCountIntervalRef.current = setInterval(fetchApprovalCount, APPROVAL_COUNT_POLL_INTERVAL);
    return () => {
      if (approvalCountIntervalRef.current) {
        clearInterval(approvalCountIntervalRef.current);
        approvalCountIntervalRef.current = null;
      }
    };
  }, [loggedIn, fetchApprovalCount]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && loggedIn) {
        void fetchApprovalCount();
      }
    });
    return () => subscription.remove();
  }, [loggedIn, fetchApprovalCount]);

  // Register for push notifications when logged in
  useEffect(() => {
    if (!loggedIn || !tokens?.accessToken) {
      return;
    }

    const registerPush = async () => {
      try {
        const devId = await getOrCreateDeviceId();
        setDeviceId(devId);

        const token = await registerForPushNotifications();
        if (token) {
          setPushToken(token);
          await mobilePushApi.registerToken(tokens.accessToken, {
            deviceId: devId,
            pushToken: token,
            platform: Platform.OS as 'ios' | 'android',
            appVersion: Constants.expoConfig?.version,
          });
        }
      } catch (e) {
        console.error('Failed to register push notifications:', e);
      }
    };

    void registerPush();
  }, [loggedIn, tokens?.accessToken]);

  // Handle notification taps
  useEffect(() => {
    // Handle notifications when app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener((notification: Notifications.Notification) => {
      const data = notification.request.content.data as { type?: string } | undefined;
      if (data?.type === 'approval') {
        void fetchApprovalCount();
      }
    });

    // Handle notification taps (when user taps on notification)
    responseListener.current = Notifications.addNotificationResponseReceivedListener((response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data as { type?: string } | undefined;
      if (data?.type === 'approval') {
        setActiveModule('approval');
      }
    });

    return () => {
      if (notificationListener.current) {
        Notifications.removeNotificationSubscription(notificationListener.current);
      }
      if (responseListener.current) {
        Notifications.removeNotificationSubscription(responseListener.current);
      }
    };
  }, [fetchApprovalCount]);

  const onSignIn = async () => {
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const response = await mobileAuthApi.login(email.trim(), password);
      if (isTenantSelectionChallenge(response)) {
        setTenantSelectionToken(response.tenantSelectionToken);
        setTenantChoices(response.tenants || []);
        setInfo('This account has multiple tenants. Pick one to continue.');
        return;
      }
      const signedIn = response as { user: AuthUser; auth: MobileAuthTokens };
      setUser(signedIn.user);
      setTokens(signedIn.auth);
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, signedIn.auth.accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, signedIn.auth.refreshToken);
      setInfo('Sign-in successful.');
    } catch (e: any) {
      setError(e?.message || 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const onSelectTenant = async (tenantId: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await mobileAuthApi.selectTenant(tenantSelectionToken, tenantId);
      setUser(response.user);
      setTokens(response.auth);
      setTenantChoices([]);
      setTenantSelectionToken('');
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, response.auth.accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, response.auth.refreshToken);
      setInfo('Tenant selected and sign-in complete.');
    } catch (e: any) {
      setError(e?.message || 'Tenant selection failed');
    } finally {
      setLoading(false);
    }
  };

  const onLogout = async () => {
    // Unregister push token before logging out
    if (tokens?.accessToken && deviceId) {
      try {
        await mobilePushApi.unregisterToken(tokens.accessToken, { deviceId });
      } catch {
        // Ignore errors during logout
      }
    }

    if (tokens?.refreshToken) {
      await mobileAuthApi.logout(tokens.refreshToken).catch(() => null);
    }
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    setUser(null);
    setTokens(null);
    setPushToken(null);
    setInfo('Signed out.');
    setShowUserMenu(false);
  };

  const handleNavigateToModule = useCallback((module: 'ticket' | 'customer' | 'approval' | 'rd', params?: { entityId?: string }) => {
    if (module === 'rd') {
      setSubScreen('rd');
    } else {
      setSubScreen(null);
      setActiveModule(module);
    }
  }, []);

  const activeModuleNode = useMemo(() => {
    if (!loggedIn) return null;
    if (activeModule === 'home') {
      return (
        <HomeScreen
          runWithAccessToken={withAutoRefresh}
          userName={user?.name}
          onNavigateToModule={handleNavigateToModule}
        />
      );
    }
    if (activeModule === 'ticket') {
      return <TicketScreen runWithAccessToken={withAutoRefresh} />;
    }
    if (activeModule === 'customer') {
      return <CustomerScreen runWithAccessToken={withAutoRefresh} />;
    }
    if (activeModule === 'approval') {
      return <ApprovalScreen runWithAccessToken={withAutoRefresh} onCountChange={setApprovalCount} />;
    }
    return <AiAssistantScreen runWithAccessToken={withAutoRefresh} />;
  }, [activeModule, loggedIn, tokens?.accessToken, tokens?.refreshToken, user?.name, handleNavigateToModule]);

  const renderHeader = () => (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable style={styles.avatar} onPress={() => setShowUserMenu((prev) => !prev)}>
          <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
        </Pressable>
        <View style={styles.headerInfo}>
          <Text style={styles.headerGreeting}>{getGreeting()},</Text>
          <Text style={styles.headerName}>{user?.name || 'User'}</Text>
        </View>
      </View>
      <View style={styles.headerRight}>
        <View style={styles.tenantBadge}>
          <Text style={styles.tenantBadgeText} numberOfLines={1}>
            {user?.tenantName || 'Tenant'}
          </Text>
        </View>
      </View>
    </View>
  );

  const renderBottomTabs = () => (
    <View style={styles.bottomTabs}>
      {MODULE_ORDER.map((key) => {
        const isActive = activeModule === key;
        const config = MODULE_CONFIG[key];
        const showBadge = key === 'approval' && approvalCount > 0;
        const isHomeTab = key === 'home';
        return (
          <Pressable
            key={key}
            style={[styles.tab, isActive && styles.tabActive]}
            onPress={() => setActiveModule(key)}
          >
            <View style={[
              styles.tabIconWrap,
              isActive && styles.tabIconWrapActive,
              isHomeTab && styles.homeTabIconWrap,
              isHomeTab && isActive && styles.homeTabIconWrapActive,
            ]}>
              {isHomeTab
                ? config.icon
                : React.cloneElement(config.icon as React.ReactElement, {
                  color: isActive ? colors.primary : colors.textMuted,
                })}
              {showBadge && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {approvalCount > 99 ? '99+' : approvalCount}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
              {config.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  if (!loggedIn) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          style={styles.flex1}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.signInContainer}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.brandRow}>
              <View style={styles.brandIcon}>
                <Text style={styles.brandIconText}>DS</Text>
              </View>
              <View>
                <Text style={styles.title}>DSphere</Text>
                <Text style={styles.titleSub}>Internal Platform</Text>
              </View>
            </View>
            <SigninScreen
              email={email}
              password={password}
              loading={loading}
              info={info}
              error={error}
              tenantChoices={tenantChoices}
              onChangeEmail={setEmail}
              onChangePassword={setPassword}
              onSignIn={onSignIn}
              onSelectTenant={onSelectTenant}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (subScreen === 'rd') {
    return (
      <SafeAreaView style={styles.safeAreaLoggedIn}>
        <StatusBar style="dark" />
        <RDProjectScreen
          runWithAccessToken={withAutoRefresh}
          onBack={() => setSubScreen(null)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeAreaLoggedIn}>
      <StatusBar style="dark" />
      <View style={styles.mainContainer}>
        {renderHeader()}
        {showUserMenu && (
          <View style={styles.userMenuOverlay}>
            <Pressable style={styles.userMenuBackdrop} onPress={() => setShowUserMenu(false)} />
            <View style={styles.userMenuCard}>
              <Pressable
                style={({ pressed }) => [styles.userMenuItem, pressed && styles.userMenuItemPressed]}
                onPress={() => {
                  setShowUserMenu(false);
                  void onLogout();
                }}
              >
                <LogoutIcon size={18} color={colors.error} />
                <Text style={styles.userMenuItemText}>Sign out</Text>
              </Pressable>
            </View>
          </View>
        )}
        <View style={styles.contentContainer}>
          {activeModuleNode}
        </View>
        {renderBottomTabs()}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex1: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  safeAreaLoggedIn: {
    flex: 1,
    backgroundColor: colors.background,
  },
  mainContainer: {
    flex: 1,
    position: 'relative',
  },
  signInContainer: {
    padding: spacing.xl,
    gap: spacing.xl,
    flexGrow: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.md,
  },
  brandIconText: {
    color: colors.textInverse,
    fontSize: typography.lg,
    fontWeight: typography.bold,
  },
  title: {
    fontSize: typography.xxl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  titleSub: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    ...shadows.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  avatarText: {
    color: colors.textInverse,
    fontSize: typography.md,
    fontWeight: typography.bold,
  },
  headerInfo: {
    flex: 1,
  },
  headerGreeting: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  headerName: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  tenantBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    maxWidth: 100,
  },
  tenantBadgeText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
    color: colors.primary,
  },
  userMenuOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
  },
  userMenuBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  userMenuCard: {
    position: 'absolute',
    top: 76,
    left: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 150,
    ...shadows.md,
  },
  userMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  userMenuItemPressed: {
    backgroundColor: colors.surfaceHover,
  },
  userMenuItemText: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.error,
  },
  
  // Content
  contentContainer: {
    flex: 1,
  },
  
  // Bottom Tabs
  bottomTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxl : spacing.md,
    paddingHorizontal: spacing.lg,
    ...shadows.lg,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  tabActive: {},
  tabIconWrap: {
    width: 44,
    height: 32,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconWrapActive: {
    backgroundColor: colors.primaryLight,
  },
  homeTabIconWrap: {
    backgroundColor: colors.primary,
    width: 48,
    height: 48,
    borderRadius: radii.full,
    marginTop: -16,
    ...shadows.md,
  },
  homeTabIconWrapActive: {
    backgroundColor: colors.primaryDark,
  },
  tabLabel: {
    fontSize: typography.xs,
    fontWeight: typography.medium,
    color: colors.textMuted,
  },
  tabLabelActive: {
    color: colors.primary,
    fontWeight: typography.semibold,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: typography.bold,
    color: colors.textInverse,
  },
});
