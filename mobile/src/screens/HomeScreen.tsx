import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { mobileActivityApi } from '../lib/api';
import { colors, spacing, radii, typography, shadows, isIOS } from '../theme';
import {
  TicketIcon,
  BuildingIcon,
  ClipboardCheckIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  CommentIcon,
  ActivityIcon,
  CodeIcon,
} from '../theme/icons';
import type { ActivityItem, ActivityType } from '../types/activity';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;

type ModuleKey = 'ticket' | 'customer' | 'approval' | 'rd';

type Props = {
  runWithAccessToken: RunWithAccessToken;
  userName?: string;
  onNavigateToModule: (module: ModuleKey, params?: { entityId?: string }) => void;
};

const MODULE_NAV_CONFIG: Array<{
  key: ModuleKey;
  label: string;
  icon: React.ReactNode;
  bgColor: string;
}> = [
  {
    key: 'ticket',
    label: 'Tickets',
    icon: <TicketIcon size={28} color={colors.textInverse} />,
    bgColor: colors.primary,
  },
  {
    key: 'customer',
    label: 'Customers',
    icon: <BuildingIcon size={28} color={colors.textInverse} />,
    bgColor: colors.accent,
  },
  {
    key: 'approval',
    label: 'Approvals',
    icon: <ClipboardCheckIcon size={28} color={colors.textInverse} />,
    bgColor: '#16a34a',
  },
  {
    key: 'rd',
    label: 'R&D',
    icon: <CodeIcon size={28} color={colors.textInverse} />,
    bgColor: '#8b5cf6',
  },
];

const getActivityIcon = (type: ActivityType) => {
  switch (type) {
    case 'ticket_created':
      return <TicketIcon size={20} color={colors.primary} />;
    case 'ticket_updated':
      return <TicketIcon size={20} color={colors.accent} />;
    case 'ticket_comment':
      return <CommentIcon size={20} color={colors.textSecondary} />;
    case 'approval_pending':
      return <ClockIcon size={20} color={colors.warning} />;
    case 'approval_approved':
      return <CheckCircleIcon size={20} color={colors.success} />;
    case 'approval_rejected':
      return <XCircleIcon size={20} color={colors.error} />;
    default:
      return <ActivityIcon size={20} color={colors.textMuted} />;
  }
};

const getTimeAgo = (timestamp: string): string => {
  const now = new Date();
  const date = new Date(timestamp);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
};

const getGreeting = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

export function HomeScreen({ runWithAccessToken, userName, onNavigateToModule }: Props) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadActivities = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const response = await runWithAccessToken((token) => mobileActivityApi.getFeed(token, 20));
      setActivities(response.items);
    } catch (e: any) {
      setError(e?.message || 'Failed to load activities');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  const handleActivityPress = useCallback((item: ActivityItem) => {
    if (item.entityType === 'ticket') {
      onNavigateToModule('ticket', { entityId: item.entityId });
    } else if (item.entityType === 'approval') {
      onNavigateToModule('approval', { entityId: item.entityId });
    } else if (item.entityType === 'customer') {
      onNavigateToModule('customer', { entityId: item.entityId });
    }
  }, [onNavigateToModule]);

  const renderModuleNavItem = ({ key, label, icon, bgColor }: typeof MODULE_NAV_CONFIG[0]) => (
    <Pressable
      key={key}
      style={({ pressed }) => [
        styles.navItem,
        pressed && styles.navItemPressed,
      ]}
      onPress={() => onNavigateToModule(key)}
    >
      <View style={[styles.navIconContainer, { backgroundColor: bgColor }]}>
        {icon}
      </View>
      <Text style={styles.navLabel}>{label}</Text>
    </Pressable>
  );

  const renderActivityItem = ({ item }: { item: ActivityItem }) => (
    <Pressable
      style={({ pressed }) => [
        styles.activityItem,
        pressed && styles.activityItemPressed,
      ]}
      onPress={() => handleActivityPress(item)}
    >
      <View style={styles.activityIconContainer}>
        {getActivityIcon(item.type)}
      </View>
      <View style={styles.activityContent}>
        <Text style={styles.activityTitle} numberOfLines={1}>
          {item.title}
        </Text>
        {item.subtitle && (
          <Text style={styles.activitySubtitle} numberOfLines={1}>
            {item.subtitle}
          </Text>
        )}
      </View>
      <Text style={styles.activityTime}>{getTimeAgo(item.timestamp)}</Text>
    </Pressable>
  );

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      <View style={styles.greetingSection}>
        <Text style={styles.greetingText}>{getGreeting()},</Text>
        <Text style={styles.userName}>{userName || 'User'}</Text>
      </View>

      <View style={styles.navSection}>
        <Text style={styles.sectionTitle}>Quick Access</Text>
        <View style={styles.navGrid}>
          {MODULE_NAV_CONFIG.map(renderModuleNavItem)}
        </View>
      </View>

      <View style={styles.activityHeader}>
        <Text style={styles.sectionTitle}>Recent Activity</Text>
        {loading && !refreshing && (
          <ActivityIndicator size="small" color={colors.primary} />
        )}
      </View>
    </View>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <ActivityIcon size={48} color={colors.textMuted} />
      <Text style={styles.emptyText}>
        {error || 'No recent activity'}
      </Text>
      {error && (
        <Pressable style={styles.retryButton} onPress={() => loadActivities()}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={activities}
        keyExtractor={(item) => item.id}
        renderItem={renderActivityItem}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={loading ? null : renderEmptyState}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadActivities(true)}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

      {loading && activities.length === 0 && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    paddingBottom: spacing.xxl,
  },
  headerContainer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  greetingSection: {
    marginBottom: spacing.xl,
  },
  greetingText: {
    fontSize: typography.lg,
    fontWeight: typography.normal,
    color: colors.textSecondary,
  },
  userName: {
    fontSize: typography.xxl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  navSection: {
    marginBottom: spacing.xl,
  },
  navGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  navItem: {
    width: '48%',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
    ...shadows.md,
  },
  navItemPressed: {
    backgroundColor: colors.surfaceHover,
    transform: [{ scale: 0.98 }],
  },
  navIconContainer: {
    width: 56,
    height: 56,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  navLabel: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginVertical: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    ...shadows.sm,
  },
  activityItemPressed: {
    backgroundColor: colors.surfaceHover,
  },
  activityIconContainer: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  activityContent: {
    flex: 1,
    marginRight: spacing.sm,
  },
  activityTitle: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  activitySubtitle: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  activityTime: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.lg,
  },
  emptyText: {
    fontSize: typography.base,
    color: colors.textMuted,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.primaryLight,
    borderRadius: radii.sm,
  },
  retryText: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.primary,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
