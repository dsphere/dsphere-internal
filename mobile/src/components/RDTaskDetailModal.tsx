import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { ChevronLeftIcon, CloseIcon } from '../theme/icons';
import type { RDTask, RDPriority, RDTaskUpsertPayload } from '../types/rdproject';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;
type ViewMode = 'compact' | 'executive';

interface Props {
  visible: boolean;
  task: RDTask | null;
  isCreate?: boolean;
  viewMode?: ViewMode;
  projectId?: string;
  onClose: () => void;
  onSave: (data: Partial<RDTaskUpsertPayload>) => Promise<void>;
  onDelete?: (taskId: string) => Promise<void>;
}

const PRIORITY_OPTIONS: RDPriority[] = ['Low', 'Medium', 'High', 'Critical'];
const STATUS_OPTIONS = ['New', 'In Progress', 'Testing', 'Completed', 'On Hold', 'Cancelled'];

const getPriorityColor = (priority: RDPriority) => {
  switch (priority) {
    case 'Critical': return colors.error;
    case 'High': return colors.warning;
    case 'Medium': return colors.info;
    case 'Low': return colors.success;
    default: return colors.textMuted;
  }
};

const getStatusColor = (status: string) => {
  const s = status?.toLowerCase() || '';
  if (s.includes('completed') || s.includes('done')) return colors.success;
  if (s.includes('progress') || s.includes('active')) return colors.info;
  if (s.includes('testing') || s.includes('review')) return colors.warning;
  if (s.includes('hold') || s.includes('blocked')) return colors.error;
  if (s.includes('cancelled')) return colors.textMuted;
  return colors.primary;
};

export function RDTaskDetailModal({
  visible,
  task,
  isCreate = false,
  viewMode = 'compact',
  projectId,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const [isEditing, setIsEditing] = useState(isCreate);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('New');
  const [priority, setPriority] = useState<RDPriority>('Medium');
  const [dueDate, setDueDate] = useState('');

  useEffect(() => {
    if (visible) {
      if (task) {
        setTitle(task.title || '');
        setDescription(task.description || '');
        setStatus(task.status || 'New');
        setPriority(task.priority || 'Medium');
        setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
      } else {
        setTitle('');
        setDescription('');
        setStatus('New');
        setPriority('Medium');
        setDueDate('');
      }
      setIsEditing(isCreate);
      setError('');
    }
  }, [visible, task, isCreate]);

  const handleSave = async () => {
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onSave({
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        dueDate: dueDate || undefined,
        projectId: projectId || task?.projectId,
      });
      if (!isCreate) {
        setIsEditing(false);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to save task');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    if (!task?.id || !onDelete) return;
    Alert.alert(
      'Delete Task',
      `Are you sure you want to delete "${task.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              await onDelete(task.id);
            } catch (e: any) {
              setError(e?.message || 'Failed to delete task');
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const renderHeader = () => (
    <View style={[styles.header, viewMode === 'compact' && styles.headerCompact]}>
      <Pressable style={styles.headerButton} onPress={onClose}>
        <ChevronLeftIcon size={24} color={colors.textPrimary} />
      </Pressable>
      <Text style={[styles.headerTitle, viewMode === 'compact' && styles.headerTitleCompact]} numberOfLines={1}>
        {isCreate ? 'New Task' : isEditing ? 'Edit Task' : task?.title || 'Task'}
      </Text>
      <View style={styles.headerRight}>
        <View style={styles.modeBadge}>
          <Text style={styles.modeBadgeText}>{viewMode === 'compact' ? 'Compact' : 'Executive'}</Text>
        </View>
        {!isCreate && !isEditing && (
          <Pressable
            style={styles.editButton}
            onPress={() => setIsEditing(true)}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </Pressable>
        )}
        {isEditing && !isCreate && (
          <Pressable
            style={styles.cancelButton}
            onPress={() => {
              setIsEditing(false);
              if (task) {
                setTitle(task.title || '');
                setDescription(task.description || '');
                setStatus(task.status || 'New');
                setPriority(task.priority || 'Medium');
                setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
              }
            }}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  const renderField = (label: string, content: React.ReactNode) => (
    <View style={[styles.fieldCard, viewMode === 'compact' && styles.fieldCardCompact]}>
      <Text style={[styles.fieldLabel, viewMode === 'compact' && styles.fieldLabelCompact]}>{label}</Text>
      {content}
    </View>
  );

  const renderPrioritySelector = () => (
    <View style={styles.optionsRow}>
      {PRIORITY_OPTIONS.map((p) => (
        <Pressable
          key={p}
          style={[
            styles.optionChip,
            viewMode === 'compact' && styles.optionChipCompact,
            priority === p && { backgroundColor: getPriorityColor(p) },
          ]}
          onPress={() => isEditing && setPriority(p)}
          disabled={!isEditing}
        >
          <Text
            style={[
              styles.optionChipText,
              viewMode === 'compact' && styles.optionChipTextCompact,
              priority === p && { color: colors.textInverse },
            ]}
          >
            {p}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const renderStatusSelector = () => (
    <View style={styles.optionsRow}>
      {STATUS_OPTIONS.map((s) => (
        <Pressable
          key={s}
          style={[
            styles.optionChip,
            viewMode === 'compact' && styles.optionChipCompact,
            status === s && { backgroundColor: getStatusColor(s) },
          ]}
          onPress={() => isEditing && setStatus(s)}
          disabled={!isEditing}
        >
          <Text
            style={[
              styles.optionChipText,
              viewMode === 'compact' && styles.optionChipTextCompact,
              status === s && { color: colors.textInverse },
            ]}
          >
            {s}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {renderHeader()}

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => setError('')}>
              <CloseIcon size={16} color={colors.error} />
            </Pressable>
          </View>
        ) : null}

        <ScrollView
          style={styles.content}
          contentContainerStyle={[styles.contentInner, viewMode === 'compact' && styles.contentInnerCompact]}
        >
          {renderField(
            'Title',
            isEditing ? (
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="Task title"
                placeholderTextColor={colors.textMuted}
              />
            ) : (
              <Text style={styles.fieldValue}>{task?.title || '-'}</Text>
            )
          )}

          {renderField(
            'Description',
            isEditing ? (
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="Description"
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
              />
            ) : (
              <Text style={styles.fieldValue}>{task?.description || '-'}</Text>
            )
          )}

          {renderField('Priority', renderPrioritySelector())}
          {renderField('Status', renderStatusSelector())}

          {renderField(
            'Due Date',
            isEditing ? (
              <TextInput
                style={styles.input}
                value={dueDate}
                onChangeText={setDueDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
              />
            ) : (
              <Text style={styles.fieldValue}>
                {task?.dueDate ? new Date(task.dueDate).toLocaleDateString() : '-'}
              </Text>
            )
          )}

          {!isCreate && task?.projectName && (
            renderField(
              'Project',
              <Text style={styles.fieldValue}>{task.projectName}</Text>
            )
          )}

          {!isCreate && task?.assignedToName && (
            renderField(
              'Assigned To',
              <Text style={styles.fieldValue}>{task.assignedToName}</Text>
            )
          )}

          {!isCreate && task?.createdAt && (
            renderField(
              'Created',
              <Text style={styles.fieldValue}>
                {new Date(task.createdAt).toLocaleDateString()}
              </Text>
            )
          )}
        </ScrollView>

        {isEditing && (
          <View style={[styles.footer, viewMode === 'compact' && styles.footerCompact]}>
            {!isCreate && onDelete && (
              <Pressable
                style={[styles.deleteButton, viewMode === 'compact' && styles.deleteButtonCompact]}
                onPress={handleDelete}
                disabled={loading}
              >
                <Text style={styles.deleteButtonText}>Delete</Text>
              </Pressable>
            )}
            <Pressable
              style={[
                styles.saveButton,
                viewMode === 'compact' && styles.saveButtonCompact,
                loading && styles.saveButtonDisabled,
              ]}
              onPress={handleSave}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Text style={styles.saveButtonText}>
                  {isCreate ? 'Create Task' : 'Save Changes'}
                </Text>
              )}
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    ...shadows.sm,
  },
  headerCompact: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  headerButton: {
    padding: spacing.xs,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.md,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    marginHorizontal: spacing.md,
  },
  headerTitleCompact: {
    fontSize: typography.sm,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  modeBadge: {
    backgroundColor: colors.surfaceHover,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  modeBadgeText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: typography.semibold,
  },
  editButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  editButtonText: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.textInverse,
  },
  cancelButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  cancelButtonText: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textSecondary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.errorLight,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: typography.sm,
    color: colors.error,
    marginRight: spacing.sm,
  },
  content: {
    flex: 1,
  },
  contentInner: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  contentInnerCompact: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  fieldCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  fieldCardCompact: {
    padding: spacing.sm,
    gap: 4,
  },
  fieldLabel: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  fieldLabelCompact: {
    fontSize: 10,
  },
  fieldValue: {
    fontSize: typography.base,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  optionChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionChipCompact: {
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
  },
  optionChipText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
    color: colors.textSecondary,
  },
  optionChipTextCompact: {
    fontSize: 10,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadows.sm,
  },
  footerCompact: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  deleteButton: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.error,
    backgroundColor: colors.errorLight,
  },
  deleteButtonCompact: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  deleteButtonText: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.error,
  },
  saveButton: {
    flex: 1,
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonCompact: {
    paddingVertical: spacing.sm,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontSize: typography.base,
    fontWeight: typography.semibold,
    color: colors.textInverse,
  },
});
