import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, RefreshCw, Settings } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import ConditionBranchEditor from './ConditionBranchEditor';
import { useLanguage } from '../../../contexts/useLanguage';

interface ConditionBranch {
  id: string;
  code: string;
  name: string;
  options: any[];
  is_required?: boolean;
  is_enabled?: boolean;
}

export default function ConditionBranchList() {
  const [branches, setBranches] = useState<ConditionBranch[]>([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ConditionBranch | null>(null);
  const { t } = useLanguage();

  const load = async () => {
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getCapacityAdminBranches();
      setBranches(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = () => { setEditing(null); setEditorOpen(true); };
  const handleEdit = (item: ConditionBranch) => { setEditing(item); setEditorOpen(true); };
  const handleDelete = async (id: string) => {
    if (!confirm(t('deliveryCenter.ops.confirmDelete') || 'Delete this branch?')) return;
    try {
      await deliveryCenterApi.deleteCapacityAdminBranch(id);
      await load();
    } catch (e: any) {
      alert(e?.message || 'Delete failed');
    }
  };
  const handleSaved = () => { setEditorOpen(false); load(); };

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.ops.conditionBranches')}
        titleIcon={<Settings size={22} className="text-indigo-600" />}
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
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.branchName')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.branchCode')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('deliveryCenter.ops.options')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.required')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.status')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && branches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.loading')}
                  </td>
                </tr>
              ) : branches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    {t('deliveryCenter.ops.noData')}
                  </td>
                </tr>
              ) : (
                branches.map(item => (
                  <tr key={item.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="font-medium text-gray-800">{item.name || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-500 text-sm font-mono">{item.code || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex flex-wrap gap-1">
                        {(item.options || []).slice(0, 3).map((opt: any, idx: number) => (
                          <span key={idx} className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">
                            {opt.key}
                          </span>
                        ))}
                        {(item.options || []).length > 3 && (
                          <span className="px-1.5 py-0.5 text-gray-400 text-xs">
                            +{item.options.length - 3}
                          </span>
                        )}
                        {(item.options || []).length === 0 && (
                          <span className="text-gray-400 text-sm">-</span>
                        )}
                      </div>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                        item.is_required ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {item.is_required ? t('deliveryCenter.ops.yes') : t('deliveryCenter.ops.no')}
                      </span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                        item.is_enabled === false ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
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
        <ConditionBranchEditor
          isOpen={editorOpen}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
          editing={editing}
        />
      )}
    </>
  );
}
