import React, { useEffect, useMemo, useState } from 'react';
import { Database, Edit2, Plus, Trash2, Server } from 'lucide-react';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { Customer, DeploymentResource, ProductLine } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import DeploymentResourceDrawer from './DeploymentResourceDrawer';

interface DeploymentResourcesTabProps {
    customers: Customer[];
    productLines: ProductLine[];
    activeTab: 'HISTORY' | 'RESOURCES' | 'CAPACITY';
    onTabChange: (tab: 'HISTORY' | 'RESOURCES' | 'CAPACITY') => void;
    historyCount: number;
}

const DeploymentResourcesTab: React.FC<DeploymentResourcesTabProps> = ({
    customers,
    productLines,
    activeTab,
    onTabChange,
    historyCount
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [records, setRecords] = useState<DeploymentResource[]>([]);
    const [loading, setLoading] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editing, setEditing] = useState<DeploymentResource | null>(null);
    const [deleteRecord, setDeleteRecord] = useState<DeploymentResource | null>(null);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        try {
            setLoading(true);
            const data = await api.getDeploymentResources();
            setRecords(data || []);
        } catch (error) {
            console.error('Failed to load deployment resources', error);
            showNotification(t('project.deployment.loadResourcesFailed') || 'Failed to load deployment resources', 'error');
        } finally {
            setLoading(false);
        }
    };

    const sortedRecords = useMemo(
        () => [...records].sort((a, b) => (Number(b.itemNo || 0) - Number(a.itemNo || 0)) || (b.updatedAt || '').localeCompare(a.updatedAt || '')),
        [records]
    );

    const handleSave = async (payload: Partial<DeploymentResource>) => {
        try {
            if (editing?.id) {
                const updated = await api.updateDeploymentResource(editing.id, payload);
                setRecords((prev) => prev.map((r) => (r.id === editing.id ? updated : r)));
                showNotification(t('project.deployment.resourceUpdated') || 'Deployment resource updated', 'success');
            } else {
                const created = await api.createDeploymentResource(payload);
                setRecords((prev) => [created, ...prev]);
                showNotification(t('project.deployment.resourceCreated') || 'Deployment resource created', 'success');
            }
        } catch (error) {
            console.error('Failed to save deployment resource', error);
            showNotification(t('project.deployment.saveResourceFailed') || 'Failed to save deployment resource', 'error');
            throw error;
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await api.deleteDeploymentResource(id);
            setRecords((prev) => prev.filter((r) => r.id !== id));
            showNotification(t('project.deployment.resourceDeleted') || 'Deployment resource deleted', 'success');
        } catch (error) {
            console.error('Failed to delete deployment resource', error);
            showNotification(t('project.deployment.deleteResourceFailed') || 'Failed to delete deployment resource', 'error');
        }
    };

    return (
        <StandardCardList
            title={t('project.deployment.resources') || 'Resources'}
            titleIcon={<Database className="text-blue-600 shrink-0" size={20} />}
            headerActions={
                <CardListActionButton
                    variant="primary"
                    icon={<Plus size={18} />}
                    label={t('project.deployment.newResource') || 'New Resource'}
                    onClick={() => {
                        setEditing(null);
                        setDrawerOpen(true);
                    }}
                />
            }
            tabs={[
                {
                    id: 'HISTORY',
                    label: t('project.deployment.tabDeployment') || 'Deployment',
                    icon: <Server size={16} aria-hidden />,
                    count: historyCount,
                    accent: 'indigo',
                },
                {
                    id: 'RESOURCES',
                    label: t('project.deployment.resources') || 'Resources',
                    icon: <Database size={16} aria-hidden />,
                    count: records.length,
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
            onTabChange={(id) => onTabChange(id as 'HISTORY' | 'RESOURCES' | 'CAPACITY')}
        >
            <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} min-h-[400px]`}>
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.category') || 'Category'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.requiredOptional') || 'Optional'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.categoryPurpose') || 'Purpose'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.type') || 'Type'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.quantity') || 'Quantity'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.configuration') || 'Configuration'}</th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('project.deployment.usageDescription') || 'Usage Description'}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            <tr><td className={`${STANDARD_CARD_LIST_STYLES.listCell} py-10 text-center text-gray-500`} colSpan={8}>{t('common.loading') || 'Loading...'}</td></tr>
                        ) : sortedRecords.length === 0 ? (
                            <tr><td className={`${STANDARD_CARD_LIST_STYLES.listCell} py-10 text-center text-gray-500`} colSpan={8}>{t('project.deployment.noResourcesYet') || 'No deployment resources yet'}</td></tr>
                        ) : (
                            sortedRecords.map((record) => (
                                <tr
                                    key={record.id}
                                    className={`${STANDARD_CARD_LIST_STYLES.listRow} hover:bg-blue-50/20 group`}
                                    onClick={() => {
                                        setEditing(record);
                                        setDrawerOpen(true);
                                    }}
                                >
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.resourceCategory}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.requiredLevel}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 max-w-[220px]`}><div className="line-clamp-2">{record.categoryPurpose || '-'}</div></td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.resourceType}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>{record.quantity || '-'}</td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 max-w-[240px]`}><div className="line-clamp-2">{record.configuration || '-'}</div></td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 max-w-[260px] relative pr-36`}>
                                        <div className="line-clamp-2">{record.usageDescription || '-'}</div>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-2 bg-white/90 backdrop-blur-sm px-1.5 py-1 rounded-md">
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setEditing(record);
                                                    setDrawerOpen(true);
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

            <DeploymentResourceDrawer
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                initialData={editing}
                onSave={handleSave}
                customers={customers}
                productLines={productLines}
            />

            <ConfirmDialog
                isOpen={!!deleteRecord}
                title={t('project.deployment.deleteResourceTitle') || 'Delete deployment resource'}
                message={(t('project.deployment.deleteResourceMessage') || 'Are you sure you want to delete resource "{name}"?').replace('{name}', String(deleteRecord?.resourceName || ''))}
                variant="danger"
                confirmText={t('common.delete') || 'Delete'}
                onCancel={() => setDeleteRecord(null)}
                onConfirm={async () => {
                    if (!deleteRecord?.id) return;
                    await handleDelete(deleteRecord.id);
                    setDeleteRecord(null);
                }}
            />
        </StandardCardList>
    );
};

export default DeploymentResourcesTab;
