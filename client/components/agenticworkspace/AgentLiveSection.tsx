import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bot, Check, ChevronDown, ChevronUp, Expand, Loader2, Square, X } from 'lucide-react';
import { api } from '../../services/api';
import { AgenticWorkspaceExecution } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { formatElapsedMs } from '../../utils/dateFormatters';
import { TERMINAL_STATUSES, capitalizeStatus } from './constants';
import MarkdownPreviewModal from '../uicontrols/MarkdownPreviewModal';
import { ExecutionParsedLog, ExecutionStructuredProgressRows } from './executionLogRenderer';

interface AgentLiveSectionProps {
    execution: AgenticWorkspaceExecution;
    onStatusChange: (exec: AgenticWorkspaceExecution) => void;
}

const AgentLiveSection: React.FC<AgentLiveSectionProps> = ({ execution, onStatusChange }) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const [currentExec, setCurrentExec] = useState<AgenticWorkspaceExecution>(execution);
    const [expanded, setExpanded] = useState(true);
    const [fullscreen, setFullscreen] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [elapsedMs, setElapsedMs] = useState(0);
    const [atBottom, setAtBottom] = useState(true);
    const [markdownPreview, setMarkdownPreview] = useState<{ isOpen: boolean; url: string; title: string }>({
        isOpen: false,
        url: '',
        title: tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
    });
    const [submittingConfirmation, setSubmittingConfirmation] = useState(false);

    const logEndRef = useRef<HTMLDivElement>(null);
    const logContainerRef = useRef<HTMLDivElement>(null);
    const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const elapsedRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const startTimeRef = useRef<number>(execution.startedAt ? new Date(execution.startedAt).getTime() : Date.now());
    const pollErrorCountRef = useRef<number>(0);

    const isTerminal = TERMINAL_STATUSES.has(currentExec.status);

    const getAdaptivePollInterval = useCallback((elapsed: number): number => {
        if (elapsed < 30000) return 300;       // First 30s: 300ms (very fast updates)
        if (elapsed < 120000) return 1000;     // 30s-2m: 1s (fast updates)
        return 3000;                            // After 2m: 3s (moderate updates)
    }, []);

    // Elapsed timer
    useEffect(() => {
        if (isTerminal) {
            if (elapsedRef.current) clearInterval(elapsedRef.current);
            return;
        }
        startTimeRef.current = execution.startedAt ? new Date(execution.startedAt).getTime() : Date.now();
        elapsedRef.current = setInterval(() => setElapsedMs(Date.now() - startTimeRef.current), 1000);
        return () => {
            if (elapsedRef.current) clearInterval(elapsedRef.current);
        };
    }, [execution.startedAt, isTerminal]);

    // Adaptive polling for status
    useEffect(() => {
        if (isTerminal) {
            if (pollTimeoutRef.current) {
                clearTimeout(pollTimeoutRef.current);
                pollTimeoutRef.current = null;
            }
            return;
        }

        const schedulePoll = async () => {
            if (TERMINAL_STATUSES.has(currentExec.status)) return;

            try {
                const updated = await api.getAgenticExecutionStatus(currentExec.workspaceId, currentExec.id);
                setCurrentExec(updated);
                onStatusChange(updated);
                pollErrorCountRef.current = 0;

                if (TERMINAL_STATUSES.has(updated.status)) {
                    return;
                }
            } catch (e) {
                pollErrorCountRef.current += 1;
                console.error('[AgentLiveSection] Poll error:', e);
                if (pollErrorCountRef.current === 3) {
                    showNotification(tr('agenticworkspace.agentLive.notification.retrying', 'Having trouble fetching execution status. Retrying...'), 'error');
                }
            }

            const elapsed = Date.now() - startTimeRef.current;
            const interval = getAdaptivePollInterval(elapsed);
            pollTimeoutRef.current = setTimeout(schedulePoll, interval);
        };

        const elapsed = Date.now() - startTimeRef.current;
        const initialInterval = getAdaptivePollInterval(elapsed);
        pollTimeoutRef.current = setTimeout(schedulePoll, initialInterval);

        return () => {
            if (pollTimeoutRef.current) {
                clearTimeout(pollTimeoutRef.current);
                pollTimeoutRef.current = null;
            }
        };
    }, [currentExec.workspaceId, currentExec.id, currentExec.status, isTerminal, onStatusChange, getAdaptivePollInterval]);

    // Auto-scroll
    useEffect(() => {
        if (atBottom && logEndRef.current) {
            logEndRef.current.scrollIntoView({ block: 'nearest' });
        }
    }, [currentExec.runningLog, atBottom]);

    const handleScroll = () => {
        const el = logContainerRef.current;
        if (!el) return;
        setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
    };

    const handleCancel = async () => {
        setCancelling(true);
        try {
            await api.cancelAgenticExecution(currentExec.workspaceId, currentExec.id);
            showNotification(tr('agenticworkspace.agentLive.notification.cancelled', 'Execution cancelled'), 'success');
            const updated = { ...currentExec, status: 'cancelled' as const };
            setCurrentExec(updated);
            onStatusChange(updated);
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.agentLive.notification.cancelFailed', 'Failed to cancel'), 'error');
        } finally {
            setCancelling(false);
        }
    };

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === '.' && !isTerminal && !cancelling) {
                e.preventDefault();
                void handleCancel();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isTerminal, cancelling]);

    const handleConfirmation = async (approved: boolean) => {
        setSubmittingConfirmation(true);
        try {
            await api.submitAgenticConfirmation(currentExec.workspaceId, currentExec.id, { approved });
            showNotification(
                approved
                    ? tr('agenticworkspace.agentLive.notification.confirmationApproved', 'Confirmation approved')
                    : tr('agenticworkspace.agentLive.notification.confirmationRejected', 'Confirmation rejected'),
                'success'
            );
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.agentLive.notification.confirmationSubmitFailed', 'Failed to submit confirmation'), 'error');
        } finally {
            setSubmittingConfirmation(false);
        }
    };

    const elapsedLabel = formatElapsedMs(elapsedMs);

    const logLines = (currentExec.runningLog || '').split('\n');
    const hasStructuredProgress = Array.isArray(currentExec.progressRows) && currentExec.progressRows.length > 0;

    const statusColor = {
        queued: 'text-blue-400',
        running: 'text-green-400',
        completed: 'text-emerald-400',
        failed: 'text-red-400',
        cancelled: 'text-gray-400',
        pending: 'text-gray-400',
    }[currentExec.status] || 'text-gray-400';

    const logPanel = (
        <div className="relative flex flex-col min-h-0 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-white">
                <div className="flex items-center gap-2">
                    <Bot size={14} className={isTerminal ? statusColor : 'text-indigo-500'} />
                    <span className={`text-xs font-semibold ${isTerminal ? statusColor : 'text-indigo-600'}`}>
                        {isTerminal ? capitalizeStatus(currentExec.status) : `Running — ${elapsedLabel}`}
                    </span>
                    {!isTerminal && (
                        <Loader2 size={11} className="text-indigo-500 animate-spin ml-1" />
                    )}
                </div>
                <div className="flex items-center gap-1">
                    {!isTerminal && (
                        <button
                            type="button"
                            onClick={handleCancel}
                            disabled={cancelling}
                            className="p-1.5 text-red-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                            title={tr('agenticworkspace.agentLive.action.cancelExecution', 'Cancel execution')}
                        >
                            {cancelling ? <Loader2 size={12} className="animate-spin" /> : <Square size={12} />}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setFullscreen(true)}
                        className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
                        title={tr('agenticworkspace.agentLive.action.expand', 'Expand')}
                    >
                        <Expand size={12} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
                    >
                        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                </div>
            </div>

            {/* Confirmation prompt */}
            {currentExec.confirmationStatus === 'pending' && currentExec.confirmationPrompt && (
                <div className="px-4 py-3 bg-amber-50 border-b border-amber-200">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold text-amber-700 mb-1">{tr('agenticworkspace.agentLive.confirmation.required', 'Confirmation Required')}</div>
                            <div className="text-sm text-amber-900 whitespace-pre-wrap">{currentExec.confirmationPrompt}</div>
                            <div className="flex items-center gap-2 mt-3">
                                <button
                                    type="button"
                                    onClick={() => void handleConfirmation(true)}
                                    disabled={submittingConfirmation}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded transition-colors disabled:opacity-50"
                                >
                                    <Check size={14} />
                                    {tr('agenticworkspace.agentLive.confirmation.approve', 'Approve')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleConfirmation(false)}
                                    disabled={submittingConfirmation}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-medium rounded transition-colors disabled:opacity-50"
                                >
                                    <X size={14} />
                                    {tr('agenticworkspace.agentLive.confirmation.reject', 'Reject')}
                                </button>
                                {submittingConfirmation && (
                                    <Loader2 size={14} className="animate-spin text-amber-600 ml-1" />
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Log content */}
            {expanded && (
                <div
                    ref={logContainerRef}
                    onScroll={handleScroll}
                    className="max-h-80 overflow-y-auto p-4 space-y-4 relative bg-gray-50"
                >
                    {logLines.length === 0 || (logLines.length === 1 && !logLines[0]) ? (
                        hasStructuredProgress ? (
                            <ExecutionStructuredProgressRows execution={currentExec} />
                        ) : (
                        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-600 text-sm">
                            {tr('agenticworkspace.agentLive.preparing', 'Preparing execution context...')}
                        </div>
                        )
                    ) : (
                        <>
                            <ExecutionStructuredProgressRows execution={currentExec} />
                            <ExecutionParsedLog
                                execution={currentExec}
                                onOpenMarkdownPreview={(url, title) => setMarkdownPreview({
                                    isOpen: true,
                                    url,
                                    title: title || tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
                                })}
                            />
                        </>
                    )}
                    <div ref={logEndRef} />
                </div>
            )}

            {/* Jump to latest */}
            {expanded && !atBottom && (
                <div className="absolute bottom-4 right-4">
                    <button
                        type="button"
                        onClick={() => {
                            setAtBottom(true);
                            logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }}
                        className="px-2.5 py-1.5 text-xs bg-blue-600 text-white rounded-md shadow-lg hover:bg-blue-700 transition-colors"
                    >
                        {tr('agenticworkspace.agentLive.action.jumpLatest', 'Jump to latest ↓')}
                    </button>
                </div>
            )}
        </div>
    );

    return (
        <div className="relative">
            {logPanel}

            {/* Fullscreen dialog */}
            {fullscreen && (
                <div className="fixed inset-0 z-[100] flex flex-col bg-gray-900">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
                        <div className="flex items-center gap-2">
                            <Bot size={16} className="text-green-400" />
                            <span className="text-sm font-semibold text-gray-200">{tr('agenticworkspace.executionDetail.section.executionLog', 'Execution Log')}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setFullscreen(false)}
                            className="text-gray-400 hover:text-white"
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-6 space-y-0.5">
                        <ExecutionStructuredProgressRows execution={currentExec} />
                        <ExecutionParsedLog
                            execution={currentExec}
                            onOpenMarkdownPreview={(url, title) => setMarkdownPreview({
                                isOpen: true,
                                url,
                                title: title || tr('agenticworkspace.executionDetail.preview.markdownTitle', 'Artifact Markdown Preview')
                            })}
                        />
                        <div ref={logEndRef} />
                    </div>
                </div>
            )}
            <MarkdownPreviewModal
                isOpen={markdownPreview.isOpen}
                url={markdownPreview.url}
                title={markdownPreview.title}
                onClose={() => setMarkdownPreview((prev) => ({ ...prev, isOpen: false }))}
            />
        </div>
    );
};

export default AgentLiveSection;
