import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Boxes, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { BrowserWorkflowRecordingDetail, BrowserWorkflowRecordingSummary, CustomerDirectoryMember, ProductLine, ProductRequirement, QATestCase, QATestStepAssertionBundle, QATestStepWorkflowFilterParamOverride, QATestStepWorkflowRecordingRef, RDTask, SalesMember, Ticket } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import UiButton from '../uicontrols/UiButton';
import ReplayStatusPopup, { type ReplayStatusEntry } from '../uicontrols/ReplayStatusPopup';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import { resolvePrivateOssPreviewUrl } from '../uicontrols/PrivateOssFilePreview';
import TestCaseDetailDrawer from './drawers/TestCaseDetailDrawer';
import TestCaseStepDrawer from './drawers/TestCaseStepDrawer';
import RequirementPickerDrawer from '../uicontrols/RequirementPickerDrawer';
import RDTaskPickerDrawer from '../uicontrols/RDTaskPickerDrawer';
import TicketPickerDrawer from '../uicontrols/TicketPickerDrawer';
import TestCaseHeaderActionBar from './shared/TestCaseHeaderActionBar';
import TestStepRecordModeModal from './shared/TestStepRecordModeModal';
import TestCaseTabStrip from './shared/TestCaseTabStrip';
import TestCaseDetailsTab from './tabs/test-case-detail/TestCaseDetailsTab';
import TestCaseTestStepsTab from './tabs/test-case-detail/TestCaseTestStepsTab';
import TestCaseWorkflowTab from './tabs/test-case-detail/TestCaseWorkflowTab';
import TestCaseLinkedRequirementsTab from './tabs/test-case-detail/TestCaseLinkedRequirementsTab';
import TestCaseLinkedRdTasksTab from './tabs/test-case-detail/TestCaseLinkedRdTasksTab';
import TestCaseLinkedTicketsTab from './tabs/test-case-detail/TestCaseLinkedTicketsTab';
import { useQATestCaseDetailState } from './hooks/useQATestCaseDetailState';
import {
    buildReplayAssertionOverridesForStep,
    buildQaStepSourceIdentity,
    buildReplayFilterParamOverridesMap,
    buildReplayRouteStepOverridesForStep,
    extractWorkflowFilterParams,
    normalizeStepWorkflowAssertionBundle,
    normalizeStepWorkflowAssertionOverridesByStep,
    normalizeStepWorkflowRouteStepOverrides,
    normalizeStepWorkflowFilterParamOverrides,
    normalizeStepWorkflowRecordings,
    resolveActiveWorkflowRecordingId,
    WorkflowFilterParam,
    WorkflowRecordingSelectOption,
    WorkflowStepCardTab
} from './step-workflow/workflowUtils';
import { createStepWorkflowActions } from './step-workflow/stepWorkflowActions';

const defaultCase: Partial<QATestCase> = {
    title: '',
    priority: 'Level 3',
    caseStatus: 'PendingReview',
    productLineId: null,
    productPage: null,
    featureName: null,
    qaModuleId: null,
    qaResourceMenuRef: null,
    testCaseType: null,
    applicablePhase: [],
    preconditions: '',
    caseNotes: '',
    testSteps: [],
    automationScript: {
        fileName: '',
        fileUrl: '',
        filePath: '',
        script: '',
        modelProvider: '',
        modelName: '',
        generatedAt: ''
    },
    tags: [],
    linkedProductRequirementIds: [],
    linkedRdTaskIds: [],
    linkedTicketIds: []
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

const stripCasePrefix = (value: string) => value.replace(/^CASE\s*-\s*/i, '').trim();
const withCasePrefix = (value: string) => {
    const normalized = stripCasePrefix(value);
    return normalized ? `CASE - ${normalized}` : '';
};
const stripHtml = (value?: string) => {
    if (!value) return '';
    return value
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const getStatusBadgeClass = (status?: string | null) => {
    const normalized = String(status || '').toLowerCase();
    if (normalized.includes('done') || normalized.includes('pass') || normalized.includes('closed')) {
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (normalized.includes('fail') || normalized.includes('reject') || normalized.includes('error')) {
        return 'bg-red-50 text-red-700 border-red-200';
    }
    if (normalized.includes('block') || normalized.includes('pending')) {
        return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (normalized.includes('progress') || normalized.includes('testing')) {
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    return 'bg-gray-100 text-gray-700 border-gray-200';
};

const getPriorityBadgeClass = (priority?: string | null) => {
    if (priority === 'Level 1') return 'bg-red-100 text-red-800 border-red-200';
    if (priority === 'Level 2') return 'bg-orange-100 text-orange-800 border-orange-200';
    if (priority === 'Level 4') return 'bg-gray-100 text-gray-700 border-gray-200';
    if (priority === 'Level 5') return 'bg-gray-50 text-gray-600 border-gray-200';
    return 'bg-yellow-100 text-yellow-800 border-yellow-200';
};

const getCaseStatusBadgeClass = (caseStatus?: string | null) => {
    if (caseStatus === 'Normal') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (caseStatus === 'Blocked') return 'bg-red-100 text-red-800 border-red-200';
    if (caseStatus === 'Researching') return 'bg-blue-100 text-blue-800 border-blue-200';
    return 'bg-amber-100 text-amber-800 border-amber-200';
};

type StepRelayStatusValue = 'queued' | 'running' | 'completed' | 'failed';

type StepRelayState = {
    clientRequestId: string;
    status: StepRelayStatusValue;
    updatedAt?: string | null;
    message?: string;
    kind?: 'record' | 'replay';
    assertionSummary?: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        requiredFailures: number;
    } | null;
    assertionReport?: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        requiredFailures: number;
        rules?: Array<{
            id: string;
            status: 'passed' | 'failed' | 'skipped';
            required: boolean;
            message: string;
            observed?: unknown;
        }>;
    } | null;
};

type StepRecordMode = 'manual' | 'agentic';

type RecordModeContext = {
    target: 'new' | 'existing';
    stepIndex?: number;
};

const isStepRelayTerminal = (status: StepRelayStatusValue) =>
    status === 'completed' || status === 'failed';

const normalizeRelayStatus = (rawStatus?: string, exitCode?: number | null): StepRelayStatusValue => {
    const normalized = String(rawStatus || '').trim().toLowerCase();
    if (normalized === 'completed') return Number(exitCode || 0) === 0 ? 'completed' : 'failed';
    if (normalized === 'failed') return 'failed';
    if (normalized === 'running') return 'running';
    return 'queued';
};

const waitMs = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const formatRelayStatusLabel = (status: StepRelayStatusValue) => {
    if (status === 'queued') return 'Queued';
    if (status === 'running') return 'Running';
    if (status === 'completed') return 'Completed';
    return 'Failed';
};

const stringifyAssertionBundle = (bundle?: QATestStepAssertionBundle) =>
    JSON.stringify(
        bundle || { assertionsVersion: 1, assertions: [] },
        null,
        2
    );

const DATABASE_ASSERTION_PRESET_BUNDLE: QATestStepAssertionBundle = {
    assertionsVersion: 1,
    assertions: [
        {
            id: 'db-exists-check',
            type: 'database',
            dbType: 'mysql',
            databaseLink: 'mysql://db.internal:3306/product_db',
            dbCredentialRef: 'qa/mysql/product-db',
            query: "SELECT id FROM customers WHERE name = 'ACME New' LIMIT 1",
            resultMode: 'exists',
            operator: 'equals',
            expected: 1,
            required: true
        }
    ]
};

const buildRandomFilterOverrideValue = (param: WorkflowFilterParam): string | boolean => {
    if (param.kind === 'toggle') return Math.random() >= 0.5;
    const stamp = Date.now().toString().slice(-6);
    const token = Math.random().toString(36).slice(2, 7);
    const idText = String(param.id || '').toLowerCase();
    const nameText = String(param.name || '').toLowerCase();
    if (idText.includes('email') || nameText.includes('email')) {
        return `qa_${token}@example.test`;
    }
    if (idText.includes('phone') || nameText.includes('phone') || idText.includes('mobile') || nameText.includes('mobile')) {
        return `188${Math.floor(Math.random() * 90000000 + 10000000)}`;
    }
    if (idText.includes('count') || idText.includes('qty') || idText.includes('num') || nameText.includes('count') || nameText.includes('quantity')) {
        return `${Math.floor(Math.random() * 90 + 10)}`;
    }
    const base = String(param.defaultValue || param.name || param.id || 'value')
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 20)
        || 'value';
    return `${base}_${stamp}_${token}`;
};

const QATestCaseDetailPage: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTabRaw = String(searchParams.get('tab') || '');
    const activeTab: 'details' | 'testSteps' | 'workflow' | 'linkedRequirements' | 'linkedRdTasks' | 'linkedTickets' =
        activeTabRaw === 'details'
            || activeTabRaw === 'testSteps'
            || activeTabRaw === 'workflow'
            || activeTabRaw === 'linkedRequirements'
            || activeTabRaw === 'linkedRdTasks'
            || activeTabRaw === 'linkedTickets'
            ? activeTabRaw
            : 'details';
    const returnQATab = searchParams.get('qaTab') || 'testcases';
    const returnInventoryId = searchParams.get('inventoryId') || '';
    const caseNavIds = useMemo(
        () => String(searchParams.get('caseNav') || '')
            .split(',')
            .map((value) => String(value || '').trim())
            .filter(Boolean),
        [searchParams]
    );
    const currentCaseNavIndex = useMemo(
        () => (id ? caseNavIds.findIndex((caseId) => caseId === id) : -1),
        [caseNavIds, id]
    );
    const prevCaseId = currentCaseNavIndex > 0 ? caseNavIds[currentCaseNavIndex - 1] : null;
    const nextCaseId = currentCaseNavIndex >= 0 && currentCaseNavIndex < caseNavIds.length - 1
        ? caseNavIds[currentCaseNavIndex + 1]
        : null;
    const isReadonly = searchParams.get('readonly') === '1';
    const backUrl = isReadonly && returnQATab === 'inventory' && returnInventoryId
        ? `/qa/inventory/${encodeURIComponent(returnInventoryId)}?tab=testCases`
        : `/qa?tab=${encodeURIComponent(returnQATab)}`;
    const handleBack = () => {
        navigate(backUrl);
    };
    const navigateToSiblingCase = (targetCaseId: string | null) => {
        if (!targetCaseId) return;
        const nextParams = new URLSearchParams(searchParams);
        navigate(`/qa/${encodeURIComponent(targetCaseId)}?${nextParams.toString()}`);
    };

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [errorDialog, setErrorDialog] = useState<{ isOpen: boolean; title: string; message: string }>({
        isOpen: false,
        title: '',
        message: ''
    });
    const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
    const [isStepDrawerOpen, setIsStepDrawerOpen] = useState(false);
    const [editingStepIndex, setEditingStepIndex] = useState<number | null>(null);
    const [stepDrawerTab, setStepDrawerTab] = useState<'details' | 'workflow'>('details');
    const [workflowSideTab, setWorkflowSideTab] = useState<'filters' | 'assertions'>('filters');
    const [stepForm, setStepForm] = useState<{
        stepDescription: string;
        expectedResult: string;
        notes: string;
        workflowRecordings: QATestStepWorkflowRecordingRef[];
        activeWorkflowRecordingId: string;
        workflowFilterParamOverrides: QATestStepWorkflowFilterParamOverride[];
        workflowAssertionOverrides?: QATestStepAssertionBundle;
        workflowAssertionOverridesByStep?: NonNullable<QATestCase['testSteps']>[number]['workflowAssertionOverridesByStep'];
        workflowRouteStepOverrides?: NonNullable<QATestCase['testSteps']>[number]['workflowRouteStepOverrides'];
    }>({
        stepDescription: '',
        expectedResult: '',
        notes: '',
        workflowRecordings: [],
        activeWorkflowRecordingId: '',
        workflowFilterParamOverrides: [],
        workflowAssertionOverrides: undefined,
        workflowAssertionOverridesByStep: [],
        workflowRouteStepOverrides: []
    });
    const [workflowAssertionInput, setWorkflowAssertionInput] = useState<string>(stringifyAssertionBundle());
    const [workflowAssertionInputError, setWorkflowAssertionInputError] = useState<string>('');
    const [stepRelayByIndex, setStepRelayByIndex] = useState<Record<number, StepRelayState>>({});
    const [stoppingRecordStepByIndex, setStoppingRecordStepByIndex] = useState<Record<number, boolean>>({});
    const [isReplayStatusPopupOpen, setIsReplayStatusPopupOpen] = useState(false);
    const [isRecordModePopupOpen, setIsRecordModePopupOpen] = useState(false);
    const [recordModeSelection, setRecordModeSelection] = useState<StepRecordMode>('manual');
    const [recordModeContext, setRecordModeContext] = useState<RecordModeContext | null>(null);
    const [recordModeDraftOperation, setRecordModeDraftOperation] = useState('');
    const [recordModeDraftExpectedResult, setRecordModeDraftExpectedResult] = useState('');
    const [recordModeOperationError, setRecordModeOperationError] = useState('');
    const [recordModeExpectedResultError, setRecordModeExpectedResultError] = useState('');
    const [stepWorkflowLoading, setStepWorkflowLoading] = useState(false);
    const [stepWorkflowRows, setStepWorkflowRows] = useState<BrowserWorkflowRecordingSummary[]>([]);
    const [workflowDetailLoading, setWorkflowDetailLoading] = useState(false);
    const [workflowDetail, setWorkflowDetail] = useState<BrowserWorkflowRecordingDetail | null>(null);
    const [caseWorkflowDetailsByRecordingId, setCaseWorkflowDetailsByRecordingId] = useState<Record<string, BrowserWorkflowRecordingDetail>>({});
    const [caseWorkflowLoadingRecordingIds, setCaseWorkflowLoadingRecordingIds] = useState<string[]>([]);
    const [workflowStepCardTabByKey, setWorkflowStepCardTabByKey] = useState<Record<string, WorkflowStepCardTab>>({});
    const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
    const [imagePreviewUrl, setImagePreviewUrl] = useState('');
    const [imagePreviewAlt, setImagePreviewAlt] = useState('');
    const [isLinkRequirementDrawerOpen, setIsLinkRequirementDrawerOpen] = useState(false);
    const [isLinkRdTaskDrawerOpen, setIsLinkRdTaskDrawerOpen] = useState(false);
    const [isLinkTicketDrawerOpen, setIsLinkTicketDrawerOpen] = useState(false);
    const [form, setForm] = useState<Partial<QATestCase>>(defaultCase);
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const [rdTasks, setRdTasks] = useState<RDTask[]>([]);
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [productLineIds, setProductLineIds] = useState<string[]>([]);
    const [productLineLogoLoadFailed, setProductLineLogoLoadFailed] = useState(false);
    const [rdTasksLoaded, setRdTasksLoaded] = useState(false);
    const loadedLinkedRequirementIdsRef = useRef<Set<string>>(new Set());
    const loadedLinkedTicketIdsRef = useRef<Set<string>>(new Set());
    const requirementsCatalogLoadedRef = useRef(false);
    const ticketsCatalogLoadedRef = useRef(false);

    const isNew = !id || id === 'new';
    const normalizeLoadedCase = (testCase: Partial<QATestCase>): Partial<QATestCase> => ({
        ...defaultCase,
        ...testCase,
        priority: (testCase.priority || 'Level 3') as NonNullable<QATestCase['priority']>,
        applicablePhase: Array.isArray(testCase.applicablePhase)
            ? testCase.applicablePhase
            : (testCase.applicablePhase ? [testCase.applicablePhase as any] : []),
        title: stripCasePrefix(String(testCase.title || '')),
        caseNotes: String(testCase.caseNotes || ''),
        testSteps: Array.isArray(testCase.testSteps)
            ? testCase.testSteps.map((step, index) => ({
                ...step,
                stepNumber: Number(step.stepNumber || index + 1),
                workflowRecordings: normalizeStepWorkflowRecordings(step.workflowRecordings),
                activeWorkflowRecordingId: resolveActiveWorkflowRecordingId(step),
                workflowFilterParamOverrides: normalizeStepWorkflowFilterParamOverrides(step.workflowFilterParamOverrides),
                workflowAssertionOverrides: normalizeStepWorkflowAssertionBundle(step.workflowAssertionOverrides),
                workflowAssertionOverridesByStep: normalizeStepWorkflowAssertionOverridesByStep(step.workflowAssertionOverridesByStep),
                workflowRouteStepOverrides: normalizeStepWorkflowRouteStepOverrides(step.workflowRouteStepOverrides)
            }))
            : [],
        tags: Array.isArray(testCase.tags) ? testCase.tags : [],
        linkedProductRequirementIds: testCase.linkedProductRequirementIds || [],
        linkedRdTaskIds: testCase.linkedRdTaskIds || [],
        linkedTicketIds: testCase.linkedTicketIds || [],
        automationScript: {
            ...(defaultCase.automationScript || {}),
            ...(testCase.automationScript || {})
        }
    });

    useEffect(() => {
        let mounted = true;
        const load = async () => {
            try {
                setLoading(true);
                setCaseWorkflowDetailsByRecordingId({});
                setCaseWorkflowLoadingRecordingIds([]);
                setRdTasksLoaded(false);
                loadedLinkedRequirementIdsRef.current = new Set();
                loadedLinkedTicketIdsRef.current = new Set();
                requirementsCatalogLoadedRef.current = false;
                ticketsCatalogLoadedRef.current = false;
                setRequirements([]);
                setTickets([]);
                const lines = await api.getProductLines();
                if (!mounted) return;
                setProductLines(Array.isArray(lines) ? lines : []);

                if (!isNew && id) {
                    const testCase = await api.getQATestCaseById(id);
                    if (!mounted) return;
                    setForm(normalizeLoadedCase(testCase));
                    const plId = String(testCase.productLineId || '').trim();
                    setProductLineIds(plId ? [plId] : []);

                    const linkedRdTaskIds = Array.isArray(testCase.linkedRdTaskIds) ? testCase.linkedRdTaskIds : [];
                    if (linkedRdTaskIds.length > 0) {
                        const linkedTasks = (await Promise.all(
                            linkedRdTaskIds.map((taskId) => api.getRDTaskById(String(taskId)).catch(() => null))
                        )).filter(Boolean) as RDTask[];
                        if (mounted) setRdTasks(linkedTasks);
                    } else {
                        setRdTasks([]);
                    }

                    const memberRows = await api.getCustomerDirectoryMembers();
                    if (mounted) setMembers(mapDirectoryMembersToSalesMembers(memberRows || []));
                } else {
                    setForm(defaultCase);
                    const directoryMembers = await api.getCustomerDirectoryMembers();
                    if (mounted) setMembers(mapDirectoryMembersToSalesMembers(directoryMembers || []));
                    setRdTasks([]);
                }
            } catch (error) {
                console.error('Failed loading QA test case detail:', error);
            } finally {
                if (mounted) setLoading(false);
            }
        };
        load();
        return () => { mounted = false; };
    }, [id]);

    useEffect(() => {
        if (rdTasksLoaded) return;
        if (activeTab !== 'linkedRdTasks' && !isLinkRdTaskDrawerOpen) return;
        let mounted = true;
        (async () => {
            try {
                const allTasks = await api.getRDTasks();
                if (mounted) {
                    setRdTasks(Array.isArray(allTasks) ? allTasks : []);
                    setRdTasksLoaded(true);
                }
            } catch (error) {
                console.error('Failed to load RD tasks for link tab:', error);
            }
        })();
        return () => { mounted = false; };
    }, [activeTab, isLinkRdTaskDrawerOpen, rdTasksLoaded]);

    useEffect(() => {
        const ids = (form.linkedProductRequirementIds || []).map((rid) => String(rid).trim()).filter(Boolean);
        if (ids.length === 0) return;
        const missing = ids.filter((rid) => !loadedLinkedRequirementIdsRef.current.has(rid));
        if (missing.length === 0) return;
        let cancelled = false;
        void (async () => {
            const rows = (await Promise.all(
                missing.map((rid) => api.getProductRequirement(rid).catch(() => null))
            )).filter(Boolean) as ProductRequirement[];
            if (cancelled) return;
            rows.forEach((r) => loadedLinkedRequirementIdsRef.current.add(String(r.id)));
            setRequirements((prev) => {
                const byId = new Map(prev.map((x) => [String(x.id), x]));
                rows.forEach((r) => byId.set(String(r.id), r));
                return Array.from(byId.values());
            });
        })();
        return () => { cancelled = true; };
    }, [form.linkedProductRequirementIds]);

    useEffect(() => {
        if (!isLinkRequirementDrawerOpen) return;
        if (requirementsCatalogLoadedRef.current) return;
        let cancelled = false;
        void (async () => {
            try {
                const reqs = await api.getProductRequirements();
                if (cancelled) return;
                const list = Array.isArray(reqs) ? reqs : [];
                requirementsCatalogLoadedRef.current = true;
                list.forEach((r: ProductRequirement) => loadedLinkedRequirementIdsRef.current.add(String(r.id)));
                setRequirements((prev) => {
                    const byId = new Map(prev.map((x) => [String(x.id), x]));
                    list.forEach((r: ProductRequirement) => byId.set(String(r.id), r));
                    return Array.from(byId.values());
                });
            } catch (error) {
                console.error('Failed to load product requirements catalog for link drawer:', error);
            }
        })();
        return () => { cancelled = true; };
    }, [isLinkRequirementDrawerOpen]);

    useEffect(() => {
        if (activeTab !== 'linkedTickets') return;
        const ids = (form.linkedTicketIds || []).map((tid) => String(tid).trim()).filter(Boolean);
        if (ids.length === 0) return;
        const missing = ids.filter((tid) => !loadedLinkedTicketIdsRef.current.has(tid));
        if (missing.length === 0) return;
        let cancelled = false;
        void (async () => {
            const rows = (await Promise.all(
                missing.map((tid) => api.getTicketById(tid).catch(() => null))
            )).filter(Boolean) as Ticket[];
            if (cancelled) return;
            rows.forEach((x) => loadedLinkedTicketIdsRef.current.add(String(x.id)));
            setTickets((prev) => {
                const byId = new Map(prev.map((x) => [String(x.id), x]));
                rows.forEach((x) => byId.set(String(x.id), x));
                return Array.from(byId.values());
            });
        })();
        return () => { cancelled = true; };
    }, [activeTab, form.linkedTicketIds]);

    useEffect(() => {
        if (!isLinkTicketDrawerOpen) return;
        if (ticketsCatalogLoadedRef.current) return;
        let cancelled = false;
        void (async () => {
            try {
                const tkts = await api.getTickets();
                if (cancelled) return;
                const list = Array.isArray(tkts) ? tkts : [];
                ticketsCatalogLoadedRef.current = true;
                list.forEach((x: Ticket) => loadedLinkedTicketIdsRef.current.add(String(x.id)));
                setTickets((prev) => {
                    const byId = new Map(prev.map((x) => [String(x.id), x]));
                    list.forEach((x: Ticket) => byId.set(String(x.id), x));
                    return Array.from(byId.values());
                });
            } catch (error) {
                console.error('Failed to load tickets catalog for link drawer:', error);
            }
        })();
        return () => { cancelled = true; };
    }, [isLinkTicketDrawerOpen]);

    useEffect(() => {
        setForm((prev) => ({
            ...prev,
            productLineId: productLineIds[0] || null,
        }));
    }, [productLineIds]);

    const setTab = (tab: 'details' | 'testSteps' | 'workflow' | 'linkedRequirements' | 'linkedRdTasks' | 'linkedTickets') => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', tab);
            return next;
        }, { replace: true });
    };

    const persistTestSteps = async (steps: NonNullable<QATestCase['testSteps']>) => {
        setForm((prev) => ({ ...prev, testSteps: steps }));
        if (isNew || !id) return;
        try {
            const updated = await api.updateQATestCase(id, { testSteps: steps });
            setForm((prev) => ({
                ...prev,
                testSteps: Array.isArray(updated.testSteps) ? updated.testSteps : steps
            }));
        } catch (error) {
            console.error('Failed to persist QA test steps:', error);
        }
    };

    const openWorkflowDetail = async (recordingId: string) => {
        const idValue = String(recordingId || '').trim();
        if (!idValue) {
            setWorkflowDetail(null);
            return;
        }
        setWorkflowDetailLoading(true);
        try {
            const detail = await api.getBrowserWorkflowRecordingById(
                idValue,
                user?.id != null ? String(user.id) : undefined
            );
            setWorkflowDetail(detail || null);
        } catch (error) {
            console.error('Failed to load browser workflow detail:', error);
            setWorkflowDetail(null);
        } finally {
            setWorkflowDetailLoading(false);
        }
    };

    const loadCurrentStepWorkflowRows = async () => {
        const query = stripHtml(stepForm.stepDescription || '').trim();
        const editingStep = editingStepIndex != null ? (form.testSteps || [])[editingStepIndex] : null;
        const editingStepNumber = Number(editingStep?.stepNumber || (editingStepIndex != null ? (editingStepIndex + 1) : 0));
        const sourceIdentity = buildQaStepSourceIdentity(id, editingStepNumber);
        if (!sourceIdentity && !query) {
            setStepWorkflowRows([]);
            return;
        }
        try {
            setStepWorkflowLoading(true);
            const rows = await api.listBrowserWorkflowRecordings({
                limit: 20,
                search: sourceIdentity ? undefined : query,
                sourceIdentity: sourceIdentity || undefined,
                userId: user?.id != null ? String(user.id) : undefined
            });
            if (sourceIdentity) {
                const exactRows = Array.isArray(rows) ? rows : [];
                if (exactRows.length > 0 || !query) {
                    setStepWorkflowRows(exactRows);
                    return;
                }
                const fallbackRows = await api.listBrowserWorkflowRecordings({
                    limit: 20,
                    search: query,
                    userId: user?.id != null ? String(user.id) : undefined
                });
                const normalizedQuery = query.toLowerCase();
                const filteredFallback = (Array.isArray(fallbackRows) ? fallbackRows : []).filter((row) => {
                    const desc = String(row?.taskDescription || '').trim().toLowerCase();
                    return desc.includes(normalizedQuery);
                });
                setStepWorkflowRows(filteredFallback);
                return;
            }
            const normalizedQuery = query.toLowerCase();
            const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
                const desc = String(row?.taskDescription || '').trim().toLowerCase();
                return desc.includes(normalizedQuery);
            });
            setStepWorkflowRows(filtered);
        } catch (error) {
            console.error('Failed to load step workflow recordings:', error);
            setStepWorkflowRows([]);
        } finally {
            setStepWorkflowLoading(false);
        }
    };

    const persistStepRelayState = (index: number, nextState: StepRelayState) => {
        setStepRelayByIndex((prev) => ({ ...prev, [index]: nextState }));
    };

    const applyWorkflowAssertionInput = (rawText: string) => {
        const text = String(rawText || '').trim();
        if (!text) {
            setWorkflowAssertionInputError('');
            setStepForm((prev) => ({ ...prev, workflowAssertionOverrides: undefined }));
            return;
        }
        try {
            const parsed = JSON.parse(text);
            const normalized = normalizeStepWorkflowAssertionBundle(parsed);
            setStepForm((prev) => ({ ...prev, workflowAssertionOverrides: normalized }));
            setWorkflowAssertionInputError('');
        } catch {
            setWorkflowAssertionInputError('Assertion JSON is invalid.');
        }
    };

    const applyDatabaseAssertionPreset = () => {
        const presetText = stringifyAssertionBundle(DATABASE_ASSERTION_PRESET_BUNDLE);
        setWorkflowAssertionInput(presetText);
        applyWorkflowAssertionInput(presetText);
    };

    const applyRandomFilterParams = () => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!recordingId || activeWorkflowFilterParams.length <= 0) return;
        const activeParamIds = new Set(activeWorkflowFilterParams.map((param) => String(param.id || '').trim()).filter(Boolean));
        if (activeParamIds.size <= 0) return;
        const now = new Date().toISOString();
        setStepForm((prev) => {
            const retained = normalizeStepWorkflowFilterParamOverrides(prev.workflowFilterParamOverrides).filter((entry) => !(
                String(entry.recordingId || '').trim() === recordingId
                && activeParamIds.has(String(entry.paramId || '').trim())
            ));
            const generated = activeWorkflowFilterParams.map((param) => ({
                recordingId,
                paramId: String(param.id || '').trim(),
                value: buildRandomFilterOverrideValue(param),
                updatedAt: now
            }));
            return {
                ...prev,
                workflowFilterParamOverrides: [...retained, ...generated]
            };
        });
    };

    const screenshotSrc = (ossKey?: string | null) => {
        if (!ossKey) return '';
        return resolvePrivateOssPreviewUrl({ filePath: ossKey }, String(user?.id || ''));
    };

    const openImagePreview = (url: string, alt: string) => {
        if (!url) return;
        setImagePreviewUrl(url);
        setImagePreviewAlt(alt);
        setImagePreviewOpen(true);
    };

    const closeImagePreview = () => {
        setImagePreviewOpen(false);
        setImagePreviewUrl('');
        setImagePreviewAlt('');
    };

    const priorityOptions: NonNullable<QATestCase['priority']>[] = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'];
    const testCaseTypeOptions: Array<{ value: NonNullable<QATestCase['testCaseType']>; labelKey: string }> = [
        { value: 'Unit Testing', labelKey: 'qa.option.testCaseType.unit' },
        { value: 'Interface Testing', labelKey: 'qa.option.testCaseType.interface' },
        { value: 'Functional Testing', labelKey: 'qa.option.testCaseType.functional' },
        { value: 'Performance Testing', labelKey: 'qa.option.testCaseType.performance' },
        { value: 'Security Testing', labelKey: 'qa.option.testCaseType.security' },
        { value: 'Compatibility Testing', labelKey: 'qa.option.testCaseType.compatibility' },
        { value: 'Reliability Testing', labelKey: 'qa.option.testCaseType.reliability' },
        { value: 'Others', labelKey: 'qa.option.testCaseType.others' }
    ];
    const resolveStepLinkedRecordingIds = (step: Partial<NonNullable<QATestCase['testSteps']>[number]> | null | undefined) => {
        const linkedIds = normalizeStepWorkflowRecordings(step?.workflowRecordings)
            .map((item) => String(item.recordingId || '').trim())
            .filter(Boolean);
        if (linkedIds.length > 0) return Array.from(new Set(linkedIds));
        const fallbackActiveId = String(resolveActiveWorkflowRecordingId(step) || '').trim();
        return fallbackActiveId ? [fallbackActiveId] : [];
    };
    const workflowTabRecordingIds = useMemo(
        () => Array.from(
            new Set(
                (form.testSteps || []).flatMap((step) => resolveStepLinkedRecordingIds(step))
            )
        ),
        [form.testSteps]
    );

    useEffect(() => {
        if (activeTab !== 'workflow') {
            setCaseWorkflowLoadingRecordingIds([]);
            return;
        }
        const missingIds = workflowTabRecordingIds.filter((recordingId) => !caseWorkflowDetailsByRecordingId[recordingId]);
        if (missingIds.length === 0) {
            setCaseWorkflowLoadingRecordingIds([]);
            return;
        }
        let cancelled = false;
        setCaseWorkflowLoadingRecordingIds(missingIds);

        void (async () => {
            const detailRows = await Promise.all(
                missingIds.map(async (recordingId) => {
                    try {
                        const detail = await api.getBrowserWorkflowRecordingById(
                            recordingId,
                            user?.id != null ? String(user.id) : undefined
                        );
                        return [recordingId, detail] as const;
                    } catch (error) {
                        console.error(`Failed to load linked workflow detail ${recordingId}:`, error);
                        return [recordingId, null] as const;
                    }
                })
            );
            if (cancelled) return;
            setCaseWorkflowDetailsByRecordingId((prev) => {
                const next = { ...prev };
                detailRows.forEach(([recordingId, detail]) => {
                    if (detail) next[recordingId] = detail;
                });
                return next;
            });
            setCaseWorkflowLoadingRecordingIds([]);
        })();

        return () => { cancelled = true; };
    }, [activeTab, workflowTabRecordingIds, caseWorkflowDetailsByRecordingId, user?.id]);

    const activeWorkflowFilterParams = useMemo(
        () => extractWorkflowFilterParams(workflowDetail),
        [workflowDetail]
    );
    const activeWorkflowOverrideMap = useMemo(
        () => buildReplayFilterParamOverridesMap(
            { workflowFilterParamOverrides: stepForm.workflowFilterParamOverrides },
            stepForm.activeWorkflowRecordingId
        ),
        [stepForm.workflowFilterParamOverrides, stepForm.activeWorkflowRecordingId]
    );
    const workflowRecordingSelectOptions = useMemo(() => {
        const merged = new Map<string, WorkflowRecordingSelectOption>();
        normalizeStepWorkflowRecordings(stepForm.workflowRecordings).forEach((item) => {
            const recordingId = String(item.recordingId || '').trim();
            if (!recordingId) return;
            merged.set(recordingId, {
                id: recordingId,
                taskDescription: String(item.taskDescription || '').trim(),
                linked: true,
                recordedAt: String(item.recordedAt || '').trim()
            });
        });
        (Array.isArray(stepWorkflowRows) ? stepWorkflowRows : []).forEach((row) => {
            const recordingId = String(row?.id || '').trim();
            if (!recordingId) return;
            const existing = merged.get(recordingId);
            merged.set(recordingId, {
                id: recordingId,
                taskDescription: String(row?.taskDescription || existing?.taskDescription || '').trim(),
                linked: existing?.linked === true,
                recordedAt: String(row?.createdAt || existing?.recordedAt || '').trim()
            });
        });
        return Array.from(merged.values()).sort((a, b) => {
            if (a.linked !== b.linked) return a.linked ? -1 : 1;
            return String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''));
        });
    }, [stepForm.workflowRecordings, stepWorkflowRows]);
    const activeWorkflowRecordingOption = useMemo(() => {
        const activeId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!activeId) return null;
        return workflowRecordingSelectOptions.find((item) => item.id === activeId) || null;
    }, [stepForm.activeWorkflowRecordingId, workflowRecordingSelectOptions]);

    const upsertWorkflowFilterParamOverride = (paramId: string, value: string | number | boolean | null) => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        const normalizedParamId = String(paramId || '').trim();
        if (!recordingId || !normalizedParamId) return;
        setStepForm((prev) => {
            const current = normalizeStepWorkflowFilterParamOverrides(prev.workflowFilterParamOverrides);
            const nextBase = current.filter((entry) => !(
                String(entry.recordingId || '').trim() === recordingId
                && String(entry.paramId || '').trim() === normalizedParamId
            ));
            const hasValue = typeof value === 'boolean'
                || (typeof value === 'number' && Number.isFinite(value))
                || String(value == null ? '' : value).trim().length > 0;
            if (!hasValue) {
                return { ...prev, workflowFilterParamOverrides: nextBase };
            }
            const normalizedValue = typeof value === 'boolean' || typeof value === 'number'
                ? value
                : String(value).trim();
            return {
                ...prev,
                workflowFilterParamOverrides: [
                    ...nextBase,
                    {
                        recordingId,
                        paramId: normalizedParamId,
                        value: normalizedValue,
                        updatedAt: new Date().toISOString()
                    }
                ]
            };
        });
    };

    const resolveWorkflowStepAssertionOverride = (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ): QATestStepAssertionBundle | undefined => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!recordingId) return undefined;
        const stepId = String(workflowStep?.id || '').trim();
        const stepOrder = Number.isFinite(Number(workflowStep?.stepOrder))
            ? Math.max(1, Math.floor(Number(workflowStep.stepOrder)))
            : index + 1;
        const rows = normalizeStepWorkflowAssertionOverridesByStep(stepForm.workflowAssertionOverridesByStep);
        if (stepId) {
            const byId = rows.find((entry) =>
                String(entry.recordingId || '').trim() === recordingId
                && String(entry.stepId || '').trim() === stepId
            );
            if (byId) return byId.assertions;
        }
        const byOrder = rows.find((entry) =>
            String(entry.recordingId || '').trim() === recordingId
            && Number(entry.stepOrder || 0) === stepOrder
        );
        return byOrder?.assertions;
    };

    const upsertWorkflowStepAssertionOverride = (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        assertions: QATestStepAssertionBundle | undefined
    ) => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!recordingId) return;
        const stepId = String(workflowStep?.id || '').trim();
        const stepOrder = Number.isFinite(Number(workflowStep?.stepOrder))
            ? Math.max(1, Math.floor(Number(workflowStep.stepOrder)))
            : index + 1;
        setStepForm((prev) => {
            const current = normalizeStepWorkflowAssertionOverridesByStep(prev.workflowAssertionOverridesByStep);
            const nextBase = current.filter((entry) => {
                if (String(entry.recordingId || '').trim() !== recordingId) return true;
                const entryStepId = String(entry.stepId || '').trim();
                if (stepId && entryStepId) return entryStepId !== stepId;
                return Number(entry.stepOrder || 0) !== stepOrder;
            });
            if (!assertions) {
                return {
                    ...prev,
                    workflowAssertionOverridesByStep: nextBase
                };
            }
            return {
                ...prev,
                workflowAssertionOverridesByStep: [
                    ...nextBase,
                    {
                        recordingId,
                        ...(stepId ? { stepId } : {}),
                        stepOrder,
                        assertions,
                        updatedAt: new Date().toISOString()
                    }
                ]
            };
        });
    };

    const resolveWorkflowStepRouteOverride = (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ) => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!recordingId) return undefined;
        const stepId = String(workflowStep?.id || '').trim();
        const stepOrder = Number.isFinite(Number(workflowStep?.stepOrder))
            ? Math.max(1, Math.floor(Number(workflowStep.stepOrder)))
            : index + 1;
        const rows = normalizeStepWorkflowRouteStepOverrides(stepForm.workflowRouteStepOverrides);
        if (stepId) {
            const byId = rows.find((entry) =>
                String(entry.recordingId || '').trim() === recordingId
                && String(entry.stepId || '').trim() === stepId
            );
            if (byId) return byId;
        }
        return rows.find((entry) =>
            String(entry.recordingId || '').trim() === recordingId
            && Number(entry.stepOrder || 0) === stepOrder
        );
    };

    const upsertWorkflowStepRouteOverride = (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        patch: { description?: string; deleted?: boolean }
    ) => {
        const recordingId = String(stepForm.activeWorkflowRecordingId || '').trim();
        if (!recordingId) return;
        const stepId = String(workflowStep?.id || '').trim();
        const stepOrder = Number.isFinite(Number(workflowStep?.stepOrder))
            ? Math.max(1, Math.floor(Number(workflowStep.stepOrder)))
            : index + 1;
        const description = String(patch?.description || '').trim().slice(0, 500);
        const deleted = patch?.deleted === true;
        setStepForm((prev) => {
            const current = normalizeStepWorkflowRouteStepOverrides(prev.workflowRouteStepOverrides);
            const nextBase = current.filter((entry) => {
                if (String(entry.recordingId || '').trim() !== recordingId) return true;
                const entryStepId = String(entry.stepId || '').trim();
                if (stepId && entryStepId) return entryStepId !== stepId;
                return Number(entry.stepOrder || 0) !== stepOrder;
            });
            if (!description && !deleted) {
                return { ...prev, workflowRouteStepOverrides: nextBase };
            }
            return {
                ...prev,
                workflowRouteStepOverrides: [
                    ...nextBase,
                    {
                        recordingId,
                        ...(stepId ? { stepId } : {}),
                        stepOrder,
                        ...(description ? { description } : {}),
                        ...(deleted ? { deleted: true } : {}),
                        updatedAt: new Date().toISOString()
                    }
                ]
            };
        });
    };

    const openCreateStepDrawer = () => {
        if (isReadonly) return;
        setEditingStepIndex(null);
        setStepDrawerTab('workflow');
        setWorkflowSideTab('filters');
        setStepForm({
            stepDescription: '',
            expectedResult: '',
            notes: '',
            workflowRecordings: [],
            activeWorkflowRecordingId: '',
            workflowFilterParamOverrides: [],
            workflowAssertionOverrides: undefined,
            workflowAssertionOverridesByStep: [],
            workflowRouteStepOverrides: []
        });
        setWorkflowDetail(null);
        setIsStepDrawerOpen(true);
    };

    const dispatchRecordModePopup = (context: RecordModeContext) => {
        if (isReadonly) return;
        if (context.target === 'existing') {
            const step = typeof context.stepIndex === 'number' ? (form.testSteps || [])[context.stepIndex] : null;
            if (!step) return;
            setRecordModeDraftOperation(stripHtml(step.stepDescription || '').trim());
            setRecordModeDraftExpectedResult(stripHtml(step.expectedResult || '').trim());
        } else {
            const nextStepNumber = (form.testSteps || []).length + 1;
            setRecordModeDraftOperation(`Recorded Workflow Step ${nextStepNumber}`);
            setRecordModeDraftExpectedResult('');
        }
        setRecordModeOperationError('');
        setRecordModeExpectedResultError('');
        setRecordModeSelection('manual');
        setRecordModeContext(context);
        setIsRecordModePopupOpen(true);
    };

    const handleRecordNewStepFromToolbar = async (
        recordMode: StepRecordMode = 'manual',
        payload?: { operationDescription?: string; expectedResult?: string }
    ) => {
        if (isReadonly) return;
        const nextStepNumber = (form.testSteps || []).length + 1;
        const draftStepDescription = String(payload?.operationDescription || '').trim() || `Recorded Workflow Step ${nextStepNumber}`;
        const draftExpectedResult = String(payload?.expectedResult || '').trim();
        const nextSteps = [
            ...(form.testSteps || []),
            {
                stepNumber: nextStepNumber,
                stepDescription: draftStepDescription,
                expectedResult: draftExpectedResult,
                notes: '',
                workflowRecordings: [],
                activeWorkflowRecordingId: '',
                workflowFilterParamOverrides: [],
                workflowAssertionOverrides: undefined,
                workflowAssertionOverridesByStep: [],
                workflowRouteStepOverrides: []
            }
        ];
        await persistTestSteps(nextSteps);
        const newIndex = nextSteps.length - 1;
        const sourceIdentity = buildQaStepSourceIdentity(id, nextStepNumber);
        const startUrl = typeof window !== 'undefined' ? String(window.location.href || '').trim() : '';
        try {
            const result = await api.dispatchQATestStepWorkflowRecordStart({
                operationDescription: draftStepDescription,
                expectedResult: draftExpectedResult,
                sourceIdentity: sourceIdentity || undefined,
                recordMode,
                startUrl: startUrl || undefined,
                userId: user?.id != null ? String(user.id) : undefined
            });
            persistStepRelayState(newIndex, {
                clientRequestId: result.relayJob.clientRequestId,
                status: normalizeRelayStatus(result.relayJob.status, result.relayJob.exitCode),
                updatedAt: result.relayJob.updatedAt || null,
                message: result.relayJob.errorMessage || '',
                kind: 'record'
            });
        } catch (error) {
            console.error('Failed to dispatch workflow recording for new step:', error);
            persistStepRelayState(newIndex, {
                clientRequestId: '',
                status: 'failed',
                message: (error as Error)?.message || 'Dispatch failed',
                kind: 'record'
            });
        }
    };

    const dispatchAgenticRecordForExistingStep = async (
        index: number,
        payload?: { operationDescription?: string; expectedResult?: string }
    ) => {
        if (isReadonly) return;
        const step = (form.testSteps || [])[index];
        if (!step) return;
        const operationDescription = String(payload?.operationDescription || '').trim() || stripHtml(step.stepDescription || '').trim();
        const expectedResult = String(payload?.expectedResult || '').trim() || stripHtml(step.expectedResult || '').trim();
        if (!operationDescription) {
            setErrorDialog({
                isOpen: true,
                title: t('qa.field.operation'),
                message: 'Operation description is required before dispatching a recording task.'
            });
            return;
        }
        const sourceIdentity = buildQaStepSourceIdentity(id, Number(step.stepNumber || index + 1));
        const startUrl = typeof window !== 'undefined' ? String(window.location.href || '').trim() : '';
        try {
            const result = await api.dispatchQATestStepWorkflowRecordStart({
                operationDescription,
                expectedResult,
                sourceIdentity: sourceIdentity || undefined,
                recordMode: 'agentic',
                startUrl: startUrl || undefined,
                userId: user?.id != null ? String(user.id) : undefined
            });
            persistStepRelayState(index, {
                clientRequestId: result.relayJob.clientRequestId,
                status: normalizeRelayStatus(result.relayJob.status, result.relayJob.exitCode),
                updatedAt: result.relayJob.updatedAt || null,
                message: result.relayJob.errorMessage || '',
                kind: 'record'
            });
        } catch (error) {
            console.error('Failed to dispatch agentic workflow recording:', error);
            persistStepRelayState(index, {
                clientRequestId: '',
                status: 'failed',
                message: (error as Error)?.message || 'Dispatch failed',
                kind: 'record'
            });
        }
    };

    const handleStopRecordForStep = async (index: number) => {
        if (isReadonly) return;
        const relayState = stepRelayByIndex[index];
        if (!relayState?.clientRequestId) return;
        if (relayState.kind !== 'record') return;
        if (relayState.status !== 'running' && relayState.status !== 'queued') return;
        if (stoppingRecordStepByIndex[index]) return;
        setStoppingRecordStepByIndex((prev) => ({ ...prev, [index]: true }));
        try {
            const result = await api.cancelQATestStepWorkflowRelay(
                relayState.clientRequestId,
                'Cancelled from QA test case step list'
            );
            const relayJob = result?.job;
            const rawStatus = String(relayJob?.status || '').trim().toLowerCase();
            const cancelledStatus = rawStatus === 'cancelled' || rawStatus === 'canceled';
            persistStepRelayState(index, {
                clientRequestId: relayState.clientRequestId,
                status: cancelledStatus ? 'failed' : normalizeRelayStatus(relayJob?.status, relayJob?.exitCode),
                updatedAt: relayJob?.updatedAt || new Date().toISOString(),
                message: relayJob?.errorMessage || (t('common.cancelled') || 'Cancelled'),
                kind: 'record'
            });
        } catch (error) {
            console.error('Failed to stop workflow recording relay:', error);
            setErrorDialog({
                isOpen: true,
                title: t('common.stop') || 'Stop',
                message: (error as Error)?.message || 'Failed to stop workflow recording.'
            });
        } finally {
            setStoppingRecordStepByIndex((prev) => {
                if (!prev[index]) return prev;
                const next = { ...prev };
                delete next[index];
                return next;
            });
        }
    };

    const closeRecordModePopup = () => {
        setIsRecordModePopupOpen(false);
        setRecordModeContext(null);
        setRecordModeOperationError('');
        setRecordModeExpectedResultError('');
    };

    const confirmRecordModeSelection = () => {
        const context = recordModeContext;
        if (!context) {
            closeRecordModePopup();
            return;
        }
        const operationDescription = recordModeDraftOperation.trim();
        const expectedResult = recordModeDraftExpectedResult.trim();
        if (recordModeSelection === 'agentic') {
            const nextOperationError = operationDescription
                ? ''
                : (t('qa.recordMode.operationRequired') || 'Step operation is required in Agentic mode.');
            const nextExpectedResultError = expectedResult
                ? ''
                : (t('qa.recordMode.expectedResultRequired') || 'Expected result is required in Agentic mode.');
            setRecordModeOperationError(nextOperationError);
            setRecordModeExpectedResultError(nextExpectedResultError);
            if (nextOperationError || nextExpectedResultError) return;
        }
        closeRecordModePopup();
        if (context.target === 'new') {
            void handleRecordNewStepFromToolbar(
                recordModeSelection,
                recordModeSelection === 'agentic'
                    ? { operationDescription, expectedResult }
                    : undefined
            );
            return;
        }
        if (typeof context.stepIndex === 'number') {
            if (recordModeSelection === 'agentic') {
                void dispatchAgenticRecordForExistingStep(context.stepIndex, { operationDescription, expectedResult });
                return;
            }
            void dispatchRecordForStep(context.stepIndex);
        }
    };

    const openEditStepDrawer = (index: number) => {
        if (isReadonly) return;
        const step = (form.testSteps || [])[index];
        if (!step) return;
        setEditingStepIndex(index);
        setStepDrawerTab('workflow');
        setWorkflowSideTab('filters');
        const workflowRecordings = normalizeStepWorkflowRecordings(step.workflowRecordings);
        const activeWorkflowRecordingId = resolveActiveWorkflowRecordingId({
            workflowRecordings,
            activeWorkflowRecordingId: step.activeWorkflowRecordingId
        });
        setStepForm({
            stepDescription: step.stepDescription || '',
            expectedResult: step.expectedResult || '',
            notes: step.notes || '',
            workflowRecordings,
            activeWorkflowRecordingId,
            workflowFilterParamOverrides: normalizeStepWorkflowFilterParamOverrides(step.workflowFilterParamOverrides),
            workflowAssertionOverrides: normalizeStepWorkflowAssertionBundle(step.workflowAssertionOverrides),
            workflowAssertionOverridesByStep: normalizeStepWorkflowAssertionOverridesByStep(step.workflowAssertionOverridesByStep),
            workflowRouteStepOverrides: normalizeStepWorkflowRouteStepOverrides(step.workflowRouteStepOverrides)
        });
        setWorkflowDetail(null);
        setIsStepDrawerOpen(true);
    };

    useEffect(() => {
        const activeEntries = Object.entries(stepRelayByIndex)
            .map(([index, value]) => ({ index: Number(index), value }))
            .filter(({ value }) => value.clientRequestId && !isStepRelayTerminal(value.status));
        if (activeEntries.length <= 0) return;

        const timer = window.setInterval(() => {
            activeEntries.forEach(({ index, value }) => {
                void api.getQATestStepWorkflowRelayStatus(
                    value.clientRequestId,
                    user?.id != null ? String(user.id) : undefined
                ).then((result) => {
                    const relayJob = result?.relayJob;
                    if (!relayJob) return;
                    persistStepRelayState(index, {
                        clientRequestId: relayJob.clientRequestId,
                        status: normalizeRelayStatus(relayJob.status, relayJob.exitCode),
                        updatedAt: relayJob.updatedAt || null,
                        message: relayJob.errorMessage || relayJob.resultStderr || '',
                        kind: value.kind,
                        assertionSummary: relayJob.assertionSummary || null,
                        assertionReport: relayJob.assertionReport || null
                    });
                }).catch(() => {});
            });
        }, 2500);

        return () => window.clearInterval(timer);
    }, [stepRelayByIndex, user?.id]);

    const {
        dispatchRecordForStep,
        dispatchReplayForStep,
        handleSelectWorkflowRecording
    } = createStepWorkflowActions({
        isReadonly,
        form,
        stepForm,
        editingStepIndex,
        testCaseId: id,
        userId: user?.id != null ? String(user.id) : undefined,
        workflowDetailId: String(workflowDetail?.id || ''),
        stepWorkflowRows,
        setErrorDialog,
        persistStepRelayState,
        persistTestSteps,
        setStepForm,
        setWorkflowDetail,
        openWorkflowDetail,
        t,
        stripHtml,
        normalizeRelayStatus
    });
    const replayStatusEntries = useMemo<ReplayStatusEntry[]>(() => {
        const steps = Array.isArray(form.testSteps) ? form.testSteps : [];
        return Object.entries(stepRelayByIndex)
            .map(([indexText, relayState]) => ({
                index: Number(indexText),
                relayState
            }))
            .filter(({ relayState }) => relayState.kind === 'replay')
            .sort((a, b) => a.index - b.index)
            .map(({ index, relayState }) => {
                const step = steps[index];
                const status: 'running' | 'failed' | 'succeeded' = relayState.status === 'failed'
                    ? 'failed'
                    : relayState.status === 'completed'
                        ? 'succeeded'
                        : 'running';
                const stepNumber = step?.stepNumber || index + 1;
                const title = `${t('qa.field.testSteps') || 'Test Steps'} ${stepNumber}`;
                const subtitle = stripHtml(step?.stepDescription || '').slice(0, 120);
                return {
                    id: String(stepNumber),
                    title,
                    subtitle,
                    status,
                    completedCount: status === 'succeeded' ? 1 : 0,
                    totalCount: 1,
                    queuedCount: relayState.status === 'queued' ? 1 : 0,
                    runningCount: relayState.status === 'running' ? 1 : 0,
                    failedCount: status === 'failed' ? 1 : 0,
                    message: relayState.message || ''
                };
            });
    }, [form.testSteps, stepRelayByIndex, stripHtml, t]);

    const handleReplayAllWorkflowStepsFromToolbar = async () => {
        if (isReadonly) return;
        const allSteps = Array.isArray(form.testSteps) ? form.testSteps : [];
        const replayIndexes = allSteps
            .map((step, index) => ({
                index,
                recordingId: resolveActiveWorkflowRecordingId(step)
            }))
            .filter((row) => String(row.recordingId || '').trim().length > 0);
        if (replayIndexes.length <= 0) {
            setErrorDialog({
                isOpen: true,
                title: t('qa.action.replay') || 'Replay',
                message: 'No linked workflow recording found for test steps.'
            });
            return;
        }
        setIsReplayStatusPopupOpen(true);

        for (const row of replayIndexes) {
            const step = allSteps[row.index];
            const recordingId = String(row.recordingId || '').trim();
            if (!step || !recordingId) continue;
            try {
                const filterParamOverrides = buildReplayFilterParamOverridesMap(step, recordingId);
                const assertionOverrides = buildReplayAssertionOverridesForStep(step, recordingId);
                const replayStepOverrides = buildReplayRouteStepOverridesForStep(step, recordingId);
                const dispatchResult = await api.dispatchQATestStepWorkflowReplay({
                    recordingId,
                    filterParamOverrides: Object.keys(filterParamOverrides).length > 0 ? filterParamOverrides : undefined,
                    assertionOverrides,
                    replayStepOverrides: replayStepOverrides.length > 0 ? replayStepOverrides : undefined,
                    userId: user?.id != null ? String(user.id) : undefined
                });
                const initialRelayState: StepRelayState = {
                    clientRequestId: dispatchResult.relayJob.clientRequestId,
                    status: normalizeRelayStatus(dispatchResult.relayJob.status, dispatchResult.relayJob.exitCode),
                    updatedAt: dispatchResult.relayJob.updatedAt || null,
                    message: dispatchResult.relayJob.errorMessage || '',
                    kind: 'replay',
                    assertionSummary: dispatchResult.relayJob.assertionSummary || null,
                    assertionReport: dispatchResult.relayJob.assertionReport || null
                };
                persistStepRelayState(row.index, initialRelayState);
                if (isStepRelayTerminal(initialRelayState.status)) {
                    if (initialRelayState.status === 'failed') break;
                    continue;
                }

                let terminalState: StepRelayState = initialRelayState;
                for (let attempt = 0; attempt < 240; attempt += 1) {
                    await waitMs(1500);
                    const statusResult = await api.getQATestStepWorkflowRelayStatus(
                        dispatchResult.relayJob.clientRequestId,
                        user?.id != null ? String(user.id) : undefined
                    );
                    const relayJob = statusResult?.relayJob;
                    if (!relayJob) continue;
                    terminalState = {
                        clientRequestId: relayJob.clientRequestId,
                        status: normalizeRelayStatus(relayJob.status, relayJob.exitCode),
                        updatedAt: relayJob.updatedAt || null,
                        message: relayJob.errorMessage || relayJob.resultStderr || '',
                        kind: 'replay',
                        assertionSummary: relayJob.assertionSummary || null,
                        assertionReport: relayJob.assertionReport || null
                    };
                    persistStepRelayState(row.index, terminalState);
                    if (isStepRelayTerminal(terminalState.status)) break;
                }
                if (terminalState.status === 'failed') break;
            } catch (error) {
                console.error('Failed to dispatch sequential workflow replay:', error);
                persistStepRelayState(row.index, {
                    clientRequestId: '',
                    status: 'failed',
                    message: (error as Error)?.message || 'Replay dispatch failed',
                    kind: 'replay'
                });
                break;
            }
        }
    };

    useEffect(() => {
        if (!isStepDrawerOpen || stepDrawerTab !== 'workflow') return;
        void loadCurrentStepWorkflowRows();
    }, [isStepDrawerOpen, stepDrawerTab, stepForm.stepDescription, user?.id]);

    useEffect(() => {
        if (!isStepDrawerOpen || stepDrawerTab !== 'workflow') return;
        if (!stepForm.activeWorkflowRecordingId) {
            setWorkflowDetail(null);
            return;
        }
        void openWorkflowDetail(stepForm.activeWorkflowRecordingId);
    }, [isStepDrawerOpen, stepDrawerTab, stepForm.activeWorkflowRecordingId, user?.id]);

    useEffect(() => {
        setWorkflowStepCardTabByKey({});
    }, [workflowDetail?.id]);

    useEffect(() => {
        setWorkflowAssertionInput(stringifyAssertionBundle(stepForm.workflowAssertionOverrides));
        setWorkflowAssertionInputError('');
    }, [stepForm.workflowAssertionOverrides, isStepDrawerOpen, stepDrawerTab, editingStepIndex]);

    const handleSaveStep = async () => {
        if (isReadonly) return;
        const steps = [...(form.testSteps || [])];
        if (editingStepIndex == null) {
            steps.push({
                stepNumber: steps.length + 1,
                stepDescription: stepForm.stepDescription,
                expectedResult: stepForm.expectedResult,
                notes: stepForm.notes,
                workflowRecordings: normalizeStepWorkflowRecordings(stepForm.workflowRecordings),
                activeWorkflowRecordingId: resolveActiveWorkflowRecordingId({
                    workflowRecordings: stepForm.workflowRecordings,
                    activeWorkflowRecordingId: stepForm.activeWorkflowRecordingId
                }),
                workflowFilterParamOverrides: normalizeStepWorkflowFilterParamOverrides(stepForm.workflowFilterParamOverrides),
                workflowAssertionOverrides: normalizeStepWorkflowAssertionBundle(stepForm.workflowAssertionOverrides),
                workflowAssertionOverridesByStep: normalizeStepWorkflowAssertionOverridesByStep(stepForm.workflowAssertionOverridesByStep),
                workflowRouteStepOverrides: normalizeStepWorkflowRouteStepOverrides(stepForm.workflowRouteStepOverrides)
            });
        } else {
            const current = steps[editingStepIndex] || {
                stepNumber: editingStepIndex + 1,
                stepDescription: '',
                expectedResult: '',
                notes: ''
            };
            steps[editingStepIndex] = {
                ...current,
                stepDescription: stepForm.stepDescription,
                expectedResult: stepForm.expectedResult,
                notes: stepForm.notes,
                workflowRecordings: normalizeStepWorkflowRecordings(stepForm.workflowRecordings),
                activeWorkflowRecordingId: resolveActiveWorkflowRecordingId({
                    workflowRecordings: stepForm.workflowRecordings,
                    activeWorkflowRecordingId: stepForm.activeWorkflowRecordingId
                }),
                workflowFilterParamOverrides: normalizeStepWorkflowFilterParamOverrides(stepForm.workflowFilterParamOverrides),
                workflowAssertionOverrides: normalizeStepWorkflowAssertionBundle(stepForm.workflowAssertionOverrides),
                workflowAssertionOverridesByStep: normalizeStepWorkflowAssertionOverridesByStep(stepForm.workflowAssertionOverridesByStep),
                workflowRouteStepOverrides: normalizeStepWorkflowRouteStepOverrides(stepForm.workflowRouteStepOverrides)
            };
        }
        await persistTestSteps(steps);
        setIsStepDrawerOpen(false);
        setEditingStepIndex(null);
    };

    const removeStep = (index: number) => {
        const next = (form.testSteps || []).filter((_, i) => i !== index).map((s, i) => ({ ...s, stepNumber: i + 1 }));
        void persistTestSteps(next);
    };

    const handleSave = async () => {
        if (isReadonly) return;
        if (!form.title || !String(form.title).trim()) {
            return;
        }
        if (!form.priority) {
            return;
        }
        if (!form.testCaseType) {
            return;
        }
        try {
            setSaving(true);
            const payload = {
                ...form,
                title: withCasePrefix(String(form.title || ''))
            };
            if (isNew) {
                const created = await api.createQATestCase(payload);
                navigate(`/qa/${created.id}?qaTab=${encodeURIComponent(returnQATab)}`);
            } else if (id) {
                await api.updateQATestCase(id, payload);
                await api.getQATestCaseById(id).then((updatedCase) => {
                    setForm(normalizeLoadedCase(updatedCase));
                    const plId = String(updatedCase.productLineId || '').trim();
                    setProductLineIds(plId ? [plId] : []);
                });
                setIsDetailDrawerOpen(false);
            }
        } catch (error) {
            console.error('Failed to save QA test case:', error);
        } finally {
            setSaving(false);
        }
    };

    const handleSetCaseApprovalStatus = async (nextStatus: 'PendingReview' | 'Normal') => {
        if (isReadonly) return;
        const previousStatus = String(form.caseStatus || 'PendingReview');
        setForm((prev) => ({ ...prev, caseStatus: nextStatus }));
        if (isNew || !id) return;
        try {
            const updated = await api.updateQATestCase(id, { caseStatus: nextStatus });
            setForm((prev) => ({
                ...prev,
                ...updated,
                testSteps: Array.isArray(updated.testSteps) ? updated.testSteps : (prev.testSteps || [])
            }));
        } catch (error) {
            console.error('Failed to update test case approval status:', error);
            setForm((prev) => ({ ...prev, caseStatus: previousStatus as any }));
            setErrorDialog({
                isOpen: true,
                title: t('qa.field.caseStatus') || 'Case Status',
                message: 'Failed to update case approval status.'
            });
        }
    };

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const {
        selectedRequirementCount,
        selectedRdTaskCount,
        linkedRequirements,
        linkedRdTasks,
        linkedTickets,
        productLineName,
        priorityLabel,
        caseStatusLabel,
        testCaseTypeLabel,
        applicablePhaseLabel,
        createdByMember,
        openLinkRequirementDrawer,
        openLinkRdTaskDrawer,
        openLinkTicketDrawer,
        persistLinkedRequirements,
        persistLinkedRdTasks,
        persistLinkedTickets,
        handleDelete,
        handleConfirmDelete
    } = useQATestCaseDetailState({
        form,
        setForm,
        isReadonly,
        isNew,
        testCaseId: id,
        deleting,
        setDeleting,
        setShowDeleteConfirm,
        setIsDetailDrawerOpen,
        setIsLinkRequirementDrawerOpen,
        setIsLinkRdTaskDrawerOpen,
        setIsLinkTicketDrawerOpen,
        productLines,
        members,
        requirements,
        rdTasks,
        tickets,
        returnQATab,
        navigate,
        t,
        setErrorDialog
    });
    const activeProductLine = useMemo(
        () => productLines.find((line) => String(line.id || '') === String(form.productLineId || '')) || null,
        [productLines, form.productLineId]
    );
    const activeProductLineLogoUrl = String(activeProductLine?.logo_url || '').trim();

    useEffect(() => {
        setProductLineLogoLoadFailed(false);
    }, [activeProductLineLogoUrl]);

    if (loading) {
        return <div className="flex items-center justify-center h-64"><Loader2 className="animate-spin text-blue-600" size={40} /></div>;
    }

    return (
        <div className="bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col">
            <TestCaseHeaderActionBar
                isNew={isNew}
                isReadonly={isReadonly}
                caseNo={form.caseNo}
                title={form.title || ''}
                updatedAt={form.updatedAt}
                activeTab={activeTab}
                onBack={handleBack}
                onOpenDetails={() => setIsDetailDrawerOpen(true)}
                onPrevCase={caseNavIds.length > 0 ? (() => navigateToSiblingCase(prevCaseId)) : null}
                onNextCase={caseNavIds.length > 0 ? (() => navigateToSiblingCase(nextCaseId)) : null}
                canPrevCase={Boolean(prevCaseId)}
                canNextCase={Boolean(nextCaseId)}
                onRecordStep={() => { dispatchRecordModePopup({ target: 'new' }); }}
                onReplayAllWorkflow={() => { void handleReplayAllWorkflowStepsFromToolbar(); }}
                onAddStep={openCreateStepDrawer}
                onApproveCase={() => { void handleSetCaseApprovalStatus('Normal'); }}
                onDisapproveCase={() => { void handleSetCaseApprovalStatus('PendingReview'); }}
                onLinkRequirement={openLinkRequirementDrawer}
                onLinkRdTask={openLinkRdTaskDrawer}
                onLinkTicket={openLinkTicketDrawer}
                canApproveCase={String(form.caseStatus || '') === 'PendingReview'}
                canDisapproveCase={String(form.caseStatus || '') === 'Normal'}
                priorityBadge={{
                    label: `${t('qa.field.priority')}: ${priorityLabel}`,
                    className: getPriorityBadgeClass(form.priority)
                }}
                productLineBadge={{
                    label: productLineName,
                    icon: activeProductLineLogoUrl && !productLineLogoLoadFailed
                        ? (
                            <img
                                src={activeProductLineLogoUrl}
                                alt={productLineName}
                                className="mr-1 h-3.5 w-3.5 object-contain bg-transparent"
                                loading="lazy"
                                onError={() => setProductLineLogoLoadFailed(true)}
                            />
                        )
                        : <Boxes size={12} />,
                    className: 'bg-slate-100 text-slate-700 border-slate-200'
                }}
                caseStatusBadge={{
                    label: `${t('qa.field.caseStatus')}: ${caseStatusLabel}`,
                    className: getCaseStatusBadgeClass(form.caseStatus)
                }}
                t={t}
            />

            <div className="flex-1 min-w-0 overflow-auto">
            <TestCaseTabStrip
                activeTab={activeTab}
                onTabChange={setTab}
                testStepsCount={(form.testSteps || []).length}
                workflowCount={(form.testSteps || []).length}
                linkedRequirementsCount={selectedRequirementCount}
                linkedRdTasksCount={selectedRdTaskCount}
                linkedTicketsCount={(form.linkedTicketIds || []).length}
                t={t}
            />

            <div className={`${activeTab === 'testSteps' ? 'px-6 pb-6' : 'p-6'} flex-1 overflow-auto`}>
                {activeTab === 'details' ? (
                    <TestCaseDetailsTab
                        form={form}
                        productLineName={productLineName}
                        testCaseTypeLabel={testCaseTypeLabel}
                        applicablePhaseLabel={applicablePhaseLabel}
                        createdByName={form.createdByName || createdByMember?.name}
                        createdByAvatarUrl={createdByMember?.avatarUrl}
                        priorityLabel={priorityLabel}
                        caseStatusLabel={caseStatusLabel}
                        priorityBadgeClass={getPriorityBadgeClass(form.priority)}
                        caseStatusBadgeClass={getCaseStatusBadgeClass(form.caseStatus)}
                        stripHtml={stripHtml}
                        t={t}
                    />
                ) : activeTab === 'testSteps' ? (
                    <TestCaseTestStepsTab
                        steps={form.testSteps || []}
                        isReadonly={isReadonly}
                        stripHtml={stripHtml}
                        resolveActiveWorkflowRecordingId={resolveActiveWorkflowRecordingId}
                        stepRelayByIndex={stepRelayByIndex}
                        formatRelayStatusLabel={formatRelayStatusLabel}
                        onEditStep={openEditStepDrawer}
                        onRecordStep={(index) => { dispatchRecordModePopup({ target: 'existing', stepIndex: index }); }}
                        onStopStep={(index) => { void handleStopRecordForStep(index); }}
                        stoppingStepByIndex={stoppingRecordStepByIndex}
                        onReplayStep={(index) => {
                            setIsReplayStatusPopupOpen(true);
                            void dispatchReplayForStep(index);
                        }}
                        t={t}
                    />
                ) : activeTab === 'workflow' ? (
                    <TestCaseWorkflowTab
                        steps={form.testSteps || []}
                        stepRelayByIndex={stepRelayByIndex}
                        recordingDetailsById={caseWorkflowDetailsByRecordingId}
                        loadingRecordingIds={caseWorkflowLoadingRecordingIds}
                        resolveStepRecordingId={resolveActiveWorkflowRecordingId}
                        resolveStepLinkedRecordingIds={resolveStepLinkedRecordingIds}
                        formatRelayStatusLabel={formatRelayStatusLabel}
                        t={t}
                    />
                ) : activeTab === 'linkedRequirements' ? (
                    <TestCaseLinkedRequirementsTab
                        requirements={linkedRequirements}
                        isReadonly={isReadonly}
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenRequirement={(idValue) => navigate(`/product/requirements/${encodeURIComponent(idValue)}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`)}
                        onRemoveRequirement={(idValue) => {
                            const nextIds = (form.linkedProductRequirementIds || []).filter((id) => id !== idValue);
                            void persistLinkedRequirements(nextIds);
                        }}
                        t={t}
                    />
                ) : activeTab === 'linkedRdTasks' ? (
                    <TestCaseLinkedRdTasksTab
                        rdTasks={linkedRdTasks}
                        isReadonly={isReadonly}
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenRdTask={(idValue) => {
                            sessionStorage.setItem('openTaskId', idValue);
                            navigate('/rdprojects');
                        }}
                        onRemoveRdTask={(idValue) => {
                            const nextIds = (form.linkedRdTaskIds || []).filter((id) => id !== idValue);
                            void persistLinkedRdTasks(nextIds);
                        }}
                        t={t}
                    />
                ) : (
                    <TestCaseLinkedTicketsTab
                        tickets={linkedTickets}
                        isReadonly={isReadonly}
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenTicket={(idValue) => navigate(`/tickets/${idValue}`)}
                        onRemoveTicket={(idValue) => {
                            const nextIds = (form.linkedTicketIds || []).filter((id) => id !== idValue);
                            void persistLinkedTickets(nextIds);
                        }}
                        t={t}
                    />
                )}
            </div>
            </div>

            <TestCaseDetailDrawer
                isOpen={isDetailDrawerOpen}
                onClose={() => setIsDetailDrawerOpen(false)}
                isReadonly={isReadonly}
                isNew={isNew}
                testCaseId={id}
                form={form}
                setForm={setForm}
                members={members}
                testCaseTypeOptions={testCaseTypeOptions}
                priorityOptions={priorityOptions}
                productLines={productLines}
                productLineIds={productLineIds}
                setProductLineIds={setProductLineIds}
                deleting={deleting}
                saving={saving}
                onDelete={handleDelete}
                onSave={handleSave}
                t={t}
            />

            <TestCaseStepDrawer
                isOpen={isStepDrawerOpen}
                onClose={() => setIsStepDrawerOpen(false)}
                editingStepIndex={editingStepIndex}
                totalStepCount={(form.testSteps || []).length}
                caseTitle={withCasePrefix(String(form.title || '').trim())}
                preconditionsText={stripHtml(form.preconditions || '')}
                stepDrawerTab={stepDrawerTab}
                setStepDrawerTab={setStepDrawerTab}
                workflowSideTab={workflowSideTab}
                setWorkflowSideTab={setWorkflowSideTab}
                stepForm={stepForm}
                setStepForm={setStepForm}
                workflowRecordingSelectOptions={workflowRecordingSelectOptions}
                activeWorkflowRecordingOption={activeWorkflowRecordingOption}
                stepWorkflowLoading={stepWorkflowLoading}
                workflowDetailLoading={workflowDetailLoading}
                workflowDetail={workflowDetail}
                workflowStepCardTabByKey={workflowStepCardTabByKey}
                setWorkflowStepCardTabByKey={setWorkflowStepCardTabByKey}
                activeWorkflowFilterParams={activeWorkflowFilterParams}
                activeWorkflowOverrideMap={activeWorkflowOverrideMap}
                handleSelectWorkflowRecording={handleSelectWorkflowRecording}
                upsertWorkflowFilterParamOverride={upsertWorkflowFilterParamOverride}
                applyRandomFilterParams={applyRandomFilterParams}
                applyDatabaseAssertionPreset={applyDatabaseAssertionPreset}
                workflowAssertionInput={workflowAssertionInput}
                setWorkflowAssertionInput={setWorkflowAssertionInput}
                applyWorkflowAssertionInput={applyWorkflowAssertionInput}
                workflowAssertionInputError={workflowAssertionInputError}
                resolveWorkflowStepAssertionOverride={resolveWorkflowStepAssertionOverride}
                upsertWorkflowStepAssertionOverride={upsertWorkflowStepAssertionOverride}
                resolveWorkflowStepRouteOverride={resolveWorkflowStepRouteOverride}
                upsertWorkflowStepRouteOverride={upsertWorkflowStepRouteOverride}
                screenshotSrc={screenshotSrc}
                openImagePreview={openImagePreview}
                onSave={handleSaveStep}
                onDelete={() => {
                    if (editingStepIndex == null) return;
                    removeStep(editingStepIndex);
                    setIsStepDrawerOpen(false);
                    setEditingStepIndex(null);
                }}
                t={t}
            />

            <RequirementPickerDrawer
                isOpen={isLinkRequirementDrawerOpen}
                onClose={() => setIsLinkRequirementDrawerOpen(false)}
                title={t('qa.action.linkRequirement') || 'Link Requirement'}
                productLines={(productLines || []).map((line) => ({
                    id: String(line.id || ''),
                    name: String(line.name || '')
                }))}
                requirements={requirements}
                selectedRequirementIds={(form.linkedProductRequirementIds || []).map((x) => String(x))}
                onApply={(selectedIds) => {
                    void persistLinkedRequirements(Array.from(new Set((selectedIds || []).map((x) => String(x)))));
                }}
            />
            <RDTaskPickerDrawer
                isOpen={isLinkRdTaskDrawerOpen}
                onClose={() => setIsLinkRdTaskDrawerOpen(false)}
                title={t('qa.action.linkRdTask') || 'Link R&D Task'}
                tasks={rdTasks}
                selectedTaskIds={(form.linkedRdTaskIds || []).map((x) => String(x))}
                onApply={(selectedIds) => {
                    void persistLinkedRdTasks(Array.from(new Set((selectedIds || []).map((x) => String(x)))));
                }}
            />
            <TicketPickerDrawer
                isOpen={isLinkTicketDrawerOpen}
                onClose={() => setIsLinkTicketDrawerOpen(false)}
                title={t('qa.action.linkTicket') || 'Link Ticket'}
                tickets={tickets}
                selectedTicketIds={(form.linkedTicketIds || []).map((x) => String(x))}
                onApply={(selectedIds) => {
                    void persistLinkedTickets(Array.from(new Set((selectedIds || []).map((x) => String(x)))));
                }}
            />
            <ReplayStatusPopup
                isOpen={isReplayStatusPopupOpen}
                onClose={() => setIsReplayStatusPopupOpen(false)}
                mode={replayStatusEntries.length > 1 ? 'multiple' : 'single'}
                entries={replayStatusEntries}
                t={t}
            />
            <TestStepRecordModeModal
                isOpen={isRecordModePopupOpen}
                mode={recordModeSelection}
                operationValue={recordModeDraftOperation}
                expectedResultValue={recordModeDraftExpectedResult}
                operationError={recordModeOperationError}
                expectedResultError={recordModeExpectedResultError}
                onSelectMode={(mode) => {
                    setRecordModeSelection(mode);
                    if (mode !== 'agentic') {
                        setRecordModeOperationError('');
                        setRecordModeExpectedResultError('');
                    }
                }}
                onChangeOperation={(value) => {
                    setRecordModeDraftOperation(value);
                    if (recordModeOperationError && value.trim()) {
                        setRecordModeOperationError('');
                    }
                }}
                onChangeExpectedResult={(value) => {
                    setRecordModeDraftExpectedResult(value);
                    if (recordModeExpectedResultError && value.trim()) {
                        setRecordModeExpectedResultError('');
                    }
                }}
                onClose={closeRecordModePopup}
                onConfirm={confirmRecordModeSelection}
                t={t}
            />
            <ImagePreviewOverlay
                isOpen={imagePreviewOpen}
                imageUrl={imagePreviewUrl}
                imageAlt={imagePreviewAlt || 'Workflow Screenshot'}
                onClose={closeImagePreview}
            />
            <ConfirmDialog
                isOpen={errorDialog.isOpen}
                title={errorDialog.title}
                message={errorDialog.message}
                variant="warning"
                confirmText={t('common.close') || 'Close'}
                onConfirm={() => setErrorDialog({ isOpen: false, title: '', message: '' })}
            />
            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('qa.case.deleteTitle') || 'Delete Test Case'}
                message={(t('qa.case.deleteConfirmMessage') || 'Are you sure you want to delete test case "{name}"?').replace('{name}', String(form.title || ''))}
                variant="danger"
                confirmText={t('common.delete') || 'Delete'}
                cancelText={t('common.cancel') || 'Cancel'}
                onConfirm={handleConfirmDelete}
                onCancel={() => setShowDeleteConfirm(false)}
            />
        </div>
    );
};

export default QATestCaseDetailPage;
