import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, PlusIcon } from '../theme/icons';
import type { RDProject, RDProjectStatus, RDPriority, RDProjectUpsertPayload, RDTask } from '../types/rdproject';

type ViewMode = 'compact' | 'executive';

interface Props {
  visible: boolean;
  project: RDProject | null;
  isCreate?: boolean;
  viewMode?: ViewMode;
  tasks?: RDTask[];
  tasksLoading?: boolean;
  onClose: () => void;
  onSave: (data: Partial<RDProjectUpsertPayload>) => Promise<void>;
  onDelete?: (projectId: string) => Promise<void>;
  onTaskPress?: (task: RDTask) => void;
  onCreateTask?: () => void;
  onLoadTasks?: (projectId: string) => void;
}

const PRIORITY_OPTIONS: RDPriority[] = ['Low', 'Medium', 'High', 'Critical'];
const STATUS_OPTIONS: RDProjectStatus[] = ['Planning', 'In Progress', 'Testing', 'Completed', 'On Hold', 'Cancelled'];

const getPriorityColor = (priority: RDPriority) => {
  switch (priority) {
    case 'Critical': return colors.error;
    case 'High': return colors.warning;
    case 'Medium': return colors.info;
    case 'Low': return colors.success;
    default: return colors.textMuted;
  }
};

const getStatusColor = (status: RDProjectStatus) => {
  switch (status) {
    case 'Completed': return colors.success;
    case 'In Progress': return colors.info;
    case 'Testing': return colors.warning;
    case 'On Hold': return colors.error;
    case 'Cancelled': return colors.textMuted;
    default: return colors.primary;
  }
};

export function RDProjectDetailModal({
  visible,
  project,
  isCreate = false,
  viewMode = 'compact',
  tasks = [],
  tasksLoading = false,
  onClose,
  onSave,
  onDelete,
  onTaskPress,
  onCreateTask,
  onLoadTasks,
}: Props) {
  const [isEditing, setIsEditing] = useState(isCreate);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showTasks, setShowTasks] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<RDProjectStatus>('Planning');
  const [priority, setPriority] = useState<RDPriority>('Medium');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');

  useEffect(() => {
    if (visible) {
      if (project) {
        setName(project.name || '');
        setDescription(project.description || '');
        setStatus(project.status || 'Planning');
        setPriority(project.priority || 'Medium');
        setStartDate(project.startDate ? project.startDate.split('T')[0] : '');
        setTargetDate(project.targetDate ? project.targetDate.split('T')[0] : '');
      } else {
        setName('');
        setDescription('');
        setStatus('Planning');
        setPriority('Medium');
        setStartDate('');
        setTargetDate('');
      }
      setIsEditing(isCreate);
      setError('');
      setShowTasks(false);
    }
  }, [visible, project, isCreate]);

  useEffect(() => {
    if (showTasks && project?.id && onLoadTasks) {
      onLoadTasks(project.id);
    }
  }, [showTasks, project?.id, onLoadTasks]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError('Project name is required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onSave({
        name: name.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        startDate: startDate || undefined,
        targetDate: targetDate || undefined,
      });
      if (!isCreate) {
        setIsEditing(false);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to save project');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    if (!project?.id || !onDelete) return;
    Alert.alert(
      'Delete Project',
      `Are you sure you want to delete "${project.name}"? This will also delete all tasks in this project.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              await onDelete(project.id);
            } catch (e: any) {
              setError(e?.message || 'Failed to delete project');
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const renderHeader = () => (
    <View style={[styles.header, viewMode === 'compact' && styles.headerCompact]}>
      <Pressable style={styles.headerButton} onPress={showTasks ? () => setShowTasks(false) : onClose}>
        <ChevronLeftIcon size={24} color={colors.textPrimary} />
      </Pressable>
      <Text style={[styles.headerTitle, viewMode === 'compact' && styles.headerTitleCompact]} numberOfLines={1}>
        {showTasks ? `${project?.name} Tasks` : isCreate ? 'New Project' : isEditing ? 'Edit Project' : project?.name || 'Project'}
      </Text>
      <View style={styles.headerRight}>
        <View style={styles.modeBadge}>
          <Text style={styles.modeBadgeText}>{viewMode === 'compact' ? 'Compact' : 'Executive'}</Text>
        </View>
        {showTasks && onCreateTask && (
          <Pressable style={styles.addButton} onPress={onCreateTask}>
            <PlusIcon size={20} color={colors.textInverse} />
          </Pressable>
        )}
        {!showTasks && !isCreate && !isEditing && (
          <Pressable style={styles.editButton} onPress={() => setIsEditing(true)}>
            <Text style={styles.editButtonText}>Edit</Text>
          </Pressable>
        )}
        {!showTasks && isEditing && !isCreate && (
          <Pressable
            style={styles.cancelButton}
            onPress={() => {
              setIsEditing(false);
              if (project) {
                setName(project.name || '');
                setDescription(project.description || '');
                setStatus(project.status || 'Planning');
                setPriority(project.priority || 'Medium');
                setStartDate(project.startDate ? project.startDate.split('T')[0] : '');
                setTargetDate(project.targetDate ? project.targetDate.split('T')[0] : '');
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

  const renderProgressBar = () => {
    const progress = project?.progress || 0;
    return (
      <View style={styles.progressContainer}>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>
        <Text style={styles.progressText}>{progress}%</Text>
      </View>
    );
  };

  const renderTaskItem = ({ item }: { item: RDTask }) => (
    <Pressable
      style={({ pressed }) => [styles.taskItem, pressed && styles.taskItemPressed]}
      onPress={() => onTaskPress?.(item)}
    >
      <View style={styles.taskInfo}>
        <Text style={styles.taskTitle} numberOfLines={1}>{item.title}</Text>
        <View style={styles.taskMeta}>
          <View style={[styles.taskStatusBadge, { backgroundColor: getStatusColor(item.status as any) + '20' }]}>
            <Text style={[styles.taskStatusText, { color: getStatusColor(item.status as any) }]}>{item.status}</Text>
          </View>
          {item.dueDate && (
            <Text style={[styles.taskDueDate, viewMode === 'compact' && styles.taskDueDateCompact]}>
              Due: {new Date(item.dueDate).toLocaleDateString()}
            </Text>
          )}
        </View>
      </View>
      <ChevronRightIcon size={20} color={colors.textMuted} />
    </Pressable>
  );

  const renderProjectDetails = () => (
    <ScrollView
      style={styles.content}
      contentContainerStyle={[styles.contentInner, viewMode === 'compact' && styles.contentInnerCompact]}
    >
      {renderField(
        'Name',
        isEditing ? (
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Project name"
            placeholderTextColor={colors.textMuted}
          />
        ) : (
          <Text style={styles.fieldValue}>{project?.name || '-'}</Text>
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
          <Text style={styles.fieldValue}>{project?.description || '-'}</Text>
        )
      )}

      {renderField('Priority', renderPrioritySelector())}
      {renderField('Status', renderStatusSelector())}

      {!isCreate && project && renderField('Progress', renderProgressBar())}

      {renderField(
        'Start Date',
        isEditing ? (
          <TextInput
            style={styles.input}
            value={startDate}
            onChangeText={setStartDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
          />
        ) : (
          <Text style={styles.fieldValue}>
            {project?.startDate ? new Date(project.startDate).toLocaleDateString() : '-'}
          </Text>
        )
      )}

      {renderField(
        'Target Date',
        isEditing ? (
          <TextInput
            style={styles.input}
            value={targetDate}
            onChangeText={setTargetDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
          />
        ) : (
          <Text style={styles.fieldValue}>
            {project?.targetDate ? new Date(project.targetDate).toLocaleDateString() : '-'}
          </Text>
        )
      )}

      {!isCreate && !isEditing && project && (
        <Pressable
          style={[styles.viewTasksButton, viewMode === 'compact' && styles.viewTasksButtonCompact]}
          onPress={() => setShowTasks(true)}
        >
          <Text style={styles.viewTasksButtonText}>
            View Tasks ({project.unfinishedTaskCount ?? 0} remaining)
          </Text>
          <ChevronRightIcon size={20} color={colors.primary} />
        </Pressable>
      )}
    </ScrollView>
  );

  const renderTasksList = () => (
    <FlatList
      data={tasks}
      keyExtractor={(item) => item.id}
      renderItem={renderTaskItem}
      contentContainerStyle={styles.tasksList}
      ListEmptyComponent={
        tasksLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, viewMode === 'compact' && styles.emptyTextCompact]}>No tasks in this project</Text>
          </View>
        )
      }
    />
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

        {showTasks ? renderTasksList() : renderProjectDetails()}

        {!showTasks && isEditing && (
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
                  {isCreate ? 'Create Project' : 'Save Changes'}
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
  addButton: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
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
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  progressBar: {
    flex: 1,
    height: 10,
    backgroundColor: colors.surfaceHover,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  progressText: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textSecondary,
    minWidth: 40,
    textAlign: 'right',
  },
  viewTasksButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  viewTasksButtonCompact: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  viewTasksButtonText: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.primary,
  },
  tasksList: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  taskItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  taskItemPressed: {
    backgroundColor: colors.surfaceHover,
  },
  taskInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  taskTitle: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.textPrimary,
  },
  taskMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  taskStatusBadge: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.xs,
  },
  taskStatusText: {
    fontSize: typography.xs,
    fontWeight: typography.medium,
  },
  taskDueDate: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  taskDueDateCompact: {
    fontSize: 10,
  },
  loadingContainer: {
    padding: spacing.xxxl,
    alignItems: 'center',
  },
  emptyContainer: {
    padding: spacing.xxxl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: typography.base,
    color: colors.textMuted,
  },
  emptyTextCompact: {
    fontSize: typography.sm,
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
