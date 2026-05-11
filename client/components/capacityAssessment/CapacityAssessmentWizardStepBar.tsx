import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import type { CapacityAssessmentConditionBranch } from './capacityAssessmentTypes';

export type CapacityAssessmentWizardStepBarProps = {
  templateCode: string;
  isPoc: boolean;
  loadingTemplateDetail: boolean;
  conditionBranches: CapacityAssessmentConditionBranch[];
  choiceValues: Record<string, string>;
  userCount: string;
  /** User focus from stepper clicks (0-based). Clamped to visible steps by the parent. */
  focusedStepIndex: number;
  onStepClick: (stepIndex: number) => void;
};

function paramsComplete(
  isPoc: boolean,
  loadingTemplateDetail: boolean,
  conditionBranches: CapacityAssessmentConditionBranch[],
  choiceValues: Record<string, string>,
  userCount: string,
): boolean {
  if (isPoc || loadingTemplateDetail) return false;
  const requiredOk = conditionBranches
    .filter((b) => b.is_required)
    .every((b) => String(choiceValues[b.code] ?? '').trim() !== '');
  if (!requiredOk) return false;
  const uc = Number.parseInt(String(userCount).trim(), 10);
  return Number.isFinite(uc) && uc >= 1;
}

const CapacityAssessmentWizardStepBar: React.FC<CapacityAssessmentWizardStepBarProps> = ({
  templateCode,
  isPoc,
  loadingTemplateDetail,
  conditionBranches,
  choiceValues,
  userCount,
  focusedStepIndex,
  onStepClick,
}) => {
  const { t } = useLanguage();

  const steps = useMemo(() => {
    const s: Array<{ key: string; label: string }> = [
      { key: 'template', label: t('capacityAssessment.wizardStepTemplate') },
      { key: 'deployment', label: t('capacityAssessment.wizardStepDeployment') },
    ];
    if (!isPoc) {
      s.push({ key: 'params', label: t('capacityAssessment.wizardStepParameters') });
    }
    return s;
  }, [isPoc, t]);

  const paramsOk = paramsComplete(isPoc, loadingTemplateDetail, conditionBranches, choiceValues, userCount);
  const hasTemplate = Boolean(templateCode.trim());

  const focusedStepClamped = Math.min(Math.max(focusedStepIndex, 0), Math.max(0, steps.length - 1));

  const stepDone = (i: number): boolean => {
    if (i === 0) return hasTemplate;
    if (i === 1) return hasTemplate;
    if (i === 2) return !isPoc && paramsOk;
    return false;
  };

  const canNavigateToStep = (i: number): boolean => {
    if (i === 0) return true;
    if (i === 1) return hasTemplate;
    if (i === 2) return hasTemplate && !isPoc;
    return false;
  };

  const summaryLine = useMemo(() => {
    const total = steps.length;
    const cur = Math.min(focusedStepClamped + 1, total);
    const label = steps[focusedStepClamped]?.label ?? '';
    return t('capacityAssessment.wizardStepSummary')
      .replace('{{current}}', String(cur))
      .replace('{{total}}', String(total))
      .concat(' · ')
      .concat(label);
  }, [focusedStepClamped, steps, t]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500 leading-snug md:hidden" aria-live="polite">
        {summaryLine}
      </p>
      <nav
        className="hidden md:flex flex-row flex-nowrap items-center w-full min-w-0 gap-0 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2"
        aria-label={t('capacityAssessment.wizardNavAriaLabel')}
      >
        {steps.map((step, i) => {
          const done = stepDone(i);
          const isFocused = i === focusedStepClamped;
          const showCheck = done;
          const navigable = canNavigateToStep(i);
          const circleClass = showCheck
            ? `bg-green-100 text-green-800 border-green-200 ${isFocused ? 'ring-2 ring-blue-500 ring-offset-2' : ''}`
            : isFocused
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-gray-100 text-gray-400 border-gray-200';
          return (
            <React.Fragment key={step.key}>
              {/* eslint-disable-next-line no-restricted-syntax -- stepper navigation; not a form submit */}
              <button
                type="button"
                disabled={!navigable}
                onClick={() => onStepClick(i)}
                className={`flex items-center gap-2 shrink-0 min-w-0 max-w-[38%] text-left rounded-lg px-2 py-1.5 transition-colors ${
                  navigable ? 'hover:bg-white cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
                aria-current={isFocused ? 'step' : undefined}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium border ${circleClass}`}>
                  {showCheck ? <Check size={16} strokeWidth={2.5} aria-hidden /> : i + 1}
                </span>
                <span
                  className={`text-xs font-medium leading-tight ${
                    isFocused ? 'text-gray-900' : showCheck ? 'text-green-800' : 'text-gray-500'
                  }`}
                >
                  {step.label}
                </span>
              </button>
              {i < steps.length - 1 ? (
                <div
                  className={`flex-1 min-w-[8px] h-px mx-2 ${stepDone(i) ? 'bg-green-300' : 'bg-gray-300'}`}
                  aria-hidden
                />
              ) : null}
            </React.Fragment>
          );
        })}
      </nav>
      <div className="md:hidden overflow-x-auto">
        <div className="flex min-w-max items-center gap-2">
          {steps.map((step, i) => {
            const done = stepDone(i);
            const isFocused = i === focusedStepClamped;
            const navigable = canNavigateToStep(i);
            return (
              <button
                key={step.key}
                type="button"
                disabled={!navigable}
                onClick={() => onStepClick(i)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isFocused
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : done
                      ? 'border-green-200 bg-green-50 text-green-700'
                      : 'border-gray-200 bg-white text-gray-600'
                } ${!navigable ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <span>{done ? '✓' : String(i + 1)}</span>
                <span>{step.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      {isPoc ? (
        <p className="md:hidden text-[11px] text-gray-400">{t('capacityAssessment.wizardPocSkipHint')}</p>
      ) : null}
    </div>
  );
};

export default CapacityAssessmentWizardStepBar;
