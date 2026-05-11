import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, RefreshCw, FolderOpen } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import ResourceTypeEditor from './ResourceTypeEditor';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';

interface ResourceTypeItem {
  id: string;
  name: string;
  description?: string;
  fields: any[];
  isSystem: boolean;
}

export default function ResourceTypeList() {
  const [items, setItems] = useState<ResourceTypeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceTypeItem | null>(null);
  const { t } = useLanguage();

  const load = async () => {
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getResourceTypes();
      setItems(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = () => { setEditing(null); setEditorOpen(true); };
  const handleEdit = (item: ResourceTypeItem) => { setEditing(item); setEditorOpen(true); };
  const handleDelete = async (id: string) => {
    if (!confirm(t('deliveryCenter.ops.confirmDelete') || 'Delete this resource type?')) return;
    await deliveryCenterApi.deleteResourceType(id);
    await load();
  };
  const handleSaved = () => { setEditorOpen(false); load(); };

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.ops.resourceTypes')}
        titleIcon={<FolderOpen size={22} className="text-indigo-600" />}
        headerActions={
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              {t('deliveryCenter.ops.refresh')}
            </button>
            <button
              onClick={handleCreate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors text-sm font-medium"
            >
              <Plus size={14} />
              {t('common.create')}
            </button>
          </div>
        }
      >
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
          <table className={STANDARD_CARD_LIST_STYLES.listTable}>
            <thead>
              <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.name')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.description')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.type')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.loading')}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.ops.noData')}
                  </td>
                </tr>
              ) : (
                items.map(item => (
                  <tr key={item.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="font-medium text-gray-800">{item.name || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-600 text-sm truncate block max-w-xs">{item.description || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                        item.isSystem
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-green-100 text-green-700'
                      }`}>
                        {item.isSystem ? t('deliveryCenter.ops.preset') : t('deliveryCenter.ops.custom')}
                      </span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleEdit(item)}
                          className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                          title={t('common.edit')}
                        >
                          <Edit2 size={14} />
                        </button>
                        {!item.isSystem && (
                          <button
                            onClick={() => handleDelete(item.id)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                            title={t('common.delete')}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      {editorOpen && (
        <ResourceTypeEditor
          isOpen={editorOpen}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
          editing={editing}
        />
      )}
    </>
  );
}
