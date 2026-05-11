import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radii, shadows, spacing, typography } from '../theme';
import {
  CheckCircleIcon,
  CloseIcon,
  CommentIcon,
  UndoIcon,
  XCircleIcon,
} from '../theme/icons';
import type { ApprovalAction } from '../types/approval';

type Props = {
  visible: boolean;
  actions: ApprovalAction[];
  loading: boolean;
  onAction: (actionKey: string, comment?: string) => void;
  onClose: () => void;
};

type ActionConfig = {
  icon: React.ReactNode;
  color: string;
  bgColor: string;
  requiresComment: boolean;
  commentLabel: string;
  commentPlaceholder: string;
};

const ACTION_CONFIGS: Record<string, ActionConfig> = {
  APPROVE: {
    icon: <CheckCircleIcon size={20} color={colors.success} />,
    color: colors.success,
    bgColor: colors.successLight,
    requiresComment: false,
    commentLabel: 'Comment (optional)',
    commentPlaceholder: 'Add a comment...',
  },
  REJECT: {
    icon: <XCircleIcon size={20} color={colors.error} />,
    color: colors.error,
    bgColor: colors.errorLight,
    requiresComment: true,
    commentLabel: 'Reason for rejection',
    commentPlaceholder: 'Please provide a reason for rejection...',
  },
  RETURN: {
    icon: <UndoIcon size={20} color={colors.warning} />,
    color: colors.warning,
    bgColor: colors.warningLight,
    requiresComment: true,
    commentLabel: 'Reason for returning',
    commentPlaceholder: 'Please explain what needs to be changed...',
  },
  COMMENT: {
    icon: <CommentIcon size={20} color={colors.info} />,
    color: colors.info,
    bgColor: colors.infoLight,
    requiresComment: true,
    commentLabel: 'Your comment',
    commentPlaceholder: 'Enter your comment...',
  },
};

const getActionConfig = (actionKey: string): ActionConfig => {
  return ACTION_CONFIGS[actionKey.toUpperCase()] || {
    icon: <CheckCircleIcon size={20} color={colors.primary} />,
    color: colors.primary,
    bgColor: colors.primaryLight,
    requiresComment: false,
    commentLabel: 'Comment (optional)',
    commentPlaceholder: 'Add a comment...',
  };
};

export const ApprovalActionSheet = ({
  visible,
  actions,
  loading,
  onAction,
  onClose,
}: Props) => {
  const [selectedAction, setSelectedAction] = useState<ApprovalAction | null>(null);
  const [comment, setComment] = useState('');

  const handleSelectAction = useCallback((action: ApprovalAction) => {
    const config = getActionConfig(action.actionKey);
    if (config.requiresComment) {
      setSelectedAction(action);
      setComment('');
    } else {
      setSelectedAction(action);
      setComment('');
    }
  }, []);

  const handleConfirm = useCallback(() => {
    if (!selectedAction) return;
    const config = getActionConfig(selectedAction.actionKey);
    if (config.requiresComment && !comment.trim()) {
      return;
    }
    onAction(selectedAction.actionKey, comment.trim() || undefined);
  }, [selectedAction, comment, onAction]);

  const handleClose = useCallback(() => {
    setSelectedAction(null);
    setComment('');
    onClose();
  }, [onClose]);

  const handleBack = useCallback(() => {
    setSelectedAction(null);
    setComment('');
  }, []);

  const renderActionList = () => (
    <View style={styles.actionList}>
      <Text style={styles.sheetTitle}>Select Action</Text>
      {actions.map((action) => {
        const config = getActionConfig(action.actionKey);
        return (
          <Pressable
            key={action.actionKey}
            style={styles.actionItem}
            onPress={() => handleSelectAction(action)}
            disabled={loading}
          >
            <View style={[styles.actionIcon, { backgroundColor: config.bgColor }]}>
              {config.icon}
            </View>
            <Text style={[styles.actionLabel, { color: config.color }]}>
              {action.label || action.actionKey}
            </Text>
          </Pressable>
        );
      })}
      <Pressable style={styles.cancelButton} onPress={handleClose} disabled={loading}>
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );

  const renderCommentForm = () => {
    if (!selectedAction) return null;
    const config = getActionConfig(selectedAction.actionKey);
    const canSubmit = !config.requiresComment || comment.trim().length > 0;

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.commentForm}
      >
        <View style={styles.commentHeader}>
          <Pressable style={styles.backButton} onPress={handleBack} disabled={loading}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.commentTitle}>
            {selectedAction.label || selectedAction.actionKey}
          </Text>
          <View style={styles.backButton} />
        </View>
        <Text style={styles.commentLabel}>{config.commentLabel}</Text>
        <TextInput
          style={styles.commentInput}
          multiline
          numberOfLines={4}
          placeholder={config.commentPlaceholder}
          placeholderTextColor={colors.textMuted}
          value={comment}
          onChangeText={setComment}
          editable={!loading}
          textAlignVertical="top"
        />
        <View style={styles.commentActions}>
          <Pressable
            style={styles.cancelButton}
            onPress={handleClose}
            disabled={loading}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[
              styles.confirmButton,
              { backgroundColor: config.color },
              (!canSubmit || loading) && styles.confirmButtonDisabled,
            ]}
            onPress={handleConfirm}
            disabled={!canSubmit || loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Text style={styles.confirmText}>
                {selectedAction.label || selectedAction.actionKey}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <Pressable style={styles.overlay} onPress={handleClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          {selectedAction ? renderCommentForm() : renderActionList()}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxxl : spacing.xl,
    ...shadows.xl,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.borderDark,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  sheetTitle: {
    fontSize: typography.lg,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  actionList: {
    paddingHorizontal: spacing.lg,
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  actionLabel: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
  },
  cancelButton: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: typography.md,
    fontWeight: typography.medium,
    color: colors.textMuted,
  },
  commentForm: {
    paddingHorizontal: spacing.lg,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  backButton: {
    width: 60,
  },
  backText: {
    fontSize: typography.md,
    color: colors.primary,
  },
  commentTitle: {
    fontSize: typography.lg,
    fontWeight: typography.bold,
    color: colors.textPrimary,
  },
  commentLabel: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  commentInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    fontSize: typography.md,
    color: colors.textPrimary,
    minHeight: 120,
    backgroundColor: colors.surfaceHover,
  },
  commentActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  confirmButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonDisabled: {
    opacity: 0.5,
  },
  confirmText: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textInverse,
  },
});
