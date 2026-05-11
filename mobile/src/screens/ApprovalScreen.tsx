import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { mobileApprovalApi } from '../lib/api';
import { colors, radii, shadows, spacing, typography } from '../theme';
import { ClipboardCheckIcon, FileTextIcon, HistoryIcon } from '../theme/icons';
import type {
  ApprovalApplication,
  ApprovalRecordDetail,
  ApprovalTabId,
  ApprovalTask,
  ApprovalTimeline,
} from '../types/approval';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  WORKFLOW_TYPE_COLORS,
  WORKFLOW_TYPE_LABELS,
} from '../types/approval';
import { ApprovalDetailModal } from '../components/ApprovalDetailModal';

type Props = {
  runWithAccessToken: <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;
  onCountChange?: (count: number) => void;
};

type TabConfig = {
  id: ApprovalTabId;
  label: string;
  icon: React.ReactNode;
};

const TABS: TabConfig[] = [
  { id: 'tasks', label: 'To Approve', icon: <ClipboardCheckIcon size={16} /> },
  { id: 'myApplications', label: 'My Applications', icon: <FileTextIcon size={16} /> },
  { id: 'history', label: 'History', icon: <HistoryIcon size={16} /> },
];

type ListItem = ApprovalTask | ApprovalApplication;

const formatDate = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '';
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
};

const getInitials = (name?: string | null): string => {
  if (!name) return '?';
  const parts = name.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
};

export const ApprovalScreen = ({ runWithAccessToken, onCountChange }: Props) => {
  const [activeTab, setActiveTab] = useState<ApprovalTabId>('tasks');
  const [tasks, setTasks] = useState<ApprovalTask[]>([]);
  const [myApplications, setMyApplications] = useState<ApprovalApplication[]>([]);
  const [history, setHistory] = useState<ApprovalTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<ListItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ApprovalRecordDetail | null>(null);
  const [timeline, setTimeline] = useState<ApprovalTimeline | null>(null);

  const loadTasks = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await runWithAccessToken((token) => mobileApprovalApi.getTasks(token));
      setTasks(response.data);
      onCountChange?.(response.data.length);
    } catch (e: any) {
      setError(e?.message || 'Failed to load tasks');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken, onCountChange]);

  const loadMyApplications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await runWithAccessToken((token) => mobileApprovalApi.getMyApplications(token));
      setMyApplications(response.data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load applications');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken]);

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await runWithAccessToken((token) => mobileApprovalApi.getHistory(token));
      setHistory(response.data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load history');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken]);

  const loadCurrentTab = useCallback((isRefresh = false) => {
    switch (activeTab) {
      case 'tasks':
        return loadTasks(isRefresh);
      case 'myApplications':
        return loadMyApplications(isRefresh);
      case 'history':
        return loadHistory(isRefresh);
    }
  }, [activeTab, loadTasks, loadMyApplications, loadHistory]);

  useEffect(() => {
    void loadCurrentTab();
  }, [activeTab]);

  const currentList = useMemo((): ListItem[] => {
    switch (activeTab) {
      case 'tasks':
        return tasks;
      case 'myApplications':
        return myApplications;
      case 'history':
        return history;
      default:
        return [];
    }
  }, [activeTab, tasks, myApplications, history]);

  const openDetail = useCallback(async (item: ListItem) => {
    setSelectedItem(item);
    setDetailLoading(true);
    setDetail(null);
    setTimeline(null);
    try {
      const [detailResult, timelineResult] = await Promise.all([
        runWithAccessToken((token) =>
          mobileApprovalApi.getRecordDetail(token, item.workflowType, item.workflowId)
        ),
        item.instanceId
          ? runWithAccessToken((token) => mobileApprovalApi.getTimeline(token, item.instanceId))
          : Promise.resolve(null),
      ]);
      setDetail(detailResult);
      setTimeline(timelineResult);
    } catch (e: any) {
      setError(e?.message || 'Failed to load detail');
    } finally {
      setDetailLoading(false);
    }
  }, [runWithAccessToken]);

  const closeDetail = useCallback(() => {
    setSelectedItem(null);
    setDetail(null);
    setTimeline(null);
  }, []);

  const handleActionComplete = useCallback(() => {
    closeDetail();
    void loadCurrentTab(true);
  }, [closeDetail, loadCurrentTab]);

  const renderTabBar = () => (
    <View style={styles.tabBar}>
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <Pressable
            key={tab.id}
            style={[styles.tabItem, isActive && styles.tabItemActive]}
            onPress={() => setActiveTab(tab.id)}
          >
            {React.cloneElement(tab.icon as React.ReactElement, {
              color: isActive ? colors.primary : colors.textMuted,
            })}
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const renderItem = useCallback(({ item }: { item: ListItem }) => {
    const workflowColor = WORKFLOW_TYPE_COLORS[item.workflowType] || { bg: '#f1f5f9', text: '#64748b' };
    const statusColor = STATUS_COLORS[item.status] || { bg: '#f1f5f9', text: '#64748b' };

    return (
      <Pressable style={styles.card} onPress={() => openDetail(item)}>
        <View style={styles.cardHeader}>
          <View style={styles.applicantRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(item.applicant?.name)}</Text>
            </View>
            <View style={styles.applicantInfo}>
              <Text style={styles.applicantName} numberOfLines={1}>
                {item.applicant?.name || 'Unknown'}
              </Text>
              <Text style={styles.createdAt}>{formatDate(item.createdAt)}</Text>
            </View>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusColor.bg }]}>
            <Text style={[styles.statusText, { color: statusColor.text }]}>
              {STATUS_LABELS[item.status] || item.status}
            </Text>
          </View>
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        <View style={styles.cardFooter}>
          <View style={[styles.typeBadge, { backgroundColor: workflowColor.bg }]}>
            <Text style={[styles.typeText, { color: workflowColor.text }]}>
              {WORKFLOW_TYPE_LABELS[item.workflowType] || item.workflowType}
            </Text>
          </View>
          {activeTab === 'tasks' && (item as ApprovalTask).actions?.length > 0 && (
            <Text style={styles.actionHint}>
              {(item as ApprovalTask).actions.length} action{(item as ApprovalTask).actions.length > 1 ? 's' : ''}
            </Text>
          )}
        </View>
      </Pressable>
    );
  }, [activeTab, openDetail]);

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <ClipboardCheckIcon size={48} color={colors.textMuted} />
      <Text style={styles.emptyTitle}>
        {activeTab === 'tasks' && 'No pending approvals'}
        {activeTab === 'myApplications' && 'No applications'}
        {activeTab === 'history' && 'No history'}
      </Text>
      <Text style={styles.emptySubtitle}>
        {activeTab === 'tasks' && 'You have no items waiting for your approval'}
        {activeTab === 'myApplications' && "You haven't submitted any applications"}
        {activeTab === 'history' && "You haven't processed any approvals yet"}
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      {renderTabBar()}
      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => loadCurrentTab()}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={currentList}
          keyExtractor={(item) => item.id || `${item.workflowType}-${item.workflowId}`}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadCurrentTab(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        />
      )}
      <ApprovalDetailModal
        visible={!!selectedItem}
        item={selectedItem}
        detail={detail}
        timeline={timeline}
        loading={detailLoading}
        activeTab={activeTab}
        onClose={closeDetail}
        onActionComplete={handleActionComplete}
        runWithAccessToken={runWithAccessToken}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    paddingHorizontal: spacing.md,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.primary,
  },
  tabLabel: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textMuted,
  },
  tabLabelActive: {
    color: colors.primary,
    fontWeight: typography.semibold,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  errorText: {
    fontSize: typography.md,
    color: colors.error,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  retryButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  retryText: {
    color: colors.textInverse,
    fontSize: typography.md,
    fontWeight: typography.semibold,
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    ...shadows.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  applicantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  avatarText: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.primary,
  },
  applicantInfo: {
    flex: 1,
  },
  applicantName: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  createdAt: {
    fontSize: typography.xs,
    color: colors.textMuted,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  statusText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  cardTitle: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    lineHeight: typography.base * 1.4,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  typeBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  typeText: {
    fontSize: typography.xs,
    fontWeight: typography.medium,
  },
  actionHint: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl * 2,
    paddingHorizontal: spacing.xl,
  },
  emptyTitle: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  emptySubtitle: {
    fontSize: typography.md,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
