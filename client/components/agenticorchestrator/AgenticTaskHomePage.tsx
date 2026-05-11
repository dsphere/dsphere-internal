import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Plus, Search, Workflow } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { useDsphereWebSocket } from '../../hooks/useDsphereWebSocket';
import { PlainTextInput } from '../uicontrols';
import StandardMainPage from '../uicontrols/StandardMainPage';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import TaskCard from './TaskCard';
import TaskDetailPanel from './TaskDetailPanel';
import NewTaskDialog from './NewTaskDialog';
import { interpolateLocale } from '../../utils/interpolateLocale';
import type { ListOrchestratorTasksResponse, OrchestratorTask } from './types';

const AgenticTaskHomePage: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const tenantId = user?.tenantId ?? null;
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useQuery<ListOrchestratorTasksResponse>({
    queryKey: ['agenticorchestrator', 'tasks'],
    queryFn: () => api.dsphereOrchestrator.listTasks(),
    retry: false,
  });

  useDsphereWebSocket({ subscribeAll: true, tenantId });

  const tasks = data?.tasks ?? [];

  const filteredTasks = useMemo<OrchestratorTask[]>(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((taskItem) => {
      const title = (taskItem.title || '').toLowerCase();
      const type = String(taskItem.task_type || '').toLowerCase();
      return title.includes(q) || type.includes(q);
    });
  }, [tasks, search]);
  const selectedTask = useMemo(
    () => tasks.find((taskItem) => taskItem.id === selectedTaskId) || null,
    [tasks, selectedTaskId],
  );
  const detailDialogOpen = detailDrawerOpen && !!selectedTask;

  const renderTaskList = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-8 text-sm text-gray-400">
          {t('dsphere.orchestrator.home.loadingTasks')}
        </div>
      );
    }
    if (error) {
      return (
        <div className="px-4 py-6 text-xs text-gray-500 space-y-1">
          <div className="font-medium text-gray-700">{t('dsphere.orchestrator.home.loadTasksFailed')}</div>
          <div className="text-gray-400 break-words">
            {error instanceof Error ? error.message : String(error)}
          </div>
        </div>
      );
    }
    if (filteredTasks.length === 0) {
      return (
        <div className="px-4 py-8 text-center text-xs text-gray-400">
          {tasks.length === 0
            ? t('dsphere.orchestrator.home.emptyTasks')
            : interpolateLocale(t('dsphere.orchestrator.home.noMatch'), { q: search })}
        </div>
      );
    }
    return filteredTasks.map((task) => (
      <TaskCard
        key={task.id}
        task={task}
        selected={task.id === selectedTaskId}
        onClick={setSelectedTaskId}
      />
    ));
  };

  const pageSubtitle = t('dsphere.orchestrator.subtitle');
  const taskCountLabel = useMemo(
    () => (tasks.length === 1
      ? interpolateLocale(t('dsphere.orchestrator.home.taskCountOne'), { n: String(tasks.length) })
      : interpolateLocale(t('dsphere.orchestrator.home.taskCountMany'), { n: String(tasks.length) })),
    [t, tasks.length],
  );

  return (
    <StandardMainPage
      pageIcon={<Workflow size={24} className="text-indigo-600" />}
      title={t('dsphere.orchestrator.title')}
      subtitle={pageSubtitle}
      middleClassName={`${STANDARD_CARD_LIST_STYLES.container} flex flex-col gap-0 overflow-hidden min-h-[600px]`}
    >
      <div className={STANDARD_CARD_LIST_STYLES.titleSection}>
        <div className={STANDARD_CARD_LIST_STYLES.headerRow}>
          <div>
            <h2 className={STANDARD_CARD_LIST_STYLES.title}>
              <Workflow size={20} className="text-indigo-600" />
              {t('dsphere.orchestrator.home.taskCatalog')}
            </h2>
            <p className={STANDARD_CARD_LIST_STYLES.subtitle}>
              {taskCountLabel}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <CardListActionButton
              variant="primary"
              label={t('dsphere.orchestrator.home.newTask')}
              icon={<Plus size={14} />}
              onClick={() => setNewTaskOpen(true)}
            />
            <button
              type="button"
              disabled={!selectedTask}
              onClick={() => setDetailDrawerOpen(true)}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileText size={16} />
              <span>{t('dsphere.orchestrator.home.detail')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 h-[min(80vh,920px)]">
        <div className="w-64 min-w-[14rem] border-r border-gray-200 bg-gray-50 flex flex-col shrink-0">
          <div className="p-3 border-b border-gray-200 bg-white">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <PlainTextInput
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('dsphere.orchestrator.home.searchPlaceholder')}
                className="w-full pl-7 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {renderTaskList()}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-white">
          {selectedTaskId ? (
            <TaskDetailPanel taskId={selectedTaskId} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full py-24 text-center">
              <Workflow size={48} className="text-gray-200 mb-4" />
              <p className="text-gray-500 text-sm">
                {t('dsphere.orchestrator.home.selectOrCreate')}
              </p>
              <button
                type="button"
                onClick={() => setNewTaskOpen(true)}
                className="mt-4 flex items-center gap-2 px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
              >
                <Plus size={15} />
                {t('dsphere.orchestrator.home.newTask')}
              </button>
            </div>
          )}
        </div>
      </div>

      <NewTaskDialog
        open={newTaskOpen}
        onClose={() => setNewTaskOpen(false)}
        onCreated={(res) => {
          setSelectedTaskId(res.id);
          setNewTaskOpen(false);
        }}
      />

      <NewTaskDialog
        open={detailDialogOpen}
        onClose={() => setDetailDrawerOpen(false)}
        taskToEdit={selectedTask}
        onUpdated={() => setDetailDrawerOpen(false)}
      />
    </StandardMainPage>
  );
};

export default AgenticTaskHomePage;
