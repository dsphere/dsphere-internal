import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, RefreshCw, FileText, Copy } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import CapacityTemplateEditor from './CapacityTemplateEditor';
import { useLanguage } from '../../../contexts/useLanguage';

interface CapacityTemplate {
  id: string;
  code: string;
  name: string;
  description?: string;
  condition_order?: string[];
  is_default?: boolean;
  is_enabled?: boolean;
}

interface ConditionBranch {
  id: string;
  code: string;
  name: string;
  options: Array<{ key: string; label: string }>;
  is_required?: boolean;
}

export default function CapacityTemplateList() {
  const [templates, setTemplates] = useState<CapacityTemplate[]>([]);
  const [branches, setBranches] = useState<ConditionBranch[]>([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<CapacityTemplate | null>(null);
  const { t } = useLanguage();

  const load = async () => {
    setLoading(true);
    try {
      const [tmpls, branchData] = await Promise.all([
        deliveryCenterApi.getCapacityAdminTemplates(),
        deliveryCenterApi.getCapacityAdminBranches(),
      ]);
      setTemplates(Array.isArray(tmpls) ? tmpls : []);
      setBranches(Array.isArray(branchData) ? branchData : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = () => { setEditing(null); setEditorOpen(true); };
  const handleEdit = (item: CapacityTemplate) => { setEditing(item); setEditorOpen(true); };
  const handleDelete = async (id: string) => {
    if (!confirm(t('deliveryCenter.ops.confirmDelete') || 'Delete this template?')) return;
    try {
      await deliveryCenterApi.deleteCapacityAdminTemplate(id);
      await load();
    } catch (e: any) {
      alert(e?.message || 'Delete failed');
    }
  };
  const handleSaved = () => { setEditorOpen(false); load(); };

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.ops.capacityTemplates') || '容量评估模板'}
        titleIcon={<FileText size={22} className="text-indigo-600" />}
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
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.templateName')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.description')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.type')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && templates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.loading')}
                  </td>
                </tr>
              ) : templates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.ops.noData')}
                  </td>
                </tr>
              ) : (
                templates.map(item => (
                  <tr key={item.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="font-medium text-gray-800">{item.name || '-'}</span>
                      <span className="ml-2 text-xs text-gray-400">({item.code})</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-600 text-sm truncate block max-w-xs">{item.description || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                        item.is_enabled === false
                          ? 'bg-red-100 text-red-700'
                          : 'bg-green-100 text-green-700'
                      }`}>
                        {item.is_enabled === false ? t('deliveryCenter.ops.disabled') : t('deliveryCenter.ops.enabled')}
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
                        <button
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title={t('common.delete')}
                        >
                          <Trash2 size={14} />
                        </button>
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
        <CapacityTemplateEditor
          isOpen={editorOpen}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
          editing={editing}
          branches={branches}
        />
      )}
    </>
  );
}
