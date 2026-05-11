import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RDProjectDetailModal } from '../components/RDProjectDetailModal';
import { RDTaskDetailModal } from '../components/RDTaskDetailModal';
import { mobileRDApi } from '../lib/api';
import { colors, radii, shadows, spacing, typography } from '../theme';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon } from '../theme/icons';
import type { RDProject, RDProjectUpsertPayload, RDTask, RDTaskUpsertPayload } from '../types/rdproject';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;
type TabKey = 'tasks' | 'projects';
type ViewMode = 'compact' | 'executive';

interface Props {
  runWithAccessToken: RunWithAccessToken;
  onBack: () => void;
}

const getPriorityColor = (priority: string) => {
  switch (priority) {
    case 'Critical':
      return colors.error;
    case 'High':
      return colors.warning;
    case 'Medium':
      return colors.info;
    case 'Low':
      return colors.success;
    default:
      return colors.textMuted;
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

const toDueDateLabel = (date?: string) => {
  if (!date) return 'No due date';
  const due = new Date(date);
  const now = new Date();
  const dayDiff = Math.ceil((due.getTime() - now.getTime()) / 86400000);
  if (Number.isNaN(dayDiff)) return 'No due date';
  if (dayDiff < 0) return `Overdue ${Math.abs(dayDiff)}d`;
  if (dayDiff === 0) return 'Due today';
  if (dayDiff === 1) return 'Due tomorrow';
  if (dayDiff <= 7) return `Due in ${dayDiff}d`;
  return `Due ${due.toLocaleDateString()}`;
};

export function RDProjectScreen({ runWithAccessToken, onBack }: Props) {
  const [activeTab, setActiveTab] = useState<TabKey>('tasks');
  const [viewMode, setViewMode] = useState<ViewMode>('compact');
  const [tasks, setTasks] = useState<RDTask[]>([]);
  const [projects, setProjects] = useState<RDProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedTask, setSelectedTask] = useState<RDTask | null>(null);
  const [selectedProject, setSelectedProject] = useState<RDProject | null>(null);
  const [projectTasks, setProjectTasks] = useState<RDTask[]>([]);
  const [projectTasksLoading, setProjectTasksLoading] = useState(false);

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [isCreateTask, setIsCreateTask] = useState(false);
  const [isCreateProject, setIsCreateProject] = useState(false);
  const [createTaskProjectId, setCreateTaskProjectId] = useState<string | undefined>();

  const loadTasks = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const data = await runWithAccessToken((token) => mobileRDApi.getMyTasks(token));
      setTasks(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load tasks');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken]);

  const loadProjects = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const data = await runWithAccessToken((token) => mobileRDApi.getProjects(token, 'basic'));
      setProjects(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load projects');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [runWithAccessToken]);

  const loadProjectTasks = useCallback(async (projectId: string) => {
    setProjectTasksLoading(true);
    try {
      const data = await runWithAccessToken((token) => mobileRDApi.getTasksByProject(token, projectId));
      setProjectTasks(data);
    } catch (e: any) {
      console.error('Failed to load project tasks:', e);
    } finally {
      setProjectTasksLoading(false);
    }
  }, [runWithAccessToken]);

  useEffect(() => {
    if (activeTab === 'tasks') void loadTasks();
    else void loadProjects();
  }, [activeTab, loadProjects, loadTasks]);

  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return tasks;
    const q = searchQuery.toLowerCase();
    return tasks.filter((t) =>
      t.title.toLowerCase().includes(q) ||
      t.projectName?.toLowerCase().includes(q) ||
      t.status?.toLowerCase().includes(q),
    );
  }, [tasks, searchQuery]);

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter((p) => p.name.toLowerCase().includes(q) || p.status?.toLowerCase().includes(q));
  }, [projects, searchQuery]);

  const taskDoneCount = useMemo(
    () => tasks.filter((t) => (t.status || '').toLowerCase().includes('complete')).length,
    [tasks],
  );

  const handleRefresh = () => {
    if (activeTab === 'tasks') void loadTasks(true);
    else void loadProjects(true);
  };

  const handleTaskPress = (task: RDTask) => {
    setSelectedTask(task);
    setIsCreateTask(false);
    setShowTaskModal(true);
  };

  const handleProjectPress = (project: RDProject) => {
    setSelectedProject(project);
    setIsCreateProject(false);
    setProjectTasks([]);
    setShowProjectModal(true);
  };

  const handleCreateTask = (projectId?: string) => {
    setSelectedTask(null);
    setIsCreateTask(true);
    setCreateTaskProjectId(projectId);
    setShowTaskModal(true);
  };

  const handleCreateProject = () => {
    setSelectedProject(null);
    setIsCreateProject(true);
    setShowProjectModal(true);
  };

  const handleSaveTask = async (data: Partial<RDTaskUpsertPayload>) => {
    if (isCreateTask) {
      await runWithAccessToken((token) => mobileRDApi.createTask(token, data as RDTaskUpsertPayload));
      setShowTaskModal(false);
      if (activeTab === 'tasks') void loadTasks();
      if (createTaskProjectId && selectedProject) void loadProjectTasks(createTaskProjectId);
      return;
    }

    if (selectedTask) {
      await runWithAccessToken((token) => mobileRDApi.updateTask(token, selectedTask.id, data));
      if (activeTab === 'tasks') void loadTasks();
      if (selectedProject) void loadProjectTasks(selectedProject.id);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    await runWithAccessToken((token) => mobileRDApi.deleteTask(token, taskId));
    setShowTaskModal(false);
    if (activeTab === 'tasks') void loadTasks();
    if (selectedProject) void loadProjectTasks(selectedProject.id);
  };

  const handleSaveProject = async (data: Partial<RDProjectUpsertPayload>) => {
    if (isCreateProject) {
      await runWithAccessToken((token) => mobileRDApi.createProject(token, data as RDProjectUpsertPayload));
      setShowProjectModal(false);
      void loadProjects();
      return;
    }

    if (selectedProject) {
      await runWithAccessToken((token) => mobileRDApi.updateProject(token, selectedProject.id, data));
      void loadProjects();
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    await runWithAccessToken((token) => mobileRDApi.deleteProject(token, projectId));
    setShowProjectModal(false);
    void loadProjects();
  };

  const renderHeader = () => (
    <View style={styles.headerShell}>
      <View style={styles.headerRow}>
        <Pressable style={styles.backButton} onPress={onBack}>
          <ChevronLeftIcon size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>R&D Workspace</Text>
        <Pressable
          style={styles.addButton}
          onPress={() => (activeTab === 'tasks' ? handleCreateTask() : handleCreateProject())}
        >
          <PlusIcon size={18} color={colors.textInverse} />
        </Pressable>
      </View>

      {viewMode === 'executive' ? (
        <>
          <Text style={styles.headerSubtitle}>
            {activeTab === 'tasks' ? 'Personal execution queue' : 'Project delivery pipeline'}
          </Text>
          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Total</Text>
              <Text style={styles.metricValue}>{activeTab === 'tasks' ? tasks.length : projects.length}</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>{activeTab === 'tasks' ? 'Done' : 'Active'}</Text>
              <Text style={styles.metricValue}>
                {activeTab === 'tasks'
                  ? taskDoneCount
                  : projects.filter((p) => (p.status || '').toLowerCase().includes('progress')).length}
              </Text>
            </View>
          </View>
        </>
      ) : (
        <View style={styles.compactStatsRow}>
          <Text style={styles.compactStatsText}>
            {activeTab === 'tasks'
              ? `${taskDoneCount}/${tasks.length} done`
              : `${projects.filter((p) => (p.status || '').toLowerCase().includes('progress')).length} active`}
          </Text>
          <Text style={styles.compactStatsText}>
            {activeTab === 'tasks' ? `${tasks.length} tasks` : `${projects.length} projects`}
          </Text>
        </View>
      )}
    </View>
  );

  const renderTabs = () => (
    <View style={styles.tabsOuter}>
      <Pressable
        style={[styles.tabButton, activeTab === 'tasks' && styles.tabButtonActive]}
        onPress={() => setActiveTab('tasks')}
      >
        <Text style={[styles.tabText, activeTab === 'tasks' && styles.tabTextActive]}>My Tasks</Text>
      </Pressable>
      <Pressable
        style={[styles.tabButton, activeTab === 'projects' && styles.tabButtonActive]}
        onPress={() => setActiveTab('projects')}
      >
        <Text style={[styles.tabText, activeTab === 'projects' && styles.tabTextActive]}>Projects</Text>
      </Pressable>
    </View>
  );

  const renderModeToggle = () => (
    <View style={styles.modeToggleOuter}>
      <Pressable
        style={[styles.modeButton, viewMode === 'compact' && styles.modeButtonActive]}
        onPress={() => setViewMode('compact')}
      >
        <Text style={[styles.modeText, viewMode === 'compact' && styles.modeTextActive]}>Compact</Text>
      </Pressable>
      <Pressable
        style={[styles.modeButton, viewMode === 'executive' && styles.modeButtonActive]}
        onPress={() => setViewMode('executive')}
      >
        <Text style={[styles.modeText, viewMode === 'executive' && styles.modeTextActive]}>Executive</Text>
      </Pressable>
    </View>
  );

  const renderSearchBar = () => (
    <View style={styles.searchContainer}>
      <SearchIcon size={16} color={colors.textMuted} />
      <TextInput
        style={styles.searchInput}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={activeTab === 'tasks' ? 'Search by task, project, status...' : 'Search by project or status...'}
        placeholderTextColor={colors.textMuted}
      />
    </View>
  );

  const renderPill = (text: string, color: string) => (
    <View style={[styles.pill, { backgroundColor: `${color}1A` }]}>
      <View style={[styles.pillDot, { backgroundColor: color }]} />
      <Text style={[styles.pillText, { color }]}>{text}</Text>
    </View>
  );

  const renderTaskItem = ({ item }: { item: RDTask }) => (
    <Pressable
      style={({ pressed }) => [
        styles.listCard,
        viewMode === 'compact' ? styles.listCardCompact : styles.listCardExecutive,
        pressed && styles.listCardPressed,
      ]}
      onPress={() => handleTaskPress(item)}
    >
      <View style={styles.listCardMain}>
        <Text style={[styles.cardTitle, viewMode === 'compact' && styles.cardTitleCompact]} numberOfLines={viewMode === 'compact' ? 1 : 2}>
          {item.title}
        </Text>
        <Text style={styles.cardSubtitle} numberOfLines={1}>{item.projectName || 'Unassigned project'}</Text>
        <View style={styles.cardBadgeRow}>
          {renderPill(item.status || 'New', getStatusColor(item.status || ''))}
          {renderPill(item.priority || 'Medium', getPriorityColor(item.priority || ''))}
          {viewMode === 'compact' ? (
            <Text style={styles.inlineDue}>{toDueDateLabel(item.dueDate)}</Text>
          ) : null}
        </View>
      </View>
      {viewMode === 'executive' ? (
        <View style={styles.cardRight}>
          <Text style={styles.cardHint}>{toDueDateLabel(item.dueDate)}</Text>
          <ChevronRightIcon size={18} color={colors.textMuted} />
        </View>
      ) : (
        <ChevronRightIcon size={16} color={colors.textMuted} />
      )}
    </Pressable>
  );

  const renderProjectItem = ({ item }: { item: RDProject }) => (
    <Pressable
      style={({ pressed }) => [
        styles.listCard,
        viewMode === 'compact' ? styles.listCardCompact : styles.listCardExecutive,
        pressed && styles.listCardPressed,
      ]}
      onPress={() => handleProjectPress(item)}
    >
      <View style={styles.listCardMain}>
        <Text style={[styles.cardTitle, viewMode === 'compact' && styles.cardTitleCompact]} numberOfLines={1}>{item.name}</Text>
        <View style={styles.cardBadgeRow}>
          {renderPill(item.status || 'Planning', getStatusColor(item.status || ''))}
          {renderPill(item.priority || 'Medium', getPriorityColor(item.priority || ''))}
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${item.progress || 0}%` }]} />
        </View>
        <View style={styles.projectMetaRow}>
          <Text style={styles.projectMetaText}>Progress {item.progress || 0}%</Text>
          <Text style={styles.projectMetaText}>
            {item.unfinishedTaskCount ?? 0} task{(item.unfinishedTaskCount ?? 0) === 1 ? '' : 's'} remaining
          </Text>
        </View>
      </View>
      <ChevronRightIcon size={viewMode === 'compact' ? 16 : 18} color={colors.textMuted} />
    </Pressable>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>
        {activeTab === 'tasks' ? 'No tasks found' : 'No projects found'}
      </Text>
      <Text style={styles.emptyText}>
        {error || (activeTab === 'tasks' ? 'Create a task or adjust your search keywords.' : 'Create your first project to start tracking work.')}
      </Text>
      {error ? (
        <Pressable style={styles.retryButton} onPress={handleRefresh}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      {renderHeader()}
      {renderTabs()}
      {renderModeToggle()}
      {renderSearchBar()}

      {activeTab === 'tasks' ? (
        <FlatList
          data={filteredTasks}
          keyExtractor={(item) => item.id}
          renderItem={renderTaskItem}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={loading ? null : renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      ) : (
        <FlatList
          data={filteredProjects}
          keyExtractor={(item) => item.id}
          renderItem={renderProjectItem}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={loading ? null : renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}

      {loading && (activeTab === 'tasks' ? filteredTasks : filteredProjects).length === 0 ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : null}

      <RDTaskDetailModal
        visible={showTaskModal}
        task={selectedTask}
        isCreate={isCreateTask}
        viewMode={viewMode}
        projectId={createTaskProjectId}
        onClose={() => {
          setShowTaskModal(false);
          setCreateTaskProjectId(undefined);
        }}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />

      <RDProjectDetailModal
        visible={showProjectModal}
        project={selectedProject}
        isCreate={isCreateProject}
        viewMode={viewMode}
        tasks={projectTasks}
        tasksLoading={projectTasksLoading}
        onClose={() => setShowProjectModal(false)}
        onSave={handleSaveProject}
        onDelete={handleDeleteProject}
        onTaskPress={(task) => {
          setSelectedTask(task);
          setIsCreateTask(false);
          setShowTaskModal(true);
        }}
        onCreateTask={() => handleCreateTask(selectedProject?.id)}
        onLoadTasks={loadProjectTasks}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerShell: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHover,
    marginRight: spacing.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.lg,
    fontWeight: typography.bold,
    color: colors.textPrimary,
  },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    ...shadows.sm,
  },
  headerSubtitle: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    backgroundColor: colors.primaryLight,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  metricLabel: {
    fontSize: typography.xs,
    color: colors.primary,
    fontWeight: typography.medium,
  },
  metricValue: {
    fontSize: typography.lg,
    color: colors.primaryDark,
    fontWeight: typography.bold,
    marginTop: 2,
  },
  tabsOuter: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: radii.md,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    fontWeight: typography.semibold,
  },
  tabTextActive: {
    color: colors.textInverse,
  },
  modeToggleOuter: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
  },
  modeButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  modeButtonActive: {
    backgroundColor: colors.primaryLight,
  },
  modeText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
    color: colors.textSecondary,
  },
  modeTextActive: {
    color: colors.primary,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.sm,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
    paddingTop: spacing.sm,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadows.sm,
  },
  listCardCompact: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
  },
  listCardExecutive: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  listCardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  listCardMain: {
    flex: 1,
    gap: spacing.xs,
    marginRight: spacing.sm,
  },
  cardTitle: {
    fontSize: typography.base,
    fontWeight: typography.bold,
    color: colors.textPrimary,
  },
  cardTitleCompact: {
    fontSize: typography.sm,
  },
  cardSubtitle: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  cardBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  inlineDue: {
    marginLeft: spacing.xs,
    fontSize: typography.xs,
    color: colors.textMuted,
    fontWeight: typography.medium,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: radii.full,
    marginRight: 6,
  },
  pillText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  cardRight: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  cardHint: {
    fontSize: typography.xs,
    color: colors.textMuted,
    textAlign: 'right',
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  projectMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  projectMetaText: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  emptyState: {
    marginTop: spacing.xxxl,
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  compactStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  compactStatsText: {
    fontSize: typography.xs,
    color: colors.textSecondary,
    fontWeight: typography.medium,
  },
  emptyTitle: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  retryButton: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  retryText: {
    color: colors.textInverse,
    fontSize: typography.sm,
    fontWeight: typography.semibold,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${colors.background}F0`,
  },
});
