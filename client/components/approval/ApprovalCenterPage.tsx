import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Download, FileText, GitBranch, Handshake, History, Inbox, Loader2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission, canViewApprovalCenterTab } from '../../utils/accessControl';
import { REFRESH_APPROVAL_CENTER_PENDING_COUNT } from '../../utils/layoutEvents';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { ApprovalCenterRecord, ApprovalCenterRecordDetail } from '../../types';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle, StandardDrawerReadOnlyField } from '../uicontrols/StandardDrawer';
import UiButton from '../uicontrols/UiButton';
import TabSelector from '../uicontrols/TabSelector';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import ApprovalWorkflowShell from './ApprovalWorkflowShell';
import ApprovalFlowDefinitionsTab from './ApprovalFlowDefinitionsTab';
import {
    ApprovalDetailSummarySection,
    ApprovalEmployeeLoanPaymentDetailSection,
    mapDetailToWorkflowSteps
} from './approvalDetailShared';
import type { ApprovalCenterTabId } from '../../constants/permissions';

const ALL_TAB_IDS: ApprovalCenterTabId[] = ['tasks', 'myApplications', 'history', 'handled', 'definitions'];

const TAB_URL_MAP: Record<ApprovalCenterTabId, string | null> = {
    tasks: null,
    myApplications: 'my-applications',
    history: 'history',
    handled: 'handled',
    definitions: 'definitions',
};

const URL_TO_TAB: Record<string, ApprovalCenterTabId> = {
    'my-applications': 'myApplications',
    history: 'history',
    handled: 'handled',
    definitions: 'definitions',
};

const formatDate = (d: string | null | undefined) => {
    if (!d) return '-';
    const date = new Date(d);
    if (Number.isNaN(date.getTime())) return String(d);
    return date.toLocaleString();
};

const getStatusBadgeClass = (status: string) => {
    switch (status) {
        case 'PENDING':
            return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'COMPLETED':
        case 'APPROVED':
            return 'bg-green-100 text-green-800 border-green-200';
        case 'REJECTED':
            return 'bg-red-100 text-red-800 border-red-200';
        case 'CANCELLED':
        case 'WITHDRAW':
            return 'bg-gray-100 text-gray-800 border-gray-200';
        case 'RUNNING':
            return 'bg-amber-50 text-amber-900 border-amber-200';
        default:
            return 'bg-gray-100 text-gray-800 border-gray-200';
    }
};

const ApprovalCenterPage: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const canReadFlowDefinitions = hasApiPermission(user, 'APPROVAL_CENTER', 'READ');
    const canEditFlowDefinitions = hasApiPermission(user, 'APPROVAL_CENTER', 'EDIT');
    const [loading, setLoading] = useState(false);
    const [myApplicationsLoading, setMyApplicationsLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [handledLoading, setHandledLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [rows, setRows] = useState<ApprovalCenterRecord[]>([]);
    const [myApplicationsRows, setMyApplicationsRows] = useState<ApprovalCenterRecord[]>([]);
    const [historyRows, setHistoryRows] = useState<ApprovalCenterRecord[]>([]);
    const [handledRows, setHandledRows] = useState<ApprovalCenterRecord[]>([]);
    const [downloadingHistoryPdfRowId, setDownloadingHistoryPdfRowId] = useState<string | null>(null);
    const [selectedRecord, setSelectedRecord] = useState<ApprovalCenterRecord | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detail, setDetail] = useState<ApprovalCenterRecordDetail | null>(null);
    const [timeline, setTimeline] = useState<{ events?: any[] } | null>(null);

    const allowedTabs = useMemo(() => {
        return ALL_TAB_IDS.filter((tabId) => {
            if (!canViewApprovalCenterTab(user, tabId)) return false;
            if (tabId === 'definitions' && !canReadFlowDefinitions) return false;
            return true;
        });
    }, [user, canReadFlowDefinitions]);

    const mainTabParam = String(searchParams.get('tab') || '').trim().toLowerCase();
    const mainTab: ApprovalCenterTabId = useMemo(() => {
        const parsed = URL_TO_TAB[mainTabParam] ?? 'tasks';
        if (allowedTabs.includes(parsed)) return parsed;
        return allowedTabs[0] ?? 'tasks';
    }, [mainTabParam, allowedTabs]);

    const loadRows = useCallback(async () => {
        try {
            setLoading(true);
            const data = await api.common.getApprovalCenterTasks();
            setRows(Array.isArray(data?.data) ? data.data : []);
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setLoading(false);
        }
    }, [showNotification, t]);

    useEffect(() => {
        if (mainTab === 'tasks') void loadRows();
    }, [mainTab, loadRows]);

    const loadHistoryRows = useCallback(async () => {
        try {
            setHistoryLoading(true);
            const data = await api.common.getApprovalCenterHistory();
            setHistoryRows(Array.isArray(data?.data) ? data.data : []);
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setHistoryLoading(false);
        }
    }, [showNotification, t]);

    const loadHandledRows = useCallback(async () => {
        try {
            setHandledLoading(true);
            const data = await api.common.getApprovalCenterHandled();
            setHandledRows(Array.isArray(data?.data) ? data.data : []);
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setHandledLoading(false);
        }
    }, [showNotification, t]);

    const loadMyApplicationsRows = useCallback(async () => {
        try {
            setMyApplicationsLoading(true);
            const data = await api.common.getApprovalCenterMyApplications();
            setMyApplicationsRows(Array.isArray(data?.data) ? data.data : []);
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setMyApplicationsLoading(false);
        }
    }, [showNotification, t]);

    const handleDownloadHistoryExpensePdf = useCallback(
        async (e: React.MouseEvent, row: ApprovalCenterRecord) => {
            e.stopPropagation();
            const workflowId = String((row as any).workflowId || '').trim();
            if (!workflowId) {
                showNotification(t('approvalCenter.download.invalidId') || 'Missing report id', 'error');
                return;
            }
            setDownloadingHistoryPdfRowId(row.id);
            try {
                await api.downloadExpenseReportPdf(workflowId, 'zh');
                showNotification(t('approvalCenter.download.success') || 'PDF downloaded', 'success');
            } catch (error: any) {
                showNotification(error?.message || t('approvalCenter.download.failed') || 'Failed to download PDF', 'error');
            } finally {
                setDownloadingHistoryPdfRowId(null);
            }
        },
        [showNotification, t]
    );

    useEffect(() => {
        if (mainTab === 'history') void loadHistoryRows();
    }, [mainTab, loadHistoryRows]);

    useEffect(() => {
        if (mainTab === 'handled') void loadHandledRows();
    }, [mainTab, loadHandledRows]);

    useEffect(() => {
        if (mainTab === 'myApplications') void loadMyApplicationsRows();
    }, [mainTab, loadMyApplicationsRows]);

    const openRecordDrawer = async (row: any) => {
        setSelectedRecord(row);
        setDetail(null);
        setTimeline(null);
        try {
            setDetailLoading(true);
            const wfType = (row as any).workflowType || (row as any).category;
            const wfId = (row as any).workflowId || String((row as any).instanceId || '').replace(/^[^:]+-/, '');
            const instanceId = (row as any).instanceId != null ? String((row as any).instanceId).trim() : '';
            const detailPromise = api.common.getApprovalCenterRecordDetail(wfType, wfId);
            const timelinePromise =
                instanceId !== ''
                    ? api.common.getApprovalCenterInstanceTimeline(instanceId)
                    : Promise.resolve(null);
            const [nextDetail, tl] = await Promise.all([detailPromise, timelinePromise]);
            setDetail(nextDetail || null);
            if (tl && Array.isArray((tl as any).events)) {
                setTimeline(tl as { events?: any[] });
            } else {
                setTimeline(null);
            }
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setDetailLoading(false);
        }
    };

    const sourceRows =
        mainTab === 'history'
            ? historyRows
            : mainTab === 'handled'
              ? handledRows
              : mainTab === 'myApplications'
                ? myApplicationsRows
                : rows;
    const filteredRows = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        if (!keyword) return sourceRows;
        return sourceRows.filter((row: any) => {
            return (
                String(row.category || '').toLowerCase().includes(keyword)
                || String(row.flowId || '').toLowerCase().includes(keyword)
                || String(row.title || '').toLowerCase().includes(keyword)
                || String(row.status || '').toLowerCase().includes(keyword)
            );
        });
    }, [sourceRows, search]);

    const getWorkflowTypeLabel = (value: string) => {
        if (value === 'leave') return t('approvalCenter.workflowType.leave') || 'leave';
        if (value === 'payment') return t('approvalCenter.workflowType.payment') || 'payment';
        if (value === 'expense') return t('approvalCenter.workflowType.expense') || 'expense';
        if (value === 'sick' || value === 'sick_leave') {
            return t('approvalCenter.workflowType.sick') || 'Sick leave';
        }
        return value || 'unknown';
    };

    const getClientEntryLabel = (entry: string) => {
        const key = `approvalCenter.clientEntry.${entry}`;
        const translated = t(key);
        if (translated !== key) return translated;
        return entry;
    };

    const getApprovalStepsForDetail = (d: ApprovalCenterRecordDetail) => mapDetailToWorkflowSteps(d, t);

    const getStatusLabel = (value: string) =>
        t(`approvalCenter.status.${value?.toLowerCase()}`) || value;

    const setMainTab = useCallback(
        (id: string) => {
            setSearch('');
            setSearchParams(
                (prev) => {
                    const p = new URLSearchParams(prev);
                    const urlValue = TAB_URL_MAP[id as ApprovalCenterTabId];
                    if (urlValue) {
                        p.set('tab', urlValue);
                    } else {
                        p.delete('tab');
                    }
                    return p;
                },
                { replace: true }
            );
        },
        [setSearchParams]
    );

    const refreshActiveList = useCallback(() => {
        if (mainTab === 'history') void loadHistoryRows();
        else if (mainTab === 'handled') void loadHandledRows();
        else if (mainTab === 'myApplications') void loadMyApplicationsRows();
        else void loadRows();
    }, [mainTab, loadHistoryRows, loadHandledRows, loadMyApplicationsRows, loadRows]);

    const taskDrawerApprovalActions = useMemo(() => {
        if (mainTab !== 'tasks' || detailLoading || !detail) return [];
        if ((detail as ApprovalCenterRecordDetail).canPostApprovalActions === false) return [];
        const actions = (selectedRecord as any)?.actions;
        return Array.isArray(actions) ? actions : [];
    }, [mainTab, detailLoading, detail, selectedRecord]);

    useEffect(() => {
        if (mainTabParam && !allowedTabs.includes(URL_TO_TAB[mainTabParam] ?? 'tasks')) {
            setSearchParams(
                (prev) => {
                    const p = new URLSearchParams(prev);
                    p.delete('tab');
                    return p;
                },
                { replace: true }
            );
        }
    }, [mainTabParam, allowedTabs, setSearchParams]);

    const tt = useCallback(
        (key: string, fallback: string) => {
            const v = t(key);
            return !v || v === key ? fallback : v;
        },
        [t]
    );

    const tabConfig: { id: ApprovalCenterTabId; label: string; icon: React.ReactNode }[] = [
        { id: 'tasks', label: t('approvalCenter.tab.tasks') || 'My Tasks', icon: <Inbox size={16} /> },
        { id: 'myApplications', label: t('approvalCenter.tab.myApplications') || 'My Applications', icon: <FileText size={16} /> },
        { id: 'history', label: t('approvalCenter.tab.history') || 'History', icon: <History size={16} /> },
        { id: 'handled', label: t('approvalCenter.tab.handled') || 'Handled', icon: <Handshake size={16} /> },
        { id: 'definitions', label: t('approvalCenter.tab.definitions') || 'Flow Definitions', icon: <GitBranch size={16} /> },
    ];

    const visibleTabs = useMemo(
        () => tabConfig.filter((tab) => allowedTabs.includes(tab.id)),
        [allowedTabs, t],
    );

    const isActiveLoading =
        mainTab === 'history' ? historyLoading
            : mainTab === 'handled' ? handledLoading
                : mainTab === 'myApplications' ? myApplicationsLoading
                    : loading;
    const isHistoryReadOnlyDrawer = mainTab === 'history';

    const emptyMessage =
        mainTab === 'history' ? (t('approvalCenter.emptyHistory') || 'No history records found.')
            : mainTab === 'handled' ? (t('approvalCenter.emptyHandled') || 'No participated workflows.')
                : mainTab === 'myApplications' ? (t('approvalCenter.emptyMyApplications') || 'No pending applications.')
                    : (t('approvalCenter.empty') || 'No workflow records found.');

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Page Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <CheckSquare className="text-indigo-600" size={24} />
                        {t('approvalCenter.title') || 'Approval Center'}
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">
                        {t('approvalCenter.subtitle') || 'All workflow records requiring approvals.'}
                    </p>
                </div>
                <div className="flex md:justify-end md:items-center">
                    <TabSelector
                        tabs={visibleTabs}
                        activeTab={mainTab}
                        onTabChange={setMainTab}
                    />
                </div>
            </div>

            {/* Tab Content */}
            {mainTab === 'definitions' ? (
                <ApprovalFlowDefinitionsTab tt={tt} canEdit={canEditFlowDefinitions} />
            ) : (
                <StandardCardList
                    title={
                        visibleTabs.find((tab) => tab.id === mainTab)?.label
                        || t('approvalCenter.title') || 'Approval Center'
                    }
                    titleIcon={<CheckSquare className="text-indigo-600" size={20} />}
                    searchPlaceholder={t('approvalCenter.searchPlaceholder') || 'Search by type, creator, status'}
                    searchValue={search}
                    onSearchChange={setSearch}
                    onSearchClear={() => setSearch('')}
                >
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                        {t('approvalCenter.column.workflowType') || 'Workflow Type'}
                                    </th>
                                    {mainTab === 'history' ? (
                                        <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                            {t('approvalCenter.column.description') || 'Description'}
                                        </th>
                                    ) : null}
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                        {t('approvalCenter.column.createdDate') || 'Created Date'}
                                    </th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                        {mainTab === 'history' || mainTab === 'handled' || mainTab === 'myApplications'
                                            ? t('approvalCenter.column.lastUpdated') || 'Last Updated'
                                            : t('approvalCenter.column.pendingDate') || 'Pending Date'}
                                    </th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                        {t('approvalCenter.column.creator') || 'Creator'}
                                    </th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                                        {t('approvalCenter.column.status') || 'Status'}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-100">
                                {isActiveLoading ? (
                                    <tr>
                                        <td colSpan={mainTab === 'history' ? 6 : 5} className="px-6 py-12 text-center text-gray-500">
                                            <Loader2 className="inline-block animate-spin mr-2" size={16} />
                                            {t('common.loading') || 'Loading...'}
                                        </td>
                                    </tr>
                                ) : filteredRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={mainTab === 'history' ? 6 : 5} className="px-6 py-12 text-center text-gray-500">
                                            {emptyMessage}
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRows.map((row) => (
                                        <tr
                                            key={row.id}
                                            className={STANDARD_CARD_LIST_STYLES.listRow}
                                            onClick={() => { void openRecordDrawer(row); }}
                                        >
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className="text-sm text-gray-800">
                                                    {getWorkflowTypeLabel((row as any).category)}
                                                </span>
                                            </td>
                                            {mainTab === 'history' ? (
                                                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                    <div className="text-sm text-gray-800 whitespace-pre-wrap break-words">
                                                        {(row as any).description || (row as any).title || '-'}
                                                    </div>
                                                    {(row as any).category === 'expense' && (row as any).amountAnnotation ? (
                                                        <div className="mt-1 text-xs text-indigo-600 font-medium">
                                                            {(t('approvalCenter.amountAnnotation') || 'Amount')}: {(row as any).amountAnnotation}
                                                        </div>
                                                    ) : null}
                                                </td>
                                            ) : null}
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className="text-sm text-gray-700">
                                                    {formatDate((row as any).createdAt)}
                                                </span>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <span className="text-sm text-gray-700">
                                                    {formatDate(
                                                        mainTab === 'history' || mainTab === 'handled'
                                                            ? (row as any).updatedAt || (row as any).dueAt
                                                            : mainTab === 'myApplications'
                                                              ? (row as any).updatedAt || (row as any).createdAt
                                                              : (row as any).dueAt
                                                    )}
                                                </span>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <UiButton
                                                    type="button"
                                                    className="inline-flex items-center gap-2 hover:text-blue-700"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        void openRecordDrawer(row);
                                                    }}
                                                >
                                                    {(() => {
                                                        const crUrl = getPrivateAvatarProxyUrl((row as any).applicant?.avatarUrl);
                                                        const crName = (row as any).applicant?.name || (row as any).title || '?';
                                                        const crInitials = crName.slice(0, 2).toUpperCase();
                                                        return crUrl && crUrl.length > 10 ? (
                                                            <img
                                                                src={crUrl}
                                                                alt={crName}
                                                                className="w-6 h-6 rounded-full object-cover border border-gray-100"
                                                            />
                                                        ) : (
                                                            <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[10px] font-semibold border border-gray-200">
                                                                {crInitials}
                                                            </div>
                                                        );
                                                    })()}
                                                    <span>{(row as any).applicant?.name || (row as any).title || '-'}</span>
                                                </UiButton>
                                            </td>
                                            <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-medium ${getStatusBadgeClass(row.status)}`}>
                                                        {getStatusLabel(row.status)}
                                                    </span>
                                                    {mainTab === 'history' && (row as any).category === 'expense' ? (
                                                        <UiButton
                                                            type="button"
                                                            className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} opacity-0 group-hover:opacity-100 text-gray-700 bg-gray-100 border border-gray-200 hover:bg-gray-200 disabled:opacity-60`}
                                                            onClick={(e) => {
                                                                void handleDownloadHistoryExpensePdf(e, row);
                                                            }}
                                                            disabled={downloadingHistoryPdfRowId === row.id}
                                                        >
                                                            {downloadingHistoryPdfRowId === row.id ? (
                                                                <Loader2 size={12} className="animate-spin" />
                                                            ) : (
                                                                <Download size={12} />
                                                            )}
                                                            {t('approvalCenter.download.pdf') || 'PDF'}
                                                        </UiButton>
                                                    ) : null}
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </StandardCardList>
            )}

            {/* Detail Drawer */}
            <StandardDrawer
                isOpen={!!selectedRecord}
                onClose={() => {
                    setSelectedRecord(null);
                    setDetail(null);
                    setTimeline(null);
                }}
                title={t('approvalCenter.drawer.title') || 'Workflow Detail'}
                subtitle={selectedRecord ? `${(selectedRecord as any).category} #${(selectedRecord as any).instanceId}` : undefined}
                widthClass="w-full md:w-[750px]"
                readOnly={isHistoryReadOnlyDrawer}
                readOnlyLabel={t('common.readOnly') || 'Read Only'}
                footerRightActions={[
                    {
                        id: 'approval-center-drawer-close',
                        label: t('common.close') || 'Close',
                        onClick: () => {
                            setSelectedRecord(null);
                            setDetail(null);
                            setTimeline(null);
                        },
                        variant: 'secondary'
                    },
                    ...taskDrawerApprovalActions.map((action: any) => ({
                        id: `action-${action.actionKey}`,
                        label: action.label || action.actionKey,
                        onClick: async () => {
                            try {
                                await api.common.postApprovalCenterAction((selectedRecord as any).taskId, action.actionKey, {});
                                showNotification(t('approvalCenter.action.applied'), 'success');
                                window.dispatchEvent(new CustomEvent(REFRESH_APPROVAL_CENTER_PENDING_COUNT));
                                void refreshActiveList();
                                setSelectedRecord(null);
                                setTimeline(null);
                            } catch (e: any) {
                                showNotification(e.message || t('approvalCenter.action.failed'), 'error');
                            }
                        },
                        variant: action.actionKey === 'APPROVE' ? 'primary' as const : 'secondary' as const
                    }))
                ]}
            >
                {detailLoading ? (
                    <div className="py-10 text-center text-gray-500">
                        <Loader2 className="inline-block animate-spin mr-2" size={16} />
                        {t('common.loading') || 'Loading...'}
                    </div>
                ) : detail ? (
                    <ApprovalWorkflowShell
                        steps={getApprovalStepsForDetail(detail)}
                        stepsTitle={t('approvalCenter.drawer.stepsHeading') || 'Approval progress'}
                    >
                        <ApprovalDetailSummarySection
                            detail={detail}
                            t={t}
                            getWorkflowTypeLabel={getWorkflowTypeLabel}
                            getStatusLabel={getStatusLabel}
                            hideTitle
                        />

                        <div>
                            <div className="space-y-5">
                                <StandardDrawerFormCard>
                                    <StandardDrawerFormCardTitle icon={<FileText size={16} />}>
                                        {t('approvalCenter.drawer.section.detail') || 'Approval content'}
                                    </StandardDrawerFormCardTitle>
                                    {detail.workflowType === 'expense' ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.expense.title') || 'Title'}
                                                value={detail.title || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.expense.totalAmount') || 'Total Amount'}
                                                value={`${detail.currency || ''} ${Number(detail.totalAmount || 0).toLocaleString()}`}
                                            />
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.expense.approvalStage') || 'Approval Stage'}
                                                value={detail.approvalStage || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.expense.description') || 'Description'}
                                                value={detail.description || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.expense.rejectionReason') || 'Rejection Reason'}
                                                value={detail.rejectionReason || '-'}
                                            />
                                        </div>
                                    ) : detail.workflowType === 'leave' || detail.workflowType === 'sick' ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.leave.leaveType') || 'Leave Type'}
                                                value={detail.leaveType || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.leave.appliedDays') || 'Applied Days'}
                                                value={detail.days ?? '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.leave.startDate') || 'Start Date'}
                                                value={formatDate(detail.startDate)}
                                            />
                                            <StandardDrawerReadOnlyField
                                                label={t('approvalCenter.drawer.leave.endDate') || 'End Date'}
                                                value={formatDate(detail.endDate)}
                                            />
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.leave.reason') || 'Reason'}
                                                value={detail.reason || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.leave.reviewer') || 'Reviewer'}
                                                value={detail.reviewedByName || '-'}
                                            />
                                            <StandardDrawerReadOnlyField
                                                className="md:col-span-2"
                                                label={t('approvalCenter.drawer.leave.reviewComment') || 'Review Comment'}
                                                value={detail.reviewComment || '-'}
                                            />
                                        </div>
                                    ) : (
                                        <ApprovalEmployeeLoanPaymentDetailSection detail={detail} t={t} />
                                    )}
                                </StandardDrawerFormCard>

                                {timeline?.events && timeline.events.length > 0 ? (
                                    <StandardDrawerFormCard>
                                        <StandardDrawerFormCardTitle icon={<History size={16} />}>
                                            {t('approvalCenter.drawer.section.auditLog') || 'Approval audit'}
                                        </StandardDrawerFormCardTitle>
                                        <div className="space-y-3">
                                            {timeline.events.map((ev: any) => (
                                                <div
                                                    key={String(ev.eventId || ev.at)}
                                                    className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm"
                                                >
                                                    <div className="flex flex-wrap items-center gap-2 text-gray-800">
                                                        <span className="font-medium">{ev.eventType || '-'}</span>
                                                        <span className="text-xs text-gray-500">{formatDate(ev.at)}</span>
                                                    </div>
                                                    <div className="mt-1 text-gray-600">
                                                        {ev.actor?.name || ev.actor?.displayName || '-'}
                                                    </div>
                                                    {ev.metadata?.clientEntry ? (
                                                        <div className="mt-1 text-xs text-gray-500">
                                                            {t('approvalCenter.audit.entry') || 'Entry'}:{' '}
                                                            {getClientEntryLabel(String(ev.metadata.clientEntry))}
                                                        </div>
                                                    ) : null}
                                                    {ev.comment ? (
                                                        <div className="mt-1 whitespace-pre-wrap text-gray-700">{ev.comment}</div>
                                                    ) : null}
                                                </div>
                                            ))}
                                        </div>
                                    </StandardDrawerFormCard>
                                ) : null}
                            </div>
                        </div>
                    </ApprovalWorkflowShell>
                ) : (
                    <div className="py-10 text-center text-gray-500">
                        {t('approvalCenter.empty') || 'No workflow records found.'}
                    </div>
                )}
            </StandardDrawer>
        </div>
    );
};

export default ApprovalCenterPage;
