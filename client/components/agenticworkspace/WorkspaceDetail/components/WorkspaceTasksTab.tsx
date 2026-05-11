import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bot, Loader2, Play, Trash2 } from 'lucide-react';
import { AgenticWorkspace, AgenticWorkspaceDetail, AgenticWorkspaceTask } from '../../../../types';
import { timeAgo } from '../../../../utils/dateFormatters';
import { EXECUTION_STATUS_BADGE, TASK_TYPE_BADGE, capitalizeStatus } from '../../constants';
import { STANDARD_CARD_LIST_STYLES } from '../../../uicontrols/StandardCardList';
import ListHoverActionButton from '../../../uicontrols/ListHoverActionButton';
import { useLanguage } from '../../../../contexts/useLanguage';

const TASK_INSTRUCTION_PREVIEW_MAX = 180;

interface WorkspaceTasksTabProps {
    workspace: AgenticWorkspace;
    detail: AgenticWorkspaceDetail | null;
    tasks: AgenticWorkspaceTask[];
    tasksLoading: boolean;
    selectedTaskIds: string[];
    startingTaskId: string | null;
    onToggleTaskSelection: (taskId: string) => void;
    onToggleSelectAllTasks: () => void;
    onOpenTaskDetail: (task: AgenticWorkspaceTask) => void;
    onStartTask: (task: AgenticWorkspaceTask) => void;
    onDeleteTask: (task: AgenticWorkspaceTask) => void;
}

const WorkspaceTasksTab: React.FC<WorkspaceTasksTabProps> = React.memo(({
    workspace,
    detail,
    tasks,
    tasksLoading,
    selectedTaskIds,
    startingTaskId,
    onToggleTaskSelection,
    onToggleSelectAllTasks,
    onOpenTaskDetail,
    onStartTask,
    onDeleteTask,
}) => {
    const [searchParams] = useSearchParams();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const searchQuery = searchParams.get('awTaskSearch') || '';

    const filteredTasks = useMemo(() => {
        if (!searchQuery.trim()) return tasks;
        const query = searchQuery.toLowerCase();
        return tasks.filter((task) =>
            task.title.toLowerCase().includes(query) ||
            (task.instruction || '').toLowerCase().includes(query) ||
            (task.rdTaskTitle || '').toLowerCase().includes(query)
        );
    }, [tasks, searchQuery]);

    const isAllSelected = filteredTasks.length > 0 && filteredTasks.every((t) => selectedTaskIds.includes(t.id));

    const handleToggleSelectAll = () => {
        if (isAllSelected) {
            onToggleSelectAllTasks();
        } else {
            filteredTasks.forEach((task) => {
                if (!selectedTaskIds.includes(task.id)) {
                    onToggleTaskSelection(task.id);
                }
            });
        }
    };

    if (tasksLoading) {
        return (
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                <div className="flex items-center justify-center py-12">
                    <Loader2 size={18} className="animate-spin text-gray-300 mr-2" />
                    <span className="text-sm text-gray-400">{tr('agenticworkspace.tasks.loading', 'Loading tasks…')}</span>
                </div>
            </div>
        );
    }

    if (tasks.length === 0) {
        const isRdTaskWorkspace = workspace.workspaceType === 'rdtask';
        return (
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Bot size={32} className="text-gray-200 mb-3" />
                    <p className="text-sm text-gray-400">{tr('agenticworkspace.tasks.empty.title', 'No tasks yet.')}</p>
                    <p className="text-xs text-gray-300 mt-1">
                        {isRdTaskWorkspace
                            ? tr('agenticworkspace.tasks.empty.rdtaskHint', 'Add a general task or link an RD task.')
                            : tr('agenticworkspace.tasks.empty.genericHint', 'Add a general task to get started.')
                        }
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
            {searchQuery && (
                <div className="px-4 py-2 border-b border-gray-100 text-xs text-gray-500">
                    {tr('agenticworkspace.tasks.filteredSummary', 'Showing {shown} of {total} tasks')
                        .replace('{shown}', String(filteredTasks.length))
                        .replace('{total}', String(tasks.length))}
                </div>
            )}

            {filteredTasks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Bot size={24} className="text-gray-200 mb-3" />
                    <p className="text-sm text-gray-400">
                        {searchQuery
                            ? tr('agenticworkspace.tasks.empty.noSearchMatch', 'No tasks match your search.')
                            : tr('agenticworkspace.tasks.empty.title', 'No tasks yet.')}
                    </p>
                </div>
            ) : (
            <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                <thead>
                    <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                        <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[44px]`}>
                            <input
                                type="checkbox"
                                checked={isAllSelected}
                                onChange={handleToggleSelectAll}
                                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                aria-label={tr('agenticworkspace.tasks.action.selectAll', 'Select all tasks')}
                            />
                        </th>
                        <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[52%] min-w-[520px]`}>{tr('agenticworkspace.tasks.table.task', 'Task')}</th>
                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.tasks.table.type', 'Type')}</th>
                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.tasks.table.lastRun', 'Last Run')}</th>
                        <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-center`}>{tr('agenticworkspace.tasks.table.runs', 'Runs')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                    {filteredTasks.map((task) => {
                        const isStartDisabledForMissingGitRepo = Boolean(
                            task.taskType === 'rdtask'
                            && workspace.productLineId
                            && (detail?.gitRepos?.length || 0) === 0
                        );
                        const normalizedInstruction = String(task.instruction || '')
                            .replace(/\s+/g, ' ')
                            .trim();
                        const instructionPreview = normalizedInstruction.length > TASK_INSTRUCTION_PREVIEW_MAX
                            ? `${normalizedInstruction.slice(0, TASK_INSTRUCTION_PREVIEW_MAX)}...`
                            : normalizedInstruction;
                        return (
                            <tr
                                key={task.id}
                                className={`${STANDARD_CARD_LIST_STYLES.listRow} cursor-pointer`}
                                onClick={() => onOpenTaskDetail(task)}
                            >
                                <td className={STANDARD_CARD_LIST_STYLES.listCell} onClick={(event) => event.stopPropagation()}>
                                    <input
                                        type="checkbox"
                                        checked={selectedTaskIds.includes(task.id)}
                                        onChange={() => onToggleTaskSelection(task.id)}
                                        className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                        aria-label={tr('agenticworkspace.tasks.action.selectTask', 'Select task {title}').replace('{title}', task.title)}
                                    />
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} w-[52%] min-w-[520px]`}>
                                    <div className="min-w-0">
                                        <div className="font-medium text-gray-800 text-sm truncate">{task.title}</div>
                                        {task.instruction ? (
                                            <div className="text-xs text-gray-500 mt-1 leading-5 whitespace-normal break-words">
                                                {instructionPreview}
                                            </div>
                                        ) : null}
                                        {task.rdTaskTitle && (
                                            <div className="text-xs text-gray-400 mt-1 truncate">↳ {task.rdTaskTitle}</div>
                                        )}
                                        {isStartDisabledForMissingGitRepo ? (
                                            <div className="text-xs text-amber-700 mt-1">
                                                Start disabled: linked product line has no Git Repo configured.
                                            </div>
                                        ) : null}
                                    </div>
                                </td>
                                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TASK_TYPE_BADGE[task.taskType] || TASK_TYPE_BADGE.general}`}>
                                        {task.taskType === 'rdtask'
                                            ? tr('agenticworkspace.common.taskType.rdtask', 'RD Task')
                                            : tr('agenticworkspace.common.taskType.general', 'General')}
                                    </span>
                                </td>
                                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                    {task.lastExecutionAt ? (
                                        <div>
                                            <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${EXECUTION_STATUS_BADGE[task.lastExecutionStatus || ''] || 'bg-gray-100 text-gray-500'}`}>
                                                {capitalizeStatus(task.lastExecutionStatus)}
                                            </span>
                                            <div className="text-xs text-gray-400 mt-0.5">{timeAgo(task.lastExecutionAt)}</div>
                                        </div>
                                    ) : (
                                        <span className="text-xs text-gray-400">{tr('agenticworkspace.tasks.table.neverRun', 'Never run')}</span>
                                    )}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} relative text-center`}>
                                    <span className="inline-block text-sm text-gray-600">{task.executionCount}</span>
                                    <div
                                        className="pointer-events-none absolute inset-y-0 right-6 z-10 flex items-center justify-end gap-1 opacity-0 transition-opacity pl-12 group-hover:pointer-events-auto group-hover:opacity-100"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        <ListHoverActionButton
                                            label={startingTaskId === task.id
                                                ? tr('agenticworkspace.taskDetail.action.starting', 'Starting…')
                                                : tr('agenticworkspace.taskDetail.action.start', 'Start')}
                                            icon={startingTaskId === task.id ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                                            onClick={() => onStartTask(task)}
                                            disabled={startingTaskId === task.id || isStartDisabledForMissingGitRepo}
                                            title={isStartDisabledForMissingGitRepo
                                                ? tr('agenticworkspace.tasks.error.missingGitRepo', 'Cannot start: linked product line has no Git Repo configured.')
                                                : undefined}
                                            variant="primary"
                                        />
                                        <ListHoverActionButton
                                            label={tr('common.delete', 'Delete')}
                                            icon={<Trash2 size={11} />}
                                            onClick={() => onDeleteTask(task)}
                                            variant="danger"
                                        />
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            )}
        </div>
    );
});

WorkspaceTasksTab.displayName = 'WorkspaceTasksTab';

export default WorkspaceTasksTab;
