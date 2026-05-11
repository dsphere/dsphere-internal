import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Loader2, Plus, Save, Search, Trash2, X, Settings } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { deliveryCenterApi } from './api/deliveryCenterApi';
import type { DeliveryPhaseChecklistTemplateItem, DeliveryPhaseStage } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCardList from '../uicontrols/StandardCardList';

const STAGE_OPTIONS: DeliveryPhaseStage[] = ['pre_poc', 'poc', 'pre_prod', 'prod'];

interface DeliveryPhaseChecklistTemplatesProps {
    projectId: string;
}

const DeliveryPhaseChecklistTemplates: React.FC<DeliveryPhaseChecklistTemplatesProps> = ({ projectId }) => {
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

    const stageLabel = (stage: DeliveryPhaseStage) => t(`deliveryCenter.stage.${stage}`) || stage;
    const requiredLabel = (value: boolean) => value ? t('common.yes') || 'Yes' : t('common.no') || 'No';

    const loadItems = useCallback(async () => {
        setLoading(true);
        try {
            const rows = await deliveryCenterApi.getDeliveryPhaseChecklistTemplates(projectId);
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
            );
        });
    }, [flatRows, search, stageLabel]);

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

    const handleSave = async () => {
        if (!form.title.trim()) {
            showNotification(t('deliveryCenter.checklistTemplates.itemRequired') || 'Check Item is required.', 'warning');
            return;
        }
        try {
            setSaving(true);
            if (editingItem) {
                await deliveryCenterApi.updateDeliveryPhaseChecklistTemplate(projectId, editingItem.id, {
                    stage: form.stage,
                    title: form.title.trim(),
                    isRequired: form.isRequired
                });
            } else {
                await deliveryCenterApi.createDeliveryPhaseChecklistTemplate(projectId, {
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
            await deliveryCenterApi.deleteDeliveryPhaseChecklistTemplate(projectId, deleteTarget.id);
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
        <StandardCardList
            title={t('deliveryCenter.nav.checklistTemplates') || '交付项设置'}
            titleIcon={<ClipboardList size={22} className="text-indigo-600" />}
        >
            <div className="flex flex-col h-full">
                {/* Toolbar */}
                <div className="flex items-center justify-end px-6 py-4 border-b border-gray-100 bg-white">
                    <button
                        type="button"
                        onClick={openAddDrawer}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium"
                    >
                        <Plus size={16} />
                        {t('deliveryCenter.checklistTemplates.addButton') || '添加交付项'}
                    </button>
                </div>

                {/* Search */}
                <div className="px-6 py-3 bg-gray-50 border-b border-gray-100">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('deliveryCenter.checklistTemplates.searchPlaceholder') || '搜索阶段、交付项...'}
                            className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all text-sm"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-auto">
                    {loading ? (
                        <div className="flex items-center justify-center h-64">
                            <Loader2 size={32} className="animate-spin text-gray-400" />
                        </div>
                    ) : filteredRows.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                            <ClipboardList size={48} className="text-gray-300 mb-3" />
                            <p className="text-sm">{search ? (t('deliveryCenter.checklistTemplates.noSearchResults') || '无匹配结果') : (t('deliveryCenter.checklistTemplates.empty') || '暂无交付项模板')}</p>
                        </div>
                    ) : (
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                                    <th className="px-6 py-4 font-medium">{t('deliveryCenter.stage.label') || '交付阶段'}</th>
                                    <th className="px-6 py-4 font-medium">{t('deliveryCenter.checklistTemplates.item') || '交付项'}</th>
                                    <th className="px-6 py-4 font-medium">{t('deliveryCenter.checklistTemplates.required') || '必填'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredRows.map((item) => (
                                    <tr
                                        key={item.id}
                                        className="hover:bg-indigo-50/50 cursor-pointer transition-colors"
                                        onClick={() => openEditDrawer(item)}
                                    >
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                                item.stage === 'pre_poc' ? 'bg-gray-100 text-gray-600' :
                                                item.stage === 'poc' ? 'bg-blue-100 text-blue-700' :
                                                item.stage === 'pre_prod' ? 'bg-orange-100 text-orange-700' :
                                                'bg-green-100 text-green-700'
                                            }`}>
                                                {stageLabel(item.stage)}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700 whitespace-pre-wrap">{item.title}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{requiredLabel(item.isRequired)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                {/* Footer */}
                {!loading && (
                    <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between">
                        <span>{t('deliveryCenter.checklistTemplates.showing')?.replace('{count}', String(filteredRows.length)) || `显示 ${filteredRows.length} 项`}</span>
                        <span>{t('deliveryCenter.checklistTemplates.total')?.replace('{total}', String(items.length)) || `共 ${items.length} 项`}</span>
                    </div>
                )}
            </div>

            <StandardDrawer
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                title={editingItem
                    ? (t('deliveryCenter.checklistTemplates.editTitle') || '编辑交付项')
                    : (t('deliveryCenter.checklistTemplates.addTitle') || '添加交付项')}
                widthClass="MiddleDrawerWidth"
                footerRightActions={editingItem ? [
                    {
                        id: 'cancel',
                        label: t('common.cancel') || '取消',
                        onClick: () => setDrawerOpen(false),
                        variant: 'secondary' as const
                    },
                    {
                        id: 'delete',
                        label: t('common.delete') || '删除',
                        onClick: () => setDeleteTarget(editingItem),
                        variant: 'secondary' as const,
                        icon: <Trash2 size={14} />
                    },
                    {
                        id: 'save',
                        label: t('common.save') || '保存',
                        onClick: () => { void handleSave(); },
                        variant: 'primary' as const,
                        disabled: saving,
                        icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />
                    }
                ] : [
                    {
                        id: 'cancel',
                        label: t('common.cancel') || '取消',
                        onClick: () => setDrawerOpen(false),
                        variant: 'secondary' as const
                    },
                    {
                        id: 'save',
                        label: t('common.save') || '保存',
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
                            {t('deliveryCenter.stage.label') || '交付阶段'}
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
                            {t('deliveryCenter.checklistTemplates.item') || '交付项'}
                        </label>
                        <textarea
                            rows={4}
                            value={form.title}
                            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                            placeholder={t('deliveryCenter.checklistTemplates.itemPlaceholder') || '输入交付项内容'}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-y"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('deliveryCenter.checklistTemplates.required') || '必填'}
                        </label>
                        <select
                            value={form.isRequired ? 'true' : 'false'}
                            onChange={(e) => setForm((prev) => ({ ...prev, isRequired: e.target.value === 'true' }))}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        >
                            <option value="true">{t('common.yes') || '是'}</option>
                            <option value="false">{t('common.no') || '否'}</option>
                        </select>
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={deleteTarget != null}
                title={t('deliveryCenter.checklistTemplates.deleteConfirmTitle') || '删除交付项'}
                message={t('deliveryCenter.checklistTemplates.deleteConfirmMessage') || '确定要删除此交付项吗？'}
                confirmText={t('common.confirm') || '确认'}
                cancelText={t('common.cancel') || '取消'}
                onConfirm={() => { void handleDelete(); }}
                onCancel={() => setDeleteTarget(null)}
                variant="danger"
            />
        </StandardCardList>
    );
};

export default DeliveryPhaseChecklistTemplates;
