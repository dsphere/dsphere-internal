'use client';

import { useState } from 'react';
import { Save, Lock } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';

export interface StageOutputEditorProps {
  stage: string;
  content: string;
  submittedAt: string | null;
  readOnly?: boolean;
  isLocked?: boolean;
  templateId?: number | null;
  outputKey?: string;
  onSave: (content: string, templateId?: number | null) => Promise<void>;
}

export default function StageOutputEditor({
  content,
  submittedAt,
  readOnly = false,
  isLocked = false,
  templateId = null,
  onSave,
}: StageOutputEditorProps) {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [localContent, setLocalContent] = useState(content);
  const [isSaving, setIsSaving] = useState(false);

  const isSubmitted = submittedAt !== null;
  const effectiveReadOnly = readOnly || isLocked;

  const handleEdit = () => {
    setLocalContent(content);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setLocalContent(content);
    setIsEditing(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(localContent, templateId);
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">{t('deliveryCenter.deliveryProcess.outputDoc')}</h3>
        <div className="flex items-center gap-3">
          {isLocked && (
            <div className="flex items-center gap-1 text-gray-400 text-sm" title={t('deliveryCenter.phaseTemplate.lockedTooltip') || '已锁定，无法变更'}>
              <Lock size={16} />
              <span>{t('deliveryCenter.phaseTemplate.lockedTooltip') || '已锁定'}</span>
            </div>
          )}
          {isSubmitted && (
            <div className="flex items-center gap-2 text-gray-500 text-sm">
              <Lock size={16} />
              <span>
                {t('deliveryCenter.deliveryProcess.submittedAt')}: {submittedAt ? new Date(submittedAt).toLocaleString() : '-'}
              </span>
            </div>
          )}
          {!isSubmitted && !isEditing && !effectiveReadOnly && (
            <button
              onClick={handleEdit}
              className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            >
              {t('common.edit')}
            </button>
          )}
        </div>
      </div>

      {isSubmitted || effectiveReadOnly ? (
        <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 whitespace-pre-wrap text-sm">
          {content || t('deliveryCenter.deliveryProcess.noContent')}
        </div>
      ) : isEditing ? (
        <div className="flex flex-col gap-3">
          <textarea
            value={localContent}
            onChange={(e) => setLocalContent(e.target.value)}
            className="w-full min-h-[300px] p-3 border border-gray-300 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder={t('deliveryCenter.deliveryProcess.outputPlaceholder')}
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={handleCancel}
              disabled={isSaving}
              className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center gap-1"
            >
              <Save size={16} />
              {isSaving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </div>
      ) : (
        <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 whitespace-pre-wrap text-sm">
          {content || t('deliveryCenter.deliveryProcess.noContent')}
        </div>
      )}
    </div>
  );
}
