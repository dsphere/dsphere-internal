import { useEffect, useState } from 'react';
import { Plus, Eye, Trash2, X } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { useNotification } from '../../../contexts/useNotification';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';

interface AcceptanceRecord {
  id: number;
  acceptance_type: string;
  title: string;
  content?: string;
  signed_by?: string;
  signed_at?: string;
  created_at: string;
  created_by?: string;
  status: string;
}

const ACCEPTANCE_TYPE_OPTIONS = [
  { value: 'poc_final', labelKey: 'deliveryCenter.acceptance.poc_final' },
  { value: 'delivery_final', labelKey: 'deliveryCenter.acceptance.deliveryFinal' },
  { value: 'milestone', labelKey: 'deliveryCenter.acceptance.milestone' },
];

export default function AcceptanceTab({ projectId }: { projectId: number }) {
  const [records, setRecords] = useState<AcceptanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<AcceptanceRecord | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    acceptance_type: '',
    title: '',
    content: '',
    signed_by: ''
  });
  const [saving, setSaving] = useState(false);
  const { showNotification } = useNotification();
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  useEffect(() => { loadRecords(); }, [projectId, selectedProductLineId]);

  async function loadRecords() {
    if (!selectedProductLineId) return;
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getAcceptanceRecords(projectId, selectedProductLineId);
      setRecords(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load acceptance records', e);
      showNotification(t('deliveryCenter.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate() {
    if (!formData.acceptance_type || !formData.title) {
      showNotification(t('deliveryCenter.acceptance.pleaseEnterTitle'), 'warning');
      return;
    }
    setSaving(true);
    try {
      await deliveryCenterApi.createAcceptanceRecord({ ...formData, project_id: projectId }, selectedProductLineId);
      showNotification(t('deliveryCenter.acceptance.saveSuccess'), 'success');
      setDrawerOpen(false);
      setFormData({ acceptance_type: '', title: '', content: '', signed_by: '' });
      loadRecords();
    } catch (e) {
      console.error('Failed to create acceptance record', e);
      showNotification(t('deliveryCenter.error'), 'error');
    } finally {
      setSaving(false);
    }
  }

  const handleViewDetail = (record: AcceptanceRecord) => {
    setDetailRecord(record);
    setDetailOpen(true);
  };

  const handleDelete = async (id: number) => {
    try {
      await deliveryCenterApi.deleteAcceptanceRecord(id, selectedProductLineId);
      showNotification(t('deliveryCenter.acceptance.deleteSuccess'), 'success');
      setDeleteConfirmId(null);
      loadRecords();
    } catch {
      showNotification(t('deliveryCenter.acceptance.deleteFailed'), 'error');
    }
  };

  const getTypeLabel = (type: string) => {
    const option = ACCEPTANCE_TYPE_OPTIONS.find(o => o.value === type);
    return option ? t(option.labelKey) : type;
  };

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.acceptance.title')}
        titleIcon={<Plus size={22} className="text-indigo-600" />}
        headerActions={
          <button
            onClick={() => setDrawerOpen(true)}
            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
          >
            <Plus size={18} /> <span>{t('deliveryCenter.acceptance.create')}</span>
          </button>
        }
      >
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
          <table className={STANDARD_CARD_LIST_STYLES.listTable}>
            <thead>
              <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[120px]`}>{t('deliveryCenter.acceptance.type')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell}`}>{t('deliveryCenter.acceptance.recordTitle')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.acceptance.signedBy')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[150px]`}>{t('deliveryCenter.acceptance.signedDate')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[150px]`}>{t('deliveryCenter.acceptance.createdAt')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[80px]`}>{t('deliveryCenter.ops.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!selectedProductLineId ? (
                <tr><td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.pleaseSelectProductLine')}</td></tr>
              ) : loading ? (
                <tr><td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.loading')}</td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.acceptance.noRecords')}</td></tr>
              ) : (
                records.map(record => (
                  <tr key={record.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-sm text-gray-700">{getTypeLabel(record.acceptance_type)}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="text-sm text-gray-800 font-medium">{record.title}</div>
                      {record.content && (
                        <div className="text-xs text-gray-400 mt-1 truncate max-w-[300px]">{record.content}</div>
                      )}
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-sm text-gray-600">{record.signed_by || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-sm text-gray-600">{record.signed_at || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-sm text-gray-500">{record.created_at?.split('T')[0] || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex items-center gap-1">
                        <button onClick={() => handleViewDetail(record)} className="p-1 text-gray-400 hover:text-blue-600" title={t('deliveryCenter.acceptance.viewDetail')}>
                          <Eye size={14} />
                        </button>
                        {deleteConfirmId === record.id ? (
                          <div className="flex items-center gap-1">
                            <button onClick={() => handleDelete(record.id)} className="px-1.5 py-0.5 bg-red-600 text-white rounded text-xs">{t('deliveryCenter.ops.confirmDelete')}</button>
                            <button onClick={() => setDeleteConfirmId(null)} className="px-1.5 py-0.5 border border-gray-300 rounded text-xs">{t('common.cancel')}</button>
                          </div>
                        ) : (
                          <button onClick={() => setDeleteConfirmId(record.id)} className="p-1 text-gray-400 hover:text-red-600" title={t('common.delete')}>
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

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setFormData({ acceptance_type: '', title: '', content: '', signed_by: '' });
        }}
        title={t('deliveryCenter.acceptance.newRecord')}
        widthClass="max-w-lg"
        footerRightActions={[
          {
            id: 'save',
            label: saving ? t('deliveryCenter.acceptance.saving') : t('deliveryCenter.acceptance.save'),
            onClick: handleCreate,
            disabled: saving,
            variant: 'primary'
          }
        ]}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('deliveryCenter.acceptance.type')} <span className="text-red-500">*</span>
            </label>
            <select
              value={formData.acceptance_type}
              onChange={(e) => setFormData(prev => ({ ...prev, acceptance_type: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">{t('deliveryCenter.acceptance.pleaseSelectType')}</option>
              {ACCEPTANCE_TYPE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{t(opt.labelKey)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('deliveryCenter.acceptance.recordTitle')} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
              placeholder={t('deliveryCenter.acceptance.pleaseEnterTitle')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.acceptance.content')}</label>
            <textarea
              value={formData.content}
              onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
              placeholder={t('deliveryCenter.acceptance.content')}
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.acceptance.signedBy')}</label>
            <input
              type="text"
              value={formData.signed_by}
              onChange={(e) => setFormData(prev => ({ ...prev, signed_by: e.target.value }))}
              placeholder={t('deliveryCenter.acceptance.signedBy')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </StandardDrawer>

      <StandardDrawer
        isOpen={detailOpen}
        onClose={() => { setDetailOpen(false); setDetailRecord(null); }}
        title={t('deliveryCenter.acceptance.detailTitle')}
        widthClass="max-w-lg"
      >
        {detailRecord && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.type')}</div>
                <div className="mt-1 text-sm text-gray-800">{getTypeLabel(detailRecord.acceptance_type)}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.recordTitle')}</div>
                <div className="mt-1 text-sm text-gray-800">{detailRecord.title}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.signedBy')}</div>
                <div className="mt-1 text-sm text-gray-800">{detailRecord.signed_by || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.signedDate')}</div>
                <div className="mt-1 text-sm text-gray-800">{detailRecord.signed_at || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.createdAt')}</div>
                <div className="mt-1 text-sm text-gray-800">{detailRecord.created_at ? new Date(detailRecord.created_at).toLocaleString() : '-'}</div>
              </div>
              {detailRecord.created_by && (
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('deliveryCenter.acceptance.createdBy')}</div>
                  <div className="mt-1 text-sm text-gray-800">{detailRecord.created_by}</div>
                </div>
              )}
            </div>
            {detailRecord.content && (
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">{t('deliveryCenter.acceptance.content')}</div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 whitespace-pre-wrap text-sm text-gray-700">
                  {detailRecord.content}
                </div>
              </div>
            )}
          </div>
        )}
      </StandardDrawer>
    </>
  );
}
