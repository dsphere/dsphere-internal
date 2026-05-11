'use client';

import { useState } from 'react';
import { ArrowRight, Download, CheckCircle, AlertTriangle } from 'lucide-react';
import { deliveryProcessApi, DeliveryPhaseFull, StageChecklistItem } from '../api/deliveryProcessApi';
import StageOutputEditor from './StageOutputEditor';
import StageArtifactSection from './StageArtifactSection';
import { StageChecklist } from './StageChecklist';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';

export interface StageDetailProps {
  projectId: number;
  phase: DeliveryPhaseFull;
  viewingStage: string;
  readOnly?: boolean;
  onRefresh: () => void;
}

const STAGE_ORDER = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'] as const;

const STAGE_LABELS: Record<string, string> = {
  pre_poc: 'Pre-POC',
  poc: 'POC',
  pre_prod: 'deliveryCenter.deliveryProcess.preProd',
  prod: 'deliveryCenter.deliveryProcess.prod',
  maintenance: 'deliveryCenter.deliveryProcess.maintenance',
};

export default function StageDetail({
  projectId,
  phase,
  viewingStage,
  readOnly = false,
  onRefresh,
}: StageDetailProps) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [advancing, setAdvancing] = useState(false);
  const [showAdvanceConfirm, setShowAdvanceConfirm] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const stageInfo = phase.stages[viewingStage];
  const isCurrentStage = viewingStage === phase.currentStage;
  const isProdStage = viewingStage === 'prod';

  const viewingIndex = STAGE_ORDER.indexOf(viewingStage as (typeof STAGE_ORDER)[number]);
  const hasNextStage = viewingIndex < STAGE_ORDER.length - 1;
  const nextStage = hasNextStage ? STAGE_ORDER[viewingIndex + 1] : null;

  const uncheckedRequired = (phase.checklists[viewingStage] || []).filter(
    (item) => item.isRequired && !item.completed
  );
  const hasChecklistGate = uncheckedRequired.length > 0;

  const getStageLabel = (stage: string) => {
    const label = STAGE_LABELS[stage];
    if (!label) return stage;
    if (label.includes('.')) return t(label);
    return label;
  };

  const handleOutputSave = async (content: string, templateId?: number | null) => {
    try {
      await deliveryProcessApi.updateStageOutput(projectId, viewingStage, { template_id: templateId, content });
      showNotification(t('deliveryCenter.deliveryProcess.saveSuccess'), 'success');
      onRefresh();
    } catch (e) {
      console.error('Failed to save output:', e);
      showNotification(t('deliveryCenter.deliveryProcess.saveFailed'), 'error');
    }
  };

  const handleChecklistUpdate = async (items: StageChecklistItem[]) => {
    try {
      await deliveryProcessApi.updateChecklist(projectId, viewingStage, items);
      onRefresh();
    } catch (e) {
      console.error('Failed to update checklist:', e);
      showNotification(t('deliveryCenter.deliveryProcess.saveFailed'), 'error');
    }
  };

  const handleAdvanceStage = async () => {
    if (!nextStage) return;
    setAdvancing(true);
    try {
      await deliveryProcessApi.advanceStage(projectId, nextStage);
      setShowAdvanceConfirm(false);
      showNotification(t('deliveryCenter.deliveryProcess.advanceSuccess'), 'success');
      onRefresh();
    } catch (e: any) {
      const msg = e?.message || t('deliveryCenter.deliveryProcess.advanceFailed');
      showNotification(msg, 'error');
    } finally {
      setAdvancing(false);
    }
  };

  const handleCompletePhase = async () => {
    setCompleting(true);
    try {
      await deliveryProcessApi.completePhase(projectId);
      showNotification(t('deliveryCenter.deliveryProcess.completeSuccess'), 'success');
      onRefresh();
    } catch (e: any) {
      const msg = e?.message || t('deliveryCenter.deliveryProcess.completeFailed');
      showNotification(msg, 'error');
    } finally {
      setCompleting(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const markdown = await deliveryProcessApi.exportMarkdown(projectId, viewingStage);
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `delivery-phase-${projectId}-${viewingStage}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Failed to export:', e);
      showNotification(t('deliveryCenter.deliveryProcess.exportFailed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {stageInfo?.enteredAt && (
        <div className="text-sm text-gray-500">
          {t('deliveryCenter.deliveryProcess.enteredAt')}: {new Date(stageInfo.enteredAt).toLocaleString()}
        </div>
      )}

      <StageOutputEditor
        stage={viewingStage}
        content={phase.outputs[viewingStage]?.markdown_doc || phase.outputs[viewingStage]?.rich_text_free || ''}
        submittedAt={stageInfo?.completedAt}
        readOnly={readOnly || !isCurrentStage}
        onSave={handleOutputSave}
      />

      <StageChecklist
        items={phase.checklists[viewingStage] || []}
        readOnly={readOnly || !isCurrentStage}
        onUpdate={handleChecklistUpdate}
      />

      <StageArtifactSection
        projectId={projectId}
        stage={viewingStage}
        currentStage={phase.currentStage}
        outputs={phase.outputs[viewingStage] || {}}
        attachments={phase.attachments[viewingStage] || []}
        isLocked={!isCurrentStage}
      />

      {isCurrentStage && (
        <div className="flex items-center justify-between pt-4 border-t border-gray-200">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm disabled:opacity-50"
          >
            <Download size={16} />
            {exporting ? t('common.saving') : t('deliveryCenter.deliveryProcess.export')}
          </button>

          <div className="flex items-center gap-3">
            {isProdStage && (
              <button
                onClick={handleCompletePhase}
                disabled={completing}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                <CheckCircle size={18} />
                {completing ? t('common.saving') : t('deliveryCenter.deliveryProcess.completePhase')}
              </button>
            )}

            {nextStage && (
              <button
                onClick={() => setShowAdvanceConfirm(true)}
                disabled={advancing}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                <span>{t('deliveryCenter.deliveryProcess.advanceTo')} {getStageLabel(nextStage)}</span>
                <ArrowRight size={18} />
              </button>
            )}
          </div>
        </div>
      )}

      {showAdvanceConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <AlertTriangle size={24} className="text-amber-500" />
              <h3 className="text-lg font-semibold">{t('deliveryCenter.deliveryProcess.advanceConfirmTitle')}</h3>
            </div>

            {hasChecklistGate && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                {t('deliveryCenter.deliveryProcess.uncheckedItemsWarning')} {uncheckedRequired.length}
              </div>
            )}

            <p className="text-gray-600 mb-6">
              {t('deliveryCenter.deliveryProcess.advanceConfirmMessage')} {getStageLabel(nextStage!)}
            </p>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowAdvanceConfirm(false)}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleAdvanceStage}
                disabled={advancing}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm disabled:opacity-50"
              >
                {advancing ? t('common.saving') : t('deliveryCenter.deliveryProcess.confirmAdvance')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
