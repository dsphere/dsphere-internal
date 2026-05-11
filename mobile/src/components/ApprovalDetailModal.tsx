import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { mobileApprovalApi } from '../lib/api';
import { colors, radii, shadows, spacing, typography } from '../theme';
import {
  CheckCircleIcon,
  ClockIcon,
  CloseIcon,
  XCircleIcon,
} from '../theme/icons';
import type {
  ApprovalApplication,
  ApprovalRecordDetail,
  ApprovalTabId,
  ApprovalTask,
  ApprovalTimeline,
  ApprovalTimelineEvent,
} from '../types/approval';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  WORKFLOW_TYPE_COLORS,
  WORKFLOW_TYPE_LABELS,
} from '../types/approval';
import { ApprovalActionSheet } from './ApprovalActionSheet';

type ListItem = ApprovalTask | ApprovalApplication;

type Props = {
  visible: boolean;
  item: ListItem | null;
  detail: ApprovalRecordDetail | null;
  timeline: ApprovalTimeline | null;
  loading: boolean;
  activeTab: ApprovalTabId;
  onClose: () => void;
  onActionComplete: () => void;
  runWithAccessToken: <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;
};

const formatDate = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '-';
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
};

const formatCurrency = (amount: number | undefined, currency?: string): string => {
  if (amount === undefined) return '-';
  const curr = currency || 'CNY';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: curr }).format(amount);
};

const getInitials = (name?: string | null): string => {
  if (!name) return '?';
  const parts = name.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
};

const getEventIcon = (eventType: string | null) => {
  switch (eventType?.toUpperCase()) {
    case 'APPROVE':
    case 'APPROVED':
      return <CheckCircleIcon size={16} color={colors.success} />;
    case 'REJECT':
    case 'REJECTED':
      return <XCircleIcon size={16} color={colors.error} />;
    default:
      return <ClockIcon size={16} color={colors.warning} />;
  }
};

export const ApprovalDetailModal = ({
  visible,
  item,
  detail,
  timeline,
  loading,
  activeTab,
  onClose,
  onActionComplete,
  runWithAccessToken,
}: Props) => {
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const showActions = activeTab === 'tasks' && item && 'actions' in item && item.actions?.length > 0;
  const showWithdraw = activeTab === 'myApplications' && detail?.status === 'pending';

  const handleAction = useCallback(async (actionKey: string, comment?: string) => {
    if (!item || !('taskId' in item) || !item.taskId) return;
    setActionLoading(true);
    try {
      await runWithAccessToken((token) =>
        mobileApprovalApi.postAction(token, item.taskId, actionKey, { comment })
      );
      setActionSheetVisible(false);
      onActionComplete();
    } catch (e: any) {
      alert(e?.message || 'Action failed');
    } finally {
      setActionLoading(false);
    }
  }, [item, runWithAccessToken, onActionComplete]);

  const handleWithdraw = useCallback(async () => {
    if (!item) return;
    setActionLoading(true);
    try {
      const workflowType = item.workflowType;
      const workflowId = item.workflowId;

      if (workflowType === 'expense') {
        await runWithAccessToken((token) => mobileApprovalApi.withdrawExpense(token, workflowId));
      } else if (workflowType === 'loan_advance' || workflowType === 'payment') {
        await runWithAccessToken((token) => mobileApprovalApi.withdrawLoanAdvance(token, workflowId));
      } else if (workflowType === 'loan_writeoff') {
        await runWithAccessToken((token) => mobileApprovalApi.withdrawLoanWriteoff(token, workflowId));
      } else if (workflowType === 'leave' || workflowType === 'sick') {
        await runWithAccessToken((token) => mobileApprovalApi.cancelLeave(token, workflowId));
      } else {
        throw new Error('Withdraw not supported for this workflow type');
      }
      onActionComplete();
    } catch (e: any) {
      alert(e?.message || 'Withdraw failed');
    } finally {
      setActionLoading(false);
    }
  }, [item, runWithAccessToken, onActionComplete]);

  const renderHeader = () => {
    if (!item) return null;
    const workflowColor = WORKFLOW_TYPE_COLORS[item.workflowType] || { bg: '#f1f5f9', text: '#64748b' };
    const statusColor = STATUS_COLORS[detail?.status || item.status] || { bg: '#f1f5f9', text: '#64748b' };

    return (
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <CloseIcon size={24} color={colors.textPrimary} />
          </Pressable>
          <View style={[styles.typeBadge, { backgroundColor: workflowColor.bg }]}>
            <Text style={[styles.typeText, { color: workflowColor.text }]}>
              {WORKFLOW_TYPE_LABELS[item.workflowType] || item.workflowType}
            </Text>
          </View>
        </View>
        <Text style={styles.headerTitle} numberOfLines={3}>{item.title || detail?.title}</Text>
        <View style={styles.headerMeta}>
          <View style={[styles.statusBadge, { backgroundColor: statusColor.bg }]}>
            <Text style={[styles.statusText, { color: statusColor.text }]}>
              {STATUS_LABELS[detail?.status || item.status] || item.status}
            </Text>
          </View>
          <Text style={styles.headerDate}>Created {formatDate(item.createdAt || detail?.createdDate)}</Text>
        </View>
      </View>
    );
  };

  const renderApprovalSteps = () => {
    const steps = detail?.approvalSteps;
    if (!steps?.length) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Approval Progress</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stepsScroll}>
          <View style={styles.stepsContainer}>
            {steps.map((step, index) => {
              const isLast = index === steps.length - 1;
              const stepColor =
                step.status === 'approved' ? colors.success :
                step.status === 'rejected' ? colors.error :
                step.status === 'current' ? colors.primary :
                colors.textMuted;

              return (
                <View key={index} style={styles.stepItem}>
                  <View style={[styles.stepCircle, { borderColor: stepColor }]}>
                    {step.status === 'approved' && <CheckCircleIcon size={16} color={colors.success} />}
                    {step.status === 'rejected' && <XCircleIcon size={16} color={colors.error} />}
                    {step.status === 'current' && <View style={[styles.stepDot, { backgroundColor: colors.primary }]} />}
                    {(step.status === 'pending' || step.status === 'skipped') && null}
                  </View>
                  {!isLast && <View style={[styles.stepLine, { backgroundColor: stepColor }]} />}
                  <Text style={[styles.stepLabel, { color: stepColor }]} numberOfLines={1}>
                    {step.label || `Step ${step.stepIndex + 1}`}
                  </Text>
                  {step.approverName && (
                    <Text style={styles.stepApprover} numberOfLines={1}>{step.approverName}</Text>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>
    );
  };

  const renderDetailSection = () => {
    if (!detail) return null;

    const rows: { label: string; value: string }[] = [];

    if (detail.workflowType === 'expense') {
      if (detail.totalAmount !== undefined) {
        rows.push({ label: 'Amount', value: formatCurrency(detail.totalAmount, detail.currency) });
      }
      if (detail.description) rows.push({ label: 'Description', value: detail.description });
      if (detail.approvalStage) rows.push({ label: 'Stage', value: detail.approvalStage });
    } else if (detail.workflowType === 'leave' || detail.workflowType === 'sick') {
      if (detail.leaveType) rows.push({ label: 'Type', value: detail.leaveType });
      if (detail.startDate) rows.push({ label: 'Start Date', value: formatDate(detail.startDate) });
      if (detail.endDate) rows.push({ label: 'End Date', value: formatDate(detail.endDate) });
      if (detail.days !== undefined) rows.push({ label: 'Days', value: String(detail.days) });
      if (detail.reason) rows.push({ label: 'Reason', value: detail.reason });
    } else if (detail.workflowType === 'payment') {
      if (detail.amount !== undefined) rows.push({ label: 'Amount', value: formatCurrency(detail.amount) });
      if (detail.paymentItem) rows.push({ label: 'Item', value: detail.paymentItem });
      if (detail.paymentType) rows.push({ label: 'Type', value: detail.paymentType });
      if (detail.counterpartyDisplay) rows.push({ label: 'Counterparty', value: detail.counterpartyDisplay });
      if (detail.notes) rows.push({ label: 'Notes', value: detail.notes });
    }

    if (detail.rejectionReason) {
      rows.push({ label: 'Rejection Reason', value: detail.rejectionReason });
    }

    if (rows.length === 0) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Details</Text>
        <View style={styles.detailCard}>
          {rows.map((row, index) => (
            <View key={index} style={[styles.detailRow, index < rows.length - 1 && styles.detailRowBorder]}>
              <Text style={styles.detailLabel}>{row.label}</Text>
              <Text style={styles.detailValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderTimeline = () => {
    const events = timeline?.events;
    if (!events?.length) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Timeline</Text>
        <View style={styles.timelineContainer}>
          {events.map((event: ApprovalTimelineEvent, index: number) => (
            <View key={event.eventId || index} style={styles.timelineItem}>
              <View style={styles.timelineIconWrap}>
                {getEventIcon(event.eventType)}
                {index < events.length - 1 && <View style={styles.timelineLine} />}
              </View>
              <View style={styles.timelineContent}>
                <View style={styles.timelineHeader}>
                  <Text style={styles.timelineActor}>{event.actor?.name || 'System'}</Text>
                  <Text style={styles.timelineDate}>{formatDate(event.at)}</Text>
                </View>
                <Text style={styles.timelineEvent}>
                  {event.eventType || 'Action'}
                </Text>
                {event.comment && (
                  <Text style={styles.timelineComment}>{event.comment}</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderFooter = () => {
    if (!showActions && !showWithdraw) return null;

    return (
      <View style={styles.footer}>
        {showWithdraw && (
          <Pressable
            style={[styles.footerButton, styles.withdrawButton]}
            onPress={handleWithdraw}
            disabled={actionLoading}
          >
            {actionLoading ? (
              <ActivityIndicator size="small" color={colors.error} />
            ) : (
              <Text style={styles.withdrawButtonText}>Withdraw</Text>
            )}
          </Pressable>
        )}
        {showActions && (
          <Pressable
            style={[styles.footerButton, styles.actionButton]}
            onPress={() => setActionSheetVisible(true)}
            disabled={actionLoading}
          >
            <Text style={styles.actionButtonText}>Take Action</Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {renderHeader()}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            {renderApprovalSteps()}
            {renderDetailSection()}
            {renderTimeline()}
          </ScrollView>
        )}
        {renderFooter()}
      </View>
      {item && 'actions' in item && item.actions && (
        <ApprovalActionSheet
          visible={actionSheetVisible}
          actions={item.actions}
          loading={actionLoading}
          onAction={handleAction}
          onClose={() => setActionSheetVisible(false)}
        />
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    backgroundColor: colors.surface,
    paddingTop: Platform.OS === 'ios' ? spacing.xl : spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    ...shadows.sm,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  typeText: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
  },
  headerTitle: {
    fontSize: typography.xl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    lineHeight: typography.xl * 1.3,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  headerDate: {
    fontSize: typography.sm,
    color: colors.textMuted,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionTitle: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  stepsScroll: {
    marginHorizontal: -spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  stepsContainer: {
    flexDirection: 'row',
    paddingRight: spacing.lg,
  },
  stepItem: {
    alignItems: 'center',
    width: 80,
    position: 'relative',
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  stepLine: {
    position: 'absolute',
    top: 14,
    left: 54,
    width: 26,
    height: 2,
  },
  stepLabel: {
    fontSize: typography.xs,
    fontWeight: typography.medium,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  stepApprover: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  detailCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    ...shadows.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: spacing.md,
  },
  detailRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  detailLabel: {
    fontSize: typography.sm,
    color: colors.textMuted,
    flex: 1,
  },
  detailValue: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textPrimary,
    flex: 2,
    textAlign: 'right',
  },
  timelineContainer: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    ...shadows.sm,
  },
  timelineItem: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  timelineIconWrap: {
    width: 24,
    alignItems: 'center',
    marginRight: spacing.sm,
  },
  timelineLine: {
    position: 'absolute',
    top: 20,
    left: 11,
    width: 2,
    height: 40,
    backgroundColor: colors.borderLight,
  },
  timelineContent: {
    flex: 1,
    paddingBottom: spacing.sm,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  timelineActor: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  timelineDate: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  timelineEvent: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  timelineComment: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    fontStyle: 'italic',
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceHover,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxl : spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    ...shadows.lg,
  },
  footerButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  withdrawButton: {
    backgroundColor: colors.errorLight,
  },
  withdrawButtonText: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.error,
  },
  actionButton: {
    backgroundColor: colors.primary,
  },
  actionButtonText: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textInverse,
  },
});
