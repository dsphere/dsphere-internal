import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarRange, Edit3, Loader2, Plus, Play, RotateCcw, Server, UserRound } from 'lucide-react';
import { createPortal } from 'react-dom';
import { api } from '../../services/api';
import { CustomerDirectoryMember, ProductLine, QATestCase, QATestRun, SalesMember, QAInventory, ProductIteration, QAEnvironment } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import EmailVerificationDialog from '../uicontrols/EmailVerificationDialog';
import StandardCardList from '../uicontrols/StandardCardList';
import LinkTestCasesModal from './inventoryDetail/LinkTestCasesModal';
import InventoryDetailDrawer from './inventoryDetail/InventoryDetailDrawer';
import InventoryOverviewTab from './inventoryDetail/InventoryOverviewTab';
import InventoryEnvironmentTab from './inventoryDetail/InventoryEnvironmentTab';
import InventoryTestCasesTab, { type InventoryReplayWorkflow } from './inventoryDetail/InventoryTestCasesTab';
import InventoryReplayJobsTab from './inventoryDetail/InventoryReplayJobsTab';
import MemberAvatarName from './shared/MemberAvatarName';
import ReplayStatusPopup from '../uicontrols/ReplayStatusPopup';
import {
    QA_INVENTORY_EXECUTED_CASE_REQUIRED_STATUSES,
    QA_INVENTORY_LINKED_CASE_REQUIRED_STATUSES,
    QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES,
    QA_INVENTORY_STATUS_OPTIONS,
    countExecutedLinkedCases,
    isInventoryTransitionAllowed,
    toInventoryCaseResult
} from '../../src/shared/qaLifecycle.js';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

const defaultInventory: Partial<QAInventory> = {
    title: '',
    productLineId: null,
    startDate: null,
    endDate: null,
    iteration: '',
    status: 'Draft',
    assignedTo: null,
    assignedToName: null,
    linkedTestCaseIds: [],
    replayWorkflows: [],
    involvedMemberIds: [],
    involvedMemberNames: []
};

const mapDirectoryMembersToSalesMembers = (rows: CustomerDirectoryMember[]): SalesMember[] =>
    (Array.isArray(rows) ? rows : []).map((member) => ({
        id: String(member.id),
        name: member.name || '-',
        email: '',
        role: LOGGED_IN_USER_ROLE_NAME,
        roles: [LOGGED_IN_USER_ROLE_NAME],
        activeClients: 0,
        totalRevenue: 0,
        avatarUrl: member.avatarUrl || undefined,
        roleTitle: member.title || undefined,
        teamName: member.teamName || undefined
    }));
const buildCaseScriptFileName = (title?: string) => {
    const normalized = String(title || '').normalize('NFC').replace(/^CASE\s*-\s*/i, '').trim();
    const fallback = 'qa-test-case';
    const safe = (normalized || fallback)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
    return `${safe || fallback}.spec.ts`;
};

const QAInventoryDetailPage: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = (searchParams.get('tab') as 'details' | 'environment' | 'testCases' | 'replayJobs') || 'details';

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
    const [isLinkTestCasesDrawerOpen, setIsLinkTestCasesDrawerOpen] = useState(false);
    const [form, setForm] = useState<Partial<QAInventory>>(defaultInventory);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [linkedTestCases, setLinkedTestCases] = useState<QATestCase[]>([]);
    const [environments, setEnvironments] = useState<QAEnvironment[]>([]);
    const [allInventories, setAllInventories] = useState<QAInventory[]>([]);
    const [projectIterations, setProjectIterations] = useState<ProductIteration[]>([]);
    const [involvedMemberIds, setInvolvedMemberIds] = useState<(string | number)[]>([]);
    const [initialStatus, setInitialStatus] = useState<string>('Draft');
    const [saveError, setSaveError] = useState<string>('');
    const [selectedTestCaseCount, setSelectedTestCaseCount] = useState(0);
    const [batchUpdateFromToolbar, setBatchUpdateFromToolbar] = useState<(() => void) | null>(null);
    const [batchReplayFromToolbar, setBatchReplayFromToolbar] = useState<(() => void) | null>(null);
    const [replayWorkflows, setReplayWorkflows] = useState<InventoryReplayWorkflow[]>([]);
    const [terminatingWorkflowId, setTerminatingWorkflowId] = useState<string | null>(null);
    const replayWorkflowsPersistKeyRef = useRef<string>('');
    const replayWorkflowsHydratedRef = useRef(false);
    const [replayStatusPopupWorkflowId, setReplayStatusPopupWorkflowId] = useState<string | null>(null);
    const [jobsLoading, setJobsLoading] = useState(false);
    const [inventoryJobs, setInventoryJobs] = useState<QATestRun[]>([]);
    const [creatingJobCaseId, setCreatingJobCaseId] = useState<string | null>(null);
    const [unlinkingCaseId, setUnlinkingCaseId] = useState<string | null>(null);
    const [isJobDetailDrawerOpen, setIsJobDetailDrawerOpen] = useState(false);
    const [jobDetailLoading, setJobDetailLoading] = useState(false);
    const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
    const [selectedJobDetail, setSelectedJobDetail] = useState<QATestRun | null>(null);
    const [jobActionLoadingId, setJobActionLoadingId] = useState<string | null>(null);
    const [deleteJobTargetId, setDeleteJobTargetId] = useState<string | null>(null);
    const [isDeleteVerificationOpen, setIsDeleteVerificationOpen] = useState(false);
    const [deletingInventory, setDeletingInventory] = useState(false);
    const [environmentDraftId, setEnvironmentDraftId] = useState<string>('');
    const [environmentSaving, setEnvironmentSaving] = useState(false);
    const [artifactPreview, setArtifactPreview] = useState<{
        isOpen: boolean;
        loading: boolean;
        title: string;
        type: 'text' | 'image' | 'video' | 'unknown';
        text: string;
        objectUrl: string;
        error: string;
    }>({
        isOpen: false,
        loading: false,
        title: '',
        type: 'unknown',
        text: '',
        objectUrl: '',
        error: ''
    });
    const renderPortal = (node: React.ReactNode) => (typeof document !== 'undefined' ? createPortal(node, document.body) : node);

    const inventoryStatusOptions = QA_INVENTORY_STATUS_OPTIONS;
    const selectedProductLineIds = form.productLineId ? [String(form.productLineId)] : [];

    const iterationOptions = useMemo(
        () => Array.from(new Set(
            [
                ...projectIterations.map((iteration) => (iteration.name || '').trim()),
                ...allInventories.map((inventory) => (inventory.iteration || '').trim()),
                (form.iteration || '').trim()
            ]
                .filter(Boolean)
        )).sort((a, b) => a.localeCompare(b)),
        [projectIterations, allInventories, form.iteration]
    );

    const setTab = (tab: 'details' | 'environment' | 'testCases' | 'replayJobs') => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', tab);
            return next;
        }, { replace: true });
    };
    const replayStatusPopupWorkflow = useMemo(
        () => replayWorkflows.find((workflow) => workflow.id === replayStatusPopupWorkflowId) || null,
        [replayWorkflows, replayStatusPopupWorkflowId]
    );

    const linkedTestCaseMap = useMemo(
        () => new Map(linkedTestCases.map((testCase) => [String(testCase.id), testCase])),
        [linkedTestCases]
    );

    const getDefaultResult = (status?: string | null): 'pass' | 'failed' | 'ignore' | 'block' => {
        return toInventoryCaseResult(status) as 'pass' | 'failed' | 'ignore' | 'block';
    };

    const loadInventoryJobs = async () => {
        if (!id) return;
        const linkedCaseIds = (form.linkedTestCaseIds || []).map((caseId) => String(caseId));
        if (linkedCaseIds.length <= 0) {
            setInventoryJobs([]);
            return;
        }
        try {
            setJobsLoading(true);
            const rowsByCase = await Promise.all(
                linkedCaseIds.map((caseId) => api.getQATestRunsByTestCaseId(caseId).catch(() => []))
            );
            const flattened = rowsByCase.flatMap((rows) => (Array.isArray(rows) ? rows : []));
            const deduped = Array.from(
                new Map(flattened.map((row) => [String(row.id), row])).values()
            );
            const filtered = deduped.filter((row) => String(row.inventoryId || '') === String(id));
            filtered.sort((a, b) => {
                const left = new Date(String(a.createdAt || a.updatedAt || 0)).getTime();
                const right = new Date(String(b.createdAt || b.updatedAt || 0)).getTime();
                return right - left;
            });
            setInventoryJobs(filtered);
        } catch (error) {
            console.error('Failed to load inventory jobs:', error);
        } finally {
            setJobsLoading(false);
        }
    };

    const handleCreateJobForCase = async (testCaseId: string) => {
        if (!id) return;
        try {
            setCreatingJobCaseId(testCaseId);
            await api.createQATestRun({
                testCaseId,
                inventoryId: id,
                source: 'case'
            });
            await loadInventoryJobs();
            showNotification(t('qa.inventory.jobQueued'), 'success');
        } catch (error) {
            console.error('Failed to create inventory QA run:', error);
            showNotification((error as Error)?.message || t('qa.inventory.createJobFailed'), 'error');
        } finally {
            setCreatingJobCaseId(null);
        }
    };

    const openJobDetailDrawer = async (jobId: string) => {
        setSelectedJobId(jobId);
        setSelectedJobDetail(null);
        setIsJobDetailDrawerOpen(true);
        setJobDetailLoading(true);
        try {
            const detail = await api.getQATestRunById(jobId);
            setSelectedJobDetail(detail);
        } catch (error) {
            console.error('Failed to load QA run detail:', error);
            showNotification((error as Error)?.message || t('qa.inventory.loadRunDetailFailed'), 'error');
        } finally {
            setJobDetailLoading(false);
        }
    };
    const handleDeleteJob = async (jobId: string) => {
        try {
            setJobActionLoadingId(jobId);
            await api.deleteQATestRun(jobId);
            if (selectedJobId === jobId) {
                setIsJobDetailDrawerOpen(false);
                setSelectedJobId(null);
                setSelectedJobDetail(null);
            }
            await loadInventoryJobs();
            showNotification(t('qa.inventory.jobDeleted'), 'success');
        } catch (error) {
            console.error('Failed to delete inventory QA run:', error);
            showNotification((error as Error)?.message || t('qa.inventory.deleteJobFailed'), 'error');
        } finally {
            setJobActionLoadingId(null);
        }
    };

    const getBadgeClass = (value?: string | null) => {
        const normalized = String(value || '').toLowerCase();
        if (normalized.includes('pass')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (normalized.includes('fail')) return 'bg-red-50 text-red-700 border-red-200';
        if (normalized.includes('block')) return 'bg-amber-50 text-amber-700 border-amber-200';
        if (normalized.includes('testing')) return 'bg-blue-50 text-blue-700 border-blue-200';
        if (normalized.includes('ready')) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
        if (normalized.includes('draft')) return 'bg-gray-100 text-gray-700 border-gray-200';
        if (normalized.includes('ignore')) return 'bg-slate-100 text-slate-700 border-slate-200';
        if (normalized.includes('archived')) return 'bg-slate-100 text-slate-700 border-slate-200';
        return 'bg-gray-100 text-gray-700 border-gray-200';
    };

    const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : '-');

    const renderResultSummary = (summary: unknown) => {
        if (summary == null) return '-';
        if (typeof summary === 'string') return summary;
        try {
            return JSON.stringify(summary, null, 2);
        } catch {
            return String(summary);
        }
    };
    const getArtifactOpenUrl = (artifact: { filePath?: string | null; fileUrl?: string | null }) => {
        const filePath = String(artifact.filePath || '').trim();
        if (filePath) return `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
        return String(artifact.fileUrl || '').trim();
    };
    const detectArtifactPreviewType = (artifact: { artifactType?: string | null; fileName?: string | null }) => {
        const type = String(artifact.artifactType || '').toLowerCase();
        const fileName = String(artifact.fileName || '').toLowerCase();
        if (type.includes('log') || fileName.endsWith('.log') || fileName.endsWith('.txt')) return 'text';
        if (type.includes('screenshot') || /\.(png|jpg|jpeg|gif|webp)$/i.test(fileName)) return 'image';
        if (type.includes('video') || /\.(webm|mp4)$/i.test(fileName)) return 'video';
        return 'unknown';
    };
    const closeArtifactPreview = () => {
        if (artifactPreview.objectUrl) {
            window.URL.revokeObjectURL(artifactPreview.objectUrl);
        }
        setArtifactPreview({
            isOpen: false,
            loading: false,
            title: '',
            type: 'unknown',
            text: '',
            objectUrl: '',
            error: ''
        });
    };
    const handlePreviewArtifact = async (artifact: { artifactType?: string | null; fileName?: string | null; filePath?: string | null; fileUrl?: string | null }) => {
        const previewType = detectArtifactPreviewType(artifact);
        const sourceUrl = getArtifactOpenUrl(artifact);
        if (!sourceUrl) {
            showNotification(t('qa.inventory.artifactSourceUnavailable'), 'error');
            return;
        }
        setArtifactPreview({
            isOpen: true,
            loading: true,
            title: String(artifact.fileName || t('qa.inventory.artifactDefaultTitle')),
            type: previewType,
            text: '',
            objectUrl: '',
            error: ''
        });
        try {
            const response = await fetch(sourceUrl);
            if (!response.ok) throw new Error(`Failed to load artifact: ${response.status}`);
            if (previewType === 'text') {
                const text = await response.text();
                setArtifactPreview((prev) => ({ ...prev, loading: false, text, error: '' }));
                return;
            }
            const blob = await response.blob();
            const objectUrl = window.URL.createObjectURL(blob);
            setArtifactPreview((prev) => ({ ...prev, loading: false, objectUrl, error: '' }));
        } catch (error) {
            setArtifactPreview((prev) => ({
                ...prev,
                loading: false,
                error: (error as Error)?.message || t('qa.inventory.previewArtifactFailed')
            }));
        }
    };
    const handleDownloadArtifact = async (artifact: { fileName?: string | null; filePath?: string | null; fileUrl?: string | null }) => {
        const sourceUrl = getArtifactOpenUrl(artifact);
        if (!sourceUrl) {
            showNotification(t('qa.inventory.artifactSourceUnavailable'), 'error');
            return;
        }
        const fileName = String(artifact.fileName || 'artifact');
        try {
            const response = await fetch(sourceUrl);
            if (!response.ok) throw new Error(`Failed to download artifact: ${response.status}`);
            const blob = await response.blob();
            const objectUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(objectUrl);
        } catch (error) {
            console.error('Failed to download artifact:', error);
            showNotification((error as Error)?.message || t('qa.inventory.downloadArtifactFailed'), 'error');
        }
    };

    const lifecycleMetrics = useMemo(() => {
        const ids = form.linkedTestCaseIds || [];
        const results = form.inventoryTestCaseResults || {};
        const resolved = ids.map((testCaseId) => getDefaultResult(results[String(testCaseId)]));
        const executedCount = countExecutedLinkedCases(ids, results);
        const passCount = resolved.filter((result) => result === 'pass').length;
        const failCount = resolved.filter((result) => result === 'failed').length;
        const blockedCount = resolved.filter((result) => result === 'block').length;
        const passRate = executedCount > 0 ? Math.round((passCount / executedCount) * 100) : 0;
        return {
            linkedCount: ids.length,
            executedCount,
            passCount,
            failCount,
            blockedCount,
            passRate
        };
    }, [form.linkedTestCaseIds, form.inventoryTestCaseResults]);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                setLoading(true);
                const [membersResult, linesResult, inventoriesResult] = await Promise.allSettled([
                    api.getCustomerDirectoryMembers(),
                    api.getProductLines(),
                    api.getQAInventories()
                ]);
                if (!mounted) return;
                const fetchedMembers = membersResult.status === 'fulfilled' ? membersResult.value : [];
                const fetchedLines = linesResult.status === 'fulfilled' ? linesResult.value : [];
                const fetchedInventories = inventoriesResult.status === 'fulfilled' ? inventoriesResult.value : [];
                const normalizedMembers = mapDirectoryMembersToSalesMembers(Array.isArray(fetchedMembers) ? fetchedMembers : []);
                setMembers(normalizedMembers);
                setProductLines(Array.isArray(fetchedLines) ? fetchedLines : []);
                setAllInventories(Array.isArray(fetchedInventories) ? fetchedInventories : []);
                try {
                    const fetchedEnvironments = await api.getQAEnvironments().catch(() => []);
                    const envRows = Array.isArray(fetchedEnvironments)
                        ? fetchedEnvironments
                        : (Array.isArray(fetchedEnvironments?.data) ? fetchedEnvironments.data : []);
                    if (mounted) setEnvironments(envRows);
                } catch (error) {
                    console.error('Failed to load QA environments for inventory detail:', error);
                }

                try {
                    const mergedIterations = await api.getAllIterations().catch(() => []);
                    if (mounted) {
                        setProjectIterations(Array.isArray(mergedIterations) ? mergedIterations : []);
                    }
                } catch (error) {
                    console.error('Failed to load project iterations for inventory detail:', error);
                }

                if (!id) {
                    setForm(defaultInventory);
                    return;
                }

                const fetched = await api.getQAInventoryById(id);
                if (!mounted) return;
                setForm(fetched);
                setEnvironmentDraftId(String(fetched.environmentId || ''));
                setInitialStatus(String(fetched.status || 'Draft'));
                const selectedIds = Array.isArray(fetched.involvedMemberIds) && fetched.involvedMemberIds.length > 0
                    ? fetched.involvedMemberIds
                    : normalizedMembers
                        .filter((member) => (fetched.involvedMemberNames || fetched.involvedMembers || []).includes(member.name))
                        .map((member) => member.id);
                setInvolvedMemberIds(selectedIds);
            } catch (error) {
                console.error('Failed to load inventory detail:', error);
            } finally {
                if (mounted) setLoading(false);
            }
        })();
        return () => { mounted = false; };
    }, [id]);

    useEffect(() => {
        setEnvironmentDraftId(String(form.environmentId || ''));
    }, [form.environmentId]);

    useEffect(() => {
        let cancelled = false;
        const linkedIds = (form.linkedTestCaseIds || []).map((caseId) => String(caseId)).filter(Boolean);
        if (linkedIds.length === 0) {
            setLinkedTestCases([]);
            return () => { cancelled = true; };
        }

        (async () => {
            const rows = await Promise.all(
                linkedIds.map((caseId) => api.getQATestCaseById(caseId).catch(() => null))
            );
            if (cancelled) return;
            const byId = new Map<string, QATestCase>();
            rows.forEach((row) => {
                if (row?.id) byId.set(String(row.id), row);
            });
            const ordered = linkedIds
                .map((caseId) => byId.get(String(caseId)))
                .filter(Boolean) as QATestCase[];
            setLinkedTestCases(ordered);
        })();

        return () => { cancelled = true; };
    }, [JSON.stringify(form.linkedTestCaseIds || [])]);
    useEffect(() => {
        const next = (Array.isArray(form.replayWorkflows) ? form.replayWorkflows : []) as InventoryReplayWorkflow[];
        setReplayWorkflows(next);
        replayWorkflowsPersistKeyRef.current = JSON.stringify(next);
        replayWorkflowsHydratedRef.current = true;
    }, [JSON.stringify(form.replayWorkflows || [])]);
    useEffect(() => {
        if (!id || !replayWorkflowsHydratedRef.current) return;
        const nextKey = JSON.stringify(replayWorkflows || []);
        if (nextKey === replayWorkflowsPersistKeyRef.current) return;
        replayWorkflowsPersistKeyRef.current = nextKey;
        let cancelled = false;
        (async () => {
            try {
                const updated = await api.updateQAInventory(id, { replayWorkflows: replayWorkflows as any });
                if (!cancelled) setForm(updated);
            } catch (error) {
                if (!cancelled) console.error('Failed to persist replay workflows:', error);
            }
        })();
        return () => { cancelled = true; };
    }, [id, replayWorkflows]);

    useEffect(() => () => {
        if (artifactPreview.objectUrl) {
            window.URL.revokeObjectURL(artifactPreview.objectUrl);
        }
    }, [artifactPreview.objectUrl]);

    const persistInventoryPayload = async (payload: Partial<QAInventory>) => {
        if (!id) return;
        return api.updateQAInventory(id, payload);
    };

    const handleSave = async () => {
        if (!id) return;
        if (!String(form.title || '').trim()) return;
        const nextStatus = String(form.status || 'Draft');
        if (!isInventoryTransitionAllowed(initialStatus, nextStatus)) {
            setSaveError(t('qa.inventory.validation.invalidTransition'));
            return;
        }
        if (form.startDate && form.endDate && String(form.endDate) < String(form.startDate)) {
            setSaveError(t('qa.inventory.validation.invalidDateRange'));
            return;
        }
        if (nextStatus !== 'Draft' && !form.assignedTo) {
            setSaveError(t('qa.inventory.validation.requireOwner'));
            return;
        }
        if (QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES.includes(nextStatus)
            && (!form.startDate || !form.endDate || !String(form.iteration || '').trim())) {
            setSaveError(t('qa.inventory.validation.requireSchedule'));
            return;
        }
        if (QA_INVENTORY_LINKED_CASE_REQUIRED_STATUSES.includes(nextStatus) && lifecycleMetrics.linkedCount <= 0) {
            setSaveError(t('qa.inventory.validation.requireLinkedCases'));
            return;
        }
        if (QA_INVENTORY_EXECUTED_CASE_REQUIRED_STATUSES.includes(nextStatus) && lifecycleMetrics.executedCount <= 0) {
            setSaveError(t('qa.inventory.validation.requireExecutedCases'));
            return;
        }
        try {
            setSaveError('');
            setSaving(true);
            const owner = members.find((member) => String(member.id) === String(form.assignedTo || ''));
            const involvedNames = members
                .filter((member) => involvedMemberIds.map(String).includes(String(member.id)))
                .map((member) => member.name);
            const payload: Partial<QAInventory> = {
                ...form,
                title: String(form.title || '').trim(),
                assignedToName: owner?.name || form.assignedToName || null,
                involvedMemberIds: involvedMemberIds.map((x) => String(x)),
                involvedMemberNames: involvedNames,
                involvedMembers: involvedNames,
                updatedAt: new Date().toISOString()
            };
            const updated = await persistInventoryPayload(payload);
            if (updated) {
                setForm(updated);
                setInitialStatus(String(updated.status || 'Draft'));
            }
            setIsDetailDrawerOpen(false);
        } catch (error) {
            console.error('Failed to save inventory detail:', error);
        } finally {
            setSaving(false);
        }
    };

    const handleLinkTestCases = (pendingTestCaseIds: string[]) => {
        const merged = Array.from(new Set([...(form.linkedTestCaseIds || []), ...pendingTestCaseIds]));
        const nextPayload: Partial<QAInventory> = {
            ...form,
            linkedTestCaseIds: merged,
            updatedAt: new Date().toISOString()
        };
        persistInventoryPayload(nextPayload).then((updated) => {
            if (updated) setForm(updated);
        });
        setIsLinkTestCasesDrawerOpen(false);
    };
    const handleUnlinkTestCase = async (testCaseId: string) => {
        if (!id) return;
        try {
            setUnlinkingCaseId(String(testCaseId));
            const nextLinkedIds = (form.linkedTestCaseIds || []).filter((linkedId) => String(linkedId) !== String(testCaseId));
            const nextPayload: Partial<QAInventory> = {
                ...form,
                linkedTestCaseIds: nextLinkedIds,
                updatedAt: new Date().toISOString()
            };
            const updated = await persistInventoryPayload(nextPayload);
            if (updated) setForm(updated);
            else setForm((prev) => ({ ...prev, linkedTestCaseIds: nextLinkedIds }));
        } catch (error) {
            console.error('Failed to unlink test case from inventory:', error);
            showNotification((error as Error)?.message || t('qa.linkCases.unlinkFailed') || 'Failed to unlink test case', 'error');
        } finally {
            setUnlinkingCaseId(null);
        }
    };
    const closeLinkTestCasesDrawer = () => {
        setIsLinkTestCasesDrawerOpen(false);
    };
    const openLinkTestCasesDrawer = () => {
        setIsLinkTestCasesDrawerOpen(true);
    };

    const handleBindBatchUpdate = useCallback((handler: (() => void) | null) => {
        setBatchUpdateFromToolbar(() => handler);
    }, []);
    const handleBindBatchReplay = useCallback((handler: (() => void) | null) => {
        setBatchReplayFromToolbar(() => handler);
    }, []);
    const handleReplayWorkflowUpdate = useCallback((workflow: InventoryReplayWorkflow) => {
        setReplayWorkflows((prev) => {
            const existing = prev.find((item) => item.id === workflow.id);
            const nextStatus = existing?.status === 'canceled' && workflow.status === 'running'
                ? 'canceled'
                : workflow.status;
            const nextWorkflow: InventoryReplayWorkflow = {
                ...workflow,
                status: nextStatus,
                endedAt: nextStatus === 'canceled'
                    ? (existing?.endedAt || workflow.endedAt || new Date().toISOString())
                    : workflow.endedAt
            };
            const next = existing
                ? prev.map((item) => (item.id === workflow.id ? nextWorkflow : item))
                : [nextWorkflow, ...prev];
            return [...next].sort((a, b) => (
                new Date(String(b.startedAt || 0)).getTime() - new Date(String(a.startedAt || 0)).getTime()
            ));
        });
    }, []);
    const handleTerminateReplayWorkflow = useCallback(async (workflowId: string) => {
        const workflow = replayWorkflows.find((item) => item.id === workflowId);
        if (!workflow) return;
        const clientRequestIds = Array.from(new Set(
            (workflow.relayClientRequestIds || []).map((value) => String(value || '').trim()).filter(Boolean)
        ));
        if (clientRequestIds.length <= 0) {
            showNotification(t('qa.replay.cancelFailed') || 'No replay task can be cancelled.', 'error');
            return;
        }
        try {
            setTerminatingWorkflowId(workflowId);
            await Promise.all(clientRequestIds.map(async (clientRequestId) => {
                try {
                    await api.cancelQATestStepWorkflowRelay(clientRequestId, 'Cancelled from Inventory Replay Jobs tab');
                } catch (error) {
                    console.error(`Failed to cancel relay job ${clientRequestId}:`, error);
                }
            }));
            setReplayWorkflows((prev) => prev.map((item) => {
                if (item.id !== workflowId) return item;
                const nextEntries = (item.entries || []).map((entry) => (
                    entry.status === 'running'
                        ? { ...entry, status: 'failed' as const, message: t('common.cancelled') || 'Cancelled' }
                        : entry
                ));
                return {
                    ...item,
                    status: 'canceled',
                    endedAt: item.endedAt || new Date().toISOString(),
                    entries: nextEntries,
                    failedCount: nextEntries.filter((entry) => entry.status === 'failed').length
                };
            }));
            showNotification(t('common.cancelSuccess') || 'Replay workflow cancelled.', 'success');
        } finally {
            setTerminatingWorkflowId(null);
        }
    }, [replayWorkflows, showNotification, t]);
    const handleSaveEnvironment = async () => {
        if (!id) return;
        try {
            setEnvironmentSaving(true);
            const nextEnvironmentId = String(environmentDraftId || '').trim() || null;
            const updated = await api.updateQAInventory(id, {
                ...form,
                environmentId: nextEnvironmentId
            });
            setForm(updated);
            showNotification(t('qa.inventory.environment.saved') || 'Environment updated', 'success');
        } catch (error) {
            console.error('Failed to save inventory environment:', error);
            showNotification((error as Error)?.message || (t('qa.inventory.environment.saveFailed') || 'Failed to update environment'), 'error');
        } finally {
            setEnvironmentSaving(false);
        }
    };

    const handleDownloadActionScript = async (testCase: QATestCase, event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        const scriptContent = String(testCase.automationScript?.script || '').trim();
        const fileName = String(testCase.automationScript?.fileName || buildCaseScriptFileName(testCase.title));
        if (scriptContent) {
            const blob = new Blob([scriptContent], { type: 'text/typescript;charset=utf-8' });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            return;
        }
        const filePath = String(testCase.automationScript?.filePath || '').trim();
        const fileUrl = String(testCase.automationScript?.fileUrl || '');
        const sourceUrl = filePath
            ? `/api/oss/proxy?key=${encodeURIComponent(filePath)}`
            : fileUrl;
        if (!sourceUrl) return;
        try {
            const response = await fetch(sourceUrl);
            if (!response.ok) throw new Error(`Failed to fetch script: ${response.status}`);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch {
            const link = document.createElement('a');
            link.href = sourceUrl;
            link.download = fileName;
            link.rel = 'noreferrer';
            document.body.appendChild(link);
            link.click();
            link.remove();
        }
    };

    const handleOpenDeleteVerification = () => {
        setIsDeleteVerificationOpen(true);
    };

    const handleSendDeleteVerificationCode = async () => {
        if (!user?.email) {
            const message = t('qa.inventory.userEmailNotFound');
            showNotification(message, 'error');
            throw new Error(message);
        }
        try {
            await api.sendLoginCode(user.email, 'ACTION_VERIFICATION', t('qa.inventory.deleteTitle'));
            showNotification(t('common.verification.codeSentToEmail'), 'success');
        } catch (error) {
            console.error('Failed to send verification code for inventory deletion:', error);
            showNotification(t('common.verification.sendCodeFailed'), 'error');
            throw error;
        }
    };

    const handleConfirmDeleteInventory = async (code: string) => {
        if (!id || !user?.email) return;
        try {
            setDeletingInventory(true);
            await api.verifyActionCode(user.email, code);
            await api.deleteQAInventory(id);
            showNotification(t('qa.inventory.deleteSuccess'), 'success');
            setIsDeleteVerificationOpen(false);
            setIsDetailDrawerOpen(false);
            navigate('/qa?tab=inventory');
        } catch (error: any) {
            console.error('Failed to delete inventory:', error);
            const message = error?.response?.data?.error || t('qa.inventory.deleteOrVerifyFailed');
            showNotification(message, 'error');
            throw error;
        } finally {
            setDeletingInventory(false);
        }
    };

    if (loading) {
        return <div className="flex items-center justify-center h-64"><Loader2 className="animate-spin text-blue-600" size={40} /></div>;
    }

    const formatDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString() : '-');
    const ownerMember = members.find((member) => String(member.id) === String(form.assignedTo || ''))
        || members.find((member) => member.name === form.assignedToName);
    const activeProductLine = productLines.find((line) => String(line.id || '') === String(form.productLineId || ''));
    const activeEnvironment = environments.find((environment) => String(environment.id || '') === String(form.environmentId || ''));
    const environmentDisplayName = String(form.environmentName || activeEnvironment?.name || '').trim() || '-';
    const productLineLogoUrl = String(activeProductLine?.logo_url || '').trim();
    const titleMetadata = (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium ${getBadgeClass(form.status)}`}>
                {form.status || '-'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-700">
                {productLineLogoUrl ? (
                    <img src={productLineLogoUrl} alt={form.productLineName || ''} className="h-3.5 w-3.5 object-contain" />
                ) : null}
                {form.productLineName || '-'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-gray-600">
                <Server size={12} />
                {environmentDisplayName}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-gray-600">
                <CalendarRange size={12} />
                {`${formatDate(form.startDate)} - ${formatDate(form.endDate)}`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-gray-600">
                <UserRound size={12} />
                {form.assignedToName || ownerMember?.name || '-'}
            </span>
        </div>
    );

    return (
        <StandardCardList
            title={(
                <div>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => navigate('/qa?tab=inventory')} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors text-gray-500">
                            <ArrowLeft size={18} />
                        </button>
                        <span>{form.title || t('qa.inventory.drawer.editTitle')}</span>
                    </div>
                    {titleMetadata}
                </div>
            )}
            hideTitleBlock={false}
            headerActions={(
                <div className="flex items-center gap-2">
                    {activeTab === 'details' ? (
                        <button
                            type="button"
                            onClick={() => setIsDetailDrawerOpen(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium text-sm"
                        >
                            <Edit3 size={16} />
                            {t('qa.inventory.editInfo') || 'Edit'}
                        </button>
                    ) : null}
                    {activeTab === 'environment' ? (
                        <button
                            type="button"
                            onClick={() => { void handleSaveEnvironment(); }}
                            disabled={environmentSaving}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium text-sm disabled:opacity-60"
                        >
                            {environmentSaving ? <Loader2 size={16} className="animate-spin" /> : null}
                            {t('common.save') || 'Save'}
                        </button>
                    ) : null}
                    {activeTab === 'testCases' && selectedTestCaseCount > 0 ? (
                        <button
                            type="button"
                            onClick={() => batchReplayFromToolbar?.()}
                            className="flex items-center gap-2 px-4 py-2 bg-white text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors shadow-sm font-medium text-sm"
                        >
                            <RotateCcw size={16} />
                            {t('qa.action.replay') || 'Replay'}
                        </button>
                    ) : null}
                    {activeTab === 'testCases' && selectedTestCaseCount > 0 ? (
                        <button
                            type="button"
                            onClick={() => batchUpdateFromToolbar?.()}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium text-sm"
                        >
                            <Play size={16} />
                            {t('qa.action.batchUpdate') || 'Batch Update'}
                        </button>
                    ) : null}
                    {activeTab === 'testCases' ? (
                        <button
                            type="button"
                            onClick={openLinkTestCasesDrawer}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium text-sm"
                        >
                            <Plus size={16} />
                            {t('qa.inventory.linkTestCases')}
                        </button>
                    ) : null}
                </div>
            )}
            tabs={[
                { id: 'details', label: t('qa.tab.details') || 'Details' },
                { id: 'environment', label: t('qa.tab.environment') || 'Environment' },
                { id: 'testCases', label: t('qa.inventory.tab.testCases') || 'Test Cases', count: (form.linkedTestCaseIds || []).length },
                { id: 'replayJobs', label: t('qa.inventory.tab.replayJobs') || 'Replay Jobs', count: replayWorkflows.length }
            ]}
            activeTab={activeTab}
            onTabChange={(tabId) => setTab(tabId as 'details' | 'environment' | 'testCases' | 'replayJobs')}
        >
            {activeTab === 'details' ? (
                <div className="p-4">
                    <InventoryOverviewTab
                        t={t}
                        form={form}
                        lifecycleMetrics={lifecycleMetrics}
                        getBadgeClass={getBadgeClass}
                        ownerAvatarUrl={ownerMember?.avatarUrl}
                    />
                </div>
            ) : activeTab === 'environment' ? (
                <InventoryEnvironmentTab
                    t={t}
                    environments={environments}
                    selectedEnvironmentId={environmentDraftId}
                    saving={environmentSaving}
                    onSelectEnvironment={setEnvironmentDraftId}
                />
            ) : (
                <div className="flex-1 min-h-0 flex">
                    <div className={`flex-1 min-w-0 min-h-0 ${activeTab === 'testCases' ? '' : 'hidden'}`}>
                        <InventoryTestCasesTab
                            t={t}
                            linkedTestCases={linkedTestCases}
                            productLines={productLines}
                            form={form}
                            members={members}
                            unlinkingCaseId={unlinkingCaseId}
                            getDefaultResult={getDefaultResult}
                            getBadgeClass={getBadgeClass}
                            onUnlinkTestCase={(testCaseId) => { void handleUnlinkTestCase(testCaseId); }}
                            onSaveResults={async (results) => {
                                if (!id) return;
                                const updated = await api.updateQAInventory(id, {
                                    ...form,
                                    inventoryTestCaseResults: results as any,
                                });
                                setForm(updated);
                                showNotification(t('qa.inventory.resultsSaved') || 'Results saved', 'success');
                            }}
                            onSelectedCountChange={setSelectedTestCaseCount}
                            onBindBatchUpdate={handleBindBatchUpdate}
                            onBindBatchReplay={handleBindBatchReplay}
                            currentUserId={user?.id != null ? String(user.id) : ''}
                            currentUserName={String(user?.name || '').trim()}
                            currentUserAvatarUrl={String((user as any)?.avatarUrl || '').trim()}
                            environmentAddress={String(activeEnvironment?.address || '').trim()}
                            onReplayWorkflowUpdate={handleReplayWorkflowUpdate}
                        />
                    </div>
                    {activeTab === 'replayJobs' ? (
                        <div className="flex-1 min-w-0 min-h-0">
                            <InventoryReplayJobsTab
                                t={t}
                                workflows={replayWorkflows}
                                terminatingWorkflowId={terminatingWorkflowId}
                                onOpenWorkflow={setReplayStatusPopupWorkflowId}
                                onTerminateWorkflow={(workflowId) => { void handleTerminateReplayWorkflow(workflowId); }}
                            />
                        </div>
                    ) : null}
                </div>
            )}

            {isDetailDrawerOpen && renderPortal(
                <InventoryDetailDrawer
                    isOpen={isDetailDrawerOpen}
                    t={t}
                    form={form}
                    setForm={setForm}
                    productLines={productLines}
                    selectedProductLineIds={selectedProductLineIds}
                    members={members}
                    iterationOptions={iterationOptions}
                    inventoryStatusOptions={inventoryStatusOptions}
                    involvedMemberIds={involvedMemberIds}
                    setInvolvedMemberIds={setInvolvedMemberIds}
                    saveError={saveError}
                    saving={saving}
                    deleting={deletingInventory}
                    onClose={() => setIsDetailDrawerOpen(false)}
                    onSave={handleSave}
                    onDelete={handleOpenDeleteVerification}
                />
            )}

            <LinkTestCasesModal
                isOpen={isLinkTestCasesDrawerOpen}
                t={t}
                productLines={productLines}
                linkedTestCaseIds={(form.linkedTestCaseIds || []).map((testCaseId) => String(testCaseId))}
                onClose={closeLinkTestCasesDrawer}
                onConfirm={handleLinkTestCases}
            />
            <EmailVerificationDialog
                isOpen={isDeleteVerificationOpen}
                title={t('qa.inventory.deleteTitle')}
                message={t('qa.inventory.deleteMessage').replace('{name}', String(form.title || ''))}
                userEmail={user?.email || ''}
                onSendCode={handleSendDeleteVerificationCode}
                onConfirm={handleConfirmDeleteInventory}
                onCancel={() => {
                    if (deletingInventory) return;
                    setIsDeleteVerificationOpen(false);
                }}
            />
            <ReplayStatusPopup
                isOpen={Boolean(replayStatusPopupWorkflow)}
                onClose={() => setReplayStatusPopupWorkflowId(null)}
                mode={replayStatusPopupWorkflow?.mode || 'single'}
                entries={replayStatusPopupWorkflow?.entries || []}
                t={t}
            />
        </StandardCardList>
    );
};

export default QAInventoryDetailPage;
