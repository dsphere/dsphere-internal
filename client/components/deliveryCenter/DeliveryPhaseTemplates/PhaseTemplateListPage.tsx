'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Trash2, Loader2 } from 'lucide-react';
import { deliveryProcessApi, RichTextTemplate, DocumentTemplate } from '../api/deliveryProcessApi';
import { PhaseTemplateFormDrawer } from './PhaseTemplateFormDrawer';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { STAGE_ORDER, STAGE_LABELS } from '../DeliveryProcess/stageConstants';

type Tab = 'rich_text' | 'document';

export default function PhaseTemplateListPage() {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [activeTab, setActiveTab] = useState<Tab>('rich_text');
  const [stageFilter, setStageFilter] = useState<string>('');
  const [richTemplates, setRichTemplates] = useState<RichTextTemplate[]>([]);
  const [docTemplates, setDocTemplates] = useState<DocumentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editData, setEditData] = useState<RichTextTemplate | DocumentTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: Tab; id: number; title: string } | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const data = await deliveryProcessApi.getPhaseTemplates(stageFilter || undefined);
      setRichTemplates(data.richTexts);
      setDocTemplates(data.documents);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [stageFilter]);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const handleAdd = () => { setEditData(null); setDrawerOpen(true); };
  const handleEdit = (item: RichTextTemplate | DocumentTemplate) => { setEditData(item); setDrawerOpen(true); };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'rich_text') {
        await deliveryProcessApi.deleteRichTextTemplate(deleteTarget.id);
      } else {
        await deliveryProcessApi.deleteDocumentTemplate(deleteTarget.id);
      }
      showNotification(t('deliveryCenter.phaseTemplate.deleteSuccess'), 'success');
      setDeleteTarget(null);
      loadTemplates();
    } catch (err: any) {
      showNotification(err.message === 'TEMPLATE_IN_USE' ? t('deliveryCenter.phaseTemplate.cannotDeleteInUse') : t('deliveryCenter.phaseTemplate.deleteFailed'), 'error');
    }
  };

  const [search, setSearch] = useState('');

  const stageOptions = [
    { value: '', label: t('deliveryCenter.phaseTemplate.allStages') },
    ...STAGE_ORDER.map(s => ({ value: s, label: STAGE_LABELS[s] || s }))
  ];

  const filteredRich = richTemplates.filter(t =>
    (!stageFilter || t.stage === stageFilter) &&
    (!search || t.title.toLowerCase().includes(search.toLowerCase()))
  );
  const filteredDocs = docTemplates.filter(t =>
    (!stageFilter || t.stage === stageFilter) &&
    (!search || t.title.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('deliveryCenter.phaseTemplate.pageTitle')}</h1>
        <button onClick={handleAdd} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm">
          <Plus size={16} />
          {t('deliveryCenter.phaseTemplate.create')}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex items-center border-b border-gray-200 px-4 gap-4">
          <button onClick={() => setActiveTab('rich_text')} className={`py-3 px-1 text-sm font-medium border-b-2 ${activeTab === 'rich_text' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {t('deliveryCenter.phaseTemplate.richTextTab')}
          </button>
          <button onClick={() => setActiveTab('document')} className={`py-3 px-1 text-sm font-medium border-b-2 ${activeTab === 'document' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {t('deliveryCenter.phaseTemplate.documentTab')}
          </button>
          <div className="ml-auto flex items-center gap-2">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('deliveryCenter.phaseTemplate.search')}
              className="px-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <label className="text-sm text-gray-500">{t('deliveryCenter.phaseTemplate.filterStage')}:</label>
            <select value={stageFilter} onChange={e => setStageFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              {stageOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin" /></div>
        ) : (
          <table className="w-full text-left">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase">{t('deliveryCenter.phaseTemplate.colStage')}</th>
                <th className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase">{t('deliveryCenter.phaseTemplate.colTitle')}</th>
                <th className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase">{t('deliveryCenter.phaseTemplate.colSort')}</th>
                <th className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase">{t('deliveryCenter.phaseTemplate.colRequired')}</th>
                <th className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase">{t('deliveryCenter.phaseTemplate.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(activeTab === 'rich_text' ? filteredRich : filteredDocs).map(item => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm"><span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">{STAGE_LABELS[item.stage] || item.stage}</span></td>
                  <td className="px-4 py-3 text-sm text-gray-800">{item.title}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{item.sort_order}</td>
                  <td className="px-4 py-3 text-sm">{item.is_required ? <span className="text-red-500">*</span> : '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleEdit(item)} className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={14} /></button>
                      <button onClick={() => setDeleteTarget({ type: activeTab, id: item.id, title: item.title })} className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {(activeTab === 'rich_text' ? filteredRich : filteredDocs).length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400 text-sm">{t('deliveryCenter.phaseTemplate.empty')}</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      <PhaseTemplateFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSaved={loadTemplates}
        type={activeTab}
        editData={editData}
      />

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-2">{t('deliveryCenter.phaseTemplate.confirmDelete')}</h3>
            <p className="text-gray-600 mb-6">{t('deliveryCenter.phaseTemplate.deleteConfirmMsg')} "{deleteTarget.title}"?</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm">{t('common.cancel')}</button>
              <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm">{t('common.delete')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
