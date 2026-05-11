import { useState, useEffect, useRef, useMemo, useCallback, type MutableRefObject } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    RDProject,
    RDTask,
    SalesMember,
    Customer,
    AgenticWorkspace,
    RDTaskFollowUp,
    Ticket,
    ProductLine,
    ProductLineFeature,
    ProductIteration,
    QAModule,
    VibeCodeAgentConfig,
    isVisibleProject
} from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { format } from 'date-fns';
import { api } from '../../services/api';
import { API_BASE_URL } from '../../services/api/base.js';
import { getAuthHeaders } from '../../utils/auth.js';
import { reportUsage } from '../../utils/reportUsage';
import {
    ALL_TASK_STATUSES,
    QUICK_STATUS_OPTIONS,
    getTaskTitlePrefix,
    stripProductPageTitlePrefix,
    stripTaskTitlePrefix
} from './RDTaskDrawer.constants';
import type { ConvertTaskInput } from './RDTaskToCustomerqaModal';
import {
    buildDispatchRequirementText,
    dispatchProductLineCtxFromDrawer,
    resolveDispatchProductLine,
    resolveDispatchProductLineWithAi,
    stripRichTextToPlain
} from './RDTaskDrawerDispatch.helpers';
import type { DesignDocType, RDTaskDesignDoc } from './RDTaskDrawerDesignDocConstants';
import type { RDTaskDrawerProps, RDTaskDrawerTab } from './RDTaskDrawer.types';
import {
    filterIterationsForSingleCustomer,
    mergeIterationPickerList,
    pickLatestIteration
} from '../../utils/rdTaskIterationPicker';
import {
    applyRdtaskAgentAssignee,
    getRdtaskAgentAssigneeRecord,
    setRdtaskAgentAssigneeRecord
} from '../../utils/rdtaskAgentAssignee';

/** @deprecated VITE_AUTOMATION_API_SECRET should be configured via environment variable. Remove DEFAULT_AUTOMATION_API_SECRET in production. */
const DEFAULT_AUTOMATION_API_SECRET = '';

/** After last successful autosave, GET task once to trigger server buffer flush (align with RD_TASK_ACTIVITY_IDLE_MS). */
const RD_TASK_ACTIVITY_FLUSH_NUDGE_MS = 60000;

const ACTIVITY_FLUSH_DEDUP_MS = 800;

/**
 * Label for the Issue/Dev Task "产品需求" picker: lists 产研工作台中类型为「需求」的任务.
 * The saved field remains `productRequirementId` → DB `rd_tasks.product_requirement_id`
 * (UUID on `product_requirements`, same id that 需求类任务创建后自动关联).
 */
function formatRdDemandTaskPickerLabel(task: RDTask): string {
    const n = task.taskNo;
    const prefix = n != null && n !== undefined ? `[#${n}] ` : '';
    const title = String(task.title || '').trim();
    const body = title || String(task.id || '');
    return `${prefix}${body}`.trim();
}

/** Best-effort flush when tab closes/refreshes; skips if same task was just flushed (avoids double with handleAttemptClose). */
function flushRDTaskActivityBufferKeepAlive(taskId: string, lastFlushAtRef: MutableRefObject<number>) {
    const now = Date.now();
    if (now - lastFlushAtRef.current < ACTIVITY_FLUSH_DEDUP_MS) return;
    lastFlushAtRef.current = now;
    void fetch(`${API_BASE_URL}/rd-tasks/${taskId}/flush-activity-buffer`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: '{}'
    }).catch(() => {});
}

/**
 * Detect when `initialTask` from the parent is a richer payload (e.g. GET /rd-tasks/:id) vs a list row,
 * even if `updatedAt` is unchanged (same-second save). Skipping re-init only on task id caused empty
 * description/expectation after reopen when the list row was incomplete.
 */
function buildInitialTaskSnapshotKey(task: RDTask | null): string {
    if (!task?.id) return '';
    const d = String(task.description ?? '');
    const e = String(task.expectation ?? '');
    return `${task.id}|${String(task.updatedAt ?? '')}|${String(task.iterationId ?? '')}|${String(task.productLineId ?? '')}|${d.length}|${e.length}|${d.slice(0, 96)}|${e.slice(0, 96)}`;
}

/** Partial autosave only persists description/expectation; merge current form meta so parent `initialTask` does not revert iteration/product line etc. */
function mergeLocalFormMetaIntoTaskForParent(local: Partial<RDTask>, saved: RDTask): RDTask {
    return {
        ...saved,
        title: local.title ?? saved.title,
        iterationId: local.iterationId ?? saved.iterationId,
        productLineId: local.productLineId ?? saved.productLineId,
        productLineName: local.productLineName ?? saved.productLineName,
        productPage: local.productPage ?? saved.productPage,
        productRequirementId: local.productRequirementId ?? saved.productRequirementId,
        category: local.category ?? saved.category,
        priority: local.priority ?? saved.priority,
        status: local.status ?? saved.status,
        assignedTo: local.assignedTo ?? saved.assignedTo,
        assigneeType: local.assigneeType ?? saved.assigneeType,
        assigneeAgentType: local.assigneeAgentType ?? saved.assigneeAgentType,
        assigneeAgentName: local.assigneeAgentName ?? saved.assigneeAgentName,
        followerIds: local.followerIds ?? saved.followerIds,
        customerIds: local.customerIds ?? saved.customerIds,
        customerNames: local.customerNames ?? saved.customerNames,
        ticketIds: local.ticketIds ?? saved.ticketIds,
        ticketTitles: local.ticketTitles ?? saved.ticketTitles,
        prdLink: local.prdLink ?? saved.prdLink,
        dueDate: local.dueDate ?? saved.dueDate,
        productModule: local.productModule ?? saved.productModule,
        qaModuleId: local.qaModuleId ?? saved.qaModuleId,
        qaResourceMenuRef: local.qaResourceMenuRef ?? saved.qaResourceMenuRef,
        blockedByTaskId: local.blockedByTaskId ?? saved.blockedByTaskId,
        blockerReason: local.blockerReason ?? saved.blockerReason,
        parentId: local.parentId ?? saved.parentId,
        cursorBranch: local.cursorBranch ?? saved.cursorBranch,
        attachments: local.attachments ?? saved.attachments
    };
}

/**
 * Optional override via `client/.env.local`: `VITE_AUTOMATION_API_SECRET=<value>`.
 */
function getClientAutomationSecretForPrompt(): string {
    try {
        return String(import.meta.env?.VITE_AUTOMATION_API_SECRET ?? '').trim();
    } catch {
        return '';
    }
}

/** Value embedded in Params.md / dispatch / Open Cursor (VITE_AUTOMATION_API_SECRET from environment). */
function resolveAutomationSecretForDispatch(): string {
    return getClientAutomationSecretForPrompt();
}

/** On dispatch: replace placeholders so CLI/agents receive a concrete secret. */
function injectAutomationSecretIntoParamsMd(text: string): string {
    const secret = resolveAutomationSecretForDispatch();
    let out = String(text || '');
    const pairs: Array<[string, string]> = [
        ['<密钥>', secret],
        ['<与内置 Automation secret 一致>', secret],
        [
            '<与内置 Automation secret 一致，或配置 client/.env.local 的 VITE_AUTOMATION_API_SECRET>',
            secret,
        ],
    ];
    for (const [from, to] of pairs) {
        if (from && out.includes(from)) {
            out = out.split(from).join(to);
        }
    }
    return out;
}

export function useRDTaskDrawer(props: RDTaskDrawerProps) {
    const {
        isOpen,
        onClose,
        project: projectProp,
        projects = [],
        initialTask,
        members,
        customers,
        tickets,
        onSave,
        onDelete,
        initialTab = 'details',
        prefilledCustomerIds = [],
        prefilledProductLineId,
        prefillFromSalesProject = false,
        defaultIterationId,
        workbenchNewTaskPrefill,
        defaultParentId,
        tabParamName = 'taskTab',
        allTasks = [],
        onCreateSubtask,
        loadTicketsForTaskPicker
    } = props;

    const resolvedProject = projectProp || (initialTask?.projectId ? projects.find(p => p.id === initialTask.projectId) : undefined);
    const project = resolvedProject || { id: '', name: '', members: [], teamLeadId: '', productLineId: '', productLineName: '', status: 'Planning', priority: 'Medium' } as RDProject;
    const { t } = useLanguage();
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [isSaving, setIsSaving] = useState(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
        try {
            return localStorage.getItem('dsphere_sidebar_collapsed') === 'true';
        } catch {
            return false;
        }
    });
    const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);
    const [isConvertToCustomerqaOpen, setIsConvertToCustomerqaOpen] = useState(false);
    const [isHeaderTitleEditing, setIsHeaderTitleEditing] = useState(false);
    const [isAutoSaving, setIsAutoSaving] = useState(false);
    const [quickStatusSaving, setQuickStatusSaving] = useState<RDTask['status'] | null>(null);
    const headerTitleInputRef = useRef<HTMLInputElement>(null);
    const moreActionsRef = useRef<HTMLDivElement>(null);
    const autoSaveTimerRef = useRef<number | null>(null);
    const activityFlushNudgeTimerRef = useRef<number | null>(null);
    const autosaveTaskIdRef = useRef<string | null>(null);
    const lastInitializedTaskIdRef = useRef<string | null>(null);
    const lastAppliedInitialSnapshotKeyRef = useRef<string>('');
    const hasUserInitiatedChangeRef = useRef(false);
    const hasUnsavedChangesRef = useRef(false);
    const lastMergedServerUpdatedAtRef = useRef<string | null>(null);
    const activeFollowUpTaskIdRef = useRef<string | null>(null);
    /** Last time we called POST flush-activity-buffer (dedupe vs pagehide after close). */
    const lastActivityFlushApiAtRef = useRef(0);

    // activeTab derived from URL or initialTab
    const tabParam = searchParams.get(tabParamName) as RDTaskDrawerTab | null;
    const activeTab = tabParam || initialTab || 'details';

    const setActiveTab = (tab: RDTaskDrawerTab) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set(tabParamName, tab);
            return newParams;
        }, { replace: true });
    };

    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [isDispatchingRdtask, setIsDispatchingRdtask] = useState(false);
    const [isOpeningCursor, setIsOpeningCursor] = useState(false);
    const [isConvertingIssueToProductDemand, setIsConvertingIssueToProductDemand] = useState(false);
    const [showEnvUserPassword, setShowEnvUserPassword] = useState(false);

    // Design docs state
    const [designDocs, setDesignDocs] = useState<RDTaskDesignDoc[]>([]);
    const [activeDetailSubTab, setActiveDetailSubTab] = useState<'OVERVIEW' | DesignDocType>('OVERVIEW');

    // Follow up state
    const [followUps, setFollowUps] = useState<RDTaskFollowUp[]>([]);
    const [loadingFollowUps, setLoadingFollowUps] = useState(false);
    const [isFollowUpDrawerOpen, setIsFollowUpDrawerOpen] = useState(false);
    const [editingFollowUp, setEditingFollowUp] = useState<RDTaskFollowUp | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmMessage, setConfirmMessage] = useState('');
    const [confirmAction, setConfirmAction] = useState<() => void>(() => { });
    const [errorConfirmOpen, setErrorConfirmOpen] = useState(false);
    const [errorConfirmMessage, setErrorConfirmMessage] = useState('');

    // Multi-select dropdown state
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
    const [isTicketDropdownOpen, setIsTicketDropdownOpen] = useState(false);
    const ticketDropdownRef = useRef<HTMLDivElement>(null);

    // Product Line state
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [productFeatures, setProductFeatures] = useState<ProductLineFeature[]>([]);
    const [loadingProductLines, setLoadingProductLines] = useState(false);
    const [isProductLineDropdownOpen, setIsProductLineDropdownOpen] = useState(false);
    const productLineDropdownRef = useRef<HTMLDivElement>(null);
    const [isProductFeatureDropdownOpen, setIsProductFeatureDropdownOpen] = useState(false);
    const productFeatureDropdownRef = useRef<HTMLDivElement>(null);
    const [activeProductFeaturePage, setActiveProductFeaturePage] = useState('');
    const [activeProductFeatureSubPage, setActiveProductFeatureSubPage] = useState('');
    /** User picked 所属产品 from dropdown; skip auto-fill from sales project. */
    const userOverrodeProductLineRef = useRef(false);
    const lastSingleCustomerIdForProductRef = useRef<string | null>(null);
    /** Stable snapshot of customerIds for detecting any selection change (incl. multi → single). */
    const lastCustomerIdsKeyForProductRef = useRef<string | null>(null);
    const lastCustomerCountForProductRef = useRef(0);
    /** User chose iteration in dropdown; skip auto default to latest (new task + single customer). */
    const userOverrodeIterationRef = useRef(false);
    const lastIterationAutoScopeKeyRef = useRef<string | null>(null);

    // QA Module state
    const [qaModules, setQaModules] = useState<QAModule[]>([]);
    const [loadingQaModules, setLoadingQaModules] = useState(false);
    const [assigneeAgents, setAssigneeAgents] = useState<VibeCodeAgentConfig[]>([]);
    const [assigneeSource, setAssigneeSource] = useState<'member' | 'agent'>('member');

    // Product Iteration state
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [loadingIterations, setLoadingIterations] = useState(false);
    const [prdDocuments, setPrdDocuments] = useState<Array<{ id: string; name: string; file_path?: string }>>([]);
    /** Picker rows: `id` = product_requirement_id UUID from 需求类产研任务; `title` = that task's display label. */
    const [productRequirementsForPicker, setProductRequirementsForPicker] = useState<Array<{ id: string; title: string }>>([]);
    const [loadingProductRequirementsForPicker, setLoadingProductRequirementsForPicker] = useState(false);
    const [isUnsavedConfirmOpen, setIsUnsavedConfirmOpen] = useState(false);
    const [isRestoreDraftConfirmOpen, setIsRestoreDraftConfirmOpen] = useState(false);
    const [remoteStaleBanner, setRemoteStaleBanner] = useState(false);
    const [isProductDemandCreateConfirmOpen, setIsProductDemandCreateConfirmOpen] = useState(false);
    const [draftToRestore, setDraftToRestore] = useState<Partial<RDTask> | null>(null);
    const [childTasks, setChildTasks] = useState<RDTask[]>([]);
    const [loadingChildTasks, setLoadingChildTasks] = useState(false);
    const [isDispatchPromptModalOpen, setIsDispatchPromptModalOpen] = useState(false);
    const [isDispatchPromptLoading, setIsDispatchPromptLoading] = useState(false);
    const [dispatchPromptError, setDispatchPromptError] = useState('');
    const [dispatchPromptText, setDispatchPromptText] = useState('');
    const [dispatchPromptChineseText, setDispatchPromptChineseText] = useState('');
    const [dispatchPromptChineseError, setDispatchPromptChineseError] = useState('');
    const [dispatchPromptActiveModel, setDispatchPromptActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
    const [dispatchPromptAvailableModels, setDispatchPromptAvailableModels] = useState<Array<{ provider: string; modelName: string; hasKey?: boolean }>>([]);
    const [showDispatchPromptModelSelector, setShowDispatchPromptModelSelector] = useState(false);
    const [dispatchPromptUsedProvider, setDispatchPromptUsedProvider] = useState('');
    const [dispatchPromptUsedModelName, setDispatchPromptUsedModelName] = useState('');
    const [dispatchPromptProductLineName, setDispatchPromptProductLineName] = useState('');
    const [dispatchPromptHasAiProperty, setDispatchPromptHasAiProperty] = useState(false);
    const [dispatchPromptResolvedProductLine, setDispatchPromptResolvedProductLine] = useState<{
        id: string;
        name: string;
        hasAiCodingProperty: boolean;
        logoUrl: string;
    } | null>(null);
    const dispatchPromptModelSelectorRef = useRef<HTMLDivElement>(null);

    // ─── Workflow Dispatch State ──────────────────────────────────
    type DispatchFlowTemplate = 'full' | 'custom';
    const DEFAULT_SKIP_STEPS = new Set(['S03', 'S08', 'S13']);
    const FLOW_TEMPLATES: Record<DispatchFlowTemplate, { labelKey: string; steps?: string; skipSteps?: string; stopAfter?: string; descKey: string }> = {
        full:   { labelKey: 'rdtask.drawer.dispatch.tpl.full',   skipSteps: 'S03,S08,S13', descKey: 'rdtask.drawer.dispatch.tpl.fullDesc' },
        custom: { labelKey: 'rdtask.drawer.dispatch.tpl.custom', descKey: 'rdtask.drawer.dispatch.tpl.customDesc' },
    };
    const ALL_STEPS = [
        { id: 'S01', nameKey: 'rdtask.drawer.dispatch.step.S01', groupKey: 'rdtask.drawer.dispatch.group.infra',    required: true },
        { id: 'S02', nameKey: 'rdtask.drawer.dispatch.step.S02', groupKey: 'rdtask.drawer.dispatch.group.infra',    required: true },
        { id: 'S03', nameKey: 'rdtask.drawer.dispatch.step.S03', groupKey: 'rdtask.drawer.dispatch.group.infra',    defaultSkip: true },
        { id: 'S04', nameKey: 'rdtask.drawer.dispatch.step.S04', groupKey: 'rdtask.drawer.dispatch.group.prd' },
        { id: 'S05', nameKey: 'rdtask.drawer.dispatch.step.S05', groupKey: 'rdtask.drawer.dispatch.group.prd' },
        { id: 'S06', nameKey: 'rdtask.drawer.dispatch.step.S06', groupKey: 'rdtask.drawer.dispatch.group.prd' },
        { id: 'S07', nameKey: 'rdtask.drawer.dispatch.step.S07', groupKey: 'rdtask.drawer.dispatch.group.prd' },
        { id: 'S08', nameKey: 'rdtask.drawer.dispatch.step.S08', groupKey: 'rdtask.drawer.dispatch.group.prd',      defaultSkip: true },
        { id: 'S09', nameKey: 'rdtask.drawer.dispatch.step.S09', groupKey: 'rdtask.drawer.dispatch.group.code' },
        { id: 'S10', nameKey: 'rdtask.drawer.dispatch.step.S10', groupKey: 'rdtask.drawer.dispatch.group.code' },
        { id: 'S11', nameKey: 'rdtask.drawer.dispatch.step.S11', groupKey: 'rdtask.drawer.dispatch.group.code' },
        { id: 'S12', nameKey: 'rdtask.drawer.dispatch.step.S12', groupKey: 'rdtask.drawer.dispatch.group.code' },
        { id: 'S13', nameKey: 'rdtask.drawer.dispatch.step.S13', groupKey: 'rdtask.drawer.dispatch.group.deliver', defaultSkip: true },
        { id: 'S14', nameKey: 'rdtask.drawer.dispatch.step.S14', groupKey: 'rdtask.drawer.dispatch.group.deliver' },
    ];
    const STEP_GROUP_KEYS = [
        'rdtask.drawer.dispatch.group.infra',
        'rdtask.drawer.dispatch.group.prd',
        'rdtask.drawer.dispatch.group.code',
        'rdtask.drawer.dispatch.group.deliver',
    ];
    const buildDefaultCustomSteps = () => {
        const s = new Set<string>();
        ALL_STEPS.forEach(st => { if (!DEFAULT_SKIP_STEPS.has(st.id)) s.add(st.id); });
        return s;
    };

    const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
    const [workflowPromptText, setWorkflowPromptText] = useState('');
    const [workflowPromptError, setWorkflowPromptError] = useState('');
    const [workflowProductLineName, setWorkflowProductLineName] = useState('');
    const [workflowResolvedProductLine, setWorkflowResolvedProductLine] = useState<{
        id: string; name: string; hasAiCodingProperty: boolean; logoUrl: string;
    } | null>(null);
    const [workflowFlowTemplate, setWorkflowFlowTemplate] = useState<DispatchFlowTemplate>('full');
    const [workflowCustomSteps, setWorkflowCustomSteps] = useState<Set<string>>(buildDefaultCustomSteps);
    const [workflowCommand, setWorkflowCommand] = useState<'#prd' | '#gen' | '#edit'>('#prd');
    /** When set, workflow modal builds Params.md / dispatch payload from this task instead of `initialTask` (drawer may stay closed). */
    const [workflowExternalTask, setWorkflowExternalTask] = useState<RDTask | null>(null);
    const [isCreatingAgenticWorkspaceFromWorkflow, setIsCreatingAgenticWorkspaceFromWorkflow] = useState(false);
    const [workflowAgenticWorkspaceMode, setWorkflowAgenticWorkspaceMode] = useState<'new' | 'existing'>('new');
    const [workflowExistingAgenticWorkspaces, setWorkflowExistingAgenticWorkspaces] = useState<AgenticWorkspace[]>([]);
    const [workflowSelectedAgenticWorkspaceId, setWorkflowSelectedAgenticWorkspaceId] = useState('');
    const [workflowAgenticWorkspaceLoadError, setWorkflowAgenticWorkspaceLoadError] = useState('');
    const [workflowAgenticWorkspaceSelectionError, setWorkflowAgenticWorkspaceSelectionError] = useState('');
    const [workflowAgenticWorkspaceLoading, setWorkflowAgenticWorkspaceLoading] = useState(false);

    // Form State
    const [formData, setFormData] = useState<Partial<RDTask>>({
        title: '',
        description: '',
        expectation: '',
        status: 'New',
        priority: 'Medium',
        assignedTo: '',
        assigneeType: 'member',
        assigneeAgentType: undefined,
        assigneeAgentName: '',
        followerIds: [],
        dueDate: '',
        attachments: [],
        category: 'Issue',
        prdLink: '',
        customerIds: [],
        customerNames: [],
        ticketIds: [],
        ticketTitles: [],
        productLineId: '',
        productRequirementId: '',
        productPage: '',
        iterationId: '',
        envServerAddress: '',
        envBackendBranch: '',
        envFrontendBranch: '',
        envExtensionBaseBranch: '',
        envExtensionBizBranch: '',
        envBrowserVersionMac: '',
        envBrowserVersionWindows: '',
        envExtensionBaseVersion: '',
        envExtensionBizVersion: '',
        envUserAccount: '',
        envUserPassword: '',
        blockedByTaskId: '',
        blockerReason: '',
        parentId: ''
    });
    const [initialSnapshot, setInitialSnapshot] = useState('');
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
    const formDataRef = useRef(formData);
    useEffect(() => {
        formDataRef.current = formData;
    }, [formData]);

    useEffect(() => {
        hasUnsavedChangesRef.current = hasUnsavedChanges;
    }, [hasUnsavedChanges]);

    useEffect(() => {
        if (!isOpen || !initialTask?.id) {
            lastMergedServerUpdatedAtRef.current = null;
            return;
        }
        if (initialTask.updatedAt) {
            lastMergedServerUpdatedAtRef.current = initialTask.updatedAt;
        }
    }, [isOpen, initialTask?.id, initialTask?.updatedAt]);

    useEffect(() => {
        if (!isOpen) setRemoteStaleBanner(false);
    }, [isOpen, initialTask?.id]);

    useEffect(() => {
        autosaveTaskIdRef.current = initialTask?.id ?? null;
    }, [initialTask?.id]);

    useEffect(() => {
        if (!isOpen && activityFlushNudgeTimerRef.current) {
            window.clearTimeout(activityFlushNudgeTimerRef.current);
            activityFlushNudgeTimerRef.current = null;
        }
    }, [isOpen]);

    const draftStorageKey = useMemo(
        () => `rdtask:draft:${project.id}:${initialTask?.id || 'new'}`,
        [project.id, initialTask?.id]
    );

    const serializeForm = (data: Partial<RDTask>) => JSON.stringify({
        ...data,
        updatedAt: undefined,
        createdAt: undefined
    });

    const applyRemoteTaskToForm = useCallback((remote: RDTask): Partial<RDTask> => {
        const decoratedRemote = applyRdtaskAgentAssignee(remote);
        const agentType = String(decoratedRemote.assigneeAgentType || '').trim();
        let dueDateStr = '';
        try {
            if (decoratedRemote.dueDate) dueDateStr = new Date(decoratedRemote.dueDate).toISOString().split('T')[0];
        } catch {
            /* ignore */
        }
        return {
            ...decoratedRemote,
            description: decoratedRemote.description || '',
            expectation: decoratedRemote.expectation || '',
            assignedTo: decoratedRemote.assignedTo || '',
            assigneeType: agentType ? 'agent' : (decoratedRemote.assigneeType || 'member'),
            assigneeAgentType: (agentType || undefined) as RDTask['assigneeAgentType'],
            assigneeAgentName: decoratedRemote.assigneeAgentName || '',
            followerIds: decoratedRemote.followerIds || [],
            dueDate: dueDateStr,
            customerIds: decoratedRemote.customerIds || [],
            customerNames: decoratedRemote.customerNames || [],
            ticketIds: decoratedRemote.ticketIds || [],
            ticketTitles: decoratedRemote.ticketTitles || [],
            iterationId: decoratedRemote.iterationId || '',
            category: decoratedRemote.category || 'Issue',
            prdLink: decoratedRemote.prdLink || '',
            attachments: decoratedRemote.attachments || [],
            productLineId: decoratedRemote.productLineId || '',
            productRequirementId: decoratedRemote.productRequirementId || '',
            productLineName: decoratedRemote.productLineName || '',
            productPage: decoratedRemote.productPage || '',
            envServerAddress: decoratedRemote.envServerAddress || '',
            envBackendBranch: decoratedRemote.envBackendBranch || '',
            envFrontendBranch: decoratedRemote.envFrontendBranch || '',
            envExtensionBaseBranch: decoratedRemote.envExtensionBaseBranch || '',
            envExtensionBizBranch: decoratedRemote.envExtensionBizBranch || '',
            envBrowserVersionMac: decoratedRemote.envBrowserVersionMac || '',
            envBrowserVersionWindows: decoratedRemote.envBrowserVersionWindows || '',
            envExtensionBaseVersion: decoratedRemote.envExtensionBaseVersion || '',
            envExtensionBizVersion: decoratedRemote.envExtensionBizVersion || '',
            envUserAccount: decoratedRemote.envUserAccount || '',
            envUserPassword: decoratedRemote.envUserPassword || '',
            blockedByTaskId: decoratedRemote.blockedByTaskId || '',
            blockerReason: decoratedRemote.blockerReason || '',
            parentId: decoratedRemote.parentId || '',
            cursorBranch: decoratedRemote.cursorBranch || '',
            aiWorkflowProgress: decoratedRemote.aiWorkflowProgress || ''
        };
    }, []);

    const setFormDataByUser = (updater: React.SetStateAction<Partial<RDTask>>) => {
        hasUserInitiatedChangeRef.current = true;
        setFormData(updater);
    };

    const clearLocalDraft = () => {
        try {
            localStorage.removeItem(draftStorageKey);
        } catch (e) {
            console.error('Failed to clear local task draft', e);
        }
    };

    useEffect(() => {
        const onClickOutside = (event: MouseEvent) => {
            if (
                dispatchPromptModelSelectorRef.current
                && !dispatchPromptModelSelectorRef.current.contains(event.target as Node)
            ) {
                setShowDispatchPromptModelSelector(false);
            }
        };
        if (showDispatchPromptModelSelector) {
            document.addEventListener('mousedown', onClickOutside);
        }
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [showDispatchPromptModelSelector]);

    useEffect(() => {
        if (!isWorkflowModalOpen) {
            setWorkflowExternalTask(null);
        }
    }, [isWorkflowModalOpen]);

    useEffect(() => {
        if (!isOpen || !user?.id) {
            setAssigneeAgents([]);
            return;
        }
        let cancelled = false;
        void (async () => {
            try {
                const rows = await api.listVibeCodeAgents();
                if (cancelled) return;
                const mine = (Array.isArray(rows) ? rows : [])
                    .map((row) => row as VibeCodeAgentConfig)
                    .filter((row) => String(row?.userId || '').trim() === String(user.id))
                    .map((row) => ({
                        ...row,
                        agentType: String(row.agentType || '').trim().toLowerCase() as VibeCodeAgentConfig['agentType'],
                        agentName: String(row.agentName || '').trim() || String(row.agentType || '').trim(),
                    }))
                    .filter((row) => String(row.agentType || '').trim());
                setAssigneeAgents(mine);
            } catch {
                if (!cancelled) setAssigneeAgents([]);
            }
        })();
        return () => { cancelled = true; };
    }, [isOpen, user?.id]);

    useEffect(() => {
        if (!isOpen) return;
        setIsDeleteConfirmOpen(false);
        // Reset to initialTab when drawer opens is now handled by derived state if URL params are cleared
        // setActiveTab(initialTab); 
        const incomingTaskId = initialTask?.id || null;
        const incomingSnapshotKey = buildInitialTaskSnapshotKey(initialTask);

        // Parent may refresh `initialTask` while the drawer is open (e.g. sales project GET /rd-tasks/:id
        // hydration completing after the user already edited iteration or other fields). Re-running full
        // form initialization would wipe those in-progress edits.
        if (
            initialTask
            && incomingTaskId
            && lastInitializedTaskIdRef.current === incomingTaskId
            && (hasUserInitiatedChangeRef.current || hasUnsavedChangesRef.current)
        ) {
            return;
        }

        const shouldSkipReinitialize =
            isOpen &&
            !!initialTask &&
            lastInitializedTaskIdRef.current === incomingTaskId &&
            lastAppliedInitialSnapshotKeyRef.current === incomingSnapshotKey;

        // Prevent full form re-initialization when the parent passes the same task snapshot (e.g. noisy
        // re-renders). Do not skip when description/expectation length or content changes for the same id.
        if (shouldSkipReinitialize) {
            return;
        }

        const hadPreviousHydration =
            lastInitializedTaskIdRef.current !== null
            && lastInitializedTaskIdRef.current === incomingTaskId;

        let baseFormData: Partial<RDTask>;
        if (initialTask) {
            const decoratedTask = applyRdtaskAgentAssignee(initialTask);
            const storedAgent = getRdtaskAgentAssigneeRecord(decoratedTask.id);
            const resolvedAgentType = String(decoratedTask.assigneeAgentType || storedAgent?.agentType || '').trim();
            const resolvedAgentName = String(decoratedTask.assigneeAgentName || storedAgent?.agentName || '').trim();
            const resolvedAssigneeType = String(decoratedTask.assigneeType || '').trim().toLowerCase();
            const isAgentAssignee = resolvedAssigneeType === 'agent' || Boolean(resolvedAgentType && resolvedAgentName);
            // First open: read-only. Same task later (e.g. partial autosave refresh): keep edit/preview mode.
            setIsEditing((prev) => (hadPreviousHydration ? prev : false));
            baseFormData = {
                ...decoratedTask,
                description: decoratedTask.description || '',
                expectation: decoratedTask.expectation || '',
                assignedTo: decoratedTask.assignedTo || '',
                assigneeType: isAgentAssignee ? 'agent' : 'member',
                assigneeAgentType: isAgentAssignee ? (resolvedAgentType as RDTask['assigneeAgentType']) || undefined : undefined,
                assigneeAgentName: isAgentAssignee ? resolvedAgentName : '',
                followerIds: decoratedTask.followerIds || [],
                dueDate: (() => {
                    if (!decoratedTask.dueDate) return '';
                    try {
                        return new Date(decoratedTask.dueDate).toISOString().split('T')[0];
                    } catch (e) {
                        return '';
                    }
                })(),
                customerIds: decoratedTask.customerIds || [],
                customerNames: decoratedTask.customerNames || [],
                ticketIds: decoratedTask.ticketIds || [],
                ticketTitles: decoratedTask.ticketTitles || [],
                iterationId: decoratedTask.iterationId || '',
                category: decoratedTask.category || 'Issue',
                prdLink: decoratedTask.prdLink || '',
                attachments: decoratedTask.attachments || [],
                productLineId: decoratedTask.productLineId || '',
                productRequirementId: decoratedTask.productRequirementId || '',
                productLineName: decoratedTask.productLineName || '',
                productPage: decoratedTask.productPage || '',
                envServerAddress: decoratedTask.envServerAddress || '',
                envBackendBranch: decoratedTask.envBackendBranch || '',
                envFrontendBranch: decoratedTask.envFrontendBranch || '',
                envExtensionBaseBranch: decoratedTask.envExtensionBaseBranch || '',
                envExtensionBizBranch: decoratedTask.envExtensionBizBranch || '',
                envBrowserVersionMac: decoratedTask.envBrowserVersionMac || '',
                envBrowserVersionWindows: decoratedTask.envBrowserVersionWindows || '',
                envExtensionBaseVersion: decoratedTask.envExtensionBaseVersion || '',
                envExtensionBizVersion: decoratedTask.envExtensionBizVersion || '',
                envUserAccount: decoratedTask.envUserAccount || '',
                envUserPassword: decoratedTask.envUserPassword || '',
                blockedByTaskId: decoratedTask.blockedByTaskId || '',
                blockerReason: decoratedTask.blockerReason || '',
                parentId: decoratedTask.parentId || '',
                cursorBranch: decoratedTask.cursorBranch || '',
                aiWorkflowProgress: decoratedTask.aiWorkflowProgress || '',
                qaResourceMenuRef: decoratedTask.qaResourceMenuRef || null
            };
            setAssigneeSource(isAgentAssignee ? 'agent' : 'member');

        } else {
            setIsEditing(true); // Default to edit mode for new tasks
            setActiveTab('details'); // New task drawer always opens on Details tab

            const wb = workbenchNewTaskPrefill;
            const wbIter = String(wb?.iterationId || '').trim();
            const fromToolbarIter = (() => {
                if (wbIter && wbIter !== 'all' && wbIter !== 'none') return wbIter;
                const d = String(defaultIterationId || '').trim();
                if (d && d !== 'all' && d !== 'none') return d;
                return '';
            })();

            const prefilledPl = String(prefilledProductLineId || '').trim();
            const projectPl = String(project.productLineId || '').trim();
            const wbPl = String(wb?.productLineId || '').trim();
            const mergedProductLineId = wbPl || prefilledPl || projectPl;

            const mergedCustomerIds = (wb?.customerIds && wb.customerIds.length > 0)
                ? [...wb.customerIds].map((id) => String(id).trim()).filter(Boolean)
                : (prefilledCustomerIds.length > 0
                    ? [...prefilledCustomerIds]
                    : (Array.isArray(project.customerIds) && project.customerIds.length > 0
                        ? [...project.customerIds].map((id) => String(id))
                        : []));

            const prefilledNames = mergedCustomerIds.map((id) => {
                const c = customers.find((cust) => String(cust.id) === String(id));
                return c ? (c.companyName || c.shortName) : '';
            }).filter(Boolean) as string[];

            const mergedProductLineName = String(project.productLineName || '').trim();

            baseFormData = {
                projectId: project.id,
                title: '',
                description: '',
                expectation: '',
                status: 'New',
                priority: 'Medium',
                assignedTo: '',
                assigneeType: 'member',
                assigneeAgentType: undefined,
                assigneeAgentName: '',
                followerIds: [],
                dueDate: '',
                attachments: [],
                category: 'Issue',
                prdLink: '',
                productRequirementId: '',
                customerIds: mergedCustomerIds,
                customerNames: prefilledNames,
                ticketIds: [],
                ticketTitles: [],
                iterationId: fromToolbarIter,
                envServerAddress: '',
                envBackendBranch: '',
                envFrontendBranch: '',
                envExtensionBaseBranch: '',
                envExtensionBizBranch: '',
                envBrowserVersionMac: '',
                envBrowserVersionWindows: '',
                envExtensionBaseVersion: '',
                envExtensionBizVersion: '',
                envUserAccount: '',
                envUserPassword: '',
                blockedByTaskId: '',
                blockerReason: '',
                parentId: defaultParentId || '',
                productLineId: mergedProductLineId,
                productLineName: mergedProductLineName,
                qaResourceMenuRef: null
            };
            setAssigneeSource('member');
        }

        setFormData(baseFormData);
        setShowEnvUserPassword(false);
        setInitialSnapshot(serializeForm(baseFormData));
        setHasUnsavedChanges(false);
        hasUserInitiatedChangeRef.current = false;
        lastInitializedTaskIdRef.current = incomingTaskId;
        lastAppliedInitialSnapshotKeyRef.current = initialTask ? incomingSnapshotKey : 'new';
        if (!initialTask) {
            const wbPl = String(workbenchNewTaskPrefill?.productLineId || '').trim();
            userOverrodeIterationRef.current = Boolean(
                String(
                    workbenchNewTaskPrefill?.iterationId
                        || (defaultIterationId && defaultIterationId !== 'all' && defaultIterationId !== 'none' ? defaultIterationId : '')
                ).trim()
            );
            userOverrodeProductLineRef.current = Boolean(
                wbPl
                || (prefillFromSalesProject && (String(prefilledProductLineId || '').trim() || String(project.productLineId || '').trim()))
            );
            lastSingleCustomerIdForProductRef.current = null;
        }

        if (isOpen && !initialTask) {
            try {
                const rawDraft = localStorage.getItem(draftStorageKey);
                if (rawDraft) {
                    const parsed = JSON.parse(rawDraft);
                    if (parsed?.formData && typeof parsed.formData === 'object') {
                        setDraftToRestore(parsed.formData);
                        setIsRestoreDraftConfirmOpen(true);
                    }
                }
            } catch (e) {
                console.error('Failed to restore local task draft', e);
            }
        }
         
    }, [
        initialTask,
        project.id,
        isOpen,
        initialTab,
        JSON.stringify(prefilledCustomerIds),
        prefilledProductLineId,
        prefillFromSalesProject,
        JSON.stringify(project.customerIds || []),
        project.productLineId,
        project.productLineName,
        defaultParentId,
        draftStorageKey,
        defaultIterationId,
        JSON.stringify(workbenchNewTaskPrefill || null)
    ]);

    useEffect(() => {
        if (!isOpen) {
            lastInitializedTaskIdRef.current = null;
            lastAppliedInitialSnapshotKeyRef.current = '';
            hasUserInitiatedChangeRef.current = false;
            lastCustomerIdsKeyForProductRef.current = null;
            lastCustomerCountForProductRef.current = 0;
            lastSingleCustomerIdForProductRef.current = null;
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) {
            activeFollowUpTaskIdRef.current = null;
            setFollowUps([]);
            setLoadingFollowUps(false);
            return;
        }

        activeFollowUpTaskIdRef.current = initialTask?.id || null;
        setFollowUps([]);

        if (!initialTask?.id) {
            setLoadingFollowUps(false);
            return;
        }
        if (activeTab !== 'followup' && activeTab !== 'details') return;
        loadFollowUps(initialTask.id);
    }, [isOpen, initialTask?.id, activeTab]);

    // 外部自动化回写 prd_link / design_docs 后，父列表会刷新 initialTask；须同步表单并重新拉设计文档，否则详情 Tab iframe 仍为空。
    useEffect(() => {
        if (!isOpen || !initialTask?.id) return;
        setFormData((prev) => ({
            ...prev,
            prdLink: initialTask.prdLink ?? prev.prdLink,
            cursorBranch: initialTask.cursorBranch ?? prev.cursorBranch,
            aiWorkflowProgress: initialTask.aiWorkflowProgress ?? prev.aiWorkflowProgress
        }));
    }, [isOpen, initialTask?.id, initialTask?.prdLink, initialTask?.cursorBranch, initialTask?.aiWorkflowProgress, initialTask?.updatedAt]);

    useEffect(() => {
        if (!isOpen || !initialTask?.id) {
            setDesignDocs([]);
            setActiveDetailSubTab('OVERVIEW');
            return;
        }
        let mounted = true;
        api.getRDTaskDesignDocs(initialTask.id)
            .then((docs) => { if (mounted) setDesignDocs(Array.isArray(docs) ? docs : []); })
            .catch(() => { if (mounted) setDesignDocs([]); });
        return () => { mounted = false; };
    }, [isOpen, initialTask?.id, initialTask?.updatedAt]);

    useEffect(() => {
        if (!isOpen || !initialTask?.id || !initialTask?.hasChildren) {
            setChildTasks([]);
            setLoadingChildTasks(false);
            return;
        }
        let mounted = true;
        setLoadingChildTasks(true);
        api.getRDTaskChildren(initialTask.id)
            .then((children) => {
                if (mounted) setChildTasks(Array.isArray(children) ? children : []);
            })
            .catch(() => {
                if (mounted) setChildTasks([]);
            })
            .finally(() => {
                if (mounted) setLoadingChildTasks(false);
            });
        return () => { mounted = false; };
    }, [isOpen, initialTask?.id, initialTask?.hasChildren]);

    useEffect(() => {
        if (!isHeaderTitleEditing) return;
        headerTitleInputRef.current?.focus();
        headerTitleInputRef.current?.select();
    }, [isHeaderTitleEditing]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (moreActionsRef.current && !moreActionsRef.current.contains(event.target as Node)) {
                setIsMoreActionsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        const syncSidebarStateFromStorage = () => {
            try {
                setIsSidebarCollapsed(localStorage.getItem('dsphere_sidebar_collapsed') === 'true');
            } catch {
                setIsSidebarCollapsed(false);
            }
        };

        const handleSidebarStateChange = (event: Event) => {
            const detail = (event as CustomEvent<{ collapsed?: boolean }>).detail;
            if (typeof detail?.collapsed === 'boolean') {
                setIsSidebarCollapsed(detail.collapsed);
            } else {
                syncSidebarStateFromStorage();
            }
        };

        window.addEventListener('storage', syncSidebarStateFromStorage);
        window.addEventListener('dsphere:sidebar-collapsed-changed', handleSidebarStateChange as EventListener);

        return () => {
            window.removeEventListener('storage', syncSidebarStateFromStorage);
            window.removeEventListener('dsphere:sidebar-collapsed-changed', handleSidebarStateChange as EventListener);
        };
    }, []);

    // Load product lines / PRD when drawer opens
    useEffect(() => {
        if (isOpen) {
            loadProductLines();
            loadPRDDocuments();
        }
    }, [isOpen]);

    // Load features and QA modules when product line changes
    useEffect(() => {
        if (formData.productLineId) {
            loadProductFeatures(formData.productLineId);
            loadQaModules(formData.productLineId);
        } else {
            setProductFeatures([]);
            setQaModules([]);
        }
    }, [formData.productLineId]);

    // Single customer: default 所属产品 from most recent sales project's first product line (unless user picked manually).
    // 销售项目 prefillFromSalesProject：初始化时 userOverrode 会锁住项目带来的产品线；切换客户后 customerIdsChanged 会清掉 override 并重新拉取。
    useEffect(() => {
        if (!isOpen || initialTask || !isEditing) return;
        const ids = formData.customerIds || [];
        const idsKey = JSON.stringify([...ids].map((id) => String(id).trim()).filter(Boolean).sort());
        const prevIdsKey = lastCustomerIdsKeyForProductRef.current;
        const prevCount = lastCustomerCountForProductRef.current;
        const customerIdsChanged = prevIdsKey !== null && prevIdsKey !== idsKey;

        if (ids.length !== 1) {
            lastSingleCustomerIdForProductRef.current = null;
            lastCustomerIdsKeyForProductRef.current = idsKey;
            lastCustomerCountForProductRef.current = ids.length;
            return;
        }
        const singleCustomerId = String(ids[0] || '').trim();
        if (!singleCustomerId) {
            lastSingleCustomerIdForProductRef.current = null;
            lastCustomerIdsKeyForProductRef.current = idsKey;
            lastCustomerCountForProductRef.current = ids.length;
            return;
        }

        const prevSingleCustomerId = lastSingleCustomerIdForProductRef.current;
        const singleCustomerSwitched = prevSingleCustomerId !== null && prevSingleCustomerId !== singleCustomerId;
        const multiToSingle = prevCount > 1 && ids.length === 1;

        if (customerIdsChanged) {
            userOverrodeProductLineRef.current = false;
        }
        if (prevSingleCustomerId !== singleCustomerId) {
            lastSingleCustomerIdForProductRef.current = singleCustomerId;
        }
        lastCustomerIdsKeyForProductRef.current = idsKey;
        lastCustomerCountForProductRef.current = ids.length;

        if (userOverrodeProductLineRef.current) return;
        if (productLines.length === 0) return;

        const hasPl = Boolean(String(formData.productLineId || '').trim());
        const mustRecomputeDefault =
            customerIdsChanged || singleCustomerSwitched || multiToSingle;
        if (hasPl && !mustRecomputeDefault) return;

        let cancelled = false;
        (async () => {
            try {
                const projects = await api.getProjectsByCustomer(singleCustomerId);
                if (cancelled) return;
                const visible = (projects || []).filter(isVisibleProject);
                const sorted = [...visible].sort((a, b) => {
                    const ta = new Date(a.updatedAt || a.startDate || 0).getTime();
                    const tb = new Date(b.updatedAt || b.startDate || 0).getTime();
                    return tb - ta;
                });
                const latestWithProducts = sorted.find((p) => Array.isArray(p.productLineIds) && p.productLineIds.length > 0);
                const latest = latestWithProducts || sorted[0];
                const rawIds = Array.isArray(latest?.productLineIds) ? latest.productLineIds : [];
                const line = rawIds
                    .map((rid) => productLines.find((pl) => String(pl.id) === String(rid)))
                    .find((pl): pl is NonNullable<typeof pl> => Boolean(pl));
                if (!line) return;
                const pid = String(line.id);
                setFormData((prev) => {
                    if (userOverrodeProductLineRef.current) return prev;
                    return {
                        ...prev,
                        productLineId: pid,
                        productLineName: line.name,
                        productPage: '',
                        qaModuleId: undefined,
                        qaModuleName: undefined
                    };
                });
            } catch (e) {
                console.error('Failed to default product line from sales project', e);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [
        isOpen,
        initialTask,
        isEditing,
        JSON.stringify(formData.customerIds || []),
        formData.productLineId,
        productLines
    ]);

    /** Fill product line display name once catalog loads (init may only have id). */
    useEffect(() => {
        if (!isOpen) return;
        const pid = String(formData.productLineId || '').trim();
        if (!pid) return;
        if (String(formData.productLineName || '').trim()) return;
        const line = productLines.find((pl) => String(pl.id) === String(pid));
        if (!line?.name) return;
        setFormData((prev) => ({ ...prev, productLineName: line.name }));
    }, [isOpen, formData.productLineId, formData.productLineName, productLines]);

    const markProductLinePickedByUser = useCallback(() => {
        userOverrodeProductLineRef.current = true;
    }, []);

    const clearProductLineSelection = useCallback(() => {
        /** Must stay true: otherwise single-customer auto-fill runs again and immediately re-sets 所属产品. */
        userOverrodeProductLineRef.current = true;
        userOverrodeIterationRef.current = false;
        setFormDataByUser((prev) => ({
            ...prev,
            productLineId: '',
            productLineName: '',
            productPage: '',
            qaModuleId: undefined,
            qaModuleName: undefined,
            iterationId: '',
            productRequirementId: ''
        }));
    }, [setFormDataByUser]);

    const markIterationPickedByUser = useCallback(() => {
        userOverrodeIterationRef.current = true;
    }, []);

    useEffect(() => {
        if (!isOpen || !loadTicketsForTaskPicker) return;
        const scopedCustomerIds = Array.isArray(formData.customerIds)
            ? formData.customerIds.map((id) => String(id || '').trim()).filter(Boolean)
            : [];
        const scopedTicketIds = Array.isArray(formData.ticketIds)
            ? formData.ticketIds.map((id) => String(id || '').trim()).filter(Boolean)
            : [];
        // Avoid eager broad fetches on drawer open; only fetch unscoped tickets on explicit picker open.
        if (scopedCustomerIds.length === 0 && scopedTicketIds.length === 0 && !isTicketDropdownOpen) return;
        const timer = window.setTimeout(() => {
            void Promise.resolve(
                loadTicketsForTaskPicker({
                    customerIds: scopedCustomerIds,
                    // Keep picker options broad while the picker is open.
                    ticketIds: isTicketDropdownOpen ? [] : scopedTicketIds
                })
            );
        }, 250);
        return () => window.clearTimeout(timer);
    }, [
        isOpen,
        isTicketDropdownOpen,
        loadTicketsForTaskPicker,
        JSON.stringify(formData.customerIds || []),
        JSON.stringify(formData.ticketIds || [])
    ]);

    // Close product line dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (productLineDropdownRef.current && !productLineDropdownRef.current.contains(event.target as Node)) {
                setIsProductLineDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Close product feature dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (productFeatureDropdownRef.current && !productFeatureDropdownRef.current.contains(event.target as Node)) {
                setIsProductFeatureDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Auto-fill product line when iteration is selected (only if 所属产品 still empty)
    useEffect(() => {
        if (formData.productLineId) return;
        if (formData.iterationId && iterations.length > 0) {
            const selectedIteration = iterations.find((iter) => String(iter.id) === String(formData.iterationId || '').trim());
            if (selectedIteration && selectedIteration.productLineIds && selectedIteration.productLineIds.length > 0) {
                const firstProductLineId = selectedIteration.productLineIds[0];
                const productLine = productLines.find(pl => pl.id === firstProductLineId);

                if (productLine) {
                    setFormData(prev => ({
                        ...prev,
                        productLineId: productLine.id,
                        productLineName: productLine.name
                    }));
                }
            }
        }
    }, [formData.iterationId, formData.productLineId, iterations, productLines]);

    useEffect(() => {
        if (!isOpen || !isEditing || !initialSnapshot || initialTask) return;
        const currentSnapshot = serializeForm(formData);
        const dirty = currentSnapshot !== initialSnapshot;
        setHasUnsavedChanges(dirty);

        if (!dirty) {
            return;
        }
        try {
            localStorage.setItem(draftStorageKey, JSON.stringify({
                formData,
                savedAt: Date.now()
            }));
        } catch (e) {
            console.error('Failed to save local task draft', e);
        }
         
    }, [formData, isOpen, isEditing, initialSnapshot, draftStorageKey, initialTask]);

    useEffect(() => {
        if (!isOpen || !initialTask || !isEditing || !initialSnapshot) return;
        if (!hasUserInitiatedChangeRef.current) return;
        if (!formData.title?.trim()) return;
        const snapshot = serializeForm(formData);
        if (snapshot === initialSnapshot) return;

        if (autoSaveTimerRef.current) {
            window.clearTimeout(autoSaveTimerRef.current);
        }

        autoSaveTimerRef.current = window.setTimeout(async () => {
            if (activityFlushNudgeTimerRef.current) {
                window.clearTimeout(activityFlushNudgeTimerRef.current);
                activityFlushNudgeTimerRef.current = null;
            }
            const baselineSnapshotString = initialSnapshot;
            try {
                setIsAutoSaving(true);
                // Partial PUT: only description + expectation. Sending the full form caused spurious
                // activity diffs (dates, customers, etc.) and one follow-up per autosave instead of buffer deferral.
                const savedTask = await api.updateRDTask({
                    id: initialTask.id,
                    description: formData.description,
                    expectation: formData.expectation ?? null,
                    autosave: true
                } as RDTask & { autosave?: boolean });
                reportUsage('RD_PROJECTS', 'task_edit');
                const latest = formDataRef.current;
                onSave(mergeLocalFormMetaIntoTaskForParent(latest, savedTask));
                if (savedTask.updatedAt) {
                    lastMergedServerUpdatedAtRef.current = savedTask.updatedAt;
                }
                // Only advance snapshot for fields this request persists. Using the full form snapshot
                // incorrectly marked iteration/product line etc. as "saved" while only desc/exp hit the server,
                // so closing the drawer skipped the flush PUT and iteration never persisted.
                let baselineParsed: Partial<RDTask> = {};
                try {
                    baselineParsed = JSON.parse(baselineSnapshotString) as Partial<RDTask>;
                } catch {
                    baselineParsed = {};
                }
                const nextBaseline: Partial<RDTask> = {
                    ...baselineParsed,
                    description: latest.description,
                    expectation: latest.expectation ?? null
                };
                const nextSnap = serializeForm(nextBaseline);
                setInitialSnapshot(nextSnap);
                const stillDirty = serializeForm(latest) !== nextSnap;
                setHasUnsavedChanges(stillDirty);
                hasUserInitiatedChangeRef.current = stillDirty;
                if (!stillDirty) {
                    clearLocalDraft();
                }
                const tid = autosaveTaskIdRef.current;
                if (tid) {
                    activityFlushNudgeTimerRef.current = window.setTimeout(() => {
                        activityFlushNudgeTimerRef.current = null;
                        void (async () => {
                            try {
                                const remote = await api.getRDTaskById(tid);
                                onSave(mergeLocalFormMetaIntoTaskForParent(formDataRef.current, remote));
                                if (remote.updatedAt) {
                                    lastMergedServerUpdatedAtRef.current = remote.updatedAt;
                                }
                            } catch {
                                /* ignore: nudge is best-effort to flush activity buffer on server */
                            }
                        })();
                    }, RD_TASK_ACTIVITY_FLUSH_NUDGE_MS);
                }
            } catch (error) {
                console.error('Failed to auto-save task', error);
                showNotification(
                    t('rdtask.drawer.autoSaveFailed') || 'Auto-save failed',
                    'error'
                );
            } finally {
                setIsAutoSaving(false);
            }
        }, 700);

        return () => {
            if (autoSaveTimerRef.current) {
                window.clearTimeout(autoSaveTimerRef.current);
            }
            // Do not clear activityFlushNudgeTimerRef here: parent may refresh initialTask after save and re-run this effect.
        };
         
    }, [formData, initialTask, isOpen, isEditing, initialSnapshot]);



    const loadFollowUps = async (taskId: string) => {
        if (!taskId) return;
        setLoadingFollowUps(true);
        try {
            const data = await api.getRDTaskFollowUps(taskId);
            if (activeFollowUpTaskIdRef.current !== taskId) return;
            setFollowUps(data);
        } catch (e) {
            console.error(e);
        } finally {
            if (activeFollowUpTaskIdRef.current !== taskId) return;
            setLoadingFollowUps(false);
        }
    };

    const handleDeleteFollowUp = (followUpId: string) => {
        setConfirmMessage(t('rdtask.drawer.followup.deleteConfirm'));
        setConfirmAction(() => async () => {
            try {
                await api.deleteRDTaskFollowUp(followUpId);
                setFollowUps(prev => prev.filter(f => f.id !== followUpId));

                if (initialTask) {
                    const refreshedTask = await api.getRDTaskById(initialTask.id);
                    if (refreshedTask) {
                        onSave(refreshedTask);
                    }
                }
                setConfirmOpen(false);
            } catch (e) {
                console.error(e);
            }
        });
        setConfirmOpen(true);
    };

    const handleSaveFollowUp = async (content: string, followUpId?: string) => {
        if (!initialTask) return;
        try {
            if (followUpId) {
                const updated = await api.updateRDTaskFollowUp(followUpId, content);
                setFollowUps(prev => prev.map(f => f.id === followUpId ? updated : f));
            } else {
                const created = await api.createRDTaskFollowUp(initialTask.id, content);
                setFollowUps(prev => [created, ...prev]);
            }

            // Fetch updated task data to get the latest updatedAt timestamp and latestFollowUp
            const refreshedTask = await api.getRDTaskById(initialTask.id);
            if (refreshedTask) {
                onSave(refreshedTask);
            }
        } catch (e) {
            console.error(e);
            throw e;
        }
    };

    const loadProductLines = async () => {
        try {
            setLoadingProductLines(true);
            const lines = await api.getProductLines();
            setProductLines(lines);
        } catch (e) {
            console.error('Failed to load product lines', e);
        } finally {
            setLoadingProductLines(false);
        }
    };

    const loadProductFeatures = async (productLineId: string) => {
        try {
            const features = await api.getProductLineFeatures(productLineId);
            setProductFeatures(features);
        } catch (e) {
            console.error('Failed to load product features', e);
        }
    };

    const loadQaModules = async (productLineId: string) => {
        setLoadingQaModules(true);
        try {
            const res = await api.getQAModules(productLineId);
            setQaModules(res.modules || []);
        } catch {
            setQaModules([]);
        } finally {
            setLoadingQaModules(false);
        }
    };

    const loadIterations = useCallback(async () => {
        try {
            setLoadingIterations(true);
            const normalizedProjectId = String(project.id || '').trim();
            const hasScopedProjectId = normalizedProjectId !== '' && normalizedProjectId !== 'none' && normalizedProjectId !== 'all';
            const productLineId = String(formData.productLineId || '').trim();
            const fallbackIterationIds = Array.from(
                new Set(
                    [defaultIterationId, formData.iterationId]
                        .map((id) => String(id || '').trim())
                        .filter((id) => id && id !== 'none' && id !== 'all')
                )
            );

            const requests: Promise<ProductIteration[]>[] = [];
            if (productLineId) {
                requests.push(api.getProductIterationsDirectory({ productLineId }));
                if (fallbackIterationIds.length > 0) {
                    requests.push(api.getProductIterationsDirectory({ ids: fallbackIterationIds }));
                }
            } else {
                if (hasScopedProjectId) {
                    requests.push(api.getProductIterationsDirectory({ projectId: normalizedProjectId }));
                }
                if (fallbackIterationIds.length > 0) {
                    requests.push(api.getProductIterationsDirectory({ ids: fallbackIterationIds }));
                }
            }

            if (requests.length === 0) {
                setIterations([]);
                return;
            }

            const resultGroups = await Promise.all(requests);
            const merged = new Map<string, ProductIteration>();
            resultGroups.flat().forEach((item) => {
                const id = String(item?.id || '').trim();
                if (!id) return;
                merged.set(id, item);
            });
            setIterations(Array.from(merged.values()));
        } catch (e) {
            console.error('Failed to load iterations', e);
            setIterations([]);
        } finally {
            setLoadingIterations(false);
        }
    }, [project.id, formData.productLineId, formData.iterationId, defaultIterationId]);

    // Iterations: primary scope = selected product line; merge ids for edit/default filter; else project-scoped or id-only.
    useEffect(() => {
        if (!isOpen) return;
        void loadIterations();
    }, [isOpen, loadIterations]);

    const iterationAutoScopeKey = useMemo(
        () => `${JSON.stringify(
            [...(formData.customerIds || [])].map((id) => String(id).trim()).filter(Boolean).sort()
        )}|${String(formData.productLineId || '').trim()}`,
        [formData.customerIds, formData.productLineId]
    );

    /** New task drawer open: re-run iteration scope so auto default can apply after close/reopen. */
    useEffect(() => {
        if (!isOpen || initialTask) return;
        lastIterationAutoScopeKeyRef.current = null;
    }, [isOpen, initialTask?.id]);

    /** Customer or product line change → allow auto default iteration again (new task). */
    useEffect(() => {
        if (lastIterationAutoScopeKeyRef.current !== iterationAutoScopeKey) {
            lastIterationAutoScopeKeyRef.current = iterationAutoScopeKey;
            userOverrodeIterationRef.current = false;
        }
    }, [iterationAutoScopeKey]);

    const iterationsForPicker = useMemo(() => {
        const ids = (formData.customerIds || []).map((id) => String(id).trim()).filter(Boolean);
        let filtered: ProductIteration[] = iterations;
        if (ids.length === 1) {
            filtered = filterIterationsForSingleCustomer(iterations, ids[0]);
        }
        return mergeIterationPickerList(filtered, iterations, formData.iterationId);
    }, [iterations, formData.customerIds, formData.iterationId]);

    /** New task only: no customer → do not keep an auto-picked iteration (unless toolbar iteration is selected). */
    useEffect(() => {
        if (!isOpen || !isEditing || initialTask) return;
        const ids = (formData.customerIds || []).map((id) => String(id).trim()).filter(Boolean);
        if (ids.length !== 0) return;
        const toolbarIter = String(defaultIterationId || '').trim();
        const sel = String(formData.iterationId || '').trim();
        if (
            toolbarIter && toolbarIter !== 'all' && toolbarIter !== 'none'
            && sel && sel === toolbarIter
        ) {
            return;
        }
        setFormData((prev) => {
            if (!String(prev.iterationId || '').trim()) return prev;
            return { ...prev, iterationId: '' };
        });
    }, [isOpen, isEditing, initialTask, JSON.stringify(formData.customerIds || []), defaultIterationId, formData.iterationId]);

    /**
     * New task + exactly one customer + product line: default iteration to latest (by createdAt) among
     * iterations filtered by that customer + product line (directory already scopes by product line).
     */
    useEffect(() => {
        if (!isOpen || !isEditing || initialTask) return;
        if (loadingIterations) return;
        const plId = String(formData.productLineId || '').trim();
        if (!plId) return;
        const ids = (formData.customerIds || []).map((id) => String(id).trim()).filter(Boolean);
        if (ids.length !== 1) return;
        if (userOverrodeIterationRef.current) return;

        const filtered = filterIterationsForSingleCustomer(iterations, ids[0]);
        const latest = pickLatestIteration(filtered);
        if (!latest?.id) return;

        setFormData((prev) => {
            if (String(prev.iterationId || '').trim() === String(latest.id)) return prev;
            return { ...prev, iterationId: latest.id };
        });
    }, [
        isOpen,
        isEditing,
        initialTask,
        loadingIterations,
        formData.productLineId,
        JSON.stringify(formData.customerIds || []),
        iterations
    ]);

    const loadPRDDocuments = async () => {
        try {
            const docs = await api.getPRDDocuments();
            setPrdDocuments(Array.isArray(docs) ? docs : []);
        } catch (e) {
            console.error('Failed to load PRD documents', e);
            setPrdDocuments([]);
        }
    };

    const openFollowUpDrawer = (followUp: RDTaskFollowUp | null = null) => {
        setEditingFollowUp(followUp);
        setIsFollowUpDrawerOpen(true);
    };

    const applyProductPageValue = (prev: Partial<RDTask>, value: string): Partial<RDTask> => {
        if (!initialTask) {
            const productPageName = String(value || '').trim();
            const titleWithoutTypePrefix = stripTaskTitlePrefix(String(prev.title || ''));
            const titleWithoutPagePrefix = stripProductPageTitlePrefix(titleWithoutTypePrefix);
            return {
                ...prev,
                productPage: value,
                title: productPageName ? `【${productPageName}】${titleWithoutPagePrefix}` : titleWithoutPagePrefix
            };
        }
        return {
            ...prev,
            productPage: value
        };
    };

    const getCategorySelectClass = (category?: string) => {
        const c = String(category || '').trim();
        if (c === 'Issue') return 'border-red-300 text-red-700 bg-red-50';
        if (c === 'Dev Task') return 'border-blue-300 text-blue-700 bg-blue-50';
        if (c === 'Test Task') return 'border-green-300 text-green-700 bg-green-50';
        if (c === 'Product Task') return 'border-purple-300 text-purple-700 bg-purple-50';
        return 'border-blue-300 text-blue-700 bg-blue-50';
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormDataByUser(prev => {
            // Creation mode: keep title body clean and drive prefix from category.
            if (!initialTask && name === 'title') {
                const productPageName = String(prev.productPage || '').trim();
                const titleWithoutTypePrefix = stripTaskTitlePrefix(value);
                const titleWithoutPagePrefix = stripProductPageTitlePrefix(titleWithoutTypePrefix);
                return {
                    ...prev,
                    title: productPageName ? `【${productPageName}】${titleWithoutPagePrefix}` : titleWithoutPagePrefix
                };
            }
            if (!initialTask && name === 'productPage') {
                return applyProductPageValue(prev, value);
            }
            if (name === 'category') {
                const nextCat = value as RDTask['category'];
                const isDemand = String(nextCat || '').trim().toLowerCase() === 'product demand';
                const base: Partial<RDTask> = {
                    ...prev,
                    category: nextCat,
                    ...(isDemand ? { productRequirementId: '' } : {})
                };
                if (!initialTask) {
                    return {
                        ...base,
                        title: stripTaskTitlePrefix(String(prev.title || ''))
                    };
                }
                return base;
            }
            return { ...prev, [name]: value };
        });
    };

    const parseProductFeaturePath = (value: string) => {
        const parts = String(value || '').split('->').map((part) => part.trim());
        return {
            page: parts[0] || '',
            subPage: parts[1] || '',
            feature: parts[2] || ''
        };
    };

    const currentStatus = (formData.status || 'New') as RDTask['status'];
    const selectedPrdDoc = prdDocuments.find(doc => doc.file_path === formData.prdLink);
    const productFeatureTree = useMemo(() => {
        const tree = new Map<string, Map<string, string[]>>();
        productFeatures.forEach((feature) => {
            const page = String(feature.page_menu || '').trim();
            const subPage = String(feature.sub_menu || '').trim();
            const featureName = String(feature.feature_name || '').trim();
            if (!page || !featureName) return;
            const normalizedSubPage = subPage || t('rdtask.drawer.productFeature.subPageUncategorized');
            if (!tree.has(page)) tree.set(page, new Map<string, string[]>());
            const subPageMap = tree.get(page)!;
            if (!subPageMap.has(normalizedSubPage)) subPageMap.set(normalizedSubPage, []);
            const names = subPageMap.get(normalizedSubPage)!;
            if (!names.includes(featureName)) names.push(featureName);
        });
        return Array.from(tree.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([page, subPageMap]) => ({
                page,
                subPages: Array.from(subPageMap.entries())
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([subPage, featureNames]) => ({
                        subPage,
                        featureNames: [...featureNames].sort((a, b) => a.localeCompare(b))
                    }))
            }));
    }, [productFeatures, t]);
    const selectedProductFeaturePath = useMemo(
        () => parseProductFeaturePath(String(formData.productPage || '')),
        [formData.productPage]
    );
    const selectedProductFeatureDisplay = useMemo(() => {
        const { page, subPage, feature } = selectedProductFeaturePath;
        if (page && subPage && feature) return `${page}->${subPage}->${feature}`;
        return String(formData.productPage || '');
    }, [selectedProductFeaturePath, formData.productPage]);
    const activeProductFeaturePageData = productFeatureTree.find((node) => node.page === activeProductFeaturePage);
    const activeProductFeatureSubPages = activeProductFeaturePageData?.subPages || [];
    const activeProductFeatureSubPageData = activeProductFeatureSubPages.find((node) => node.subPage === activeProductFeatureSubPage)
        || activeProductFeatureSubPages[0];

    useEffect(() => {
        if (!isProductFeatureDropdownOpen) return;
        const selectedPage = selectedProductFeaturePath.page;
        const fallbackPage = selectedPage && productFeatureTree.some((node) => node.page === selectedPage)
            ? selectedPage
            : (productFeatureTree[0]?.page || '');
        setActiveProductFeaturePage(fallbackPage);
        const selectedPageNode = productFeatureTree.find((node) => node.page === fallbackPage);
        const selectedSubPage = selectedProductFeaturePath.subPage;
        const fallbackSubPage = selectedSubPage && selectedPageNode?.subPages.some((node) => node.subPage === selectedSubPage)
            ? selectedSubPage
            : (selectedPageNode?.subPages[0]?.subPage || '');
        setActiveProductFeatureSubPage(fallbackSubPage);
    }, [isProductFeatureDropdownOpen, productFeatureTree, selectedProductFeaturePath.page, selectedProductFeaturePath.subPage]);

    const handleProductFeatureSelect = (page: string, subPage: string, feature: string) => {
        const mergedValue = `${page}->${subPage}->${feature}`;
        setFormDataByUser((prev) => applyProductPageValue(prev, mergedValue));
        setIsProductFeatureDropdownOpen(false);
    };
    const selectedProductLine = productLines.find((line) => line.id === formData.productLineId);
    const selectedProductLineName = formData.productLineId
        ? (selectedProductLine?.name || formData.productLineName)
        : '';
    const iterationIdTrimmed = String(formData.iterationId || '').trim();
    const matchedIterationForDisplay = iterationIdTrimmed
        ? iterations.find((iteration) => String(iteration.id) === iterationIdTrimmed)
        : undefined;
    const iterationNameFromInitialTask = String(initialTask?.iterationName || '').trim();
    const selectedIterationName = iterationIdTrimmed
        ? (matchedIterationForDisplay?.name || iterationNameFromInitialTask || t('rdtask.drawer.noIteration'))
        : t('rdtask.drawer.noIteration');
    const selectedAssignee = members.find((member) => String(member.id) === String(formData.assignedTo));
    const selectedAssigneeName = String(formData.assigneeAgentName || '').trim()
        || String(formData.assignedToName || '').trim()
        || selectedAssignee?.name
        || t('common.none');
    const selectedBlockedByTaskLabel = formData.blockedByTaskId
        ? (allTasks.find((task) => task.id === formData.blockedByTaskId)?.title
            || formData.blockedByTaskTitle
            || formData.blockedByTaskId)
        : t('rdtask.drawer.blockedByTask.none');

    const needsProductRequirementPicker = useMemo(() => {
        const c = String(formData.category || '').trim();
        return c === 'Issue' || c === 'Dev Task';
    }, [formData.category]);

    useEffect(() => {
        if (!isOpen || !needsProductRequirementPicker) {
            setProductRequirementsForPicker((prev) => (prev.length === 0 ? prev : []));
            setLoadingProductRequirementsForPicker(false);
            return;
        }
        const plId = String(formData.productLineId || '').trim();
        const selReqId = String(formData.productRequirementId || '').trim();
        const selfId = String(initialTask?.id || '').trim();
        const rdProjectId = String(project.id || initialTask?.projectId || '').trim();
        let cancelled = false;
        void (async () => {
            setLoadingProductRequirementsForPicker(true);
            try {
                const byPrId = new Map<string, string>();

                const considerTask = (task: RDTask) => {
                    if (String(task.category || '').trim() !== 'Product Demand') return;
                    if (selfId && task.id === selfId) return;
                    const prId = String(task.productRequirementId || '').trim();
                    if (!prId) return;
                    if (plId && String(task.productLineId || '').trim() !== plId) return;
                    const label = formatRdDemandTaskPickerLabel(task);
                    if (!byPrId.has(prId)) byPrId.set(prId, label);
                };

                const allTasksList = allTasks || [];
                for (const t of allTasksList) considerTask(t);

                if (rdProjectId) {
                    const res = await api.getRDProjectTasks(
                        rdProjectId,
                        undefined,
                        1,
                        200,
                        {
                            category: 'Product Demand',
                            ...(plId ? { productLineIds: [plId] } : {})
                        }
                    );
                    const list = res && typeof res === 'object' && 'data' in res ? (res as { data: RDTask[] }).data : [];
                    if (Array.isArray(list)) {
                        for (const t of list) considerTask(t);
                    }
                }

                const rows = Array.from(byPrId.entries()).map(([id, title]) => ({ id, title }));

                if (selReqId && !rows.some((r) => r.id === selReqId)) {
                    const fromAll = allTasksList.find((t) => String(t.productRequirementId || '').trim() === selReqId);
                    if (fromAll) {
                        rows.push({ id: selReqId, title: formatRdDemandTaskPickerLabel(fromAll) });
                    } else {
                        try {
                            const resExtra = await api.getProductRequirements({ ids: [selReqId] });
                            const listExtra = Array.isArray(resExtra) ? resExtra : (resExtra as { data?: unknown })?.data;
                            const arrExtra = Array.isArray(listExtra) ? listExtra : [];
                            const r0 = arrExtra[0] as { title?: string; id?: string } | undefined;
                            if (r0?.id) {
                                rows.push({ id: String(r0.id), title: String(r0.title || r0.id) });
                            }
                        } catch {
                            /* ignore */
                        }
                    }
                }

                rows.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'));
                if (!cancelled) setProductRequirementsForPicker(rows);
            } catch {
                if (!cancelled) setProductRequirementsForPicker([]);
            } finally {
                if (!cancelled) setLoadingProductRequirementsForPicker(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [
        isOpen,
        needsProductRequirementPicker,
        formData.productLineId,
        formData.productRequirementId,
        project.id,
        initialTask?.projectId,
        initialTask?.id,
        allTasks
    ]);

    const productRequirementReadonlyLabel = useMemo(() => {
        const id = String(formData.productRequirementId || '').trim();
        if (!id) return '';
        return productRequirementsForPicker.find((r) => r.id === id)?.title || '';
    }, [formData.productRequirementId, productRequirementsForPicker]);

    const readonlyCustomers = (() => {
        const byIds = (formData.customerIds || [])
            .map((id) => customers.find((customer) => String(customer.id) === String(id)))
            .filter((customer): customer is Customer => Boolean(customer))
            .map((customer) => ({
                id: customer.id,
                name: customer.shortName || customer.companyName || customer.id,
                logo: customer.logo || ''
            }));
        if (byIds.length > 0) return byIds;
        return (formData.customerNames || [])
            .filter((name) => String(name || '').trim().length > 0)
            .map((name) => ({
                id: String(name),
                name: String(name),
                logo: ''
            }));
    })();
    const convertTaskPayload = useMemo((): ConvertTaskInput => ({
        taskId: initialTask?.id,
        projectName: project.name,
        taskTitle: String(formData.title || ''),
        description: String(formData.description || ''),
        expectation: String(formData.expectation || ''),
        status: String(formData.status || ''),
        priority: String(formData.priority || ''),
        category: String(formData.category || ''),
        productLineName: String(selectedProductLineName || ''),
        productPage: String(formData.productPage || ''),
        iterationName: formData.iterationId ? selectedIterationName : '',
        assigneeName: selectedAssigneeName,
        customerIds: (formData.customerIds || []).map((id) => String(id)),
        customerNames: readonlyCustomers.map((c) => c.name),
        followUps: followUps.map((fu) => ({
            userName: fu.userName,
            content: fu.content,
            createdAt: fu.createdAt
        }))
    }), [
        initialTask?.id,
        project.name,
        formData.title,
        formData.description,
        formData.expectation,
        formData.status,
        formData.priority,
        formData.category,
        selectedProductLineName,
        formData.productPage,
        selectedIterationName,
        selectedAssigneeName,
        formData.customerIds,
        readonlyCustomers,
        followUps
    ]);
    const dueDateText = (() => {
        if (!formData.dueDate) return t('common.none');
        try {
            return format(new Date(formData.dueDate), 'yyyy-MM-dd');
        } catch {
            return String(formData.dueDate);
        }
    })();
    const hasIteration = Boolean(iterationIdTrimmed)
        && (Boolean(matchedIterationForDisplay) || Boolean(iterationNameFromInitialTask));
    const activeLinkWarnings = useMemo(() => {
        const warnings = new Set<string>(initialTask?.linkWarnings || []);
        if (!formData.prdLink) warnings.add('missing_prd_link');
        if (!formData.ticketIds || formData.ticketIds.length === 0) warnings.add('missing_ticket_link');
        return Array.from(warnings);
    }, [formData.prdLink, formData.ticketIds, initialTask?.linkWarnings]);

    const getLinkWarningLabel = (code: string) => {
        const known = t(`project.link.warning.${code}`);
        if (known && known !== `project.link.warning.${code}`) {
            return known;
        }
        return code.replace(/_/g, ' ');
    };
    const getStatusLabel = (status: RDTask['status']) => {
        const option = ALL_TASK_STATUSES.find((item) => item.val === status);
        return option ? t(`rdtask.drawer.status.${option.key}`) : status;
    };

    /** @returns true if a PUT was sent (server already runs buffer flush + update; do not call flush API after). */
    const flushPendingAutosave = useCallback(async (): Promise<boolean> => {
        if (!initialTask || !isEditing) return false;
        if (activityFlushNudgeTimerRef.current) {
            window.clearTimeout(activityFlushNudgeTimerRef.current);
            activityFlushNudgeTimerRef.current = null;
        }
        if (autoSaveTimerRef.current) {
            window.clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
        }
        const snapshot = serializeForm(formData);
        if (snapshot === initialSnapshot) return false;
        if (!formData.title?.trim()) return false;
        try {
            setIsAutoSaving(true);
            const payload: Partial<RDTask> & { id: string } = {
                ...initialTask,
                ...formData,
                id: initialTask.id
            };
            if (
                Object.prototype.hasOwnProperty.call(payload, 'envUserPassword')
                && payload.envUserPassword != null
                && typeof payload.envUserPassword !== 'string'
            ) {
                delete (payload as any).envUserPassword;
            }
            const savedTask = await api.updateRDTask(payload as RDTask);
            onSave(savedTask);
            setInitialSnapshot(snapshot);
            setHasUnsavedChanges(false);
            hasUserInitiatedChangeRef.current = false;
            clearLocalDraft();
            if (savedTask.updatedAt) {
                lastMergedServerUpdatedAtRef.current = savedTask.updatedAt;
            }
            return true;
        } catch (error) {
            console.error('Failed to flush save task', error);
            showNotification(
                t('rdtask.drawer.autoSaveFailed') || 'Auto-save failed',
                'error'
            );
            return false;
        } finally {
            setIsAutoSaving(false);
        }
    }, [initialTask, isEditing, formData, initialSnapshot, onSave, showNotification, t]);

    const handleLoadRemoteTaskLatest = useCallback(async () => {
        if (!initialTask?.id) return;
        try {
            const remote = await api.getRDTaskById(initialTask.id);
            onSave(remote);
            setFormData((prev) => {
                const next = { ...prev, ...applyRemoteTaskToForm(remote) };
                setInitialSnapshot(serializeForm(next));
                hasUserInitiatedChangeRef.current = false;
                setHasUnsavedChanges(false);
                return next;
            });
            if (remote.updatedAt) {
                lastMergedServerUpdatedAtRef.current = remote.updatedAt;
            }
            setRemoteStaleBanner(false);
        } catch (e) {
            console.error(e);
            showNotification(t('rdtask.drawer.autoSaveFailed') || 'Failed to load', 'error');
        }
    }, [initialTask?.id, applyRemoteTaskToForm, onSave, showNotification, t]);

    useEffect(() => {
        if (!isOpen || !initialTask?.id) return;
        const taskId = initialTask.id;
        const poll = async () => {
            if (document.visibilityState !== 'visible') return;
            try {
                const remote = await api.getRDTaskById(taskId);
                const remoteU = remote.updatedAt ? String(remote.updatedAt) : '';
                let lastU = lastMergedServerUpdatedAtRef.current;
                if (!remoteU) return;
                if (!lastU) {
                    lastMergedServerUpdatedAtRef.current = remoteU;
                    return;
                }
                if (new Date(remoteU).getTime() <= new Date(lastU).getTime()) return;
                if (hasUserInitiatedChangeRef.current || hasUnsavedChangesRef.current) {
                    setRemoteStaleBanner(true);
                    return;
                }
                lastMergedServerUpdatedAtRef.current = remoteU;
                onSave(remote);
                setFormData((prev) => {
                    const next = { ...prev, ...applyRemoteTaskToForm(remote) };
                    setInitialSnapshot(serializeForm(next));
                    hasUserInitiatedChangeRef.current = false;
                    setHasUnsavedChanges(false);
                    return next;
                });
            } catch {
                /* ignore */
            }
        };
        const intervalId = window.setInterval(poll, 4000);
        return () => window.clearInterval(intervalId);
    }, [isOpen, initialTask?.id, applyRemoteTaskToForm, onSave]);

    // Refresh / close tab while drawer is open: flush buffer (deduped vs close path).
    useEffect(() => {
        const taskId = initialTask?.id;
        if (!taskId || !isOpen) return;
        const onPageHide = () => {
            flushRDTaskActivityBufferKeepAlive(taskId, lastActivityFlushApiAtRef);
        };
        window.addEventListener('pagehide', onPageHide);
        return () => window.removeEventListener('pagehide', onPageHide);
    }, [isOpen, initialTask?.id]);

    const handleAttemptClose = async () => {
        let didPutOnClose = false;
        if (initialTask && isEditing) {
            didPutOnClose = await flushPendingAutosave();
        }
        // If we did not PUT, buffer may still hold aggregated autosave — flush explicitly. If we PUT, server already flushed at start of updateTask.
        if (initialTask?.id && !didPutOnClose) {
            try {
                await api.flushRDTaskActivityBuffer(initialTask.id);
                lastActivityFlushApiAtRef.current = Date.now();
            } catch {
                /* best-effort: buffer flush should not block closing */
            }
        }
        if (!initialTask && isEditing && hasUnsavedChanges) {
            setIsUnsavedConfirmOpen(true);
            return;
        }
        clearLocalDraft();
        onClose();
    };

    const handleConfirmDiscardChanges = () => {
        setIsUnsavedConfirmOpen(false);
        clearLocalDraft();
        if (initialTask?.id) {
            void api.flushRDTaskActivityBuffer(initialTask.id)
                .then(() => {
                    lastActivityFlushApiAtRef.current = Date.now();
                })
                .catch(() => {});
        }
        onClose();
    };

    useEffect(() => {
        if (!isOpen) return;

        const hasBlockingOverlay = Boolean(
            isDeleteConfirmOpen
            || confirmOpen
            || isUnsavedConfirmOpen
            || isRestoreDraftConfirmOpen
            || isProductDemandCreateConfirmOpen
            || isConvertToCustomerqaOpen
            || isFollowUpDrawerOpen
            || previewFile
            || errorConfirmOpen
        );

        const handleEscClose = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            if (hasBlockingOverlay || isHeaderTitleEditing) return;
            handleAttemptClose();
        };

        document.addEventListener('keydown', handleEscClose);
        return () => document.removeEventListener('keydown', handleEscClose);
    }, [
        isOpen,
        isDeleteConfirmOpen,
        confirmOpen,
        isUnsavedConfirmOpen,
        isRestoreDraftConfirmOpen,
        isProductDemandCreateConfirmOpen,
        isConvertToCustomerqaOpen,
        isFollowUpDrawerOpen,
        previewFile,
        errorConfirmOpen,
        isHeaderTitleEditing,
        handleAttemptClose
    ]);

    const handleRestoreDraft = () => {
        if (!draftToRestore) return;
        setFormData(draftToRestore);
        setHasUnsavedChanges(true);
        setIsRestoreDraftConfirmOpen(false);
        setDraftToRestore(null);
    };

    const handleSkipRestoreDraft = () => {
        setIsRestoreDraftConfirmOpen(false);
        setDraftToRestore(null);
    };

    const resolveTicketSelectionPayload = (
        baseTicketIds: string[],
        baseTicketTitles: string[],
        nextTicketIdsRaw: string[]
    ) => {
        const baseIds = (baseTicketIds || []).map((id) => String(id || '').trim()).filter(Boolean);
        const baseTitles = baseTicketTitles || [];
        const nextTicketIds = Array.from(new Set((nextTicketIdsRaw || []).map((id) => String(id || '').trim()).filter(Boolean)));
        const baseTitleById = new Map<string, string>();
        baseIds.forEach((id, idx) => {
            const title = String(baseTitles[idx] || '').trim();
            if (title) baseTitleById.set(id, title);
        });
        const ticketTitleById = new Map<string, string>();
        (tickets || []).forEach((row) => {
            const id = String(row?.id || '').trim();
            const title = String(row?.title || '').trim();
            if (!id) return;
            ticketTitleById.set(id, title || baseTitleById.get(id) || id);
        });
        const nextTicketTitles = nextTicketIds.map((id) => ticketTitleById.get(id) || baseTitleById.get(id) || id);
        return { ticketIds: nextTicketIds, ticketTitles: nextTicketTitles };
    };

    const handleTicketBulkSelection = async (nextTicketIdsRaw: string[]) => {
        let updatedFormData: Partial<RDTask> = formData;
        hasUserInitiatedChangeRef.current = true;
        setFormDataByUser((prev) => {
            const payload = resolveTicketSelectionPayload(
                prev.ticketIds || [],
                prev.ticketTitles || [],
                nextTicketIdsRaw
            );
            updatedFormData = {
                ...prev,
                ticketIds: payload.ticketIds,
                ticketTitles: payload.ticketTitles
            };
            return updatedFormData;
        });

        if (initialTask) {
            try {
                const safeEnvUserPassword = (() => {
                    const value = (updatedFormData as any)?.envUserPassword;
                    if (value == null || typeof value === 'string') return value;
                    return undefined;
                })();
                const taskToSave: Partial<RDTask> & { id: string } = {
                    id: String(initialTask.id),
                    ticketIds: (updatedFormData.ticketIds || []).map((id) => String(id)),
                    ticketTitles: (updatedFormData.ticketTitles || []).map((title) => String(title || '')),
                    ...(safeEnvUserPassword !== undefined ? { envUserPassword: safeEnvUserPassword } : {})
                };
                const savedTask = await api.updateRDTask(taskToSave as RDTask);
                reportUsage('RD_PROJECTS', 'task_edit');
                onSave(savedTask);
            } catch (error) {
                console.error('Failed to auto-save ticket selection:', error);
            }
        }
    };

    const handleTicketSelection = async (ticket: Ticket, isCurrentlySelected: boolean) => {
        const nextIds = isCurrentlySelected
            ? (formData.ticketIds || []).filter((id) => String(id) !== String(ticket.id))
            : [...(formData.ticketIds || []), ticket.id];
        await handleTicketBulkSelection(nextIds.map((id) => String(id)));
    };


    const handleAttachmentsChange = async (newAttachments: string[]) => {
        setFormDataByUser(prev => ({
            ...prev,
            attachments: newAttachments
        }));

        if (initialTask) {
            try {
                const taskToSave = {
                    ...initialTask,
                    ...formData,
                    attachments: newAttachments
                };
                // Ensure we are saving a valid RDTask object
                const savedTask = await api.updateRDTask(taskToSave as RDTask);
                reportUsage('RD_PROJECTS', 'task_edit');
                onSave(savedTask);
            } catch (e) {
                console.error(e);
            }
        }
    };

    const handleSubmit = async (e?: React.SyntheticEvent, skipProductDemandConfirm = false) => {
        if (e) e.preventDefault();
        const normalizedTitle = stripTaskTitlePrefix(String(formData.title || '')).trim();
        if (!normalizedTitle) {
            showNotification(t('rdtask.validation.titleRequired'), 'error');
            return;
        }
        if (!formData.productLineId) {
            showNotification(t('rdtask.validation.productLineRequired'), 'error');
            return;
        }
        const isProductDemandCreate = !initialTask && formData.category === 'Product Demand';
        if (isProductDemandCreate && !skipProductDemandConfirm) {
            setIsProductDemandCreateConfirmOpen(true);
            return;
        }

        setIsSaving(true);
        try {
            let savedTask: RDTask;
            if (initialTask) {
                savedTask = await api.updateRDTask({
                    ...initialTask,
                    ...formData,
                    id: initialTask.id
                } as RDTask);
                reportUsage('RD_PROJECTS', 'task_edit');
            } else {
                const prefixedTitle = `${getTaskTitlePrefix(formData.category)}${normalizedTitle}`;
                const payload = { ...formData, title: prefixedTitle };
                const rawPid = payload.parentId;
                if (!rawPid || typeof rawPid !== 'string' || rawPid === '[object Object]' || rawPid.length > 36) {
                    delete payload.parentId;
                }
                savedTask = await api.createRDTask(payload);
                reportUsage('RD_PROJECTS', 'task_create');
            }
            const agentType = String(formData.assigneeAgentType || '').trim();
            const agentName = String(formData.assigneeAgentName || '').trim();
            if (agentType && agentName) {
                setRdtaskAgentAssigneeRecord(savedTask.id, {
                    agentType: agentType as VibeCodeAgentConfig['agentType'],
                    agentName
                });
            } else {
                setRdtaskAgentAssigneeRecord(savedTask.id, null);
            }
            onSave(savedTask);
            clearLocalDraft();
            onClose();
        } catch (error) {
            console.error("Failed to save task", error);
            setErrorConfirmMessage(error instanceof Error ? error.message : String(error));
            setErrorConfirmOpen(true);
        } finally {
            setIsSaving(false);
        }
    };

    const handlePersistSelectedEnvironment = async (envAddress: string) => {
        if (!initialTask?.id) return;
        const normalizedAddress = String(envAddress || '').trim();
        try {
            const savedTask = await api.updateRDTask({
                id: initialTask.id,
                envServerAddress: normalizedAddress || null,
                envBackendBranch: '',
                envFrontendBranch: '',
                envExtensionBaseBranch: '',
                envExtensionBizBranch: '',
                envBrowserVersionMac: '',
                envBrowserVersionWindows: '',
                envExtensionBaseVersion: '',
                envExtensionBizVersion: '',
                envUserAccount: '',
                envUserPassword: ''
            } as RDTask);
            onSave(mergeLocalFormMetaIntoTaskForParent({
                ...formData,
                envServerAddress: normalizedAddress,
                envBackendBranch: '',
                envFrontendBranch: '',
                envExtensionBaseBranch: '',
                envExtensionBizBranch: '',
                envBrowserVersionMac: '',
                envBrowserVersionWindows: '',
                envExtensionBaseVersion: '',
                envExtensionBizVersion: '',
                envUserAccount: '',
                envUserPassword: ''
            }, savedTask));
        } catch (error) {
            console.error('Failed to persist selected QA environment:', error);
            showNotification(
                (error as Error)?.message || t('rdtask.drawer.environment.persistFailed') || 'Failed to save selected environment.',
                'error'
            );
        }
    };

    const handleConfirmProductDemandCreate = () => {
        setIsProductDemandCreateConfirmOpen(false);
        handleSubmit(undefined, true);
    };

    const handleDelete = () => {
        if (initialTask && onDelete) {
            setIsDeleteConfirmOpen(true);
        }
    };

    const handleRichTextImageClick = (e: React.MouseEvent<HTMLDivElement>, fallbackName: string) => {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'IMG') return;
        const image = target as HTMLImageElement;
        if (!image.src) return;
        setPreviewFile({
            url: image.src,
            name: image.alt || fallbackName,
            type: 'image/*'
        });
    };
    const handleFollowUpContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
        handleRichTextImageClick(e, t('rdtask.drawer.richTextImage.followUp'));
    };
    const handleReadonlyDetailContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
        handleRichTextImageClick(e, t('rdtask.drawer.richTextImage.taskDescription'));
    };
    const handleHeaderTitleBlur = async () => {
        setIsHeaderTitleEditing(false);
        if (!initialTask || isEditing) return;

        const nextTitle = String(formData.title || '').trim();
        const currentTitle = String(initialTask.title || '').trim();
        if (!nextTitle) {
            setFormData((prev) => ({ ...prev, title: initialTask.title || '' }));
            return;
        }
        if (nextTitle === currentTitle) return;

        try {
            setIsAutoSaving(true);
            const savedTask = await api.updateRDTask({
                ...initialTask,
                ...formData,
                title: nextTitle
            } as RDTask);
            reportUsage('RD_PROJECTS', 'task_edit');
            onSave(savedTask);
            setFormData((prev) => ({ ...prev, title: savedTask.title || nextTitle }));
        } catch (error) {
            console.error('Failed to save title update', error);
            setFormData((prev) => ({ ...prev, title: initialTask.title || '' }));
        } finally {
            setIsAutoSaving(false);
        }
    };
    const handleHeaderTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleHeaderTitleBlur();
        } else if (e.key === 'Escape') {
            if (!isEditing && initialTask) {
                setFormData((prev) => ({ ...prev, title: initialTask.title || '' }));
            }
            setIsHeaderTitleEditing(false);
        }
    };
    const handleQuickStatusChange = async (nextStatus: RDTask['status']) => {
        if (!initialTask || currentStatus === nextStatus) return;
        const previousStatus = currentStatus;

        setQuickStatusSaving(nextStatus);
        setFormData((prev) => ({ ...prev, status: nextStatus }));
        try {
            const savedTask = await api.updateRDTaskStatus(String(initialTask.id), String(nextStatus));
            reportUsage('RD_PROJECTS', 'task_edit');
            onSave(savedTask);
            setFormData((prev) => ({ ...prev, status: savedTask.status || nextStatus }));
        } catch (error) {
            console.error('Failed to quick update task status', error);
            setFormData((prev) => ({ ...prev, status: previousStatus }));
        } finally {
            setQuickStatusSaving(null);
        }
    };

    const translatePromptToChinese = async (englishPrompt: string, preferredProvider?: string) => {
        const sourcePrompt = String(englishPrompt || '').trim();
        if (!sourcePrompt) return '';
        const provider = String(preferredProvider || '').trim()
            || String((await api.getActiveAiModel().catch(() => null))?.provider || '').trim();
        if (!provider) return '';
        const result = await api.sendAiChat(provider, [
            {
                role: 'system',
                content: t('rdtask.drawer.ai.translateCodingPrompt.systemMessage')
            },
            {
                role: 'user',
                content: sourcePrompt
            }
        ]);
        return String(result?.content || '').trim();
    };

    const loadDispatchPromptModels = async () => {
        const [active, allConfigs] = await Promise.all([
            api.getActiveAiModel().catch(() => null),
            api.getAiConfigs().catch(() => [])
        ]);
        const available = (Array.isArray(allConfigs) ? allConfigs : [])
            .filter((item: any) => item?.hasKey)
            .map((item: any) => ({
                provider: String(item?.provider || '').trim(),
                modelName: String(item?.modelName || '').trim(),
                hasKey: Boolean(item?.hasKey)
            }))
            .filter((item: { provider: string }) => Boolean(item.provider));
        const activeModel = active
            ? {
                provider: String(active?.provider || '').trim(),
                modelName: String(active?.modelName || '').trim()
            }
            : null;
        setDispatchPromptAvailableModels(available);
        const currentProvider = String(dispatchPromptActiveModel?.provider || '').trim().toLowerCase();
        const matchedCurrent = currentProvider
            ? available.find((item: { provider: string }) => String(item.provider || '').trim().toLowerCase() === currentProvider)
            : null;
        const nextModel = matchedCurrent
            || activeModel
            || (available[0] ? { provider: available[0].provider, modelName: available[0].modelName } : null);
        setDispatchPromptActiveModel(nextModel);
        return nextModel;
    };

    const generateDispatchPrompt = async (task: RDTask, preferredProvider?: string) => {
        setIsDispatchPromptLoading(true);
        setDispatchPromptError('');
        setDispatchPromptText('');
        setDispatchPromptChineseText('');
        setDispatchPromptChineseError('');
        setDispatchPromptUsedProvider('');
        setDispatchPromptUsedModelName('');

        const plCtx = dispatchProductLineCtxFromDrawer(initialTask, formData, project);
        const linesForResolve = await api.getProductLines().catch(() => []);
        const resolvedProductLine = dispatchPromptResolvedProductLine
            || await resolveDispatchProductLineWithAi(task, linesForResolve, plCtx);
        const requirementText = buildDispatchRequirementText(task, resolvedProductLine.name);
        const instructionResult = await api.convertQARunnerRequirementToInstruction({
            productLineId: resolvedProductLine.id || undefined,
            productLineName: resolvedProductLine.name || undefined,
            requirementText,
            aiProvider: String(preferredProvider || '').trim() || undefined
        });

        const generatedPrompt = String(instructionResult?.aiCodingInstruction || '').trim();
        if (!generatedPrompt) {
            throw new Error(t('rdtask.drawer.dispatchPrompt.emptyFromAi'));
        }

        setDispatchPromptText(generatedPrompt);
        setDispatchPromptProductLineName(
            String(instructionResult?.productLineName || resolvedProductLine.name || t('common.none')).trim()
        );
        setDispatchPromptHasAiProperty(Boolean(resolvedProductLine.hasAiCodingProperty));
        const usedProvider = String(instructionResult?.usedProvider || preferredProvider || '').trim();
        const usedModelName = String(instructionResult?.usedModelName || '').trim();
        setDispatchPromptUsedProvider(usedProvider);
        setDispatchPromptUsedModelName(usedModelName);
        try {
            const translatedPrompt = await translatePromptToChinese(generatedPrompt, usedProvider || preferredProvider);
            if (translatedPrompt) {
                setDispatchPromptChineseText(translatedPrompt);
            } else {
                setDispatchPromptChineseError(t('rdtask.drawer.dispatchPrompt.translationUnavailable'));
            }
        } catch {
            setDispatchPromptChineseError(t('rdtask.drawer.dispatchPrompt.translationFailed'));
        }
    };

    const dispatchRdtaskWithPrompt = async (task: RDTask, aiCodingInstruction: string) => {
        const canCreateLocalJob = Boolean(window?.rdtaskJobs?.createJob);
        if (!canCreateLocalJob && window?.desktopRunner?.status) {
            try {
                const runnerStatus = await window.desktopRunner.status();
                if (runnerStatus?.started === false) {
                    throw new Error(t('rdtask.drawer.dispatchDesktopRunnerOffline'));
                }
            } catch {
                // Non-fatal status probe errors should not block dispatch.
            }
        }

        const taskId = String(task.id || '').trim() || `rdt_${Date.now()}`;
        const requirements = [String(task.description || '').trim()].filter(Boolean);
        const acceptanceCriteria = [String(task.expectation || '').trim()].filter(Boolean);
        const payload = {
            id: taskId,
            title: String(task.title || '').trim() || taskId,
            description: String(task.description || '').trim() || undefined,
            expectation: String(task.expectation || '').trim() || undefined,
            taskCategory: String(task.category || '').trim() || undefined,
            rdtaskStatus: String(task.status || '').trim() || undefined,
            priority: String(task.priority || 'Medium'),
            createdAt: task.createdAt || new Date().toISOString(),
            productLine: {
                id: String(
                    formData.productLineId
                    || (task as any)?.productLineId
                    || (project as any)?.productLineId
                    || ''
                ).trim() || undefined,
                name: String(
                    formData.productLineName
                    || (task as any)?.productLineName
                    || (project as any)?.productLineName
                    || ''
                ).trim() || undefined
            },
            requirements,
            acceptanceCriteria,
            constraints: [],
            aiCodingInstruction: String(aiCodingInstruction || '').trim() || undefined,
            vibeAgentType: String(formData.assigneeAgentType || '').trim() || undefined,
            vibeAgentName: String(formData.assigneeAgentName || '').trim() || undefined,
            userId: user?.id != null ? String(user.id) : undefined,
            operator: {
                id: user?.id != null ? String(user.id) : undefined,
                name: String(user?.name || user?.email || '').trim() || undefined,
                email: String(user?.email || '').trim() || undefined
            }
        };

        let dispatchResult: any = null;
        if (canCreateLocalJob) {
            dispatchResult = await window.rdtaskJobs.createJob(payload);
        } else {
            dispatchResult = await api.dispatchQARdtaskJob(payload);
        }

        setIsMoreActionsOpen(false);
        showNotification(t('rdtask.drawer.dispatchDesktopJobSuccess'), 'success');

        if (!canCreateLocalJob && dispatchResult?.task?.runnerOnlineAtDispatch === false) {
            showNotification(t('rdtask.drawer.dispatchDesktopRunnerNotActiveWarning'), 'warning');
        }

    };

    const handleDispatchRdtask = async () => {
        if (!initialTask) return;
        try {
            setIsDispatchPromptModalOpen(true);
            setIsDispatchPromptLoading(false);
            setDispatchPromptError('');
            setDispatchPromptText('');
            setDispatchPromptChineseText('');
            setDispatchPromptChineseError('');
            setDispatchPromptUsedProvider('');
            setDispatchPromptUsedModelName('');
            setDispatchPromptResolvedProductLine(null);
            setShowDispatchPromptModelSelector(false);
            const lines = (productLines.length > 0 ? productLines : await api.getProductLines().catch(() => [])) || [];
            const resolvedProductLine = await resolveDispatchProductLineWithAi(
                initialTask,
                lines,
                dispatchProductLineCtxFromDrawer(initialTask, formData, project)
            );
            setDispatchPromptResolvedProductLine(resolvedProductLine);
            setDispatchPromptProductLineName(String(resolvedProductLine.name || t('common.none')).trim());
            setDispatchPromptHasAiProperty(Boolean(resolvedProductLine.hasAiCodingProperty));
            await loadDispatchPromptModels();
        } catch (error) {
            console.error('Failed to prepare desktop rdtask prompt:', error);
            setDispatchPromptError(
                (error as Error)?.message || t('rdtask.drawer.dispatchPrompt.generateFailed')
            );
            setDispatchPromptText('');
        } finally {
            setIsDispatchingRdtask(false);
            setIsDispatchPromptLoading(false);
        }
    };

    const handleRegenerateDispatchPrompt = async () => {
        if (!initialTask) return;
        try {
            await generateDispatchPrompt(initialTask, String(dispatchPromptActiveModel?.provider || '').trim());
        } catch (error) {
            console.error('Failed to regenerate desktop rdtask prompt:', error);
            setDispatchPromptError(
                (error as Error)?.message || t('rdtask.drawer.dispatchPrompt.generateFailed')
            );
            setDispatchPromptText('');
            setDispatchPromptChineseText('');
        } finally {
            setIsDispatchPromptLoading(false);
        }
    };

    const handleConfirmDispatchWithPrompt = async () => {
        if (!initialTask) return;
        const confirmedPrompt = String(dispatchPromptText || '').trim();
        if (!confirmedPrompt) {
            setDispatchPromptError(t('rdtask.drawer.dispatchPrompt.empty'));
            return;
        }
        try {
            setIsDispatchingRdtask(true);
            await dispatchRdtaskWithPrompt(initialTask, confirmedPrompt);
            setIsDispatchPromptModalOpen(false);
        } catch (error) {
            console.error('Failed to dispatch desktop rdtask job:', error);
            showNotification((error as Error)?.message || t('rdtask.drawer.dispatchDesktopJobFailed'), 'error');
        } finally {
            setIsDispatchingRdtask(false);
        }
    };

    // ─── Workflow Dispatch Helpers ──────────────────────────────
    /** Base for automation v1 callbacks: POST .../branch | /state | /link */
    const resolveAutomationV1RdTaskBase = (taskId: string) => {
        const envBase = String(import.meta.env?.VITE_API_BASE_URL || '').trim();
        const root = envBase ? envBase.replace(/\/$/, '') : '';
        if (root) {
            return `${root}/automation/v1/rd-tasks/${encodeURIComponent(taskId)}`;
        }
        if (typeof window !== 'undefined') {
            return `${window.location.origin}/api/automation/v1/rd-tasks/${encodeURIComponent(taskId)}`;
        }
        return `/api/automation/v1/rd-tasks/${encodeURIComponent(taskId)}`;
    };

    const buildParamsMd = (task: RDTask, resolvedPL: { id: string; name: string; hasAiCodingProperty: boolean; logoUrl: string }, opts: { command: string; steps?: string; skipSteps?: string; stopAfter?: string }) => {
        const title = String(task?.title || '').trim();
        const description = stripRichTextToPlain(task?.description, { preserveLineBreaks: true });
        const expectation = stripRichTextToPlain(task?.expectation, { preserveLineBreaks: true });
        const category = String(task?.category || '').trim();
        const status = String(task?.status || '').trim();
        const taskId = String(task?.id || '').trim();
        const v1Base = resolveAutomationV1RdTaskBase(taskId);
        const automationSecret = resolveAutomationSecretForDispatch();
        const opId = user?.id != null ? String(user.id) : '';
        const opName = String(user?.name || user?.email || '').trim();
        const opEmail = String(user?.email || '').trim();
        const lines: string[] = [
            '# Params',
            '',
            `command: ${opts.command}`,
        ];
        if (opts.steps) lines.push(`steps: ${opts.steps}`);
        if (opts.skipSteps) lines.push(`skip_steps: ${opts.skipSteps}`);
        if (opts.stopAfter) lines.push(`stop_after: ${opts.stopAfter}`);
        lines.push('', '## Task Meta', '', `- id: ${taskId}`, `- title: ${title}`, `- category: ${category}`, `- status: ${status}`, `- priority: ${String(task?.priority || 'Medium')}`, `- product_line: ${resolvedPL.name || '-'}`);
        lines.push(
            '',
            '## operator',
            '',
            `- id: ${opId || '-'}`,
            `- name: ${opName || '-'}`,
            `- email: ${opEmail || '-'}`,
            '',
            '## callbacks (v1)',
            '| id | url | method | payload | desc |',
            '|----|-----|--------|---------|------|',
            `| branch | ${v1Base}/branch | POST | {"branch":"\${branch}"} | 回传 Cursor 分支 |`,
            `| state | ${v1Base}/state | POST | {"taskStatus":"Developing","workflowProgress":"S07 ..."} 二选一或同时 | 任务状态 / 流程进度 |`,
            `| link_prd | ${v1Base}/link | POST | {"kind":"PRD_DESIGN","url":"\${url}"} | PRD 飞书链接 |`,
            `| link_doc | ${v1Base}/link | POST | {"kind":"FRONTEND_DESIGN|BACKEND_DESIGN|TEST_CASE|BUSINESS_FLOW|DB_DESIGN","url":"\${url}"} | 设计/用例/流程/库表文档 |`,
            `| links | ${v1Base}/links | GET | — | 查询 PRD 与各设计文档链接 |`,
            '| auth | (all) | — | 使用下方 `Automation secret` 作为 Header（与 `server/constants/automationApiSecret.js` 内置值一致） | |',
            '',
            '## Automation secret',
            `x-automation-secret: ${automationSecret}`,
            '(override: client/.env.local → VITE_AUTOMATION_API_SECRET)',
            '',
            '## curl 示例（branch）',
            `curl -sS -X POST "${v1Base}/branch" -H "Content-Type: application/json" -H "x-automation-secret: ${automationSecret}" -d '{"branch":"feature/your-branch"}'`,
        );
        if (description) lines.push('', '## Description', '', description);
        if (expectation) lines.push('', '## Expectation', '', expectation);
        return lines.join('\n');
    };

    const getWorkflowStepsAndSkips = () => {
        if (workflowFlowTemplate === 'custom') {
            const selectedSteps = ALL_STEPS.filter(s => workflowCustomSteps.has(s.id)).map(s => s.id);
            const hasS07 = workflowCustomSteps.has('S07');
            return { steps: selectedSteps.join(','), skipSteps: undefined, stopAfter: hasS07 ? 'S07' : undefined };
        }
        const tpl = FLOW_TEMPLATES[workflowFlowTemplate];
        return { steps: tpl?.steps, skipSteps: tpl?.skipSteps, stopAfter: tpl?.stopAfter };
    };

    const rebuildWorkflowPreview = useCallback(() => {
        const anchorTask = workflowExternalTask ?? initialTask;
        if (!anchorTask || !workflowResolvedProductLine) return;
        const { steps, skipSteps, stopAfter } = getWorkflowStepsAndSkips();
        const md = buildParamsMd(anchorTask, workflowResolvedProductLine, {
            command: workflowCommand,
            steps,
            skipSteps,
            stopAfter,
        });
        setWorkflowPromptText(md);
     
    }, [workflowExternalTask, initialTask, workflowResolvedProductLine, workflowCommand, workflowFlowTemplate, workflowCustomSteps]);

    useEffect(() => {
        if (isWorkflowModalOpen) rebuildWorkflowPreview();
    }, [isWorkflowModalOpen, rebuildWorkflowPreview]);

    const dispatchRdtaskWithParamsMd = async (task: RDTask, paramsMd: string, channel: 'cli' | 'local' = 'cli') => {
        const taskId = String(task.id || '').trim() || `rdt_${Date.now()}`;
        const payload = {
            id: taskId,
            title: String(task.title || '').trim() || taskId,
            description: String(task.description || '').trim() || undefined,
            expectation: String(task.expectation || '').trim() || undefined,
            taskCategory: String(task.category || '').trim() || undefined,
            rdtaskStatus: String(task.status || '').trim() || undefined,
            priority: String(task.priority || 'Medium'),
            createdAt: task.createdAt || new Date().toISOString(),
            productLine: {
                id: String(formData.productLineId || (task as any)?.productLineId || (project as any)?.productLineId || '').trim() || undefined,
                name: String(formData.productLineName || (task as any)?.productLineName || (project as any)?.productLineName || '').trim() || undefined,
            },
            requirements: [String(task.description || '').trim()].filter(Boolean),
            acceptanceCriteria: [String(task.expectation || '').trim()].filter(Boolean),
            constraints: [],
            paramsMd,
            vibeAgentType: String(formData.assigneeAgentType || '').trim() || undefined,
            vibeAgentName: String(formData.assigneeAgentName || '').trim() || undefined,
            userId: user?.id != null ? String(user.id) : undefined,
            operator: {
                id: user?.id != null ? String(user.id) : undefined,
                name: String(user?.name || user?.email || '').trim() || undefined,
                email: String(user?.email || '').trim() || undefined
            }
        };
        if (channel === 'local') {
            if (!window?.rdtaskJobs?.createJob) {
                throw new Error(t('rdtask.drawer.dispatch.localRequiresDesktopShell'));
            }
            return window.rdtaskJobs.createJob(payload);
        }
        return api.dispatchQARdtaskJob(payload);
    };

    const prepareWorkflowAgenticWorkspaceOptions = useCallback(async () => {
        setWorkflowAgenticWorkspaceMode('new');
        setWorkflowSelectedAgenticWorkspaceId('');
        setWorkflowAgenticWorkspaceSelectionError('');
        setWorkflowAgenticWorkspaceLoadError('');
        setWorkflowAgenticWorkspaceLoading(true);
        try {
            const rows = await api.listAgenticWorkspaces();
            const activeRows = (Array.isArray(rows) ? rows : []).filter((ws) => String(ws.status || '').toLowerCase() === 'active');
            setWorkflowExistingAgenticWorkspaces(activeRows);
            setWorkflowAgenticWorkspaceMode(activeRows.length > 0 ? 'existing' : 'new');
        } catch (error) {
            console.error('Failed to load agentic workspaces for workflow dispatch:', error);
            setWorkflowExistingAgenticWorkspaces([]);
            setWorkflowAgenticWorkspaceLoadError(
                t('rdtask.drawer.dispatch.agenticWorkspaceLoadFailed') || 'Failed to load existing agentic workspaces.'
            );
        } finally {
            setWorkflowAgenticWorkspaceLoading(false);
        }
    }, [t]);

    const handleDispatchWorkflow = async () => {
        setWorkflowExternalTask(null);
        if (!initialTask) return;
        const ctx = dispatchProductLineCtxFromDrawer(initialTask, formData, project);
        const resolved = await resolveDispatchProductLineWithAi(initialTask, productLines, ctx);
        await prepareWorkflowAgenticWorkspaceOptions();
        setWorkflowResolvedProductLine(resolved);
        setWorkflowProductLineName(resolved.name);
        setWorkflowPromptError('');
        setWorkflowFlowTemplate('full');
        setWorkflowCustomSteps(buildDefaultCustomSteps());
        setWorkflowCommand('#prd');
        setIsWorkflowModalOpen(true);
    };

    const openWorkflowDispatchWithTask = useCallback(async (task: RDTask) => {
        try {
            const rawLines = await api.getProductLines();
            const linesList = Array.isArray(rawLines) ? rawLines : [];
            setProductLines(linesList);
            const ctx = dispatchProductLineCtxFromDrawer(task, formData, project);
            const resolved = await resolveDispatchProductLineWithAi(task, linesList, ctx);
            await prepareWorkflowAgenticWorkspaceOptions();
            setWorkflowExternalTask(task);
            setWorkflowResolvedProductLine(resolved);
            setWorkflowProductLineName(resolved.name);
            setWorkflowPromptError('');
            setWorkflowFlowTemplate('full');
            setWorkflowCustomSteps(buildDefaultCustomSteps());
            setWorkflowCommand('#prd');
            setIsWorkflowModalOpen(true);
        } catch (e) {
            console.error('openWorkflowDispatchWithTask failed', e);
            showNotification(t('rdtask.drawer.dispatchDesktopJobFailed'), 'error');
        }
     
    }, [formData, project, showNotification, t, prepareWorkflowAgenticWorkspaceOptions]);

    const handleConfirmDispatchWorkflow = async () => {
        const anchorTask = workflowExternalTask ?? initialTask;
        if (!anchorTask) return;
        const md = String(workflowPromptText || '').trim();
        if (!md) {
            setWorkflowPromptError(t('rdtask.drawer.dispatch.paramsMdEmpty'));
            return;
        }
        try {
            setIsDispatchingRdtask(true);
            const mdWithSecret = injectAutomationSecretIntoParamsMd(md);
            const result = await dispatchRdtaskWithParamsMd(anchorTask, mdWithSecret, 'cli');
            setIsWorkflowModalOpen(false);
            showNotification(t('rdtask.drawer.dispatchDesktopJobSuccess'), 'success');
            if ((result as any)?.task?.runnerOnlineAtDispatch === false) {
                showNotification(t('rdtask.drawer.dispatchDesktopRunnerNotActiveWarning'), 'warning');
            }
        } catch (error) {
            console.error('Failed to dispatch workflow:', error);
            showNotification((error as Error)?.message || t('rdtask.drawer.dispatchDesktopJobFailed'), 'error');
        } finally {
            setIsDispatchingRdtask(false);
        }
    };

    const handleConfirmDispatchWorkflowLocal = async () => {
        const anchorTask = workflowExternalTask ?? initialTask;
        if (!anchorTask) return;
        const md = String(workflowPromptText || '').trim();
        if (!md) {
            setWorkflowPromptError(t('rdtask.drawer.dispatch.paramsMdEmpty'));
            return;
        }
        try {
            setIsDispatchingRdtask(true);
            const mdWithSecret = injectAutomationSecretIntoParamsMd(md);
            const createResult = await dispatchRdtaskWithParamsMd(anchorTask, mdWithSecret, 'local');
            const jobFilePath = String((createResult as { filePath?: string })?.filePath || '').trim();
            let cursorStarted = false;
            if (
                jobFilePath
                && typeof window !== 'undefined'
                && typeof window.rdtaskJobs?.startInCursor === 'function'
            ) {
                try {
                    const cr = await window.rdtaskJobs.startInCursor({
                        filePath: jobFilePath,
                        userId: user?.id != null ? String(user.id) : undefined,
                        reuseWindow: true,
                    });
                    cursorStarted = Boolean((cr as { started?: boolean })?.started);
                    if (!cursorStarted && (cr as { reason?: string })?.reason === 'CURSOR_COMMAND_NOT_CONFIGURED') {
                        showNotification(t('rdtask.jobs.startNoCommand'), 'warning');
                    }
                } catch (cursorErr) {
                    console.error('startInCursor after local dispatch:', cursorErr);
                    showNotification(
                        (cursorErr as Error)?.message || t('rdtask.jobs.startFailed'),
                        'warning'
                    );
                }
            }
            setIsWorkflowModalOpen(false);
            if (cursorStarted) {
                showNotification(t('rdtask.drawer.dispatch.localQueuedOpenedCursor'), 'success');
            } else {
                showNotification(t('rdtask.drawer.dispatchDesktopJobSuccess'), 'success');
            }
        } catch (error) {
            console.error('Failed to dispatch workflow (local):', error);
            showNotification((error as Error)?.message || t('rdtask.drawer.dispatchDesktopJobFailed'), 'error');
        } finally {
            setIsDispatchingRdtask(false);
        }
    };

    const handleDispatchAgenticWorkspaceFromWorkflow = async () => {
        const anchorTask = workflowExternalTask ?? initialTask;
        if (!anchorTask) return;
        const md = String(workflowPromptText || '').trim();
        if (!md) {
            setWorkflowPromptError(t('rdtask.drawer.dispatch.paramsMdEmpty'));
            return;
        }
        const workspaceName = String(anchorTask.title || '').trim() || `RDTask-${String(anchorTask.id || Date.now())}`;
        const productLineId = String(
            workflowResolvedProductLine?.id
            || formData.productLineId
            || (anchorTask as any)?.productLineId
            || (project as any)?.productLineId
            || ''
        ).trim();
        const selectedWorkspaceId = String(workflowSelectedAgenticWorkspaceId || '').trim();

        try {
            setIsCreatingAgenticWorkspaceFromWorkflow(true);
            setWorkflowAgenticWorkspaceSelectionError('');
            let codeAgentId = '';
            const agentType = String(formData.assigneeAgentType || '').trim().toLowerCase();
            const agentName = String(formData.assigneeAgentName || '').trim().toLowerCase();
            const allAgents = (assigneeAgents.length > 0
                ? assigneeAgents
                : ((await api.listVibeCodeAgents().catch(() => [])) as VibeCodeAgentConfig[]))
                .filter(Boolean);
            const matchedAgent = allAgents.find((row) => (
                (agentType && String(row.agentType || '').trim().toLowerCase() === agentType)
                && (!agentName || String(row.agentName || '').trim().toLowerCase() === agentName)
            )) || allAgents.find((row) => (
                agentName && String(row.agentName || '').trim().toLowerCase() === agentName
            ));
            codeAgentId = String((matchedAgent as any)?.id || '').trim();

            if (workflowAgenticWorkspaceMode === 'existing') {
                if (!selectedWorkspaceId) {
                    setWorkflowAgenticWorkspaceSelectionError(
                        t('rdtask.drawer.dispatch.agenticWorkspaceSelectRequired') || 'Please select an existing agentic workspace.'
                    );
                    return;
                }
                await api.createAgenticTask(selectedWorkspaceId, {
                    title: workspaceName,
                    instruction: md,
                });
                setIsWorkflowModalOpen(false);
                showNotification(
                    t('rdtask.drawer.dispatch.agenticWorkspaceTaskCreateSuccess') || 'Task dispatched to selected agentic workspace.',
                    'success'
                );
                navigate(`/agentic-workspace/${selectedWorkspaceId}?tab=TASKS`);
                return;
            }

            const created = await api.createAgenticWorkspace({
                name: workspaceName,
                description: md,
                productLineId: productLineId || undefined,
                codeAgentId: codeAgentId || undefined,
            });
            if (created?.id) {
                await api.createAgenticTask(String(created.id), {
                    title: workspaceName,
                    instruction: md,
                });
            }
            setIsWorkflowModalOpen(false);
            showNotification(t('rdtask.drawer.dispatch.agenticWorkspaceCreateSuccess') || 'Agentic workspace created.', 'success');
            if (created?.id) {
                navigate(`/agentic-workspace/${created.id}?tab=TASKS`);
            }
        } catch (error) {
            console.error('Failed to create agentic workspace from workflow:', error);
            showNotification(
                (error as Error)?.message
                    || (workflowAgenticWorkspaceMode === 'existing'
                        ? t('rdtask.drawer.dispatch.agenticWorkspaceTaskCreateFailed')
                        : t('rdtask.drawer.dispatch.agenticWorkspaceCreateFailed'))
                    || 'Failed to create agentic workspace.',
                'error'
            );
        } finally {
            setIsCreatingAgenticWorkspaceFromWorkflow(false);
        }
    };

    const handleOpenCursorWithBranchPolicy = async (
        requireCursorBranch: boolean,
        promptOverride?: string,
    ) => {
        if (!initialTask?.id) {
            showNotification(t('rdtask.drawer.openCursor.needTask'), 'warning');
            return;
        }
        const task = initialTask;
        const cursorBranch = (task as any)?.cursorBranch || (task as any)?.cursor_branch || null;
        if (requireCursorBranch && !cursorBranch) {
            showNotification(t('rdtask.drawer.openCursor.needBranch'), 'warning');
            return;
        }

        const useWorkflowPreview = promptOverride !== undefined;
        let prompt: string;
        if (useWorkflowPreview) {
            prompt = String(promptOverride).trim();
            if (!prompt) {
                showNotification(t('rdtask.drawer.openCursor.workflowPreviewEmpty'), 'warning');
                return;
            }
        } else {
            const title = String(task?.title || '').trim();
            const description = stripRichTextToPlain(task?.description, { preserveLineBreaks: true });
            const expectation = stripRichTextToPlain(task?.expectation, { preserveLineBreaks: true });
            const prdUrl = `${window.location.origin}/api/automation/v1/rd-tasks/${task.id}/link`;
            const secretHeader = resolveAutomationSecretForDispatch();

            const headline = cursorBranch
                ? `# 继续工作（分支：${cursorBranch}）`
                : t('rdtask.drawer.openCursor.promptHeadlineNoBranch');
            const intro = cursorBranch
                ? '请在当前分支上，基于以下任务继续工作。'
                : t('rdtask.drawer.openCursor.promptIntroNoBranch');

            prompt = [
                headline,
                '',
                intro,
                '',
                '---',
                '',
                '### 1、分支名称回传url',
                '（继续工作，跳过）',
                '',
                '### 2、飞书文档回传url',
                '```',
                `curl -X POST "${prdUrl}" -H "Content-Type: application/json" -H "x-automation-secret: ${secretHeader}" -d '{"kind":"PRD_DESIGN","url":"<PRD文档URL>"}'`,
                '```',
                '',
                '### 3、小球小球 #prd',
                '',
                '### 4、任务描述',
                `**标题**：${title}`,
                t('rdtask.drawer.openCursor.prompt.metaLine')
                    .replace('{category}', String(task?.category || ''))
                    .replace('{priority}', String(task?.priority || '')),
                '',
                description || t('rdtask.drawer.openCursor.noDescription'),
                ...(expectation ? ['', t('rdtask.drawer.openCursor.prompt.expectationHeading'), expectation] : []),
            ].join('\n');
        }

        setIsOpeningCursor(true);
        try {

            const BRIDGE = 'http://127.0.0.1:9960';

            const injectBody: Record<string, unknown> = {
                text: prompt,
                submit: false,
                createIfNotExist: false,
                stashIfDirty: true,
                taskId: String(task.id),
            };
            if (cursorBranch) {
                injectBody.branch = cursorBranch;
            }

            const bridgeInject = async () => {
                const ac = new AbortController();
                const timeoutId = window.setTimeout(() => ac.abort(), 5000);
                try {
                    const res = await fetch(`${BRIDGE}/inject?sync=true`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(injectBody),
                        signal: ac.signal,
                    });
                    if (!res.ok) throw new Error(`Bridge inject failed: ${res.status}`);
                } finally {
                    window.clearTimeout(timeoutId);
                }
            };

            // 1) Bridge 已连接 → 直接注入
            try {
                await bridgeInject();
                showNotification(t('rdtask.drawer.openCursor.sentSuccess'), 'success');
                return;
            } catch { /* Bridge 不通，走下面的打开流程 */ }

            // 2) Bridge 不通 → 先复制 prompt，再打开 Cursor 项目
            try { await navigator.clipboard.writeText(prompt); } catch {}

            const projectPath = await resolveProjectPath(task);
            if (projectPath) {
                const a = document.createElement('a');
                a.href = `cursor://file/${projectPath}?forceNewWindow=true`;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => a.remove(), 100);
            }

            // 3) 等 Bridge 就绪后注入
            for (let i = 0; i < 15; i++) {
                await new Promise(r => setTimeout(r, 2000));
                try {
                    await bridgeInject();
                    showNotification(t('rdtask.drawer.openCursor.sentSuccess'), 'success');
                    return;
                } catch { /* 继续重试 */ }
            }

            showNotification(t('rdtask.drawer.openCursor.clipboardFallback'), 'info');
        } catch (err: any) {
            showNotification(err?.message || t('rdtask.drawer.openCursor.failed'), 'error');
        } finally {
            setIsOpeningCursor(false);
        }
    };

    const handleOpenCursor = async () => { await handleOpenCursorWithBranchPolicy(true); };

    const handleOpenCursorFromWorkflowModal = async () => {
        await handleOpenCursorWithBranchPolicy(false, workflowPromptText);
    };

    const resolveProjectPath = async (task: any): Promise<string> => {
        try {
            const projects = await api.listQARunnerLocalProjects();
            const plName = String(task?.productLineName || task?.product_line_name || '').trim();
            if (!plName || !projects?.length) return '';
            const match = projects.find((p: any) => String(p.productLine || '').trim() === plName);
            return match?.projectPath ? String(match.projectPath) : '';
        } catch { return ''; }
    };

    const handleConvertIssueToProductDemand = async () => {
        if (!initialTask) return;
        const currentCategory = String(formData.category || initialTask.category || '').trim().toLowerCase();
        const isIssueCategory = currentCategory === 'issue' || currentCategory === 'application issue';
        if (!isIssueCategory) return;

        try {
            setIsConvertingIssueToProductDemand(true);
            const savedTask = await api.updateRDTask({
                ...initialTask,
                ...formData,
                category: 'Product Demand',
                productRequirementId: ''
            } as RDTask);
            reportUsage('RD_PROJECTS', 'task_edit');
            onSave(savedTask);
            setFormData((prev) => ({
                ...prev,
                category: savedTask.category || 'Product Demand',
                productRequirementId: savedTask.productRequirementId || prev.productRequirementId || ''
            }));
            showNotification(
                t('rdtask.drawer.convertIssueToProductDemandSuccess')
                || 'Converted to Product Demand and linked to product requirement.',
                'success'
            );
        } catch (error) {
            console.error('Failed to convert issue task to product demand:', error);
            showNotification(
                (error as Error)?.message
                || t('rdtask.drawer.convertIssueToProductDemandFailed')
                || 'Failed to convert task to Product Demand.',
                'error'
            );
        } finally {
            setIsConvertingIssueToProductDemand(false);
        }
    };

    const confirmDelete = () => {
        if (initialTask && onDelete) {
            onDelete(initialTask.id);
            clearLocalDraft();
            onClose();
        }
    };

    const isDetailDrawer = Boolean(initialTask);
    const detailPanelTab: 'tickets' | 'followup' | 'attachments' | 'environments' =
        activeTab === 'tickets' || activeTab === 'attachments' || activeTab === 'followup' || activeTab === 'environments'
            ? activeTab
            : 'followup';

    const currentDesignDocUrl = useMemo(() => {
        if (activeDetailSubTab === 'OVERVIEW') return '';
        if (activeDetailSubTab === 'PRD_DESIGN') return formData.prdLink || '';
        return designDocs.find(d => d.docType === activeDetailSubTab)?.docUrl || '';
    }, [activeDetailSubTab, designDocs, formData.prdLink]);
    return {
        project,
        projectProp,
        t,
        navigate,
        user,
        isSidebarCollapsed,
        handleAttemptClose,
        remoteStaleBanner,
        handleLoadRemoteTaskLatest,
        isDetailDrawer,
        isHeaderTitleEditing,
        setIsHeaderTitleEditing,
        setIsEditing,
        headerTitleInputRef,
        formData,
        setFormDataByUser,
        handlePersistSelectedEnvironment,
        handleHeaderTitleBlur,
        handleHeaderTitleKeyDown,
        hasIteration,
        selectedIterationName,
        isAutoSaving,
        isEditing,
        onDelete,
        initialTask,
        isMoreActionsOpen,
        setIsMoreActionsOpen,
        setIsConvertToCustomerqaOpen,
        handleDispatchRdtask,
        handleDelete,
        moreActionsRef,
        activeTab,
        setActiveTab,
        activeDetailSubTab,
        setActiveDetailSubTab,
        currentDesignDocUrl,
        detailPanelTab,
        members,
        assigneeAgents,
        assigneeSource,
        setAssigneeSource,
        customers,
        tickets,
        allTasks,
        childTasks,
        loadingChildTasks,
        productLineDropdownRef,
        productLines,
        loadingProductLines,
        isProductLineDropdownOpen,
        setIsProductLineDropdownOpen,
        markProductLinePickedByUser,
        clearProductLineSelection,
        productFeatures,
        qaModules,
        loadingQaModules,
        selectedPrdDoc,
        prdDocuments,
        productRequirementsForPicker,
        loadingProductRequirementsForPicker,
        needsProductRequirementPicker,
        productRequirementReadonlyLabel,
        activeLinkWarnings,
        getLinkWarningLabel,
        loadingIterations,
        iterations,
        iterationsForPicker,
        markIterationPickedByUser,
        currentStatus,
        handleInputChange,
        selectedProductLine,
        selectedProductLineName,
        selectedAssignee,
        selectedAssigneeName,
        selectedBlockedByTaskLabel,
        readonlyCustomers,
        dueDateText,
        quickStatusSaving,
        handleQuickStatusChange,
        getStatusLabel,
        handleReadonlyDetailContentClick,
        isTicketDropdownOpen,
        setIsTicketDropdownOpen,
        ticketDropdownRef,
        handleTicketBulkSelection,
        handleTicketSelection,
        followUps,
        loadingFollowUps,
        openFollowUpDrawer,
        handleDeleteFollowUp,
        handleFollowUpContentClick,
        showEnvUserPassword,
        setShowEnvUserPassword,
        handleAttachmentsChange,
        setPreviewFile,
        handleSubmit,
        flushPendingAutosave,
        isSaving,
        isDispatchingRdtask,
        isDispatchPromptModalOpen,
        setIsDispatchPromptModalOpen,
        isDispatchPromptLoading,
        dispatchPromptResolvedProductLine,
        dispatchPromptProductLineName,
        dispatchPromptHasAiProperty,
        dispatchPromptModelSelectorRef,
        showDispatchPromptModelSelector,
        setShowDispatchPromptModelSelector,
        dispatchPromptAvailableModels,
        dispatchPromptActiveModel,
        setDispatchPromptActiveModel,
        dispatchPromptUsedProvider,
        dispatchPromptUsedModelName,
        dispatchPromptError,
        dispatchPromptText,
        setDispatchPromptText,
        dispatchPromptChineseError,
        dispatchPromptChineseText,
        handleRegenerateDispatchPrompt,
        handleConfirmDispatchWithPrompt,
        isDeleteConfirmOpen,
        setIsDeleteConfirmOpen,
        confirmDelete,
        confirmOpen,
        setConfirmOpen,
        confirmAction,
        confirmMessage,
        errorConfirmOpen,
        setErrorConfirmOpen,
        errorConfirmMessage,
        isUnsavedConfirmOpen,
        setIsUnsavedConfirmOpen,
        handleConfirmDiscardChanges,
        isRestoreDraftConfirmOpen,
        handleRestoreDraft,
        handleSkipRestoreDraft,
        isProductDemandCreateConfirmOpen,
        setIsProductDemandCreateConfirmOpen,
        handleConfirmProductDemandCreate,
        previewFile,
        isConvertToCustomerqaOpen,
        convertTaskPayload,
        isFollowUpDrawerOpen,
        setIsFollowUpDrawerOpen,
        editingFollowUp,
        handleSaveFollowUp,
        isOpeningCursor,
        handleOpenCursor,
        handleOpenCursorFromWorkflowModal,
        isConvertingIssueToProductDemand,
        handleConvertIssueToProductDemand,
        onCreateSubtask,
        // Workflow dispatch
        isWorkflowModalOpen,
        setIsWorkflowModalOpen,
        workflowPromptText,
        setWorkflowPromptText,
        workflowPromptError,
        workflowProductLineName,
        workflowResolvedProductLine,
        workflowFlowTemplate,
        setWorkflowFlowTemplate: setWorkflowFlowTemplate as React.Dispatch<React.SetStateAction<string>>,
        workflowCustomSteps,
        setWorkflowCustomSteps,
        workflowCommand,
        setWorkflowCommand: setWorkflowCommand as React.Dispatch<React.SetStateAction<string>>,
        handleDispatchWorkflow,
        openWorkflowDispatchWithTask,
        handleConfirmDispatchWorkflow,
        handleConfirmDispatchWorkflowLocal,
        handleDispatchAgenticWorkspaceFromWorkflow,
        isCreatingAgenticWorkspaceFromWorkflow,
        workflowAgenticWorkspaceMode,
        setWorkflowAgenticWorkspaceMode,
        workflowExistingAgenticWorkspaces,
        workflowSelectedAgenticWorkspaceId,
        setWorkflowSelectedAgenticWorkspaceId,
        workflowAgenticWorkspaceLoading,
        workflowAgenticWorkspaceLoadError,
        workflowAgenticWorkspaceSelectionError,
        ALL_STEPS,
        STEP_GROUP_KEYS,
        FLOW_TEMPLATES: FLOW_TEMPLATES as Record<string, { labelKey: string; steps?: string; skipSteps?: string; stopAfter?: string; descKey: string }>,
    };
}
