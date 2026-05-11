import React, { useCallback, useMemo, useState } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { StandardDrawer, UiButton } from '@/components/uicontrols';

export type CapacityAdminLeafTab =
  | 'versions'
  | 'resource-specs'
  | 'app-services'
  | 'component-types'
  | 'condition-branches'
  | 'templates'
  | 'calculation-rules';

export type CapacityAssessmentReadiness = {
  resource_specs: number;
  app_services: number;
  component_types: number;
  condition_branches: number;
  calculation_rules: number;
  evaluation_templates: number;
};

export type CapacityAssessmentSetupWizardProps = {
  open: boolean;
  onClose: () => void;
  readiness: CapacityAssessmentReadiness | null;
  readinessLoading: boolean;
  onNavigateTab: (tab: CapacityAdminLeafTab) => void;
};

const STEP_COUNT = 3;

/**
 * First-time setup wizard: Phase 1 (foundation data) vs Phase 2 (templates & rules).
 */
const CapacityAssessmentSetupWizard: React.FC<CapacityAssessmentSetupWizardProps> = ({
  open,
  onClose,
  readiness,
  readinessLoading,
  onNavigateTab,
}) => {
  const { t } = useLanguage();
  const [step, setStep] = useState(0);

  const foundationReady = useMemo(() => {
    if (!readiness) return false;
    return (
      readiness.condition_branches > 0 &&
      readiness.app_services > 0 &&
      readiness.component_types > 0
    );
  }, [readiness]);

  const policyReady = useMemo(() => {
    if (!readiness) return false;
    return readiness.evaluation_templates > 0;
  }, [readiness]);

  const goTab = useCallback(
    (tab: CapacityAdminLeafTab) => {
      onNavigateTab(tab);
      onClose();
    },
    [onClose, onNavigateTab],
  );

  const handleClose = useCallback(() => {
    setStep(0);
    onClose();
  }, [onClose]);

  const stepTitle = (s: number) => {
    if (s === 0) return t('capacityAssessment.admin.wizardStep1Title');
    if (s === 1) return t('capacityAssessment.admin.wizardStep2Title');
    return t('capacityAssessment.admin.wizardStep3Title');
  };

  const body = (
    <div className="space-y-5 text-sm text-gray-800">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          {Array.from({ length: STEP_COUNT }).map((_, index) => {
            const done = index < step;
            const active = index === step;
            return (
              <span
                key={index}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : done
                      ? 'border-green-200 bg-green-50 text-green-700'
                      : 'border-gray-200 bg-white text-gray-600'
                }`}
              >
                <span>{done ? '✓' : index + 1}</span>
                <span>{stepTitle(index)}</span>
              </span>
            );
          })}
        </div>
      </div>
      {step === 0 ? (
        <>
          <p className="text-gray-600 leading-relaxed">{t('capacityAssessment.admin.wizardIntroP1')}</p>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-2">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
              {t('capacityAssessment.admin.wizardReadinessHeading')}
            </p>
            {readinessLoading || !readiness ? (
              <p className="text-xs text-gray-500">{t('capacityAssessment.admin.loading')}</p>
            ) : (
              <ul className="text-xs text-gray-700 space-y-1.5">
                <li>
                  {foundationReady ? '✓' : '·'}{' '}
                  {t('capacityAssessment.admin.wizardCheckFoundation').replace('{{b}}', String(readiness.condition_branches))}
                  {' / '}
                  {t('capacityAssessment.admin.wizardCheckApps').replace('{{a}}', String(readiness.app_services))}
                  {' / '}
                  {t('capacityAssessment.admin.wizardCheckComps').replace('{{c}}', String(readiness.component_types))}
                </li>
                <li>
                  {policyReady ? '✓' : '·'}{' '}
                  {t('capacityAssessment.admin.wizardCheckTemplates').replace('{{t}}', String(readiness.evaluation_templates))}
                </li>
                <li className="text-gray-500">
                  {t('capacityAssessment.admin.wizardCheckRules').replace('{{r}}', String(readiness.calculation_rules))}
                </li>
              </ul>
            )}
          </div>
          <p className="text-gray-600 leading-relaxed">{t('capacityAssessment.admin.wizardIntroP2')}</p>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <p className="text-gray-600 leading-relaxed">{t('capacityAssessment.admin.wizardPhase1Body')}</p>
          <div className="flex flex-wrap gap-2">
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('condition-branches')}
            >
              {t('capacityAssessment.admin.tabConditionBranches')}
            </UiButton>
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('app-services')}
            >
              {t('capacityAssessment.admin.tabAppServices')}
            </UiButton>
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('component-types')}
            >
              {t('capacityAssessment.admin.tabComponentTypes')}
            </UiButton>
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('resource-specs')}
            >
              {t('capacityAssessment.admin.tabResourceSpecs')}
            </UiButton>
          </div>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <p className="text-gray-600 leading-relaxed">{t('capacityAssessment.admin.wizardPhase2Body')}</p>
          <div className="flex flex-wrap gap-2">
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('templates')}
            >
              {t('capacityAssessment.admin.tabTemplates')}
            </UiButton>
            <UiButton
              type="button"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => goTab('calculation-rules')}
            >
              {t('capacityAssessment.admin.tabCalculationRules')}
            </UiButton>
          </div>
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/90 p-4 space-y-2">
            <p className="text-xs font-semibold text-indigo-900">{t('capacityAssessment.admin.wizardDiagramTitle')}</p>
            <pre className="text-[11px] leading-relaxed font-mono text-indigo-950 whitespace-pre-wrap overflow-x-auto">
              {t('capacityAssessment.admin.wizardDiagramAscii')}
            </pre>
          </div>
          <p className="text-xs text-gray-500">{t('capacityAssessment.admin.wizardFooterHint')}</p>
        </>
      ) : null}
    </div>
  );

  return (
    <StandardDrawer
      isOpen={open}
      onClose={handleClose}
      title={t('capacityAssessment.admin.wizardTitle')}
      subtitle={`${stepTitle(step)} · ${t('capacityAssessment.admin.wizardStepCounter').replace('{{n}}', String(step + 1)).replace('{{total}}', String(STEP_COUNT))}`}
      widthClass="md:w-[80vw] md:min-w-[800px]"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <UiButton
            type="button"
            onClick={() => (step === 0 ? handleClose() : setStep((s) => Math.max(0, s - 1)))}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {step === 0 ? t('capacityAssessment.admin.wizardClose') : t('capacityAssessment.admin.wizardBack')}
          </UiButton>
          <div className="flex gap-2">
            {step < STEP_COUNT - 1 ? (
              <UiButton
                type="button"
                onClick={() => setStep((s) => Math.min(STEP_COUNT - 1, s + 1))}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
              >
                {t('capacityAssessment.admin.wizardNext')}
              </UiButton>
            ) : (
              <UiButton
                type="button"
                onClick={handleClose}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
              >
                {t('capacityAssessment.admin.wizardDone')}
              </UiButton>
            )}
          </div>
        </div>
      }
    >
      {body}
    </StandardDrawer>
  );
};

export default CapacityAssessmentSetupWizard;
