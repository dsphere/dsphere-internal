import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, Edit2, FileText, History, Loader2, Package, Play } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../../services/api';
import { AgenticWorkspace, AgenticWorkspaceExecution, AgenticWorkspaceTask } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { formatDate, formatDuration, timeAgo } from '../../utils/dateFormatters';
import { EXECUTION_STATUS_BADGE, TASK_TYPE_BADGE, capitalizeStatus } from './constants';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import {
    CliRuntimeOnlineIndicator,
    CliRuntimeOsIcon,
    isCliRuntimeStatusOnline,
    normalizeCliRuntimeOsType,
} from '../uicontrols/CLIRuntimeSelect';
import { getVibeAgentLogoUrl } from '../uicontrols/VibeAgentBrand';
import TaskDetailDrawer from './WorkspaceDetail/components/TaskDetailDrawer';
import TaskArtifactsTab from './TaskArtifactsTab';

type TaskTab = 'instruction' | 'executions' | 'artifacts';

const MARKDOWN_HINT_RE =
    /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|~~~)|\[[^\]]+\]\([^)]+\)|\|.+\|.+\n\|[\s:-]+\|/m;

const TaskDetailPage: React.FC = () => {
    const { workspaceId, taskId } = useParams<{ workspaceId: string; taskId: string }>();
    const navigate = useNavigate();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };

    const [task, setTask] = useState<AgenticWorkspaceTask | null>(null);
    const [workspace, setWorkspace] = useState<AgenticWorkspace | null>(null);
    const [executions, setExecutions] = useState<AgenticWorkspaceExecution[]>([]);
    const [loading, setLoading] = useState(true);
    const [starting, setStarting] = useState(false);
    const [editDrawerOpen, setEditDrawerOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<TaskTab>('instruction');
    const [executionsPage, setExecutionsPage] = useState(1);
    const [executionsPageSize, setExecutionsPageSize] = useState(10);

    const canEdit = task?.taskType === 'general';
    const instructionText = String(task?.instruction || '').trim();
    const instructionLooksLikeMarkdown = MARKDOWN_HINT_RE.test(instructionText);

    const loadData = useCallback(async () => {
        if (!workspaceId || !taskId) return;
        try {
            setLoading(true);
            const [workspaceDetail, tasksList, executionList] = await Promise.all([
                api.getAgenticWorkspace(workspaceId).catch(() => null),
                api.listAgenticTasks(workspaceId),
                api.listAgenticExecutionsByTask(workspaceId, taskId).catch(() => [])
            ]);
            setWorkspace(workspaceDetail?.workspace || null);
            const found = (tasksList || []).find((item) => item.id === taskId) || null;
            setTask(found);
            setExecutions(executionList || []);
        } catch {
            showNotification(tr('agenticworkspace.taskDetail.notification.loadFailed', 'Failed to load task detail'), 'error');
        } finally {
            setLoading(false);
        }
    }, [workspaceId, taskId, showNotification, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const pagedExecutions = useMemo(() => {
        const start = (executionsPage - 1) * executionsPageSize;
        const end = start + executionsPageSize;
        return executions.slice(start, end);
    }, [executions, executionsPage, executionsPageSize]);

    useEffect(() => {
        const totalPages = Math.max(1, Math.ceil(executions.length / Math.max(executionsPageSize, 1)));
        if (executionsPage > totalPages) {
            setExecutionsPage(totalPages);
        }
    }, [executions.length, executionsPage, executionsPageSize]);

    const runtimeOnline = isCliRuntimeStatusOnline(workspace?.runnerStatus);
    const runtimeLabel = workspace?.runnerAgentName || workspace?.runnerAgentId || '—';
    const runtimeOwnerName = String(user?.name || '').trim() || String(workspace?.runnerAgentName || '').trim() || tr('agenticworkspace.common.unknownUser', 'Unknown User');
    const codeAgentLabel = workspace?.codeAgentName || workspace?.codeAgentId || '—';
    const codeAgentLogo = getVibeAgentLogoUrl(workspace?.codeAgentType || '');

    const handleStartTask = async () => {
        if (!workspaceId || !task) return;
        if (!runtimeOnline) {
            showNotification(
                tr('agenticworkspace.taskDetail.notification.runtimeOffline', 'CLI runtime is offline. Please start dsphere-cli runtime before launching the task.'),
                'warning'
            );
            return;
        }
        setStarting(true);
        try {
            const exec = await api.startAgenticExecution(workspaceId, task.id);
            showNotification(tr('agenticworkspace.taskDetail.notification.executionStarted', 'Execution started'), 'success');
            navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`);
        } catch (error) {
            showNotification((error as Error).message || tr('agenticworkspace.taskDetail.notification.startFailed', 'Failed to start task'), 'error');
        } finally {
            setStarting(false);
        }
    };

    const goBackToTasks = () => {
        navigate(`/agentic-workspace/${workspaceId}?tab=TASKS`);
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full py-24">
                <Loader2 size={22} className="animate-spin text-indigo-400" />
            </div>
        );
    }

    if (!task) {
        return (
            <div className="flex flex-col items-center justify-center h-full py-24 text-center">
                <FileText size={32} className="text-gray-200 mb-3" />
                <p className="text-sm text-gray-400">{tr('agenticworkspace.taskDetail.empty.notFound', 'Task not found.')}</p>
                <button
                    type="button"
                    onClick={goBackToTasks}
                    className="mt-3 text-xs text-indigo-600 hover:text-indigo-700"
                >
                    {tr('agenticworkspace.taskDetail.action.backToList', 'Back to task list')}
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-white">
            <div className="border-b border-gray-200 px-4 py-3 bg-white">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <button
                            type="button"
                            onClick={goBackToTasks}
                            className="mb-2 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700"
                        >
                            <ArrowLeft size={12} />
                            {tr('agenticworkspace.taskDetail.action.backToList', 'Back to task list')}
                        </button>
                        <h2 className="text-base font-semibold text-gray-900 truncate" title={task.title}>
                            {task.title}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                            <span className="flex items-center gap-2 min-w-0 max-w-full flex-wrap">
                                <span className="text-gray-400 shrink-0">{tr('agenticworkspace.taskDetail.label.runtime', 'Runtime')}</span>
                                <CliRuntimeOnlineIndicator online={runtimeOnline} />
                                <UserNameAvatar
                                    name={runtimeOwnerName}
                                    avatarUrl={user?.avatarUrl || undefined}
                                    avatarSize={22}
                                    textClassName="text-sm font-medium text-gray-900"
                                />
                                <span className="text-gray-400" aria-hidden>
                                    -
                                </span>
                                {workspace?.runnerOsType ? (
                                    <CliRuntimeOsIcon
                                        os={normalizeCliRuntimeOsType(workspace.runnerOsType)}
                                        size={16}
                                    />
                                ) : null}
                                <span className={`text-sm font-medium truncate min-w-0 max-w-[220px] sm:max-w-[320px] ${runtimeOnline ? 'text-gray-700' : 'text-gray-400'}`}>
                                    {runtimeLabel}
                                </span>
                            </span>
                            <span className="text-gray-300 hidden sm:inline self-center" aria-hidden>
                                ·
                            </span>
                            <span className="flex items-center gap-1.5 min-w-0 max-w-full">
                                <span className="text-gray-400 shrink-0">{tr('agenticworkspace.taskDetail.label.codeAgent', 'Code Agent')}</span>
                                <span className="inline-flex shrink-0">
                                    {codeAgentLogo ? (
                                        <img
                                            src={codeAgentLogo}
                                            alt={codeAgentLabel || tr('agenticworkspace.taskDetail.label.codeAgent', 'Code Agent')}
                                            className="w-[18px] h-[18px] rounded object-cover border border-gray-200 bg-white"
                                            loading="lazy"
                                            decoding="async"
                                        />
                                    ) : (
                                        <span className="w-[18px] h-[18px] rounded bg-gray-100 border border-gray-200" aria-hidden />
                                    )}
                                </span>
                                <span className="font-medium text-gray-700 truncate">{codeAgentLabel}</span>
                            </span>
                            <span className="text-gray-300 hidden sm:inline self-center" aria-hidden>
                                ·
                            </span>
                            <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded-full ${TASK_TYPE_BADGE[task.taskType] || TASK_TYPE_BADGE.general}`}>
                                {task.taskType === 'rdtask'
                                    ? tr('agenticworkspace.common.taskType.rdtask', 'RD Task')
                                    : tr('agenticworkspace.common.taskType.general', 'General')}
                            </span>
                            <span className="text-gray-300 hidden sm:inline self-center" aria-hidden>
                                ·
                            </span>
                            <span>{tr('agenticworkspace.taskDetail.label.updated', 'Updated')}: {formatDate(task.updatedAt)}</span>
                            <span className="text-gray-300 hidden sm:inline self-center" aria-hidden>
                                ·
                            </span>
                            <span>{tr('agenticworkspace.taskDetail.label.runs', 'Runs')}: {task.executionCount}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {canEdit ? (
                            <button
                                type="button"
                                onClick={() => setEditDrawerOpen(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50"
                            >
                                <Edit2 size={12} />
                                {tr('common.edit', 'Edit')}
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={handleStartTask}
                            disabled={starting || !runtimeOnline}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            title={!runtimeOnline ? tr('agenticworkspace.taskDetail.action.startDisabledOffline', 'CLI runtime is offline') : undefined}
                        >
                            {starting ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                            {starting
                                ? tr('agenticworkspace.taskDetail.action.starting', 'Starting…')
                                : tr('agenticworkspace.taskDetail.action.start', 'Start')}
                        </button>
                    </div>
                </div>
                {!runtimeOnline && (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                        {tr('agenticworkspace.taskDetail.notice.runtimeOffline', 'CLI runtime is offline. Start dsphere-cli runtime first, then retry Start.')}
                    </div>
                )}
            </div>

            <div className="flex items-center border-b border-gray-200 bg-gray-50 px-2">
                <button
                    type="button"
                    onClick={() => setActiveTab('instruction')}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
                        activeTab === 'instruction'
                            ? 'border-blue-500 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                >
                    <Bot size={14} />
                    {tr('agenticworkspace.taskDetail.tab.instruction', 'Instruction')}
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('executions')}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
                        activeTab === 'executions'
                            ? 'border-blue-500 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                >
                    <History size={14} />
                    {tr('agenticworkspace.taskDetail.tab.executions', 'Executions')}
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('artifacts')}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
                        activeTab === 'artifacts'
                            ? 'border-blue-500 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                >
                    <Package size={14} />
                    {tr('agenticworkspace.taskDetail.tab.artifacts', 'Artifacts')}
                </button>
            </div>

            {activeTab === 'instruction' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-white">
                    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4">
                        <div>
                            <div className="text-xs uppercase tracking-wide text-gray-500 font-medium mb-1">{tr('agenticworkspace.taskDetail.field.title', 'Title')}</div>
                            <div className="text-sm text-gray-800">{task.title}</div>
                        </div>
                        <div>
                            <div className="text-xs uppercase tracking-wide text-gray-500 font-medium mb-1">{tr('agenticworkspace.taskDetail.field.description', 'Task Description')}</div>
                            {instructionText ? (
                                instructionLooksLikeMarkdown ? (
                                    <article className="text-sm text-gray-700 break-words min-h-[140px] leading-7 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-gray-900 [&_h1]:mb-3 [&_h1]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mb-2 [&_h2]:mt-5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mb-2 [&_h3]:mt-4 [&_p]:my-2 [&_ul]:list-disc [&_ul]:my-2 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:my-2 [&_ol]:pl-6 [&_li]:my-1 [&_a]:text-blue-600 [&_a]:underline [&_a:hover]:text-blue-700 [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-3 [&_blockquote]:text-gray-600 [&_hr]:my-5 [&_hr]:border-gray-200 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-50 [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_code]:rounded [&_code]:bg-gray-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-gray-200 [&_pre]:bg-gray-950 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-gray-100">
                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                            {instructionText}
                                        </ReactMarkdown>
                                    </article>
                                ) : (
                                    <div className="text-sm text-gray-700 whitespace-pre-wrap break-words min-h-[140px]">
                                        {instructionText}
                                    </div>
                                )
                            ) : (
                                <div className="text-sm text-gray-700 whitespace-pre-wrap break-words min-h-[140px]">
                                    {tr('agenticworkspace.taskDetail.empty.noDescription', 'No description provided.')}
                                </div>
                            )}
                        </div>
                        {!canEdit && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                                {tr('agenticworkspace.taskDetail.notice.rdReadonly', 'RD-linked tasks cannot be edited. Changes should be made in the source RD task.')}
                            </div>
                        )}
                    </div>
                </div>
            )}
            {activeTab === 'executions' && (
                <div className="flex-1 min-h-0 overflow-y-auto bg-white">
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                        {executions.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-center">
                                <History size={24} className="text-gray-200 mb-3" />
                                <p className="text-sm text-gray-400">{tr('agenticworkspace.taskDetail.empty.noExecutions', 'No execution history yet.')}</p>
                            </div>
                        ) : (
                            <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                                <thead>
                                    <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.taskDetail.execution.status', 'Status')}</th>
                                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.taskDetail.execution.started', 'Started')}</th>
                                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.taskDetail.execution.duration', 'Duration')}</th>
                                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tr('agenticworkspace.taskDetail.execution.completed', 'Completed')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {pagedExecutions.map((exec) => (
                                        <tr
                                            key={exec.id}
                                            className={`${STANDARD_CARD_LIST_STYLES.listRow} cursor-pointer`}
                                            onClick={() => navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`)}
                                        >
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${EXECUTION_STATUS_BADGE[exec.status] || 'bg-gray-100 text-gray-500'}`}>
                                                    {capitalizeStatus(exec.status)}
                                                </span>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <div className="text-sm text-gray-700">{formatDate(exec.startedAt || exec.createdAt)}</div>
                                                <div className="text-xs text-gray-400 mt-0.5">{timeAgo(exec.startedAt || exec.createdAt)}</div>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className="text-sm text-gray-600">{formatDuration(exec.startedAt, exec.completedAt)}</span>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className="text-sm text-gray-600">{exec.completedAt ? formatDate(exec.completedAt) : tr('agenticworkspace.common.emptyDash', '—')}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                    {executions.length > 0 ? (
                        <CardListFooterPager
                            className="px-6 py-4 border-t border-gray-100 flex items-center justify-between bg-white"
                            totalItems={executions.length}
                            currentPage={executionsPage}
                            pageSize={executionsPageSize}
                            onPageChange={setExecutionsPage}
                            onPageSizeChange={(size) => {
                                setExecutionsPageSize(size);
                                setExecutionsPage(1);
                            }}
                            labels={{
                                showing: tr('agenticworkspace.pager.showing', 'Showing'),
                                to: tr('agenticworkspace.pager.to', 'to'),
                                of: tr('agenticworkspace.pager.of', 'of'),
                                results: tr('agenticworkspace.taskDetail.execution.results', 'executions'),
                                page: tr('agenticworkspace.pager.page', 'Page'),
                                go: tr('agenticworkspace.pager.go', 'Go'),
                            }}
                            pageSizeOptions={[10, 20, 50]}
                        />
                    ) : null}
                </div>
            )}
            {activeTab === 'artifacts' && workspaceId && taskId && (
                <div className="flex-1 min-h-0 overflow-hidden bg-white">
                    <TaskArtifactsTab
                        executions={executions}
                        onRefresh={loadData}
                    />
                </div>
            )}

            {workspaceId ? (
                <TaskDetailDrawer
                    isOpen={editDrawerOpen}
                    task={task}
                    workspaceId={workspaceId}
                    defaultEditing
                    onClose={() => setEditDrawerOpen(false)}
                    onTaskUpdated={(updatedTask) => {
                        setTask(updatedTask);
                        setEditDrawerOpen(false);
                    }}
                />
            ) : null}
        </div>
    );
};

export default TaskDetailPage;
