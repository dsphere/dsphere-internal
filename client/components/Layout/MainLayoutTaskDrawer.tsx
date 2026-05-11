import React from 'react';
import { ArrowRight, CheckCircle2, Circle, Loader2, User as UserIcon } from 'lucide-react';
import { Todo } from '../../types';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface MainLayoutTaskDrawerProps {
  isOpen: boolean;
  t: (key: string) => string;
  myAssignedTasks: Todo[];
  loadingMyAssignedTasks: boolean;
  taskDrawerTab: 'PENDING' | 'FINISHED';
  setTaskDrawerTab: (tab: 'PENDING' | 'FINISHED') => void;
  pendingAssignedTaskCount: number;
  finishedAssignedTaskCount: number;
  displayedTasks: Todo[];
  completingTaskIds: Record<string, boolean>;
  onClose: () => void;
  onToggleTaskStatus: (task: Todo, nextStatus: 'Pending' | 'Completed') => void;
  onNavigateToTaskSource: (task: Todo) => void;
}

const MainLayoutTaskDrawer: React.FC<MainLayoutTaskDrawerProps> = ({
  isOpen,
  t,
  myAssignedTasks,
  loadingMyAssignedTasks,
  taskDrawerTab,
  setTaskDrawerTab,
  pendingAssignedTaskCount,
  finishedAssignedTaskCount,
  displayedTasks,
  completingTaskIds,
  onClose,
  onToggleTaskStatus,
  onNavigateToTaskSource,
}) => {
  const summarySubtitle = (t('app.tasks.summary') || 'Assigned: {assigned} | Pending: {pending}')
    .replace('{assigned}', String(myAssignedTasks.length))
    .replace('{pending}', String(pendingAssignedTaskCount));

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('app.tasks.title') || 'My Tasks'}
      subtitle={summarySubtitle}
      widthClass="MiddleDrawerWidth"
      headerTabItems={[
        {
          id: 'PENDING',
          label: (
            <>
              {(t('app.tasks.tab.pending') || 'Pending')} ({pendingAssignedTaskCount})
            </>
          ),
          isActive: taskDrawerTab === 'PENDING',
          onClick: () => setTaskDrawerTab('PENDING')
        },
        {
          id: 'FINISHED',
          label: (
            <>
              {(t('app.tasks.tab.finished') || 'Finished')} ({finishedAssignedTaskCount})
            </>
          ),
          isActive: taskDrawerTab === 'FINISHED',
          onClick: () => setTaskDrawerTab('FINISHED')
        }
      ]}
    >
      <div className="-m-6 p-4 bg-gray-50/50">
          {loadingMyAssignedTasks ? (
            <div className="py-10 text-center text-sm text-gray-500">{t('app.tasks.loading') || 'Loading tasks...'}</div>
          ) : displayedTasks.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400">
              {taskDrawerTab === 'FINISHED'
                ? (t('app.tasks.empty.finished') || 'No finished tasks.')
                : (t('app.tasks.empty.pending') || 'No pending tasks.')}
            </div>
          ) : (
            <div className="space-y-3">
              {displayedTasks.map((task) => (
                <div key={task.id} className="bg-white border border-gray-200 rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm text-gray-900 truncate">{task.title}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-medium text-slate-700">
                          <UserIcon size={10} />
                          <span className="whitespace-nowrap">
                            {(t('app.tasks.creator') || 'Creator')}: {(task as any).createdByName || (task as any).createdBy || task.assignedToName || '-'}
                          </span>
                        </span>
                      </div>
                      {task.description && (
                        <div className="text-xs text-gray-600 mt-1 line-clamp-2">{task.description}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {taskDrawerTab === 'PENDING' && (
                        <button
                          onClick={() => onToggleTaskStatus(task, 'Completed')}
                          disabled={!!completingTaskIds[task.id]}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full text-blue-600 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed"
                          title={t('app.tasks.markComplete') || 'Mark as completed'}
                        >
                          {completingTaskIds[task.id] ? <Loader2 size={14} className="animate-spin" /> : <Circle size={16} />}
                        </button>
                      )}
                      {taskDrawerTab === 'FINISHED' && (
                        <button
                          onClick={() => onToggleTaskStatus(task, 'Pending')}
                          disabled={!!completingTaskIds[task.id]}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full text-green-600 bg-green-50 hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed"
                          title={t('app.tasks.markPending') || 'Mark as pending'}
                        >
                          {completingTaskIds[task.id] ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        </button>
                      )}
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium whitespace-nowrap ${task.status === 'Completed'
                        ? 'bg-green-100 text-green-700 border-green-200'
                        : 'bg-amber-100 text-amber-700 border-amber-200'
                        }`}>
                        {task.status === 'Completed'
                          ? (t('app.tasks.status.completed') || 'Completed')
                          : (t('app.tasks.status.pending') || 'Pending')}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-gray-500 flex items-center gap-2">
                    <span>#{task.id}</span>
                    {task.dueDate ? (
                      <>
                        <span>•</span>
                        <span>{t('app.tasks.dueDate') || 'Due'}: {new Date(task.dueDate).toLocaleDateString()}</span>
                      </>
                    ) : null}
                    <span>•</span>
                    <button
                      onClick={() => onNavigateToTaskSource(task)}
                      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
                    >
                      <span>{task.projectId ? (t('app.tasks.openSource.salesProject') || 'Open Sales Project Task') : (t('app.tasks.openSource.other') || 'Open Task Source')}</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>
    </StandardDrawer>
  );
};

export default MainLayoutTaskDrawer;
