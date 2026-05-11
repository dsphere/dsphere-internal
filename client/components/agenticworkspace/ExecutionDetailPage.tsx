import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft, Bot, ChevronDown, ChevronRight, ChevronUp, Clock, ExternalLink, FileText, History, Loader2, PanelRight, User,
} from 'lucide-react';
import { api } from '../../services/api';
import { AgenticWorkspaceExecution } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { timeAgo, formatDate, formatDuration } from '../../utils/dateFormatters';
import { EXECUTION_STATUS_BADGE, TERMINAL_STATUSES, capitalizeStatus } from './constants';
import AgentLiveSection from './AgentLiveSection';
import MarkdownPreviewModal from '../uicontrols/MarkdownPreviewModal';
import { ExecutionParsedLog, ExecutionStructuredProgressRows } from './executionLogRenderer';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';

interface PropRowProps {
    label: string;
    children: React.ReactNode;
}
const PropRow: React.FC<PropRowProps> = ({ label, children }) => (
    <div className="flex items-start justify-between gap-2 py-2 border-b border-gray-50 last:border-0">
        <span className="text-xs font-medium text-gray-500 shrink-0 pt-0.5">{label}</span>
        <span className="text-xs text-gray-800 text-right">{children}</span>
    </div>
);

interface CollapsibleSectionProps {
    title: React.ReactNode;
    defaultOpen?: boolean;
    children: React.ReactNode;
}
const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, defaultOpen = true, children }) => {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <div className="border border-gray-200 rounded-xl overflow-hidden mb-4">
            <button
                type="button"
                onClick={() => setOpen(!open)}
                className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
            >
                <span className="text-sm font-semibold text-gray-700">{title}</span>
                {open ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
            </button>
            {open && <div className="p-4">{children}</div>}
        </div>
    );
};

interface ParsedArtifact {
    url: string;
    displayName: string;
    isMarkdown: boolean;
}

const ARTIFACT_LINE_RE = /^Artifact:\s*(.+)$/i;
const ARTIFACT_URL_RE = /(https?:\/\/[^\s]+|\/api\/[^\s]+)/i;
const MARKDOWN_URL_RE = /\.md(\b|$)/i;

const extractArtifactsFromLog = (runningLog: string): ParsedArtifact[] => {
    const lines = String(runningLog || '').split('\n');
    const artifacts: ParsedArtifact[] = [];
    const seenUrls = new Set<string>();

    for (const line of lines) {
        const cleaned = line.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '').trim();
        const match = cleaned.match(ARTIFACT_LINE_RE);
        if (!match) continue;

        const body = String(match[1] || '').trim();
        const urlMatch = body.match(ARTIFACT_URL_RE);
        if (!urlMatch) continue;

        const url = urlMatch[0];
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);

        let displayName = 'Artifact';
        try {
            const parsed = new URL(url, window.location.origin);
            const key = decodeURIComponent(parsed.searchParams.get('key') || '');
            if (key) {
                const filename = key.split('/').pop() || key;
                displayName = filename;
            } else {
                const pathname = decodeURIComponent(parsed.pathname || '');
                const filename = pathname.split('/').pop() || pathname;
                displayName = filename || 'Artifact';
            }
        } catch {
            displayName = url.split('/').pop() || 'Artifact';
        }

        const isMarkdown = MARKDOWN_URL_RE.test(url) || MARKDOWN_URL_RE.test(displayName);
        artifacts.push({ url, displayName, isMarkdown });
    }

    return artifacts;
};

const ExecutionDetailPage: React.FC = () => {
    const { workspaceId, executionId } = useParams<{ workspaceId: string; executionId: string }>();
    const navigate = useNavigate();
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };

    const [execution, setExecution] = useState<AgenticWorkspaceExecution | null>(null);
    const [sameTaskExecutions, setSameTaskExecutions] = useState<AgenticWorkspaceExecution[]>([]);
    const [loading, setLoading] = useState(true);
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [expandedHistExec, setExpandedHistExec] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    const [savingNotes, setSavingNotes] = useState(false);
    const [markdownPreview, setMarkdownPreview] = useState<{ isOpen: boolean; url: string; title: string }>({
        isOpen: false,
        url: '',
        title: tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
    });

    const loadExecution = useCallback(async () => {
        if (!workspaceId || !executionId) return;
        try {
            const exec = await api.getAgenticExecutionStatus(workspaceId, executionId);
            setExecution(exec);
            setNotes(exec.notes || '');

            // Load other executions for the same task
            if (exec.taskId) {
                const others = await api.listAgenticExecutionsByTask(workspaceId, exec.taskId).catch(() => []);
                setSameTaskExecutions((others || []).filter((e) => e.id !== executionId));
            }
        } catch {
            showNotification(tr('agenticworkspace.executionDetail.notification.loadFailed', 'Failed to load execution'), 'error');
        } finally {
            setLoading(false);
        }
    }, [workspaceId, executionId, showNotification, t]);

    useEffect(() => {
        void loadExecution();
    }, [loadExecution]);

    const handleNavigateBack = useCallback(() => {
        if (execution?.taskId) {
            navigate(`/agentic-workspace/${workspaceId}/tasks/${execution.taskId}`);
            return;
        }
        navigate(`/agentic-workspace/${workspaceId}?tab=TASKS`);
    }, [workspaceId, execution, navigate]);

    const handleSaveNotes = async () => {
        if (!workspaceId || !executionId) return;
        setSavingNotes(true);
        try {
            await api.saveAgenticExecutionNotes(workspaceId, executionId, notes);
            showNotification(tr('agenticworkspace.executionDetail.notification.notesSaved', 'Notes saved'), 'success');
        } catch {
            showNotification(tr('agenticworkspace.executionDetail.notification.notesSaveFailed', 'Failed to save notes'), 'error');
        } finally {
            setSavingNotes(false);
        }
    };

    const artifacts = useMemo(() => extractArtifactsFromLog(execution?.runningLog || ''), [execution?.runningLog]);

    const handleArtifactClick = useCallback((artifact: ParsedArtifact) => {
        const proxiedUrl = buildInlineOssPreviewUrl(artifact.url);
        if (artifact.isMarkdown) {
            setMarkdownPreview({
                isOpen: true,
                url: proxiedUrl,
                title: artifact.displayName
            });
        } else {
            window.open(proxiedUrl, '_blank', 'noopener,noreferrer');
        }
    }, []);

    if (loading) {
        return (
            <div className="flex flex-col h-full">
                <div className="flex items-center justify-between px-6 py-3 border-b border-gray-100 bg-white shrink-0">
                    <div className="flex items-center gap-2">
                        <div className="h-4 w-12 bg-gray-200 rounded animate-pulse" />
                        <ChevronRight size={12} className="text-gray-300" />
                        <div className="h-4 w-32 bg-gray-200 rounded animate-pulse" />
                    </div>
                </div>
                <div className="flex-1 p-6 overflow-auto">
                    <div className="space-y-4">
                        <div className="h-6 w-48 bg-gray-200 rounded animate-pulse" />
                        <div className="h-4 w-full bg-gray-100 rounded animate-pulse" />
                        <div className="h-4 w-3/4 bg-gray-100 rounded animate-pulse" />
                        <div className="h-64 w-full bg-gray-50 border border-gray-200 rounded-xl animate-pulse" />
                    </div>
                </div>
            </div>
        );
    }

    if (!execution) {
        return (
            <div className="flex items-center justify-center h-full py-24 text-gray-400 text-sm">
                {tr('agenticworkspace.executionDetail.empty.notFound', 'Execution not found.')}
            </div>
        );
    }

    const isActive = !TERMINAL_STATUSES.has(execution.status);

    return (
        <div className="flex flex-col h-full">
            {/* Breadcrumb header */}
            <div className="flex items-center justify-between px-6 py-3 border-b border-gray-100 bg-white shrink-0">
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleNavigateBack}
                        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700"
                    >
                        <ArrowLeft size={12} />
                        {tr('agenticworkspace.executionDetail.action.backToTaskDetail', 'Back to task detail')}
                    </button>
                    <ChevronRight size={12} className="text-gray-300" />
                    <span className="text-sm text-gray-600 truncate max-w-xs">{execution.taskTitle || tr('agenticworkspace.executionDetail.title.default', 'Execution')}</span>
                </div>
                <button
                    type="button"
                    onClick={() => setSidebarOpen(!sidebarOpen)}
                    className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
                    title={tr('agenticworkspace.executionDetail.action.toggleSidebar', 'Toggle properties sidebar')}
                >
                    <PanelRight size={16} />
                </button>
            </div>

            {/* Two-column layout */}
            <div className="flex flex-1 min-h-0 overflow-hidden">
                {/* Left — scrollable main content */}
                <div className="flex-1 min-w-0 overflow-y-auto">
                    <div className="max-w-3xl mx-auto px-8 py-8">
                        {/* Task title */}
                        <h1 className="text-2xl font-bold text-gray-900 mb-1">{execution.taskTitle || tr('agenticworkspace.executionDetail.title.default', 'Execution')}</h1>
                        {execution.taskType && (
                            <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full mb-4 ${
                                execution.taskType === 'rdtask' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                            }`}>
                                {execution.taskType === 'rdtask'
                                    ? tr('agenticworkspace.common.taskType.rdtask', 'RD Task')
                                    : tr('agenticworkspace.common.taskType.general', 'General')}
                            </span>
                        )}

                        {/* Activity */}
                        <div className="flex items-center justify-between mb-4 mt-6">
                            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">{tr('agenticworkspace.executionDetail.section.activity', 'Activity')}</h2>
                        </div>

                        {/* Live agent section */}
                        {isActive && (
                            <div className="mb-6">
                                <AgentLiveSection
                                    execution={execution}
                                    onStatusChange={(updated) => setExecution(updated)}
                                />
                            </div>
                        )}

                        {/* Completed log (non-active) */}
                        {!isActive && (execution.runningLog || (execution.progressRows || []).length > 0) && (
                            <CollapsibleSection title={
                                <span className="flex items-center gap-2">
                                    <Bot size={14} className="text-gray-400" />
                                    {tr('agenticworkspace.executionDetail.section.executionLog', 'Execution Log')}
                                </span>
                            } defaultOpen={false}>
                                <div className="relative bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                                    <div className="flex-1 max-h-80 overflow-y-auto p-4 space-y-4 bg-gray-50 min-h-0">
                                    <ExecutionStructuredProgressRows execution={execution} className="mb-3 space-y-2" />
                                    <ExecutionParsedLog
                                        execution={execution}
                                        onOpenMarkdownPreview={(url, title) => setMarkdownPreview({
                                            isOpen: true,
                                            url,
                                            title: title || tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
                                        })}
                                    />
                                    </div>
                                </div>
                            </CollapsibleSection>
                        )}

                        {/* Execution history for the same task */}
                        {sameTaskExecutions.length > 0 && (
                            <CollapsibleSection
                                title={
                                    <span className="flex items-center gap-2">
                                        <History size={14} className="text-gray-400" />
                                        {tr('agenticworkspace.executionDetail.section.executionHistory', 'Execution History')} ({sameTaskExecutions.length})
                                    </span>
                                }
                                defaultOpen={false}
                            >
                                <div className="space-y-2">
                                    {sameTaskExecutions.map((exec) => (
                                        <div key={exec.id} className="border border-gray-100 rounded-lg overflow-hidden">
                                            <button
                                                type="button"
                                                onClick={() => setExpandedHistExec(expandedHistExec === exec.id ? null : exec.id)}
                                                className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 transition-colors"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${EXECUTION_STATUS_BADGE[exec.status] || 'bg-gray-100 text-gray-500'}`}>
                                                        {capitalizeStatus(exec.status)}
                                                    </span>
                                                    <span className="text-xs text-gray-600">{formatDate(exec.startedAt || exec.createdAt)}</span>
                                                    <span className="text-xs text-gray-400">{formatDuration(exec.startedAt, exec.completedAt)}</span>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`); }}
                                                        className="text-xs text-indigo-600 hover:text-indigo-700 px-2"
                                                    >
                                                        {tr('common.view', 'View')}
                                                    </button>
                                                    {expandedHistExec === exec.id ? (
                                                        <ChevronUp size={12} className="text-gray-400" />
                                                    ) : (
                                                        <ChevronDown size={12} className="text-gray-400" />
                                                    )}
                                                </div>
                                            </button>
                                            {expandedHistExec === exec.id && (exec.runningLog || (exec.progressRows || []).length > 0) && (
                                                <div className="relative bg-white rounded-xl border border-gray-200 overflow-hidden">
                                                    <div className="flex-1 p-4 max-h-48 overflow-y-auto space-y-4 bg-gray-50 min-h-0">
                                                    <ExecutionStructuredProgressRows execution={exec} className="mb-3 space-y-2" />
                                                    <ExecutionParsedLog
                                                        execution={exec}
                                                        onOpenMarkdownPreview={(url, title) => setMarkdownPreview({
                                                            isOpen: true,
                                                            url,
                                                            title: title || tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
                                                        })}
                                                    />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </CollapsibleSection>
                        )}

                        {/* Timeline entries */}
                        <div className="space-y-3 mt-2">
                            {execution.createdAt && (
                                <div className="flex items-start gap-3 text-xs text-gray-500">
                                    <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                                        <Clock size={10} className="text-gray-400" />
                                    </div>
                                    <div>
                                        <span className="font-medium text-gray-600">{tr('agenticworkspace.executionDetail.timeline.queued', 'Execution queued')}</span>
                                        <span className="ml-2 text-gray-400">{timeAgo(execution.createdAt)}</span>
                                    </div>
                                </div>
                            )}
                            {execution.startedAt && (
                                <div className="flex items-start gap-3 text-xs text-gray-500">
                                    <div className="w-6 h-6 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                                        <Bot size={10} className="text-blue-400" />
                                    </div>
                                    <div>
                                        <span className="font-medium text-gray-600">{tr('agenticworkspace.executionDetail.timeline.started', 'Agent started')}</span>
                                        <span className="ml-2 text-gray-400">{timeAgo(execution.startedAt)}</span>
                                    </div>
                                </div>
                            )}
                            {execution.completedAt && (
                                <div className="flex items-start gap-3 text-xs text-gray-500">
                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                                        execution.status === 'completed' ? 'bg-green-50' : 'bg-red-50'
                                    }`}>
                                        <Bot size={10} className={execution.status === 'completed' ? 'text-green-400' : 'text-red-400'} />
                                    </div>
                                    <div>
                                        <span className="font-medium text-gray-600">
                                            {execution.status === 'completed'
                                                ? tr('agenticworkspace.executionDetail.timeline.completed', 'Completed successfully')
                                                : `${tr('agenticworkspace.executionDetail.timeline.ended', 'Ended')} — ${capitalizeStatus(execution.status)}`}
                                        </span>
                                        <span className="ml-2 text-gray-400">{timeAgo(execution.completedAt)}</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Notes */}
                        <div className="mt-8">
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{tr('agenticworkspace.executionDetail.section.notes', 'Notes')}</label>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder={tr('agenticworkspace.executionDetail.notes.placeholder', 'Leave a note about this execution…')}
                                rows={3}
                                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none"
                            />
                            <div className="flex justify-end mt-2">
                                <button
                                    type="button"
                                    onClick={handleSaveNotes}
                                    disabled={savingNotes}
                                    className="px-4 py-1.5 text-xs font-medium bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                                >
                                    {savingNotes
                                        ? tr('common.saving', 'Saving…')
                                        : tr('agenticworkspace.executionDetail.action.saveNote', 'Save Note')}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right — properties sidebar */}
                {sidebarOpen && (
                    <div className="w-72 shrink-0 border-l border-gray-200 overflow-y-auto bg-gray-50">
                        <div className="p-4 space-y-1">
                            {/* Properties section */}
                            <CollapsibleSection title={tr('agenticworkspace.executionDetail.sidebar.properties', 'Properties')}>
                                <PropRow label={tr('agenticworkspace.executionDetail.execution.status', 'Status')}>
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${EXECUTION_STATUS_BADGE[execution.status] || 'bg-gray-100 text-gray-500'}`}>
                                        {capitalizeStatus(execution.status)}
                                    </span>
                                </PropRow>
                                {execution.taskType && (
                                    <PropRow label={tr('agenticworkspace.executionDetail.sidebar.taskType', 'Task Type')}>
                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                                            execution.taskType === 'rdtask' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                        }`}>
                                            {execution.taskType === 'rdtask'
                                                ? tr('agenticworkspace.common.taskType.rdtask', 'RD Task')
                                                : tr('agenticworkspace.common.taskType.general', 'General')}
                                        </span>
                                    </PropRow>
                                )}
                                {execution.rdTaskId && (
                                    <PropRow label={tr('agenticworkspace.executionDetail.sidebar.rdTask', 'RD Task')}>
                                        <span className="text-indigo-600 text-xs">{execution.rdTaskId}</span>
                                    </PropRow>
                                )}
                                {execution.workspaceName && (
                                    <PropRow label={tr('agenticworkspace.executionDetail.sidebar.workspace', 'Workspace')}>
                                        <span>{execution.workspaceName}</span>
                                    </PropRow>
                                )}
                            </CollapsibleSection>

                            {/* Details section */}
                            <CollapsibleSection title={tr('agenticworkspace.executionDetail.sidebar.details', 'Details')}>
                                {execution.userName && (
                                    <PropRow label={tr('agenticworkspace.executionDetail.sidebar.triggeredBy', 'Triggered By')}>
                                        <span className="flex items-center gap-1">
                                            <User size={10} className="text-gray-400" />
                                            {execution.userName}
                                        </span>
                                    </PropRow>
                                )}
                                <PropRow label={tr('agenticworkspace.executionDetail.execution.started', 'Started')}>
                                    <span>{formatDate(execution.startedAt)}</span>
                                </PropRow>
                                {execution.completedAt && (
                                    <PropRow label={tr('agenticworkspace.executionDetail.execution.completed', 'Completed')}>
                                        <span>{formatDate(execution.completedAt)}</span>
                                    </PropRow>
                                )}
                                <PropRow label={tr('agenticworkspace.executionDetail.execution.duration', 'Duration')}>
                                    <span>{formatDuration(execution.startedAt, execution.completedAt)}</span>
                                </PropRow>
                            </CollapsibleSection>

                            {/* Artifacts section */}
                            {artifacts.length > 0 && (
                                <CollapsibleSection title={`${tr('agenticworkspace.executionDetail.sidebar.artifacts', 'Artifacts')} (${artifacts.length})`}>
                                    <div className="space-y-2">
                                        {artifacts.map((artifact, index) => (
                                            <button
                                                key={`artifact-${index}`}
                                                type="button"
                                                onClick={() => handleArtifactClick(artifact)}
                                                className="w-full flex items-center gap-2 p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 transition-colors text-left group"
                                            >
                                                <div className="w-7 h-7 rounded-md bg-amber-50 flex items-center justify-center shrink-0">
                                                    <FileText size={14} className="text-amber-600" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-xs font-medium text-gray-700 truncate">
                                                        {artifact.displayName}
                                                    </div>
                                                    <div className="text-[10px] text-gray-400">
                                                        {artifact.isMarkdown
                                                            ? tr('agenticworkspace.executionDetail.sidebar.artifactMarkdown', 'Markdown')
                                                            : tr('agenticworkspace.executionDetail.sidebar.artifactFile', 'File')}
                                                    </div>
                                                </div>
                                                <ExternalLink size={12} className="text-gray-300 group-hover:text-gray-500 shrink-0" />
                                            </button>
                                        ))}
                                    </div>
                                </CollapsibleSection>
                            )}

                            {/* Token usage section — parsed from log */}
                            {(() => {
                                const log = execution.runningLog || '';
                                const inputMatch = log.match(/input[_\s]tokens?[:\s]+([0-9,]+)/i);
                                const outputMatch = log.match(/output[_\s]tokens?[:\s]+([0-9,]+)/i);
                                const cacheMatch = log.match(/cache[_\s](read|tokens?)[:\s]+([0-9,]+)/i);
                                if (!inputMatch && !outputMatch) return null;
                                return (
                                    <CollapsibleSection title={tr('agenticworkspace.executionDetail.sidebar.tokenUsage', 'Token Usage')}>
                                        {inputMatch && (
                                            <PropRow label={tr('agenticworkspace.executionDetail.sidebar.tokenInput', 'Input')}>
                                                <span>{inputMatch[1]}</span>
                                            </PropRow>
                                        )}
                                        {outputMatch && (
                                            <PropRow label={tr('agenticworkspace.executionDetail.sidebar.tokenOutput', 'Output')}>
                                                <span>{outputMatch[1]}</span>
                                            </PropRow>
                                        )}
                                        {cacheMatch && (
                                            <PropRow label={tr('agenticworkspace.executionDetail.sidebar.tokenCache', 'Cache')}>
                                                <span>{cacheMatch[2]}</span>
                                            </PropRow>
                                        )}
                                        <PropRow label={tr('agenticworkspace.executionDetail.sidebar.runs', 'Runs')}>
                                            <span>{sameTaskExecutions.length + 1}</span>
                                        </PropRow>
                                    </CollapsibleSection>
                                );
                            })()}
                        </div>
                    </div>
                )}
            </div>
            <MarkdownPreviewModal
                isOpen={markdownPreview.isOpen}
                url={markdownPreview.url}
                title={markdownPreview.title}
                onClose={() => setMarkdownPreview((prev) => ({ ...prev, isOpen: false }))}
            />
        </div>
    );
};

export default ExecutionDetailPage;
