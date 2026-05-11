import { useEffect, useState } from 'react';
import { RefreshCw, FileText, Plus, Edit2, Copy } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import DeploymentTemplateEditor from './DeploymentTemplateEditor';

interface DeploymentTemplate {
  id: number;
  name: string;
  environment?: string;
  user_range?: string;
  middleware?: string;
  created_at?: string;
  modules?: any[];
}

export default function DeploymentTemplateList() {
  const [templates, setTemplates] = useState<DeploymentTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [envFilter, setEnvFilter] = useState<string>('');
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<DeploymentTemplate | null>(null);

  useEffect(() => { loadTemplates(); }, [selectedProductLineId, envFilter]);

  async function loadTemplates() {
    if (!selectedProductLineId) {
      setTemplates([]);
      return;
    }
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getDeploymentTemplates(
        selectedProductLineId,
        envFilter ? { environment: envFilter } : undefined
      );
      setTemplates(Array.isArray(data) ? data : []);
    } finally { setLoading(false); }
  }

  const handleCreate = () => {
    setSelectedTemplate(null);
    setEditorOpen(true);
  };

  const handleEdit = (template: DeploymentTemplate) => {
    setSelectedTemplate(template);
    setEditorOpen(true);
  };

  const handleDuplicate = async (template: DeploymentTemplate) => {
    try {
      await deliveryCenterApi.duplicateDeploymentTemplate(template.id);
      loadTemplates();
    } catch (err) {
      console.error('Failed to duplicate template:', err);
    }
  };

  const handleEditorSaved = () => {
    setEditorOpen(false);
    setSelectedTemplate(null);
    loadTemplates();
  };

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.ops.templates')}
        titleIcon={<FileText size={22} className="text-indigo-600" />}
        headerActions={
          <div className="flex items-center gap-2">
            <button
              onClick={handleCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors text-sm font-medium"
            >
              <Plus size={16} />
              {t('deliveryCenter.ops.createTemplate') || '新建模板'}
            </button>
            <button
              onClick={loadTemplates}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              {t('deliveryCenter.ops.refresh')}
            </button>
          </div>
        }
      >
        <div className="mb-4 px-5 pt-4">
          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-600">{t('deliveryCenter.checklist.environment')}：</label>
            <select
              value={envFilter}
              onChange={(e) => setEnvFilter(e.target.value)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">{t('deliveryCenter.checklist.filterAll')}</option>
              <option value="PRE">{t('deliveryCenter.checklist.envPRE')}</option>
              <option value="PROD">{t('deliveryCenter.checklist.envPROD')}</option>
            </select>
          </div>
        </div>

        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
          <table className={STANDARD_CARD_LIST_STYLES.listTable}>
            <thead>
              <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell}`}>{t('deliveryCenter.ops.templateName')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.checklist.environment')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[120px]`}>{t('deliveryCenter.checklist.userRange')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell}`}>{t('deliveryCenter.ops.middleware')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[150px]`}>{t('deliveryCenter.license.effectiveDate')}</th>
                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[100px]`}>{t('deliveryCenter.ops.actions') || '操作'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!selectedProductLineId ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.pleaseSelectProductLine')}</td>
                </tr>
              ) : loading && templates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.loading')}</td>
                </tr>
              ) : templates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">{t('deliveryCenter.ops.noTemplateData')}</td>
                </tr>
              ) : (
                templates.map(record => (
                  <tr key={record.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="font-medium text-gray-800">{record.name || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                        {record.environment || '-'}
                      </span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-600">{record.user_range || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-600">{record.middleware || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <span className="text-gray-500 text-sm">{record.created_at?.split('T')[0] || '-'}</span>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleEdit(record)}
                          className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                          title="编辑"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => handleDuplicate(record)}
                          className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
                          title="复制"
                        >
                          <Copy size={14} />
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

      <DeploymentTemplateEditor
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={handleEditorSaved}
        template={selectedTemplate}
      />
    </>
  );
}
