import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { ListChecks, Loader2 } from 'lucide-react';
import { api, QuotationFunctionItem, ProjectDeliveryFunctionList, ProjectDeliveryFunctionListBody } from '../../services/api';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface ProjectDrawerDeliveryFunctionListProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialList: ProjectDeliveryFunctionList | null;
}

const ProjectDrawerDeliveryFunctionList: React.FC<ProjectDrawerDeliveryFunctionListProps> = ({
  projectId,
  isOpen,
  onClose,
  onSaved,
  initialList,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [deliveryModes, setDeliveryModes] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [deliveryModeId, setDeliveryModeId] = useState<number | ''>(initialList?.delivery_mode_id ?? '');
  const [name, setName] = useState(initialList?.name ?? '');
  const [functionItems, setFunctionItems] = useState<QuotationFunctionItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set(initialList?.function_item_ids ?? []));
  const [loadingModes, setLoadingModes] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [saving, setSaving] = useState(false);

  const isEdit = !!initialList?.id;

  useEffect(() => {
    if (!isOpen) return;
    setDeliveryModeId(initialList?.delivery_mode_id ?? '');
    setName(initialList?.name ?? '');
    setSelectedIds(new Set(initialList?.function_item_ids ?? []));
  }, [isOpen, initialList]);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingModes(true);
    api
      .getQuotationDeliveryModes()
      .then((list) => setDeliveryModes(list || []))
      .catch((e) => {
        console.error(e);
        showNotification(t('project.deliveryFunctionList.loadModesError') || 'Failed to load delivery modes', 'error');
      })
      .finally(() => setLoadingModes(false));
  }, [isOpen, showNotification]);

  useEffect(() => {
    if (!deliveryModeId || !Number(deliveryModeId)) {
      setFunctionItems([]);
      return;
    }
    setLoadingItems(true);
    api
      .getQuotationFunctionItems(Number(deliveryModeId))
      .then((list) => setFunctionItems(list || []))
      .catch((e) => {
        console.error(e);
        showNotification(t('project.deliveryFunctionList.loadItemsError') || 'Failed to load function items', 'error');
      })
      .finally(() => setLoadingItems(false));
  }, [deliveryModeId]);

  const toggleItem = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    if (!deliveryModeId || !Number(deliveryModeId)) {
      showNotification(t('project.deliveryFunctionList.selectDeliveryMode') || '请选择交付方式', 'error');
      return;
    }
    if (selectedIds.size === 0) {
      showNotification(t('quotation.functionList.resourcesRequired') || '请至少选择一项功能', 'error');
      return;
    }
    setSaving(true);
    try {
      const body: ProjectDeliveryFunctionListBody = {
        delivery_mode_id: Number(deliveryModeId),
        name: name.trim() || undefined,
        function_item_ids: Array.from(selectedIds),
      };
      if (isEdit && initialList) {
        await api.updateProjectDeliveryFunctionList(projectId, initialList.id, body);
        showNotification(t('common.saved') || 'Saved', 'success');
      } else {
        await api.createProjectDeliveryFunctionList(projectId, body);
        showNotification(t('project.deliveryFunctionList.createSuccess') || 'Created', 'success');
      }
      onSaved();
      onClose();
    } catch (e: any) {
      const msg = e?.data?.error ?? e?.message;
      showNotification(msg || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? (t('project.deliveryFunctionList.editTitle') || '编辑交付功能清单') : (t('project.deliveryFunctionList.addTitle') || '添加交付功能清单')}
      widthClass="w-full max-w-xl"
      headerIcon={<ListChecks size={20} />}
      headerGradientClass="bg-gradient-to-r from-amber-600 to-amber-700"
      footerRightActions={[
        {
          id: 'cancel',
          label: t('common.cancel') || 'Cancel',
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'save',
          label: t('common.save') || 'Save',
          onClick: handleSave,
          disabled: saving || !deliveryModeId || selectedIds.size === 0,
          variant: 'primary',
          icon: saving ? <Loader2 size={14} className="animate-spin" /> : undefined
        }
      ]}
    >
      <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('quotation.functionList.deliveryMode') || '交付方式'} <span className="text-red-500">*</span>
            </label>
            <select
              value={deliveryModeId}
              onChange={(e) => setDeliveryModeId(e.target.value === '' ? '' : Number(e.target.value))}
              disabled={loadingModes || isEdit}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-100"
            >
              <option value="">{t('project.deliveryFunctionList.selectDeliveryMode') || '请选择交付方式'}</option>
              {deliveryModes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deliveryFunctionList.listName') || '清单名称（可选）'}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              placeholder={t('project.deliveryFunctionList.listNamePlaceholder') || '例如：客户A 私有化清单'}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('quotation.functionList.resources') || '功能清单'} <span className="text-red-500">*</span> ({selectedIds.size})
            </label>
            {!deliveryModeId ? (
              <p className="text-sm text-gray-500">{t('project.deliveryFunctionList.selectDeliveryModeFirst') || '请先选择交付方式'}</p>
            ) : loadingItems ? (
              <div className="flex items-center gap-2 text-gray-500 py-4">
                <Loader2 size={18} className="animate-spin" />
                <span className="text-sm">{t('common.loading') || 'Loading...'}</span>
              </div>
            ) : functionItems.length === 0 ? (
              <p className="text-sm text-gray-500">{t('quotation.functionList.empty') || '该交付方式下暂无功能项'}</p>
            ) : (
              <div className="border border-gray-200 rounded-lg max-h-64 overflow-y-auto p-2 space-y-1">
                {functionItems.map((item) => (
                  <label key={item.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleItem(item.id)}
                      className="rounded border-gray-300 text-amber-600"
                    />
                    <span className="text-sm text-gray-800">{item.name}</span>
                    {item.description && <span className="text-xs text-gray-500 truncate max-w-[200px]">{item.description}</span>}
                  </label>
                ))}
              </div>
            )}
          </div>
      </div>
    </StandardDrawer>
  );
};

export default ProjectDrawerDeliveryFunctionList;
