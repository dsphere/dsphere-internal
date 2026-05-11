import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2, Play, RotateCcw, Trash2 } from 'lucide-react';
import { ProductLine, QATestCase, QAInventory, SalesMember } from '../../../types';
import { api } from '../../../services/api';
import CaseExecutionDrawer, { type CaseExecutionResult, type StepResult } from './CaseExecutionDrawer';
import BatchExecutionDrawer from './BatchExecutionDrawer';
import TestCasePreviewDrawer from '../../uicontrols/TestCasePreviewDrawer';
import ListHoverActionButton from '../../uicontrols/ListHoverActionButton';
import ReplayStatusPopup, { type ReplayStatusEntry } from '../../uicontrols/ReplayStatusPopup';
import UiButton from '../../uicontrols/UiButton';
import UiCheckbox from '../../uicontrols/UiCheckbox';
import UiSelect from '../../uicontrols/UiSelect';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import QACatalogTreeSidebar, { type CatalogTreeSelection } from '../QACatalogTreeSidebar';
import MemberAvatarName from '../shared/MemberAvatarName';

interface InventoryTestCasesTabProps {
    t: (key: string) => string;
    linkedTestCases: QATestCase[];
    productLines: ProductLine[];
    form: Partial<QAInventory>;
    members: SalesMember[];
    unlinkingCaseId: string | null;
    getDefaultResult: (status?: string | null) => 'pass' | 'failed' | 'ignore' | 'block';
    getBadgeClass: (value?: string | null) => string;
    onUnlinkTestCase: (testCaseId: string) => void;
    onSaveResults: (results: Record<string, CaseExecutionResult | StepResult>) => Promise<void>;
    onSelectedCountChange?: (count: number) => void;
    onBindBatchUpdate?: (handler: (() => void) | null) => void;
    onBindBatchReplay?: (handler: (() => void) | null) => void;
    currentUserId?: string;
    currentUserName?: string;
    currentUserAvatarUrl?: string;
    environmentAddress?: string;
    onReplayWorkflowUpdate?: (workflow: InventoryReplayWorkflow) => void;
}

type ReplayCaseState = ReplayStatusEntry & {
    caseId: string;
    caseNo?: number | null;
    totalSteps: number;
    dispatchErrors: number;
    completedCount: number;
    failedCount: number;
    runningCount: number;
    queuedCount: number;
    totalCount: number;
};

export type InventoryReplayWorkflow = {
    id: string;
    mode: 'single' | 'multiple';
    title: string;
    startedAt: string;
    endedAt: string | null;
    status: 'running' | 'finished' | 'canceled';
    caseCount: number;
    passedCount: number;
    failedCount: number;
    executedByName: string;
    executedByAvatarUrl: string;
    entries: ReplayStatusEntry[];
    relayClientRequestIds: string[];
};

const getPriorityBadgeClass = (priority?: string | null) => {
    switch (String(priority || '').trim()) {
        case 'Level 1': return 'bg-red-50 text-red-700 border-red-200';
        case 'Level 2': return 'bg-orange-50 text-orange-700 border-orange-200';
        case 'Level 3': return 'bg-amber-50 text-amber-700 border-amber-200';
        case 'Level 4': return 'bg-blue-50 text-blue-700 border-blue-200';
        case 'Level 5': return 'bg-gray-100 text-gray-700 border-gray-200';
        default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
};

const getResultBadge = (r?: string | null) => {
    if (!r) return null;
    const val = typeof r === 'object' ? (r as any).result : r;
    switch (val) {
        case 'pass': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">通过</span>;
        case 'failed': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">失败</span>;
        case 'block': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">阻塞</span>;
        default: return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200">{val}</span>;
    }
};

const getInlineResultBadgeClass = (value: 'pass' | 'failed' | 'ignore' | 'block' | '') => {
    if (value === 'pass') return 'bg-green-50 text-green-700 border-green-200';
    if (value === 'failed') return 'bg-red-50 text-red-700 border-red-200';
    if (value === 'block') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (value === 'ignore') return 'bg-slate-100 text-slate-700 border-slate-200';
    return 'bg-gray-100 text-gray-600 border-gray-200';
};

const formatExecutedAt = (value?: string | null) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString();
};

const matchesCatalogSelection = (item: QATestCase, selection: CatalogTreeSelection): boolean => {
    if (String(item.productLineId || '') !== String(selection.productLineId || '')) {
        return false;
    }
    if (!selection.nodeId && !selection.nodeUid) {
        // Product-line-only selection mode.
        return true;
    }

    const ref = item.qaResourceMenuRef;
    if (!ref) {
        // Fallback path for legacy cases that only keep qaModuleId.
        const selectedNodeId = String(selection.nodeId || '').trim();
        const selectedNodeUid = String(selection.nodeUid || '').trim();
        return [selectedNodeId, selectedNodeUid].filter(Boolean).includes(String(item.qaModuleId || '').trim());
    }

    if (String(ref.resourceVersionId || '') !== String(selection.versionId || '')) {
        return false;
    }
    if (ref.domain !== selection.domain) {
        return false;
    }

    const candidateNodeIds = new Set(
        [selection.nodeUid, selection.nodeId]
            .map((value) => String(value || '').trim())
            .filter(Boolean)
    );
    if (candidateNodeIds.size === 0) {
        return false;
    }

    return (ref.segments || []).some((segment) => candidateNodeIds.has(String(segment?.uid || '').trim()));
};

const InventoryTestCasesTab: React.FC<InventoryTestCasesTabProps> = ({
    t, linkedTestCases, productLines, form, members,
    unlinkingCaseId,
    getDefaultResult, getBadgeClass,
    onUnlinkTestCase, onSaveResults,
    onSelectedCountChange,
    onBindBatchUpdate,
    onBindBatchReplay,
    currentUserId,
    currentUserName,
    currentUserAvatarUrl,
    onReplayWorkflowUpdate,
    environmentAddress
}) => {
    const [catalogSelection, setCatalogSelection] = useState<CatalogTreeSelection | null>(null);
    const [sortBy, setSortBy] = useState<'priority' | 'updated' | null>(null);
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    const [executingCaseId, setExecutingCaseId] = useState<string | null>(null);
    const [previewCaseId, setPreviewCaseId] = useState<string | null>(null);
    const [executionSaving, setExecutionSaving] = useState(false);
    const [batchExecutionOpen, setBatchExecutionOpen] = useState(false);
    const [batchSaving, setBatchSaving] = useState(false);
    const [inlineResultSavingCaseId, setInlineResultSavingCaseId] = useState<string | null>(null);
    const [replayStatusOpen, setReplayStatusOpen] = useState(false);
    const [replayMode, setReplayMode] = useState<'single' | 'multiple'>('single');
    const [replayCases, setReplayCases] = useState<Record<string, ReplayCaseState>>({});
    const [replayJobs, setReplayJobs] = useState<Record<string, {
        caseId: string;
        status: 'queued' | 'running' | 'completed' | 'failed';
        message?: string;
        updatedAt?: string | null;
    }>>({});
    const replayPollingInFlightRef = useRef(false);
    const replayResultSyncingRef = useRef(false);
    const replaySyncedCaseIdsRef = useRef<Set<string>>(new Set());
    const [replayWorkflowMeta, setReplayWorkflowMeta] = useState<{
        id: string;
        mode: 'single' | 'multiple';
        title: string;
        startedAt: string;
        caseCount: number;
    } | null>(null);

    const openBatchExecution = useCallback(() => {
        if (selectedIds.size <= 0) return;
        setBatchExecutionOpen(true);
    }, [selectedIds]);
    const normalizeRelayStatus = useCallback((rawStatus?: string, exitCode?: number | null): 'queued' | 'running' | 'completed' | 'failed' => {
        const normalized = String(rawStatus || '').trim().toLowerCase();
        if (normalized === 'completed') return Number(exitCode || 0) === 0 ? 'completed' : 'failed';
        if (normalized === 'failed') return 'failed';
        if (normalized === 'running') return 'running';
        return 'queued';
    }, []);
    const resolveActiveWorkflowRecordingId = useCallback((step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => {
        const active = String(step?.activeWorkflowRecordingId || '').trim();
        if (active) return active;
        const first = String((step?.workflowRecordings || [])[0]?.recordingId || '').trim();
        return first;
    }, []);
    const buildReplayTargetsForCase = useCallback((testCase: QATestCase) => {
        const steps = Array.isArray(testCase.testSteps) ? testCase.testSteps : [];
        return steps
            .map((step, index) => ({
                stepIndex: index,
                recordingId: resolveActiveWorkflowRecordingId(step)
            }))
            .filter((row) => String(row.recordingId || '').trim().length > 0);
    }, [resolveActiveWorkflowRecordingId]);
    const recalcReplayCaseState = useCallback((
        draftCases: Record<string, ReplayCaseState>,
        draftJobs: Record<string, { caseId: string; status: 'queued' | 'running' | 'completed' | 'failed'; message?: string; updatedAt?: string | null; }>
    ) => {
        const next = { ...draftCases };
        Object.values(next).forEach((entry) => {
            const caseJobs = Object.values(draftJobs).filter((job) => job.caseId === entry.caseId);
            const completedCount = caseJobs.filter((job) => job.status === 'completed').length;
            const failedCount = caseJobs.filter((job) => job.status === 'failed').length + entry.dispatchErrors;
            const runningCount = caseJobs.filter((job) => job.status === 'running').length;
            const attemptedCount = caseJobs.length + entry.dispatchErrors;
            const queuedCount = Math.max(entry.totalSteps - attemptedCount, 0);
            const status: 'running' | 'failed' | 'succeeded' = failedCount > 0
                ? 'failed'
                : completedCount >= entry.totalSteps
                    ? 'succeeded'
                    : 'running';
            next[entry.caseId] = {
                ...entry,
                completedCount,
                totalCount: entry.totalSteps,
                failedCount,
                runningCount,
                queuedCount,
                status
            };
        });
        return next;
    }, []);
    const startReplayForCases = useCallback(async (cases: QATestCase[], mode: 'single' | 'multiple') => {
        if (!Array.isArray(cases) || cases.length <= 0) return;
        setReplayCases({});
        setReplayJobs({});
        const startedAt = new Date().toISOString();
        const workflowId = `inventory-replay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setReplayWorkflowMeta({
            id: workflowId,
            mode,
            title: mode === 'single'
                ? (t('qa.replay.modeSingle') || 'Single test case mode')
                : `${t('qa.replay.modeMultiple') || 'Multiple test cases mode'} (${cases.length})`,
            startedAt,
            caseCount: cases.length
        });
        cases.forEach((testCase) => replaySyncedCaseIdsRef.current.delete(testCase.id));
        const nextCases: Record<string, ReplayCaseState> = {};
        cases.forEach((testCase) => {
            const targets = buildReplayTargetsForCase(testCase);
            const hasTargets = targets.length > 0;
            nextCases[testCase.id] = {
                caseId: testCase.id,
                caseNo: testCase.caseNo,
                title: testCase.title || '-',
                id: testCase.id,
                subtitle: `#${testCase.caseNo || '—'}`,
                totalSteps: targets.length,
                totalCount: targets.length,
                dispatchErrors: hasTargets ? 0 : 1,
                status: hasTargets ? 'running' : 'failed',
                completedCount: 0,
                failedCount: hasTargets ? 0 : 1,
                runningCount: 0,
                queuedCount: targets.length,
                message: hasTargets ? '' : (t('qa.replay.noWorkflowRecording') || 'No linked workflow recording found.')
            };
        });
        setReplayMode(mode);
        setReplayStatusOpen(true);
        setReplayCases(nextCases);
        setReplayJobs({});
        onReplayWorkflowUpdate?.({
            id: workflowId,
            mode,
            title: mode === 'single'
                ? (t('qa.replay.modeSingle') || 'Single test case mode')
                : `${t('qa.replay.modeMultiple') || 'Multiple test cases mode'} (${cases.length})`,
            startedAt,
            endedAt: null,
            status: 'running',
            caseCount: cases.length,
            passedCount: 0,
            failedCount: Object.values(nextCases).filter((entry) => entry.status === 'failed').length,
            executedByName: String(currentUserName || '').trim() || '-',
            executedByAvatarUrl: String(currentUserAvatarUrl || '').trim(),
            entries: Object.values(nextCases),
            relayClientRequestIds: []
        });

        const nextJobs: Record<string, { caseId: string; status: 'queued' | 'running' | 'completed' | 'failed'; message?: string; updatedAt?: string | null; }> = {};
        for (const testCase of cases) {
            const targets = buildReplayTargetsForCase(testCase);
            for (const target of targets) {
                try {
                    const dispatchResult = await api.dispatchQATestStepWorkflowReplay({
                        recordingId: target.recordingId,
                        environmentAddress: String(environmentAddress || '').trim() || undefined,
                        userId: currentUserId || undefined
                    });
                    const relayJob = dispatchResult?.relayJob;
                    if (!relayJob?.clientRequestId) {
                        nextCases[testCase.id] = {
                            ...nextCases[testCase.id],
                            dispatchErrors: nextCases[testCase.id].dispatchErrors + 1,
                            message: t('qa.replay.dispatchFailed') || 'Replay dispatch failed'
                        };
                        continue;
                    }
                    nextJobs[relayJob.clientRequestId] = {
                        caseId: testCase.id,
                        status: normalizeRelayStatus(relayJob.status, relayJob.exitCode),
                        message: relayJob.errorMessage || relayJob.resultStderr || '',
                        updatedAt: relayJob.updatedAt || null
                    };
                } catch (error) {
                    nextCases[testCase.id] = {
                        ...nextCases[testCase.id],
                        dispatchErrors: nextCases[testCase.id].dispatchErrors + 1,
                        message: (error as Error)?.message || (t('qa.replay.dispatchFailed') || 'Replay dispatch failed')
                    };
                }
            }
        }
        setReplayJobs(nextJobs);
        setReplayCases(recalcReplayCaseState(nextCases, nextJobs));
    }, [buildReplayTargetsForCase, currentUserId, currentUserAvatarUrl, currentUserName, environmentAddress, normalizeRelayStatus, onReplayWorkflowUpdate, recalcReplayCaseState, t]);
    const openBatchReplay = useCallback(() => {
        const selectedCases = linkedTestCases.filter((testCase) => selectedIds.has(testCase.id));
        if (selectedCases.length <= 0) return;
        void startReplayForCases(selectedCases, 'multiple');
    }, [linkedTestCases, selectedIds, startReplayForCases]);

    const handleSortToggle = (field: 'priority' | 'updated') => {
        if (sortBy !== field) { setSortBy(field); setSortOrder('desc'); return; }
        if (sortOrder === 'desc') { setSortOrder('asc'); return; }
        setSortBy(null); setSortOrder(null);
    };

    const filteredTestCases = useMemo(() => {
        let result = linkedTestCases;
        if (catalogSelection) {
            result = result.filter((item) => matchesCatalogSelection(item, catalogSelection));
        }
        if (sortBy && sortOrder) {
            result = [...result].sort((a, b) => {
                if (sortBy === 'priority') {
                    const order: Record<string, number> = { 'Level 1': 5, 'Level 2': 4, 'Level 3': 3, 'Level 4': 2, 'Level 5': 1 };
                    return sortOrder === 'desc'
                        ? (order[String(b.priority || 'Level 3')] || 0) - (order[String(a.priority || 'Level 3')] || 0)
                        : (order[String(a.priority || 'Level 3')] || 0) - (order[String(b.priority || 'Level 3')] || 0);
                }
                const aTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
                const bTime = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
                return sortOrder === 'desc' ? bTime - aTime : aTime - bTime;
            });
        }
        return result;
    }, [linkedTestCases, sortBy, sortOrder, catalogSelection]);

    useEffect(() => { setCurrentPage(1); }, [catalogSelection, sortBy, sortOrder]);
    useEffect(() => {
        const tp = Math.max(1, Math.ceil(filteredTestCases.length / pageSize));
        if (currentPage > tp) setCurrentPage(tp);
    }, [filteredTestCases.length, pageSize, currentPage]);

    useEffect(() => {
        onSelectedCountChange?.(selectedIds.size);
    }, [selectedIds.size, onSelectedCountChange]);

    useEffect(() => {
        onBindBatchUpdate?.(openBatchExecution);
        return () => onBindBatchUpdate?.(null);
    }, [openBatchExecution, onBindBatchUpdate]);
    useEffect(() => {
        onBindBatchReplay?.(openBatchReplay);
        return () => onBindBatchReplay?.(null);
    }, [openBatchReplay, onBindBatchReplay]);
    useEffect(() => {
        const pendingIds = Object.entries(replayJobs)
            .filter(([, job]) => job.status === 'queued' || job.status === 'running')
            .map(([clientRequestId]) => clientRequestId);
        if (pendingIds.length <= 0) return;

        const timer = window.setInterval(async () => {
            if (replayPollingInFlightRef.current) return;
            replayPollingInFlightRef.current = true;
            try {
                const updates = await Promise.all(
                    pendingIds.map(async (clientRequestId) => {
                        const statusResult = await api.getQATestStepWorkflowRelayStatus(clientRequestId, currentUserId || undefined);
                        const relayJob = statusResult?.relayJob;
                        if (!relayJob?.clientRequestId) return null;
                        return {
                            clientRequestId: relayJob.clientRequestId,
                            status: normalizeRelayStatus(relayJob.status, relayJob.exitCode),
                            message: relayJob.errorMessage || relayJob.resultStderr || '',
                            updatedAt: relayJob.updatedAt || null
                        };
                    })
                );
                setReplayJobs((prev) => {
                    const next = { ...prev };
                    updates.forEach((item) => {
                        if (!item || !next[item.clientRequestId]) return;
                        next[item.clientRequestId] = {
                            ...next[item.clientRequestId],
                            status: item.status,
                            message: item.message,
                            updatedAt: item.updatedAt
                        };
                    });
                    setReplayCases((prevCases) => recalcReplayCaseState(prevCases, next));
                    return next;
                });
            } catch (error) {
                console.error('Failed to poll replay relay status:', error);
            } finally {
                replayPollingInFlightRef.current = false;
            }
        }, 1500);
        return () => window.clearInterval(timer);
    }, [replayJobs, currentUserId, normalizeRelayStatus, recalcReplayCaseState]);
    useEffect(() => {
        const terminalEntries = Object.values(replayCases).filter((entry) => (
            entry.totalSteps > 0
            && (entry.status === 'succeeded' || entry.status === 'failed')
            && !replaySyncedCaseIdsRef.current.has(entry.caseId)
        ));
        if (terminalEntries.length <= 0) return;
        if (replayResultSyncingRef.current) return;

        replayResultSyncingRef.current = true;
        const syncReplayResults = async () => {
            try {
                const existingResults = { ...(form.inventoryTestCaseResults || {}) } as Record<string, any>;
                const executedAt = new Date().toISOString();
                for (const entry of terminalEntries) {
                    const nextResult: 'pass' | 'failed' = entry.status === 'succeeded' ? 'pass' : 'failed';
                    const current = existingResults[entry.caseId];
                    existingResults[entry.caseId] = {
                        ...(current && typeof current === 'object' ? current : {}),
                        result: nextResult,
                        executedAt,
                        ...(currentUserId ? { executedBy: currentUserId } : {}),
                        ...(currentUserName ? { executedByName: currentUserName } : {})
                    };
                }
                await onSaveResults(existingResults as Record<string, CaseExecutionResult | StepResult>);
                terminalEntries.forEach((entry) => replaySyncedCaseIdsRef.current.add(entry.caseId));
            } catch (error) {
                console.error('Failed to sync replay result to inventory test result:', error);
            } finally {
                replayResultSyncingRef.current = false;
            }
        };

        void syncReplayResults();
    }, [replayCases, form.inventoryTestCaseResults, onSaveResults, currentUserId, currentUserName]);
    useEffect(() => {
        if (!replayWorkflowMeta || !onReplayWorkflowUpdate) return;
        const entries = Object.values(replayCases);
        if (entries.length <= 0) return;
        const hasRunning = entries.some((entry) => entry.status === 'running');
        const passedCount = entries.filter((entry) => entry.status === 'succeeded').length;
        const failedCount = entries.filter((entry) => entry.status === 'failed').length;
        onReplayWorkflowUpdate({
            id: replayWorkflowMeta.id,
            mode: replayWorkflowMeta.mode,
            title: replayWorkflowMeta.title,
            startedAt: replayWorkflowMeta.startedAt,
            endedAt: hasRunning ? null : new Date().toISOString(),
            status: hasRunning ? 'running' : 'finished',
            caseCount: replayWorkflowMeta.caseCount,
            passedCount,
            failedCount,
            executedByName: String(currentUserName || '').trim() || '-',
            executedByAvatarUrl: String(currentUserAvatarUrl || '').trim(),
            entries,
            relayClientRequestIds: Object.keys(replayJobs)
        });
    }, [replayCases, replayJobs, replayWorkflowMeta, onReplayWorkflowUpdate, currentUserName, currentUserAvatarUrl]);

    const paginatedTestCases = filteredTestCases.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    };
    const isAllSelected = paginatedTestCases.length > 0 && paginatedTestCases.every(tc => selectedIds.has(tc.id));
    const toggleSelectAll = () => {
        if (isAllSelected) {
            setSelectedIds(prev => { const next = new Set(prev); paginatedTestCases.forEach(tc => next.delete(tc.id)); return next; });
        } else {
            setSelectedIds(prev => { const next = new Set(prev); paginatedTestCases.forEach(tc => next.add(tc.id)); return next; });
        }
    };

    const executingCase = useMemo(() => {
        if (!executingCaseId) return null;
        return linkedTestCases.find(tc => tc.id === executingCaseId) || null;
    }, [executingCaseId, linkedTestCases]);
    const previewCase = useMemo(() => {
        if (!previewCaseId) return null;
        return linkedTestCases.find(tc => tc.id === previewCaseId) || null;
    }, [previewCaseId, linkedTestCases]);

    const executingCaseIndex = useMemo(() => {
        if (!executingCaseId) return -1;
        return filteredTestCases.findIndex(tc => tc.id === executingCaseId);
    }, [executingCaseId, filteredTestCases]);

    const existingCaseResult = useMemo(() => {
        if (!executingCaseId || !form.inventoryTestCaseResults) return null;
        return form.inventoryTestCaseResults[executingCaseId] ?? null;
    }, [executingCaseId, form.inventoryTestCaseResults]);

    const handleSingleUpdateSave = useCallback(async (caseId: string, result: CaseExecutionResult) => {
        setExecutionSaving(true);
        try {
            const updated = {
                ...(form.inventoryTestCaseResults || {}),
                [caseId]: {
                    ...result,
                    ...(currentUserId ? { executedBy: currentUserId } : {}),
                    ...(currentUserName ? { executedByName: currentUserName } : {})
                } as any
            };
            await onSaveResults(updated);
        } finally {
            setExecutionSaving(false);
        }
    }, [form.inventoryTestCaseResults, onSaveResults, currentUserId, currentUserName]);

    const handleBatchSave = useCallback(async (results: Record<string, StepResult>) => {
        setBatchSaving(true);
        try {
            const existing = { ...(form.inventoryTestCaseResults || {}) };
            for (const [caseId, result] of Object.entries(results)) {
                (existing as any)[caseId] = {
                    result,
                    executedAt: new Date().toISOString(),
                    ...(currentUserId ? { executedBy: currentUserId } : {}),
                    ...(currentUserName ? { executedByName: currentUserName } : {}),
                    steps: {},
                } as CaseExecutionResult;
            }
            await onSaveResults(existing as any);
            setBatchExecutionOpen(false);
            setSelectedIds(new Set());
        } finally {
            setBatchSaving(false);
        }
    }, [form.inventoryTestCaseResults, onSaveResults, currentUserId, currentUserName]);

    const batchTestCases = useMemo(() => {
        return linkedTestCases.filter(tc => selectedIds.has(tc.id));
    }, [linkedTestCases, selectedIds]);

    const getCaseResultDisplay = (caseId: string) => {
        const r = form.inventoryTestCaseResults?.[caseId];
        if (!r) return <span className="text-gray-400 text-xs">—</span>;
        return getResultBadge(typeof r === 'object' ? (r as any).result : r);
    };

    const getCaseResultValue = (caseId: string): 'pass' | 'failed' | 'ignore' | 'block' | '' => {
        const raw = form.inventoryTestCaseResults?.[caseId] as any;
        if (!raw) return '';
        const value = String(typeof raw === 'object' ? raw.result : raw).trim();
        if (value === 'pass' || value === 'failed' || value === 'ignore' || value === 'block') {
            return value;
        }
        return '';
    };

    const handleInlineResultChange = useCallback(async (caseId: string, nextResult: 'pass' | 'failed' | 'ignore' | 'block' | '') => {
        setInlineResultSavingCaseId(caseId);
        try {
            const existing = { ...(form.inventoryTestCaseResults || {}) } as Record<string, any>;
            if (!nextResult) {
                delete existing[caseId];
            } else {
                const current = existing[caseId];
                if (current && typeof current === 'object') {
                    existing[caseId] = {
                        ...current,
                        result: nextResult,
                        executedAt: new Date().toISOString(),
                        ...(currentUserId ? { executedBy: currentUserId } : {}),
                        ...(currentUserName ? { executedByName: currentUserName } : {}),
                    };
                } else {
                    existing[caseId] = {
                        result: nextResult,
                        executedAt: new Date().toISOString(),
                        ...(currentUserId ? { executedBy: currentUserId } : {}),
                        ...(currentUserName ? { executedByName: currentUserName } : {})
                    };
                }
            }
            await onSaveResults(existing as any);
        } finally {
            setInlineResultSavingCaseId(null);
        }
    }, [form.inventoryTestCaseResults, onSaveResults, currentUserId, currentUserName]);

    const getCaseExecutionMeta = (caseId: string) => {
        const raw = form.inventoryTestCaseResults?.[caseId] as any;
        if (!raw || typeof raw !== 'object') {
            return { executedAt: '', executedByName: '', executedByAvatarUrl: '' };
        }

        const executedByNameFromPayload = String(raw.executedByName || '').trim();
        const executedById = String(raw.executedBy || '').trim();
        const matchedMember = members.find((member) => String(member.id) === executedById)
            || members.find((member) => String(member.name || '').trim() === executedByNameFromPayload);
        const fallbackName = String(raw.updatedByName || '').trim();
        const fallbackId = String(raw.updatedBy || '').trim();

        return {
            executedAt: String(raw.executedAt || ''),
            executedByName: executedByNameFromPayload || matchedMember?.name || executedById || fallbackName || fallbackId,
            executedByAvatarUrl: matchedMember?.avatarUrl || ''
        };
    };

    return (
        <div className="h-full flex animate-fade-in">
            <QACatalogTreeSidebar
                productLines={productLines}
                selection={catalogSelection}
                onSelectionChange={setCatalogSelection}
                t={t}
                topBarHeightClassName="h-10"
            />

            <div className="flex-1 min-w-0 flex flex-col">
                {selectedIds.size > 0 && (
                    <div className="px-4 py-2 bg-blue-50 border-b border-blue-100 flex items-center gap-3 text-sm">
                        <span className="text-blue-700 font-medium">{(t('qa.inventory.batchSelected') || '{count} Selected').replace('{count}', String(selectedIds.size))}</span>
                        <UiButton type="button" onClick={() => setSelectedIds(new Set())} className="text-xs text-gray-500 hover:text-gray-700">
                            {t('qa.inventory.clearSelection') || 'Clear'}
                        </UiButton>
                    </div>
                )}

                <div className="overflow-x-auto overflow-y-visible flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                <th className="px-3 py-3 w-10">
                                    <UiCheckbox checked={isAllSelected} onChange={toggleSelectAll} className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                                </th>
                                <th className="px-4 py-3 font-medium w-16">ID</th>
                                <th className="px-4 py-3 font-medium w-[360px] max-w-[360px]">
                                    <div className="flex items-center gap-1">
                                        <span>{t('qa.inventory.testCaseTable.caseName')}</span>
                                    </div>
                                </th>
                                <th className="px-4 py-3 font-medium w-32">{t('qa.field.qaModule')}</th>
                                <th className="px-4 py-3 font-medium w-24">
                                    <div className="flex items-center gap-1">
                                        <span>{t('qa.field.priority')}</span>
                                        <UiButton type="button" onClick={() => handleSortToggle('priority')} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'priority' ? 'text-blue-600' : ''}`}>
                                            {sortBy === 'priority' && sortOrder === 'desc' ? <ArrowDown size={12} /> : sortBy === 'priority' && sortOrder === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}
                                        </UiButton>
                                    </div>
                                </th>
                                <th className="px-4 py-3 font-medium w-24">{t('qa.inventory.testCaseTable.testResult')}</th>
                                <th className="px-4 py-3 font-medium w-[150px] max-w-[150px]">{t('qa.inventory.testCaseTable.lastExecutedTime') || 'Last Executed Time'}</th>
                                <th className="px-4 py-3 font-medium w-[200px] max-w-[200px]">{t('qa.inventory.testCaseTable.executedBy') || 'Executed By'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {paginatedTestCases.length === 0 ? (
                                <tr><td colSpan={8} className="px-6 py-12 text-center text-gray-500">{t('qa.inventory.testCaseTable.empty')}</td></tr>
                            ) : paginatedTestCases.map((testCase) => {
                                const executionMeta = getCaseExecutionMeta(testCase.id);
                                const inlineResultValue = getCaseResultValue(testCase.id);
                                return (
                                <tr key={testCase.id} className="group hover:bg-indigo-50/30 transition-colors cursor-pointer" onClick={() => setPreviewCaseId(testCase.id)}>
                                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                                        <UiCheckbox checked={selectedIds.has(testCase.id)} onChange={() => toggleSelect(testCase.id)} className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                                    </td>
                                    <td className="px-4 py-3 text-blue-700 text-xs font-mono whitespace-nowrap">{testCase.caseNo || '—'}</td>
                                    <td className="px-4 py-3 w-[360px] max-w-[360px]">
                                        <div className="flex items-center justify-between gap-2 min-w-0">
                                            <div className="min-w-0 flex-1 text-sm font-medium text-gray-800 truncate" title={testCase.title || '-'}>
                                                {testCase.title || '-'}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{testCase.qaModulePath || testCase.qaModuleName || '—'}</td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getPriorityBadgeClass(testCase.priority)}`}>
                                            {testCase.priority || 'Level 3'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex items-center gap-2">
                                            <UiSelect
                                                value={inlineResultValue}
                                                onChange={(e) => {
                                                    void handleInlineResultChange(
                                                        testCase.id,
                                                        e.target.value as 'pass' | 'failed' | 'ignore' | 'block' | ''
                                                    );
                                                }}
                                                disabled={inlineResultSavingCaseId === testCase.id}
                                                className={`h-7 min-w-[88px] rounded-full border px-2 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 ${getInlineResultBadgeClass(inlineResultValue)}`}
                                            >
                                                <option value="">—</option>
                                                <option value="pass">{t('qa.execution.pass') || 'Pass'}</option>
                                                <option value="failed">{t('qa.execution.fail') || 'Fail'}</option>
                                                <option value="block">{t('qa.execution.block') || 'Block'}</option>
                                                <option value="ignore">{t('qa.execution.ignore') || 'Ignore'}</option>
                                            </UiSelect>
                                            {inlineResultSavingCaseId === testCase.id ? (
                                                <Loader2 size={12} className="animate-spin text-gray-400" />
                                            ) : null}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 w-[150px] max-w-[150px] text-xs text-gray-600 whitespace-nowrap">
                                        {formatExecutedAt(executionMeta.executedAt)}
                                    </td>
                                    <td className="relative px-4 py-3 w-[200px] max-w-[200px] text-xs text-gray-700">
                                        <div className="min-w-0">
                                            {executionMeta.executedByName ? (
                                                <MemberAvatarName
                                                    name={executionMeta.executedByName}
                                                    avatarUrl={executionMeta.executedByAvatarUrl}
                                                    size="xs"
                                                    textClassName="text-gray-700 text-xs"
                                                />
                                            ) : (
                                                <span className="text-gray-400">—</span>
                                            )}
                                        </div>
                                        <div
                                            className="pointer-events-none absolute inset-y-0 right-4 z-10 flex items-center justify-end gap-1 bg-gradient-to-l from-white via-white to-transparent pl-10 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-hover:from-indigo-50/80 group-hover:via-indigo-50/80"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <ListHoverActionButton
                                                label={t('qa.action.replay') || 'Replay'}
                                                icon={<RotateCcw size={11} />}
                                                variant="neutral"
                                                onClick={() => { void startReplayForCases([testCase], 'single'); }}
                                            />
                                            <ListHoverActionButton
                                                label={t('qa.action.update') || 'Update'}
                                                icon={<Play size={11} />}
                                                variant="primary"
                                                onClick={() => setExecutingCaseId(testCase.id)}
                                            />
                                            <ListHoverActionButton
                                                label={t('common.remove') || 'Remove'}
                                                icon={unlinkingCaseId === String(testCase.id) ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                                                variant="danger"
                                                disabled={unlinkingCaseId === String(testCase.id)}
                                                onClick={() => onUnlinkTestCase(String(testCase.id))}
                                            />
                                        </div>
                                    </td>
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <CardListFooterPager
                    className="px-4 py-3 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center"
                    totalItems={filteredTestCases.length}
                    currentPage={currentPage}
                    pageSize={pageSize}
                    onPageChange={setCurrentPage}
                    onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
                    labels={{
                        showing: t('common.showing') || 'Showing',
                        to: t('common.to') || 'to',
                        of: t('common.of') || 'of',
                        results: t('common.results') || 'results',
                        page: t('common.page') || 'Page',
                        go: t('customerList.pagination.go') || 'Go',
                    }}
                />
            </div>

            {executingCase && (
                <CaseExecutionDrawer
                    isOpen={!!executingCase}
                    t={t}
                    testCase={executingCase}
                    existingResult={existingCaseResult as any}
                    saving={executionSaving}
                    hasPrev={executingCaseIndex > 0}
                    hasNext={executingCaseIndex < filteredTestCases.length - 1}
                    onSave={handleSingleUpdateSave}
                    onPrev={() => {
                        if (executingCaseIndex > 0) setExecutingCaseId(filteredTestCases[executingCaseIndex - 1].id);
                    }}
                    onNext={() => {
                        if (executingCaseIndex < filteredTestCases.length - 1) setExecutingCaseId(filteredTestCases[executingCaseIndex + 1].id);
                    }}
                    onClose={() => setExecutingCaseId(null)}
                />
            )}

            <BatchExecutionDrawer
                isOpen={batchExecutionOpen}
                t={t}
                testCases={batchTestCases}
                saving={batchSaving}
                onSave={handleBatchSave}
                onClose={() => setBatchExecutionOpen(false)}
            />
            <TestCasePreviewDrawer
                isOpen={!!previewCase}
                t={t}
                testCase={previewCase}
                onClose={() => setPreviewCaseId(null)}
            />
            <ReplayStatusPopup
                isOpen={replayStatusOpen}
                onClose={() => setReplayStatusOpen(false)}
                mode={replayMode}
                entries={Object.values(replayCases)}
                t={t}
            />
        </div>
    );
};

export default InventoryTestCasesTab;
