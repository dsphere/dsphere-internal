import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bug, Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { QATestCase, QAInventory, QAEnvironment, QAEnvironmentAccount, SalesMember, RDTask, ProductLine } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import AiQATestCaseModal from './AiQATestCaseModal';
import QAInventoryTab from './tabs/QAInventoryTab';
import QATestCasesTab from './tabs/QATestCasesTab';
import QAEnvironmentTab from './tabs/QAEnvironmentTab';
import QADefectsTab from './tabs/QADefectsTab';
import QADefectDrawer from './drawers/QADefectDrawer';
import QACreateTestCaseDrawer from './drawers/QACreateTestCaseDrawer';
import QAInventoryDrawer from './drawers/QAInventoryDrawer';
import QAEnvironmentDrawer from './drawers/QAEnvironmentDrawer';
import QAAccountDrawer from './drawers/QAAccountDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { useQATestCaseCreateForm } from './hooks/useQATestCaseCreateForm';
import { useQAInventoryForm } from './hooks/useQAInventoryForm';
import { useQAEnvironmentAccountForms } from './hooks/useQAEnvironmentAccountForms';
import { useQADerivedView } from './hooks/useQADerivedView';
import { useQAData } from './hooks/useQAData';
import {
    QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES,
    QA_INVENTORY_STATUS_OPTIONS,
    QA_INVENTORY_VALIDATION_ERRORS,
    isInventoryTransitionAllowed
} from '../../src/shared/qaLifecycle.js';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { canViewPageTab } from '../../utils/accessControl';
import { QA_TAB_KEY, type QaTabId } from '../../constants/permissions';
import TabSelector from '../uicontrols/TabSelector';

const QAPage: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const allowedQaTabs = useMemo(() => {
        const all: QaTabId[] = ['defects', 'testcases', 'inventory', 'environment'];
        return all.filter((id) => canViewPageTab(user, QA_TAB_KEY, id));
    }, [user]);
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    /** Latest URL params for async guards (e.g. ignore stale getRDTaskById after user picked another defect). */
    const searchParamsRef = useRef(searchParams);
    searchParamsRef.current = searchParams;

    const pageTabRaw = (searchParams.get('tab') as QaTabId) || 'defects';

    const pageTab = useMemo((): QaTabId => {
        if (allowedQaTabs.length === 0) return pageTabRaw;
        if (allowedQaTabs.includes(pageTabRaw)) return pageTabRaw;
        return allowedQaTabs[0];
    }, [allowedQaTabs, pageTabRaw]);

    useEffect(() => {
        if (!allowedQaTabs.length) return;
        if (allowedQaTabs.includes(pageTabRaw)) return;
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', pageTab);
            return next;
        }, { replace: true });
    }, [allowedQaTabs, pageTab, pageTabRaw, setSearchParams]);

    const qaTabSelectorTabs = useMemo(
        () => {
            const labelById: Record<QaTabId, string> = {
                defects: t('qa.tab.defects'),
                testcases: t('qa.tab.testCases'),
                inventory: t('qa.tab.testInventory'),
                environment: t('qa.tab.environment'),
                dashboard: t('qa.tab.dashboard')
            };
            return allowedQaTabs.map((id) => ({ id, label: labelById[id] }));
        },
        [allowedQaTabs, t]
    );
    const envListTab = (() => {
        const raw = String(searchParams.get('envTab') || '').trim().toLowerCase();
        return raw === 'accounts' ? 'accounts' : 'environment';
    })() as 'environment' | 'accounts';
    const statusFilter = searchParams.get('status') || '';
    const caseProductLineId = searchParams.get('caseProductLineId') || '';
    const caseModuleDomain = searchParams.get('caseModuleDomain') || '';
    const caseModuleNodeUid = searchParams.get('caseModuleNodeUid') || '';
    const caseModuleNodePath = searchParams.get('caseModuleNodePath') || '';
    const casePage = Math.max(1, Number.parseInt(String(searchParams.get('casePage') || '1'), 10) || 1);
    const caseLimit = Math.max(1, Number.parseInt(String(searchParams.get('caseLimit') || '20'), 10) || 20);
    const invPage = Math.max(1, Number.parseInt(String(searchParams.get('invPage') || '1'), 10) || 1);
    const invLimit = Math.min(200, Math.max(1, Number.parseInt(String(searchParams.get('invLimit') || '20'), 10) || 20));
    const envPage = Math.max(1, Number.parseInt(String(searchParams.get('envPage') || '1'), 10) || 1);
    const envLimit = Math.min(200, Math.max(1, Number.parseInt(String(searchParams.get('envLimit') || '20'), 10) || 20));
    const accPage = Math.max(1, Number.parseInt(String(searchParams.get('accPage') || '1'), 10) || 1);
    const accLimit = Math.min(200, Math.max(1, Number.parseInt(String(searchParams.get('accLimit') || '20'), 10) || 20));
    const invQCommitted = searchParams.get('invQ') || '';
    const envQCommitted = searchParams.get('envQ') || '';
    const [search, setSearch] = useState(searchParams.get('q') || '');
    const [committedSearch, setCommittedSearch] = useState(searchParams.get('q') || '');

    const [creating, setCreating] = useState(false);
    const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false);
    const [defectDrawerState, setDefectDrawerState] = useState<{
        isOpen: boolean;
        mode: 'create' | 'edit';
        task: RDTask | null;
    }>({ isOpen: false, mode: 'create', task: null });
    const [defectsTabKey, setDefectsTabKey] = useState(0);
    const [isInventoryDrawerOpen, setIsInventoryDrawerOpen] = useState(false);
    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const [errorDialog, setErrorDialog] = useState<{ isOpen: boolean; title: string; message: string }>({
        isOpen: false,
        title: '',
        message: ''
    });
    const [copiedCaseId, setCopiedCaseId] = useState<string | null>(null);
    const {
        createForm,
        setCreateForm,
        stripCasePrefix,
        withCasePrefix,
        updateCreateStep,
        addCreateStep,
        removeCreateStep,
        selectedProductLineIds,
        resetCreateForm
    } = useQATestCaseCreateForm();
    const {
        inventoryForm,
        setInventoryForm,
        inventoryInvolvedMemberIds,
        setInventoryInvolvedMemberIds,
        resetInventoryForm,
        selectedInventoryProductLineIds
    } = useQAInventoryForm();
    const [savingEnvironment, setSavingEnvironment] = useState(false);
    const [savingAccount, setSavingAccount] = useState(false);
    const {
        loading,
        testCases,
        testCasePagination,
        inventories,
        inventoryPagination,
        environmentPagination,
        accountPagination,
        members,
        rdTasks,
        productLines,
        projectIterationNames,
        environmentItems,
        environmentAccounts,
        hasLoadedCurrentTab,
        loadData
    } = useQAData({
        pageTab,
        querySearch: committedSearch,
        statusFilter,
        caseProductLineId,
        caseModuleDomain,
        caseModuleNodeUid,
        caseModuleNodePath,
        searchParamsKey: searchParams.toString(),
        casePage,
        caseLimit,
        isCreateDrawerOpen,
        isInventoryDrawerOpen,
        envListTab,
        environmentSearch: envQCommitted,
        inventoryPage: invPage,
        inventoryLimit: invLimit,
        inventorySearch: invQCommitted,
        environmentPage: envPage,
        environmentLimit: envLimit,
        accountPage: accPage,
        accountLimit: accLimit
    });
    const [defectsModuleTreeProductLines, setDefectsModuleTreeProductLines] = useState<ProductLine[]>([]);
    const defectsModuleTreePlFetchRef = useRef(false);
    const productLinesRef = useRef(productLines);
    productLinesRef.current = productLines;

    useEffect(() => {
        if (pageTab !== 'defects') {
            defectsModuleTreePlFetchRef.current = false;
            setDefectsModuleTreeProductLines([]);
        }
    }, [pageTab]);

    const defectDrawerProductLines =
        pageTab === 'defects' && productLines.length === 0
            ? defectsModuleTreeProductLines
            : productLines;

    const onFirstDefectListLoaded = useCallback(() => {
        if (productLinesRef.current.length > 0 || defectsModuleTreePlFetchRef.current) return;
        defectsModuleTreePlFetchRef.current = true;
        void api
            .getProductLines()
            .then((lines) => setDefectsModuleTreeProductLines(Array.isArray(lines) ? lines : []))
            .catch(() => {});
    }, []);

    const defectIdFromUrl = searchParams.get('defectId');
    const lastOpenedDefectId = useRef<string | null>(null);
    const defectDetailFetchSeqRef = useRef(0);
    const defectDetailInFlightRef = useRef<Map<string, Promise<RDTask | null>>>(new Map());
    const [defectDetailLoading, setDefectDetailLoading] = useState(false);

    const fetchDefectDetailOnce = useCallback(async (defectId: string): Promise<RDTask | null> => {
        const normalizedId = String(defectId || '').trim();
        if (!normalizedId) return null;
        const inFlight = defectDetailInFlightRef.current.get(normalizedId);
        if (inFlight) return inFlight;
        const request = api.getRDTaskById(normalizedId)
            .then((task) => task || null)
            .catch(() => null)
            .finally(() => {
                defectDetailInFlightRef.current.delete(normalizedId);
            });
        defectDetailInFlightRef.current.set(normalizedId, request);
        return request;
    }, []);

    useEffect(() => {
        if (!defectIdFromUrl) return;
        if (pageTab !== 'defects' && canViewPageTab(user, QA_TAB_KEY, 'defects')) {
            setSearchParams(prev => { const p = new URLSearchParams(prev); p.set('tab', 'defects'); return p; });
        }
        const requestedId = String(defectIdFromUrl);
        const requestSeq = ++defectDetailFetchSeqRef.current;

        // Always clear previous record first, then load current record.
        setDefectDrawerState((prev) => ({ ...prev, isOpen: true, mode: 'edit', task: null }));
        setDefectDetailLoading(true);

        lastOpenedDefectId.current = requestedId;

        fetchDefectDetailOnce(requestedId).then((task) => {
            if (!task) return;
            // Only accept latest request result; prevents A->B fast switch from being overwritten by late A response.
            if (requestSeq !== defectDetailFetchSeqRef.current) return;
            // Do not overwrite drawer if URL/defectId already moved on (e.g. user clicked another row while this request was in flight).
            if (searchParamsRef.current.get('defectId') !== requestedId) return;
            setDefectDrawerState({ isOpen: true, mode: 'edit', task });
        }).finally(() => {
            if (requestSeq === defectDetailFetchSeqRef.current) {
                setDefectDetailLoading(false);
            }
        });
    }, [defectIdFromUrl, fetchDefectDetailOnce, pageTab, setSearchParams, user]);

    const closeDefectDrawer = useCallback(() => {
        // Invalidate in-flight detail requests to prevent late responses from reopening/stomping state.
        defectDetailFetchSeqRef.current += 1;
        setDefectDetailLoading(false);
        lastOpenedDefectId.current = null;
        setDefectDrawerState((prev) => ({ ...prev, isOpen: false, task: null }));
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('defectId');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const {
        isEnvironmentDrawerOpen,
        setIsEnvironmentDrawerOpen,
        isAccountDrawerOpen,
        setIsAccountDrawerOpen,
        editingEnvironmentId,
        setEditingEnvironmentId,
        editingAccountId,
        setEditingAccountId,
        isAccountPasswordVisible,
        setIsAccountPasswordVisible,
        environmentForm,
        setEnvironmentForm,
        accountForm,
        setAccountForm,
        resetEnvironmentForm,
        resetAccountForm,
        openCreateEnvironmentDrawer,
        openEditEnvironmentDrawer,
        openCreateAccountDrawer,
        openEditAccountDrawer
    } = useQAEnvironmentAccountForms();
    const renderPortal = (node: React.ReactNode) => (typeof document !== 'undefined' ? createPortal(node, document.body) : node);

    const setParam = useCallback((key: string, value?: string | null) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (!value) next.delete(key);
            else next.set(key, value);
            if (key === 'q' || key === 'status') {
                next.set('casePage', '1');
            }
            if (key === 'caseProductLineId' || key === 'caseModuleDomain' || key === 'caseModuleNodeUid' || key === 'caseModuleNodePath') {
                next.set('casePage', '1');
            }
            if (key === 'invQ') {
                next.set('invPage', '1');
            }
            if (key === 'envQ') {
                next.set('envPage', '1');
                next.set('accPage', '1');
            }
            if (key === 'envTab') {
                if (String(value || '').toLowerCase() === 'accounts') {
                    next.set('accPage', '1');
                } else {
                    next.set('envPage', '1');
                }
            }
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const setCaseCatalogFilterParams = useCallback((params: {
        productLineId?: string | null;
        moduleDomain?: string | null;
        moduleNodeUid?: string | null;
        moduleNodePath?: string | null;
    }) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            const apply = (key: string, value?: string | null) => {
                const normalized = String(value || '').trim();
                if (!normalized) next.delete(key);
                else next.set(key, normalized);
            };
            apply('caseProductLineId', params.productLineId);
            apply('caseModuleDomain', params.moduleDomain);
            apply('caseModuleNodeUid', params.moduleNodeUid);
            apply('caseModuleNodePath', params.moduleNodePath);
            next.set('casePage', '1');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const commitInvSearch = useCallback((query: string) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (query) next.set('invQ', query);
            else next.delete('invQ');
            next.set('invPage', '1');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const commitEnvSearch = useCallback((query: string) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (query) next.set('envQ', query);
            else next.delete('envQ');
            next.set('envPage', '1');
            next.set('accPage', '1');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const {
        productLineNameMap,
        productLineMetaMap,
        inventoryIterationOptions,
        stripHtml,
        getStatusBadgeClass,
        getInventoryIteration,
        formatDate
    } = useQADerivedView({
        inventories,
        projectIterationNames,
        productLines,
        rdTasks,
        t
    });

    const renderOwner = (item: Pick<QATestCase, 'assignedTo' | 'assignedToName' | 'createdByName'>) => {
        const ownerId = item.assignedTo || '';
        const member = members.find((m) => String(m.id) === String(ownerId));
        const name = item.assignedToName || member?.name || item.createdByName || '-';
        return (
            <UserNameAvatar
                name={name}
                avatarUrl={member?.avatarUrl || null}
                avatarSize={24}
                textClassName={name === '-' ? 'text-sm text-gray-400' : 'text-sm text-gray-700'}
            />
        );
    };

    const renderCreatedBy = (userId?: string | null, userName?: string | null, avatarUrl?: string | null) => {
        const name = String(userName || '').trim();
        if (!name) return <span className="text-sm text-gray-400">-</span>;
        const member = members.find((m) => String(m.id) === String(userId || ''));
        const createdUrl = getPrivateAvatarProxyUrl(avatarUrl || member?.avatarUrl);
        const createdInitials = name.slice(0, 2).toUpperCase();
        return (
            <div className="flex items-center gap-2 min-w-0">
                {createdUrl && createdUrl.length > 10 ? (
                    <img src={createdUrl} alt={name} className="w-6 h-6 rounded-full object-cover border border-gray-100 shrink-0" />
                ) : (
                    <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-[9px] font-bold uppercase shrink-0">
                        {createdInitials}
                    </div>
                )}
                <span className="truncate text-sm text-gray-700" title={name}>{name}</span>
            </div>
        );
    };

    const copyCaseLink = async (caseId: string) => {
        const fullUrl = `${window.location.origin}/qa/${caseId}?qaTab=${encodeURIComponent(pageTab)}`;
        try {
            await navigator.clipboard.writeText(fullUrl);
            setCopiedCaseId(caseId);
            window.setTimeout(() => setCopiedCaseId((prev) => (prev === caseId ? null : prev)), 1500);
        } catch (error) {
            console.error('Failed to copy QA case link:', error);
        }
    };

    const openCreateInventoryDrawer = () => {
        resetInventoryForm();
        setIsInventoryDrawerOpen(true);
    };

    const handleSaveInventoryRow = async () => {
        const title = String(inventoryForm.title || '').trim();
        if (!title) return;
        try {
            const status = String(inventoryForm.status || 'Draft');
            const startDate = String(inventoryForm.startDate || '').trim();
            const endDate = String(inventoryForm.endDate || '').trim();
            const iteration = String(inventoryForm.iteration || '').trim();
            const assignedTo = String(inventoryForm.assignedTo || '').trim();
            if (startDate && endDate && endDate < startDate) {
                throw new Error(QA_INVENTORY_VALIDATION_ERRORS.invalidDateRange);
            }
            if (!isInventoryTransitionAllowed('Draft', status)) {
                throw new Error(QA_INVENTORY_VALIDATION_ERRORS.invalidTransition);
            }
            if (status !== 'Draft' && !assignedTo) {
                throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireOwner);
            }
            if (
                QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES.includes(status)
                && (!startDate || !endDate || !iteration)
            ) {
                throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireSchedule);
            }
            const payload: Partial<QAInventory> = {
                title,
                productLineId: inventoryForm.productLineId || null,
                startDate: startDate || null,
                endDate: endDate || null,
                iteration: iteration || null,
                status,
                assignedTo: inventoryForm.assignedTo || null,
                involvedMemberIds: inventoryInvolvedMemberIds.map((id) => String(id))
            };
            await api.createQAInventory(payload);
            reportUsage('QA', 'create');
            setIsInventoryDrawerOpen(false);
            resetInventoryForm();
            await loadData();
        } catch (error) {
            console.error('Failed to save inventory row:', error);
            setErrorDialog({
                isOpen: true,
                title: t('qa.error.createInventoryTitle'),
                message: (error as Error)?.message || t('qa.error.createInventoryMessage')
            });
        }
    };

    const handleSaveEnvironment = async () => {
        const name = String(environmentForm.name || '').trim();
        if (!name) return;
        try {
            setSavingEnvironment(true);
            const payload: Partial<QAEnvironment> = {
                name,
                type: (environmentForm.type || 'dsphere workspace') as QAEnvironment['type'],
                address: String(environmentForm.address || '').trim(),
                status: (environmentForm.status || 'usable') as QAEnvironment['status'],
                description: environmentForm.description || ''
            };
            if (editingEnvironmentId) {
                await api.updateQAEnvironment(editingEnvironmentId, payload);
                reportUsage('QA', 'edit');
            } else {
                await api.createQAEnvironment(payload);
                reportUsage('QA', 'create');
            }
            setIsEnvironmentDrawerOpen(false);
            setEditingEnvironmentId(null);
            resetEnvironmentForm();
            await loadData();
        } catch (error) {
            console.error('Failed to save QA environment:', error);
        } finally {
            setSavingEnvironment(false);
        }
    };

    const handleSaveAccount = async () => {
        const environmentId = String(accountForm.environmentId || '').trim();
        const accountName = String(accountForm.accountName || '').trim();
        const accountPassword = String(accountForm.accountPassword || '');
        if (!environmentId || !accountName || !accountPassword) return;
        try {
            setSavingAccount(true);
            const payload: Partial<QAEnvironmentAccount> = {
                environmentId,
                accountName,
                accountPassword,
                description: accountForm.description || ''
            };
            if (editingAccountId) {
                await api.updateQAEnvironmentAccount(editingAccountId, payload);
                reportUsage('QA', 'edit');
            } else {
                await api.createQAEnvironmentAccount(payload);
                reportUsage('QA', 'create');
            }
            setIsAccountDrawerOpen(false);
            setEditingAccountId(null);
            resetAccountForm();
            await loadData();
        } catch (error) {
            console.error('Failed to save QA environment account:', error);
        } finally {
            setSavingAccount(false);
        }
    };

    const inventoryStatusOptions = QA_INVENTORY_STATUS_OPTIONS.filter((status) =>
        isInventoryTransitionAllowed('Draft', status)
    );
    const handleCreate = async () => {
        if (!createForm.title || !String(createForm.title).trim()) return;
        if (!createForm.priority) return;
        if (!createForm.testCaseType) return;
        try {
            setCreating(true);
            const fullTitle = withCasePrefix(String(createForm.title));
            await api.createQATestCase({
                title: fullTitle,
                priority: createForm.priority,
                caseStatus: createForm.caseStatus || 'PendingReview',
                createdBy: createForm.createdBy || null,
                productLineId: createForm.productLineId || null,
                productPage: createForm.productPage || null,
                featureName: createForm.featureName || null,
                qaModuleId: createForm.qaModuleId || null,
                qaResourceMenuRef: createForm.qaResourceMenuRef ?? null,
                testCaseType: createForm.testCaseType || null,
                applicablePhase: createForm.applicablePhase || null,
                preconditions: createForm.preconditions || '',
                caseNotes: createForm.caseNotes || '',
                testSteps: createForm.testSteps || []
            });
            reportUsage('QA', 'create');
            setIsCreateDrawerOpen(false);
            resetCreateForm();
            loadData();
        } catch (error) {
            console.error('Failed to create test case:', error);
        } finally {
            setCreating(false);
        }
    };

    const showBlockingLoader =
        loading
        && pageTab !== 'defects'
        && !hasLoadedCurrentTab;
    const showInlineUpdatingIndicator =
        loading
        && pageTab !== 'defects'
        && hasLoadedCurrentTab;
    const updatingLabelRaw = t('common.updating');
    const updatingLabel = updatingLabelRaw && updatingLabelRaw !== 'common.updating'
        ? updatingLabelRaw
        : 'Updating...';

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                        <Bug className="text-indigo-600" size={28} />
                        {t('qa.page.title')}
                    </h1>
                    <p className="text-gray-500 mt-1">{t('qa.page.subtitle')}</p>
                </div>
                {allowedQaTabs.length > 1 ? (
                    <div className="flex items-center gap-3">
                        <TabSelector
                            tabs={qaTabSelectorTabs}
                            activeTab={pageTab}
                            onTabChange={(id) => setParam('tab', id)}
                        />
                    </div>
                ) : null}
            </div>

            {showBlockingLoader ? (
                <div className="flex items-center justify-center h-64">
                    <Loader2 className="animate-spin text-blue-600" size={40} />
                </div>
            ) : (
                <div className="relative">
                    {showInlineUpdatingIndicator ? (
                        <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white/90 px-2.5 py-1 text-xs text-gray-600 shadow-sm backdrop-blur-sm">
                            <Loader2 size={12} className="animate-spin text-gray-500" />
                            <span>{updatingLabel}</span>
                        </div>
                    ) : null}
                    {pageTab === 'inventory' ? (
                        <QAInventoryTab
                            inventories={inventories}
                            invSearchCommitted={invQCommitted}
                            onCommitInvSearch={commitInvSearch}
                            pagination={inventoryPagination}
                            onPageChange={(nextPage) => setParam('invPage', String(nextPage))}
                            onPageSizeChange={(nextLimit) => {
                                setSearchParams((prev) => {
                                    const next = new URLSearchParams(prev);
                                    next.set('invLimit', String(nextLimit));
                                    next.set('invPage', '1');
                                    return next;
                                }, { replace: true });
                            }}
                            openCreateInventoryDrawer={openCreateInventoryDrawer}
                            t={t}
                            navigate={navigate}
                            formatDate={formatDate}
                            getInventoryIteration={getInventoryIteration}
                            getStatusBadgeClass={getStatusBadgeClass}
                            renderOwner={renderOwner}
                        />
                    ) : pageTab === 'testcases' ? (
                        <QATestCasesTab
                            testCases={testCases}
                            search={search}
                            setSearch={setSearch}
                            setParam={setParam}
                            onSearchCommit={setCommittedSearch}
                            t={t}
                            navigate={navigate}
                            pageTab={pageTab}
                            stripHtml={stripHtml}
                            productLines={productLines}
                            productLineMetaMap={productLineMetaMap}
                            copyCaseLink={copyCaseLink}
                            copiedCaseId={copiedCaseId}
                            setIsAiModalOpen={setIsAiModalOpen}
                            setIsCreateDrawerOpen={setIsCreateDrawerOpen}
                            onImported={loadData}
                            pagination={testCasePagination}
                            onPageChange={(nextPage) => setParam('casePage', String(nextPage))}
                            onCatalogFilterChange={setCaseCatalogFilterParams}
                            onPageSizeChange={(nextLimit) => {
                                setSearchParams((prev) => {
                                    const next = new URLSearchParams(prev);
                                    next.set('caseLimit', String(nextLimit));
                                    next.set('casePage', '1');
                                    return next;
                                }, { replace: true });
                            }}
                        />
                    ) : pageTab === 'environment' ? (
                        <QAEnvironmentTab
                            envListTab={envListTab}
                            setParam={setParam}
                            envSearchCommitted={envQCommitted}
                            onCommitEnvSearch={commitEnvSearch}
                            t={t}
                            openCreateEnvironmentDrawer={openCreateEnvironmentDrawer}
                            openCreateAccountDrawer={openCreateAccountDrawer}
                            environmentItems={environmentItems}
                            environmentAccounts={environmentAccounts}
                            environmentTotal={environmentPagination.total}
                            accountTotal={accountPagination.total}
                            environmentPagination={environmentPagination}
                            accountPagination={accountPagination}
                            onEnvironmentPageChange={(nextPage) => setParam('envPage', String(nextPage))}
                            onEnvironmentPageSizeChange={(nextLimit) => {
                                setSearchParams((prev) => {
                                    const next = new URLSearchParams(prev);
                                    next.set('envLimit', String(nextLimit));
                                    next.set('envPage', '1');
                                    return next;
                                }, { replace: true });
                            }}
                            onAccountPageChange={(nextPage) => setParam('accPage', String(nextPage))}
                            onAccountPageSizeChange={(nextLimit) => {
                                setSearchParams((prev) => {
                                    const next = new URLSearchParams(prev);
                                    next.set('accLimit', String(nextLimit));
                                    next.set('accPage', '1');
                                    return next;
                                }, { replace: true });
                            }}
                            openEditEnvironmentDrawer={openEditEnvironmentDrawer}
                            openEditAccountDrawer={openEditAccountDrawer}
                            renderCreatedBy={renderCreatedBy}
                            stripHtml={stripHtml}
                        />
                    ) : pageTab === 'defects' ? (
                        <QADefectsTab
                            key={defectsTabKey}
                            t={t}
                            productLines={defectDrawerProductLines}
                            onFirstDefectListLoaded={onFirstDefectListLoaded}
                            onOpenDrawer={(mode, task) => {
                                // Cancel any in-flight defect detail request before opening another record.
                                defectDetailFetchSeqRef.current += 1;
                                setDefectDetailLoading(mode === 'edit' && Boolean(task?.id));
                                if (mode === 'edit' && task?.id) {
                                    // Start detail request as early as possible; URL effect reuses the same in-flight promise.
                                    void fetchDefectDetailOnce(String(task.id));
                                }
                                setDefectDrawerState({
                                    isOpen: true,
                                    mode,
                                    // Edit always waits for getRDTaskById to avoid stale list-row payload overriding detail.
                                    task: mode === 'edit' ? null : (task || null),
                                });
                                // Keep URL in sync so deep-link fetch and list selection share one source of truth; avoids stale getRDTaskById overwriting the drawer.
                                setSearchParams((prev) => {
                                    const p = new URLSearchParams(prev);
                                    p.set('tab', 'defects');
                                    if (mode === 'edit' && task?.id) {
                                        p.set('defectId', String(task.id));
                                    } else {
                                        p.delete('defectId');
                                    }
                                    return p;
                                }, { replace: true });
                            }}
                        />
                    ) : null}
                </div>
            )}

            <QACreateTestCaseDrawer
                isOpen={isCreateDrawerOpen}
                onClose={() => setIsCreateDrawerOpen(false)}
                t={t}
                createForm={createForm}
                setCreateForm={setCreateForm}
                stripCasePrefix={stripCasePrefix}
                members={members}
                productLines={productLines}
                addCreateStep={addCreateStep}
                updateCreateStep={updateCreateStep}
                removeCreateStep={removeCreateStep}
                handleCreate={handleCreate}
                creating={creating}
            />

            {renderPortal(
                <QAInventoryDrawer
                    isOpen={isInventoryDrawerOpen}
                    onClose={() => setIsInventoryDrawerOpen(false)}
                    t={t}
                    inventoryForm={inventoryForm}
                    setInventoryForm={setInventoryForm}
                    productLines={productLines}
                    selectedInventoryProductLineIds={selectedInventoryProductLineIds}
                    members={members}
                    inventoryIterationOptions={inventoryIterationOptions}
                    inventoryStatusOptions={inventoryStatusOptions}
                    inventoryInvolvedMemberIds={inventoryInvolvedMemberIds}
                    setInventoryInvolvedMemberIds={setInventoryInvolvedMemberIds}
                    handleSaveInventoryRow={handleSaveInventoryRow}
                />
            )}

            {renderPortal(
                <QAEnvironmentDrawer
                    isOpen={isEnvironmentDrawerOpen}
                    onClose={() => setIsEnvironmentDrawerOpen(false)}
                    t={t}
                    editingEnvironmentId={editingEnvironmentId}
                    environmentForm={environmentForm}
                    setEnvironmentForm={setEnvironmentForm}
                    handleSaveEnvironment={handleSaveEnvironment}
                    savingEnvironment={savingEnvironment}
                />
            )}

            {renderPortal(
                <QAAccountDrawer
                    isOpen={isAccountDrawerOpen}
                    onClose={() => setIsAccountDrawerOpen(false)}
                    t={t}
                    editingAccountId={editingAccountId}
                    accountForm={accountForm}
                    setAccountForm={setAccountForm}
                    isAccountPasswordVisible={isAccountPasswordVisible}
                    setIsAccountPasswordVisible={setIsAccountPasswordVisible}
                    handleSaveAccount={handleSaveAccount}
                    savingAccount={savingAccount}
                />
            )}

            <QADefectDrawer
                isOpen={defectDrawerState.isOpen}
                onClose={closeDefectDrawer}
                mode={defectDrawerState.mode}
                task={defectDrawerState.task}
                loadingDetail={defectDetailLoading}
                t={t}
                productLines={pageTab === 'defects' ? defectDrawerProductLines : productLines}
                onSaved={() => {
                    closeDefectDrawer();
                    setDefectsTabKey((k) => k + 1);
                }}
            />

            <AiQATestCaseModal
                isOpen={isAiModalOpen}
                onClose={() => setIsAiModalOpen(false)}
                onCreated={async () => {
                    await loadData();
                }}
            />
            <ConfirmDialog
                isOpen={errorDialog.isOpen}
                title={errorDialog.title}
                message={errorDialog.message}
                variant="warning"
                confirmText={t('common.close') || 'Close'}
                onConfirm={() => setErrorDialog({ isOpen: false, title: '', message: '' })}
            />
        </div>
    );
};

export default QAPage;
