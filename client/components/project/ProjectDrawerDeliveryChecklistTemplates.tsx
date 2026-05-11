import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Loader2, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import type { DeliveryPhaseChecklistTemplateItem, DeliveryPhaseStage } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';

const STAGE_OPTIONS: DeliveryPhaseStage[] = ['pre_poc', 'poc', 'pre_prod', 'prod'];

interface ProjectDrawerDeliveryChecklistTemplatesProps {
    projectId: string;
    action?: string | null;
    onActionHandled?: () => void;
}

const ProjectDrawerDeliveryChecklistTemplates: React.FC<ProjectDrawerDeliveryChecklistTemplatesProps> = ({
    projectId,
    action,
    onActionHandled
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [items, setItems] = useState<DeliveryPhaseChecklistTemplateItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState('');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<DeliveryPhaseChecklistTemplateItem | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<DeliveryPhaseChecklistTemplateItem | null>(null);
    const [form, setForm] = useState<{ stage: DeliveryPhaseStage; title: string; isRequired: boolean }>({
        stage: 'pre_poc',
        title: '',
        isRequired: true
    });
    const stageLabel = (stage: DeliveryPhaseStage) => t(`project.deliveryPhase.stage.${stage}`) || stage;
    const requiredLabel = (value: boolean) => value ? 'true' : 'false';

    const loadItems = useCallback(async () => {
        setLoading(true);
        try {
            const rows = await api.getDeliveryPhaseChecklistTemplates(projectId);
            setItems(Array.isArray(rows) ? rows : []);
        } catch (error: any) {
            showNotification(error?.message || t('common.loadFailed') || 'Failed to load', 'error');
        } finally {
            setLoading(false);
        }
    }, [projectId, showNotification, t]);

    useEffect(() => {
        void loadItems();
    }, [loadItems]);

    const groupedRows = useMemo(() => {
        const rows: Record<DeliveryPhaseStage, DeliveryPhaseChecklistTemplateItem[]> = {
            pre_poc: [],
            poc: [],
            pre_prod: [],
            prod: []
        };
        for (const item of items) {
            if (!rows[item.stage]) continue;
            rows[item.stage].push(item);
        }
        for (const stage of STAGE_OPTIONS) {
            rows[stage] = rows[stage].slice().sort((a, b) => (a.sortOrder - b.sortOrder) || (a.id - b.id));
        }
        return rows;
    }, [items]);

    const flatRows = useMemo(
        () => STAGE_OPTIONS.flatMap((stage) => groupedRows[stage]),
        [groupedRows]
    );

    const filteredRows = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        if (!keyword) return flatRows;
        return flatRows.filter((item) => {
            const stageText = stageLabel(item.stage).toLowerCase();
            return (
                stageText.includes(keyword)
                || String(item.title || '').toLowerCase().includes(keyword)
                || String(item.isRequired ? 'true' : 'false').includes(keyword)
            );
        });
    }, [flatRows, search]);

    const openAddDrawer = () => {
        setEditingItem(null);
        setForm({ stage: 'pre_poc', title: '', isRequired: true });
        setDrawerOpen(true);
    };

    const openEditDrawer = (item: DeliveryPhaseChecklistTemplateItem) => {
        setEditingItem(item);
        setForm({ stage: item.stage, title: item.title, isRequired: item.isRequired });
        setDrawerOpen(true);
    };

    useEffect(() => {
        if (action !== 'new') return;
        openAddDrawer();
        onActionHandled?.();
    }, [action, onActionHandled]);

    const handleSave = async () => {
        if (!form.title.trim()) {
            showNotification(t('project.deliveryChecklistTemplates.itemRequired') || 'Check Item is required.', 'warning');
            return;
        }
        try {
            setSaving(true);
            if (editingItem) {
                await api.updateDeliveryPhaseChecklistTemplate(projectId, editingItem.id, {
                    stage: form.stage,
                    title: form.title.trim(),
                    isRequired: form.isRequired
                });
            } else {
                await api.createDeliveryPhaseChecklistTemplate(projectId, {
                    stage: form.stage,
                    title: form.title.trim(),
                    isRequired: form.isRequired
                });
            }
            showNotification(t('common.saveSuccess') || 'Saved', 'success');
            setDrawerOpen(false);
            await loadItems();
        } catch (error: any) {
            showNotification(error?.message || t('common.saveError') || 'Failed to save', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        try {
            await api.deleteDeliveryPhaseChecklistTemplate(projectId, deleteTarget.id);
            showNotification(t('common.deleteSuccess') || 'Deleted', 'success');
            setDeleteTarget(null);
            if (editingItem && editingItem.id === deleteTarget.id) {
                setDrawerOpen(false);
                setEditingItem(null);
            }
            await loadItems();
        } catch (error: any) {
            showNotification(error?.message || t('common.deleteFailed') || 'Failed to delete', 'error');
        }
    };

    return (
        <div className="space-y-4 animate-fade-in">
            <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col">
                <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                    <div className="flex flex-col lg:flex-row gap-4 lg:justify-between lg:items-center">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                <ClipboardList className="text-indigo-600" size={24} />
                                {t('project.deliveryChecklistTemplates.title') || 'Delivery Checklist Templates'}
                            </h2>
                            <p className="text-sm text-gray-600 mt-1">
                                {t('project.deliveryChecklistTemplates.subtitle') || 'Manage reusable checklist items that auto-apply in Delivery Process.'}
                            </p>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 lg:justify-end">
                            <div className="relative w-full sm:w-auto sm:min-w-[260px]">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder={t('project.deliveryChecklistTemplates.searchPlaceholder') || 'Search by stage, item, or required'}
                                    className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                        title={t('common.clear') || 'Clear'}
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={openAddDrawer}
                                className="inline-flex items-center justify-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                            >
                                <Plus size={18} />
                                {t('project.deliveryChecklistTemplates.addButton') || 'Add Check Item'}
                            </button>
                        </div>
                    </div>
                </div>
                {search.trim() && (
                    <div className="px-5 py-2 bg-indigo-50 border-b border-indigo-100">
                        <p className="text-sm text-indigo-700">
                            {filteredRows.length === 0
                                ? (t('project.deliveryChecklistTemplates.noSearchResults') || 'No checklist items matched your search.')
                                : (t('project.deliveryChecklistTemplates.searchResults')?.replace('{count}', String(filteredRows.length))
                                    || `Found ${filteredRows.length} checklist items`)}
                        </p>
                    </div>
                )}
                {loading ? (
                    <div className="p-8 text-center text-gray-500 text-sm flex-1">{t('common.loading') || 'Loading...'}</div>
                ) : (
                    <div className="overflow-x-auto flex-1 bg-white">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider">
                                    <th className="px-6 py-4 font-medium">{t('project.deliveryChecklistTemplates.stage') || 'Delivery Stage'}</th>
                                    <th className="px-6 py-4 font-medium">{t('project.deliveryChecklistTemplates.item') || 'Check Item'}</th>
                                    <th className="px-6 py-4 font-medium">{t('project.deliveryChecklistTemplates.required') || 'Required'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredRows.map((item) => (
                                    <tr
                                        key={item.id}
                                        className="hover:bg-gray-50 cursor-pointer"
                                        onClick={() => openEditDrawer(item)}
                                    >
                                        <td className="px-6 py-4 text-sm text-gray-700">{stageLabel(item.stage)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700 whitespace-pre-wrap">{item.title}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{requiredLabel(item.isRequired)}</td>
                                    </tr>
                                ))}
                                {filteredRows.length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="px-6 py-12 text-center text-sm text-gray-400">
                                            {search.trim()
                                                ? (t('project.deliveryChecklistTemplates.noSearchResults') || 'No checklist items matched your search.')
                                                : (t('project.deliveryChecklistTemplates.empty') || 'No checklist templates yet.')}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && (
                    <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center">
                        <span>
                            {(t('project.deliveryChecklistTemplates.showing')?.replace('{count}', String(filteredRows.length)))
                                || `Showing ${filteredRows.length} checklist items`}
                        </span>
                        <span>
                            {(t('project.deliveryChecklistTemplates.total')?.replace('{total}', String(items.length)))
                                || `Total: ${items.length}`}
                        </span>
                    </div>
                )}
            </div>

            <StandardDrawer
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                title={editingItem
                    ? (t('project.deliveryChecklistTemplates.editTitle') || 'Edit Check Item')
                    : (t('project.deliveryChecklistTemplates.addTitle') || 'Add Check Item')}
                widthClass="MiddleDrawerWidth"
                footerRightActions={editingItem ? [
                    {
                        id: 'cancel',
                        label: t('common.cancel') || 'Cancel',
                        onClick: () => setDrawerOpen(false),
                        variant: 'secondary' as const
                    },
                    {
                        id: 'delete',
                        label: t('common.delete') || 'Delete',
                        onClick: () => setDeleteTarget(editingItem),
                        variant: 'secondary' as const,
                        icon: <Trash2 size={14} />
                    },
                    {
                        id: 'save',
                        label: t('common.save') || 'Save',
                        onClick: () => { void handleSave(); },
                        variant: 'primary' as const,
                        disabled: saving,
                        icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />
                    }
                ] : [
                    {
                        id: 'cancel',
                        label: t('common.cancel') || 'Cancel',
                        onClick: () => setDrawerOpen(false),
                        variant: 'secondary' as const
                    },
                    {
                        id: 'save',
                        label: t('common.save') || 'Save',
                        onClick: () => { void handleSave(); },
                        variant: 'primary' as const,
                        disabled: saving,
                        icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />
                    }
                ]}
            >
                <div className="space-y-5">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.deliveryChecklistTemplates.stage') || 'Delivery Stage'}
                        </label>
                        <select
                            value={form.stage}
                            onChange={(e) => setForm((prev) => ({ ...prev, stage: e.target.value as DeliveryPhaseStage }))}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        >
                            {STAGE_OPTIONS.map((stage) => (
                                <option key={stage} value={stage}>{stageLabel(stage)}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.deliveryChecklistTemplates.item') || 'Check Item'}
                        </label>
                        <textarea
                            rows={4}
                            value={form.title}
                            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                            placeholder={t('project.deliveryChecklistTemplates.itemPlaceholder') || 'Enter check item'}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-y"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.deliveryChecklistTemplates.required') || 'Required'}
                        </label>
                        <select
                            value={form.isRequired ? 'true' : 'false'}
                            onChange={(e) => setForm((prev) => ({ ...prev, isRequired: e.target.value === 'true' }))}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        >
                            <option value="true">true</option>
                            <option value="false">false</option>
                        </select>
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={deleteTarget != null}
                title={t('project.deliveryChecklistTemplates.deleteConfirmTitle') || 'Delete check item'}
                message={t('project.deliveryChecklistTemplates.deleteConfirmMessage') || 'Are you sure you want to delete this check item?'}
                confirmText={t('common.confirm') || 'Confirm'}
                cancelText={t('common.cancel') || 'Cancel'}
                onConfirm={() => { void handleDelete(); }}
                onCancel={() => setDeleteTarget(null)}
                variant="danger"
            />
        </div>
    );
};

export default ProjectDrawerDeliveryChecklistTemplates;
