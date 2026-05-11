'use client';

import { useState, useEffect } from 'react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import ComboBox from '../../uicontrols/ComboBox';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { RichTextTemplate, DocumentTemplate, deliveryProcessApi } from '../api/deliveryProcessApi';
import { STAGE_ORDER, STAGE_LABELS } from '../DeliveryProcess/stageConstants';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  type: 'rich_text' | 'document';
  editData?: RichTextTemplate | DocumentTemplate | null;
}

export function PhaseTemplateFormDrawer({ open, onClose, onSaved, type, editData }: Props) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [saving, setSaving] = useState(false);
  const [richForm, setRichForm] = useState({
    title: '', stage: 'pre_poc', sort_order: 0, is_required: true, placeholder: ''
  });
  const [docForm, setDocForm] = useState({
    title: '', stage: 'pre_poc', sort_order: 0, is_required: true,
    allowed_extensions: 'pdf,docx,xlsx,md', max_file_count: 10
  });

  useEffect(() => {
    if (!open) return;
    if (editData) {
      if (type === 'rich_text') {
        const d = editData as RichTextTemplate;
        setRichForm({ title: d.title, stage: d.stage, sort_order: d.sort_order, is_required: d.is_required, placeholder: d.placeholder || '' });
      } else {
        const d = editData as DocumentTemplate;
        setDocForm({ title: d.title, stage: d.stage, sort_order: d.sort_order, is_required: d.is_required, allowed_extensions: d.allowed_extensions, max_file_count: d.max_file_count });
      }
    } else {
      setRichForm({ title: '', stage: 'pre_poc', sort_order: 0, is_required: true, placeholder: '' });
      setDocForm({ title: '', stage: 'pre_poc', sort_order: 0, is_required: true, allowed_extensions: 'pdf,docx,xlsx,md', max_file_count: 10 });
    }
  }, [editData, open, type]);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (type === 'rich_text') {
        if (editData) {
          await deliveryProcessApi.updateRichTextTemplate((editData as RichTextTemplate).id, richForm);
        } else {
          await deliveryProcessApi.createRichTextTemplate(richForm);
        }
      } else {
        if (editData) {
          await deliveryProcessApi.updateDocumentTemplate((editData as DocumentTemplate).id, docForm);
        } else {
          await deliveryProcessApi.createDocumentTemplate(docForm);
        }
      }
      onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      showNotification(t('deliveryCenter.phaseTemplate.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const stageOptions = STAGE_ORDER.map(s => ({ value: s, label: STAGE_LABELS[s] || s }));

  return (
    <StandardDrawer
      isOpen={open}
      onClose={onClose}
      title={editData ? t('deliveryCenter.phaseTemplate.edit') : t('deliveryCenter.phaseTemplate.create')}
      footer={
        <div className="flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm">{t('common.cancel')}</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm disabled:opacity-50">
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.title')} *</label>
          <input
            value={type === 'rich_text' ? richForm.title : docForm.title}
            onChange={e => type === 'rich_text' ? setRichForm(f => ({ ...f, title: e.target.value })) : setDocForm(f => ({ ...f, title: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.stage')}</label>
          <ComboBox
            value={type === 'rich_text' ? richForm.stage : docForm.stage}
            onChange={val => type === 'rich_text' ? setRichForm(f => ({ ...f, stage: val })) : setDocForm(f => ({ ...f, stage: val }))}
            options={stageOptions}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.sortOrder')}</label>
          <input
            type="number"
            value={type === 'rich_text' ? richForm.sort_order : docForm.sort_order}
            onChange={e => type === 'rich_text' ? setRichForm(f => ({ ...f, sort_order: Number(e.target.value) })) : setDocForm(f => ({ ...f, sort_order: Number(e.target.value) }))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="is_required"
            checked={type === 'rich_text' ? richForm.is_required : docForm.is_required}
            onChange={e => type === 'rich_text' ? setRichForm(f => ({ ...f, is_required: e.target.checked })) : setDocForm(f => ({ ...f, is_required: e.target.checked }))}
            className="w-4 h-4 text-blue-600 border-gray-300 rounded"
          />
          <label htmlFor="is_required" className="text-sm text-gray-700">{t('deliveryCenter.phaseTemplate.required')}</label>
        </div>
        {type === 'rich_text' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.placeholder')}</label>
            <textarea
              value={richForm.placeholder}
              onChange={e => setRichForm(f => ({ ...f, placeholder: e.target.value }))}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
            />
          </div>
        )}
        {type === 'document' && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.allowedExtensions')}</label>
              <input
                value={docForm.allowed_extensions}
                onChange={e => setDocForm(f => ({ ...f, allowed_extensions: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.phaseTemplate.maxFileCount')}</label>
              <input
                type="number"
                value={docForm.max_file_count}
                onChange={e => setDocForm(f => ({ ...f, max_file_count: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                min={1} max={50}
              />
            </div>
          </>
        )}
      </div>
    </StandardDrawer>
  );
}
