import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Edit2, Trash2, Server, Users, Database, Download, Gauge } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { canAccessCapacityAssessmentUserRoutes } from '../../utils/accessControl';
import { api } from '../../services/api';
import { Customer, DeploymentHistory, ProductLine, SalesMember, DeploymentResource, Project } from '../../types';
import DeploymentHistoryDrawer from './DeploymentHistoryDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { UiButton } from '../uicontrols';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import DeploymentResourcesTab from './DeploymentResourcesTab';
import StatusBadge from '../uicontrols/StatusBadge';
import { defaultCapacityRows } from '../../config/deploymentCapacityConfig';
import * as XLSX from 'xlsx';

interface DeploymentHistoryListProps {
    customers: Customer[];
    members: SalesMember[];
    productLines: ProductLine[];
}

type CapacityRow = {
    key: string;
    name: string;
    perThousandCpu: string;
    safeWaterline: string;
    users: string;
    count: string;
    manualEstimatedCores?: string;
    manualFinalConfig?: string;
    diskCapacity?: string;
};

const DeploymentHistoryList: React.FC<DeploymentHistoryListProps> = ({ customers, members, productLines }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { showNotification, showApiError } = useNotification();
    const [records, setRecords] = useState<DeploymentHistory[]>([]);
    const [loading, setLoading] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editing, setEditing] = useState<DeploymentHistory | null>(null);
    const [deleteRecord, setDeleteRecord] = useState<DeploymentHistory | null>(null);
    const [activeTab, setActiveTab] = useState<'HISTORY' | 'RESOURCES' | 'CAPACITY'>('HISTORY');
    const [resourceOptions, setResourceOptions] = useState<DeploymentResource[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [capacityRows, setCapacityRows] = useState<CapacityRow[]>(defaultCapacityRows);

    const envLabel = (env: string) => (env === 'Dsphere_Cloud' ? 'Dsphere Cloud' : 'Customer IDC');
    const getCustomerById = (customerId?: string) => customers.find((c) => c.id === customerId);
    const getProjectById = (projectId?: string) => projects.find((p) => p.id === projectId);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        try {
            setLoading(true);
            const [historyData, resourcesData, projectData] = await Promise.all([
                api.getDeploymentHistories(),
                api.getDeploymentResources(),
                api.getProjects()
            ]);
            setRecords(historyData || []);
            setResourceOptions(resourcesData || []);
            setProjects(projectData || []);
        } catch (error) {
            console.error('Failed to load deployment histories', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const sortedRecords = useMemo(
        () => [...records].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
        [records]
    );

    const resourceNameMap = useMemo(
        () => new Map(resourceOptions.map((resource) => [resource.id, resource.resourceName])),
        [resourceOptions]
    );

    const getResourcesDisplay = (value?: string) => {
        if (!value) return '0';
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                const count = parsed
                    .map((item) => (item && typeof item === 'object' && 'id' in item ? item.id : item))
                    .filter(Boolean).length;
                return String(count);
            }
        } catch {
            const parts = value
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean);
            return String(parts.length || 0);
        }
        return '0';
    };

    const getLinkWarningLabel = (code: string) => {
        const known = t(`project.link.warning.${code}`);
        if (known && known !== `project.link.warning.${code}`) {
            return known;
        }
        return code.replace(/_/g, ' ');
    };

    const openCreate = () => {
        setEditing(null);
        setDrawerOpen(true);
    };

    const openEdit = (record: DeploymentHistory) => {
        setEditing(record);
        setDrawerOpen(true);
    };

    const handleSave = async (payload: Partial<DeploymentHistory>) => {
        try {
            if (editing?.id) {
                const updated = await api.updateDeploymentHistory(editing.id, payload);
                setRecords((prev) => prev.map((r) => (r.id === editing.id ? updated : r)));
                showNotification('Deployment history updated', 'success');
            } else {
                const created = await api.createDeploymentHistory(payload);
                setRecords((prev) => [created, ...prev]);
                showNotification('Deployment history created', 'success');
            }
        } catch (error) {
            console.error('Failed to save deployment history', error);
            showNotification('Failed to save deployment history', 'error');
            throw error;
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await api.deleteDeploymentHistory(id);
            setRecords((prev) => prev.filter((r) => r.id !== id));
            showNotification('Deployment history deleted', 'success');
        } catch (error) {
            console.error('Failed to delete deployment history', error);
            showNotification('Failed to delete deployment history', 'error');
        }
    };

    const getCapacityRoleName = (row: CapacityRow) => {
        if (row.key === 'app') {
            return t('project.deployment.capacity.row.appServer') || '应用服务器';
        }
        if (row.key === 'middleware') {
            return t('project.deployment.capacity.row.middleware') || '中间件服务器';
        }
        if (row.key === 'object') {
            return t('project.deployment.capacity.row.objectStorageRecording') || '对象存储服务器（带录屏）';
        }
        if (row.key === 'nginx') {
            return t('project.deployment.capacity.row.nginx') || 'nginx';
        }
        return row.name;
    };

    const handleExportCapacityExcel = () => {
        const headers = [
            [
                t('project.deployment.capacity.column.role') || '服务器角色',
                t('project.deployment.capacity.column.perThousandCpu') || '每千人 CPU',
                t('project.deployment.capacity.column.safeWaterline') || '安全水位线',
                t('project.deployment.capacity.column.users') || '人数',
                t('project.deployment.capacity.column.count') || '数量',
                t('project.deployment.capacity.column.estimatedCores') || '估算核心数',
                t('project.deployment.capacity.column.diskCapacity') || '硬盘容量',
                t('project.deployment.capacity.column.finalConfig') || '最终配置',
            ],
        ];

        const rows = capacityRows.map((row) => [
            getCapacityRoleName(row),
            row.perThousandCpu,
            row.safeWaterline,
            row.users,
            row.count,
            row.manualEstimatedCores ?? '',
            row.diskCapacity || '',
            row.manualFinalConfig ?? '',
        ]);

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet([...headers, ...rows]);
        XLSX.utils.book_append_sheet(wb, ws, 'Capacity');
        XLSX.writeFile(wb, 'capacity_evaluation.xlsx');
    };

    return (
        <div className="space-y-4">
            {activeTab === 'RESOURCES' ? (
                <DeploymentResourcesTab
                    customers={customers}
                    productLines={productLines}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    historyCount={records.length}
                />
            ) : (
        <StandardCardList
            title={t('project.drawer.tab.deployment') || 'Deployment'}
            titleIcon={<Server className="text-green-600 shrink-0" size={20} />}
            headerActions={
                activeTab === 'HISTORY' ? (
                    <button
                        type="button"
                        onClick={openCreate}
                        className="inline-flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors shadow-sm text-sm font-medium whitespace-nowrap"
                    >
                        <Plus size={18} />
                        {t('project.deployment.new') || 'New Deployment Record'}
                    </button>
                ) : null
            }
            tabs={[
                {
                    id: 'HISTORY',
                    label: t('project.deployment.tabDeployment') || 'Deployment',
                    icon: <Server size={16} aria-hidden />,
                    count: records.length,
                    accent: 'indigo',
                },
                {
                    id: 'RESOURCES',
                    label: t('project.deployment.resources') || 'Resources',
                    icon: <Database size={16} aria-hidden />,
                    accent: 'purple',
                },
                {
                    id: 'CAPACITY',
                    label: t('project.deployment.capacity.tab') || 'Capacity',
                    icon: <Server size={16} aria-hidden />,
                    accent: 'purple',
                },
            ]}
            activeTab={activeTab}
            onTabChange={(id) => setActiveTab(id as 'HISTORY' | 'RESOURCES' | 'CAPACITY')}
        >
            {activeTab === 'CAPACITY' ? (
                <div className="flex-1 bg-white flex flex-col">
                    <div className="px-6 py-4 border-b border-gray-100 bg-white flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <h3 className="text-sm font-semibold text-gray-900">
                                {t('project.deployment.capacity.intro.title') || '容量评估模板'}
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                                {t('project.deployment.capacity.intro.subtitle') || '根据人群规模和安全水位线，预估所需 CPU 核心数和硬件配置。'}
                            </p>
                            <p className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-md px-2 py-1.5">
                                {t('project.deployment.capacity.intro.engineNote')}
                            </p>
                            <p className="mt-1 text-xs text-gray-500">
                                {t('project.deployment.capacity.intro.roles') || '典型角色包括：应用服务器、中间件服务器、对象存储服务器（带录屏）、Nginx 网关。'}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {canAccessCapacityAssessmentUserRoutes(user) ? (
                                <UiButton
                                    type="button"
                                    onClick={() => navigate('/capacity-assessment?from=deployment')}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-blue-700 border border-blue-200 hover:bg-blue-50 transition-colors"
                                >
                                    <Gauge size={14} aria-hidden />
                                    {t('project.deployment.capacity.openEnginePage') || 'Template-based engine'}
                                </UiButton>
                            ) : null}
                            <button
                                type="button"
                                onClick={handleExportCapacityExcel}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                            >
                                <Download size={14} />
                                {t('project.deployment.capacity.export') || '导出 Excel'}
                            </button>
                        </div>
                    </div>
                    <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} flex-1`}>
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.role') || '服务器角色'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.perThousandCpu') || '每千人 CPU'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.safeWaterline') || '安全水位线'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.users') || '人数'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.count') || '数量'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.estimatedCores') || '估算核心数'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.diskCapacity') || '硬盘容量'}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.capacity.column.finalConfig') || '最终配置'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {capacityRows.map((row) => (
                                <tr key={row.key} className="transition-colors hover:bg-indigo-50/20">
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        {getCapacityRoleName(row)}
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="number"
                                            value={row.perThousandCpu}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, perThousandCpu: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-24 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            step="0.01"
                                            min="0"
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="number"
                                            value={row.safeWaterline}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, safeWaterline: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-24 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            step="0.01"
                                            min="0"
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="number"
                                            value={row.users}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, users: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-24 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            min="0"
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="number"
                                            value={row.count}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, count: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-20 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            min="0"
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="text"
                                            value={row.manualEstimatedCores ?? ''}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, manualEstimatedCores: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-28 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            aria-label={t('project.deployment.capacity.column.estimatedCores')}
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <input
                                            type="text"
                                            value={row.diskCapacity || ''}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, diskCapacity: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-32 px-2 py-1 border border-gray-300 rounded-md text-sm"
                                        />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 min-w-[12rem]`}>
                                        <input
                                            type="text"
                                            value={row.manualFinalConfig ?? ''}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                setCapacityRows((prev) =>
                                                    prev.map((r) =>
                                                        r.key === row.key ? { ...r, manualFinalConfig: value } : r
                                                    )
                                                );
                                            }}
                                            className="w-full min-w-[10rem] px-2 py-1 border border-gray-300 rounded-md text-sm"
                                            aria-label={t('project.deployment.capacity.column.finalConfig')}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    </div>
                </div>
            ) : (
            <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} min-h-[400px]`}>
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.date') || 'Date'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.company') || 'Customer'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.environment') || 'Environment'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.status') || 'Status'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.checklist.productLines') || 'Product Line'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.members') || 'Members'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.description') || 'Description'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.resources') || 'Resources'}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            <tr><td className={`${STANDARD_CARD_LIST_STYLES.listCell} py-10 text-center text-gray-500`} colSpan={8}>{t('common.loading') || 'Loading...'}</td></tr>
                        ) : sortedRecords.length === 0 ? (
                            <tr><td className={`${STANDARD_CARD_LIST_STYLES.listCell} py-10 text-center text-gray-500`} colSpan={8}>{t('project.deployment.noHistoryRecords') || 'No deployment history records'}</td></tr>
                        ) : (
                            sortedRecords.map((record) => (
                                <tr
                                    key={record.id}
                                    className={`${STANDARD_CARD_LIST_STYLES.listRow} hover:bg-green-50/20 group`}
                                    onClick={() => openEdit(record)}
                                >
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.date || '-'}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap`}>
                                        {(() => {
                                            const customer = getCustomerById(record.customerId);
                                            const label = record.customerName || customer?.shortName || customer?.companyName || record.customerId || '-';
                                            return (
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div className="w-7 h-7 rounded-md bg-gray-50 border border-gray-100 flex items-center justify-center overflow-hidden shrink-0">
                                                        {customer?.logo ? (
                                                            <img src={customer.logo} alt={label} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <span className="text-[10px] font-bold text-gray-400">
                                                                {label.charAt(0).toUpperCase()}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <span className="text-sm font-medium text-gray-800 truncate block">{label}</span>
                                                        {record.salesProjectId ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    navigate(`/salesprojects/${record.salesProjectId}`);
                                                                }}
                                                                className="text-[11px] text-indigo-600 hover:text-indigo-800 hover:underline truncate block text-left"
                                                            >
                                                                {getProjectById(record.salesProjectId)?.name || t('project.link.openSalesProject')}
                                                            </button>
                                                        ) : (
                                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-rose-100 text-rose-700 border border-rose-200 mt-0.5">
                                                                {t('project.link.missingSalesProject')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{envLabel(record.environment)}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                                        <StatusBadge status={record.status} />
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.productLineName || record.productLineId}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700`}>
                                        <div className="flex items-center gap-1">
                                            <Users size={14} className="text-gray-400" />
                                            <span className="line-clamp-2">{record.memberNames?.join(', ') || '-'}</span>
                                        </div>
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 max-w-[260px]`}><div className="line-clamp-2" dangerouslySetInnerHTML={{ __html: record.description || '-' }} /></td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 relative pr-40 whitespace-nowrap`}>
                                        <div className="font-medium">{getResourcesDisplay(record.resources)}</div>
                                        {(record.linkWarnings || []).length > 0 && (
                                            <div className="mt-1 flex flex-wrap gap-1">
                                                {(record.linkWarnings || []).map((warning) => (
                                                    <span key={`${record.id}-${warning}`} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-rose-100 text-rose-700 border border-rose-200">
                                                        {getLinkWarningLabel(warning)}
                                                    </span>
                                                ))}
                                                {(record.linkWarnings || []).includes('missing_sales_project_link') && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigate('/salesprojects');
                                                        }}
                                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-100 text-indigo-700 border border-indigo-200 hover:bg-indigo-200 transition-colors"
                                                    >
                                                        {t('project.link.openSalesProject')}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        <div className="absolute right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-2 bg-white/90 backdrop-blur-sm px-1.5 py-1 rounded-md">
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openEdit(record);
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors"
                                            >
                                                <Edit2 size={12} />
                                                {t('common.edit') || 'Modify'}
                                            </button>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteRecord(record);
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
                                            >
                                                <Trash2 size={12} />
                                                {t('common.delete') || 'Delete'}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
            )}

            <DeploymentHistoryDrawer
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                initialData={editing}
                onSave={handleSave}
                customers={customers}
                members={members}
                productLines={productLines}
                resourceOptions={resourceOptions}
                projects={projects}
            />

            <ConfirmDialog
                isOpen={!!deleteRecord}
                title={t('project.deployment.deleteHistoryTitle') || 'Delete deployment history'}
                message={(t('project.deployment.deleteHistoryMessage') || 'Are you sure you want to delete this deployment history record{suffix}?').replace('{suffix}', deleteRecord?.customerName ? ` ${t('common.for') || 'for'} ${deleteRecord.customerName}` : '')}
                variant="danger"
                confirmText={t('common.delete') || 'Delete'}
                cancelText={t('common.cancel')}
                onCancel={() => setDeleteRecord(null)}
                onConfirm={async () => {
                    if (!deleteRecord?.id) return;
                    await handleDelete(deleteRecord.id);
                    setDeleteRecord(null);
                }}
            />
        </StandardCardList>
            )}
        </div>
    );
};

export default DeploymentHistoryList;
