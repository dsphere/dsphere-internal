import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ComboBox, PlainTextInput, TabSelector, UiButton, type TabOption } from '@/components/uicontrols';
import { useLanguage } from '../../contexts/useLanguage';
import type {
  CapacityAssessmentConditionBranch,
  CapacityAssessmentTemplateRow,
} from './capacityAssessmentTypes';
import CapacityAssessmentWizardStepBar from './CapacityAssessmentWizardStepBar';

export type CapacityAssessmentEvaluateFormProps = {
  loadingTemplates: boolean;
  templates: CapacityAssessmentTemplateRow[];
  templateCode: string;
  onTemplateCodeChange: (code: string) => void;
  templateOptions: Array<{ value: string; label: string }>;
  selectedTemplate: CapacityAssessmentTemplateRow | null;
  loadingTemplateDetail: boolean;
  conditionBranches: CapacityAssessmentConditionBranch[];
  choiceValues: Record<string, string>;
  onChoiceChange: (branchCode: string, optionKey: string) => void;
  isPoc: boolean;
  onIsPocChange: (poc: boolean) => void;
  userCount: string;
  onUserCountChange: (value: string) => void;
  userCountInvalid: boolean;
  onClearUserCountInvalid: () => void;
  userCountInputId: string;
  deploymentTabs: TabOption[];
  submitting: boolean;
  onSubmit: (e: React.FormEvent) => void | Promise<void>;
};

const CapacityAssessmentEvaluateForm: React.FC<CapacityAssessmentEvaluateFormProps> = ({
  loadingTemplates,
  templates,
  templateCode,
  onTemplateCodeChange,
  templateOptions,
  selectedTemplate,
  loadingTemplateDetail,
  conditionBranches,
  choiceValues,
  onChoiceChange,
  isPoc,
  onIsPocChange,
  userCount,
  onUserCountChange,
  userCountInvalid,
  onClearUserCountInvalid,
  userCountInputId,
  deploymentTabs,
  submitting,
  onSubmit,
}) => {
  const { t } = useLanguage();
  const templateInputId = useId();
  const branchComboIdPrefix = useId();
  const templateSectionRef = useRef<HTMLDivElement>(null);
  const deploymentSectionRef = useRef<HTMLFieldSetElement>(null);
  const paramsSectionRef = useRef<HTMLDivElement>(null);

  const hasTemplate = Boolean(templateCode.trim());
  const maxStepIndex = isPoc ? 1 : 2;
  const derivedFocus = useMemo(() => {
    if (!hasTemplate) return 0;
    if (isPoc) return 1;
    return 2;
  }, [hasTemplate, isPoc]);

  const [focusedStep, setFocusedStep] = useState(0);

  useEffect(() => {
    setFocusedStep(derivedFocus);
  }, [derivedFocus]);

  const focusedStepForBar = Math.min(focusedStep, maxStepIndex);

  const handleWizardStepClick = (stepIndex: number) => {
    setFocusedStep(stepIndex);
    const refs = [templateSectionRef, deploymentSectionRef, paramsSectionRef] as const;
    const el = refs[stepIndex]?.current;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="p-5 md:p-6 space-y-6 min-w-0 overflow-x-hidden"
    >
      {loadingTemplates ? (
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-gray-600 text-sm">
          <Loader2 className="animate-spin shrink-0" size={18} />
          {t('capacityAssessment.loadingTemplates')}
        </div>
      ) : templates.length === 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-700">{t('capacityAssessment.noTemplates')}</p>
      ) : (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <CapacityAssessmentWizardStepBar
              templateCode={templateCode}
              isPoc={isPoc}
              loadingTemplateDetail={loadingTemplateDetail}
              conditionBranches={conditionBranches}
              choiceValues={choiceValues}
              userCount={userCount}
              focusedStepIndex={focusedStepForBar}
              onStepClick={handleWizardStepClick}
            />
          </div>

          <div className="space-y-4">
            <div ref={templateSectionRef} className="scroll-mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4 md:p-5">
              <label htmlFor={templateInputId} className="block text-sm font-medium text-gray-700 mb-1">
                {t('capacityAssessment.template')}
              </label>
              <ComboBox
                inputId={templateInputId}
                value={templateCode}
                onChange={onTemplateCodeChange}
                options={templateOptions}
                selectedOptionValue={templateCode}
                allowCustom={false}
                placeholder={t('capacityAssessment.template')}
                className="max-w-md"
                disabled={loadingTemplates}
              />
              {selectedTemplate?.description ? (
                <p className="mt-1 text-xs text-gray-500">{selectedTemplate.description}</p>
              ) : null}
            </div>

            <fieldset ref={deploymentSectionRef} className="space-y-2 border-0 p-0 min-w-0 scroll-mt-4 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
              <legend className="text-sm font-medium text-gray-700 px-1">{t('capacityAssessment.isPoc')}</legend>
              <div className="pt-1">
                <TabSelector
                  tabs={deploymentTabs}
                  activeTab={isPoc ? 'poc' : 'prod'}
                  onTabChange={(id) => {
                    onIsPocChange(id === 'poc');
                    onClearUserCountInvalid();
                  }}
                  activeVariant="neutral"
                  density="compact"
                />
              </div>
            </fieldset>

            <div ref={paramsSectionRef} className="space-y-4 scroll-mt-4 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
              {!isPoc && loadingTemplateDetail ? (
                <div className="flex items-center gap-2 text-gray-600 text-sm">
                  <Loader2 className="animate-spin shrink-0" size={18} />
                  {t('capacityAssessment.loadingTemplateDetail')}
                </div>
              ) : null}

              {!isPoc && !loadingTemplateDetail && conditionBranches.length > 0 ? (
                <div className="space-y-4">
                  <div className="text-sm font-medium text-gray-800">{t('capacityAssessment.conditionChoices')}</div>
                  {conditionBranches.map((branch) => {
                    const opts = Array.isArray(branch.options) ? branch.options : [];
                    const comboOptions = opts.map((o) => ({
                      value: String(o.key ?? ''),
                      label: String(o.label ?? o.key ?? ''),
                    }));
                    const selected = choiceValues[branch.code] ?? '';
                    const branchComboInputId = `${branchComboIdPrefix}-${branch.code}`;
                    return (
                      <fieldset key={branch.code} className="space-y-2 border-0 p-0 min-w-0 rounded-lg border border-gray-200 bg-gray-50 p-3">
                        <legend className="text-sm font-medium text-gray-700 px-1">
                          {branch.name}
                          {branch.is_required ? (
                            <span className="ml-1 text-xs font-normal text-amber-700">
                              ({t('capacityAssessment.conditionRequired')})
                            </span>
                          ) : null}
                        </legend>
                        {opts.length <= 4 ? (
                          <div className="flex flex-wrap gap-2">
                            {opts.map((opt) => {
                              const key = String(opt.key ?? '');
                              const isSelected = selected === key;
                              return (
                                // eslint-disable-next-line no-restricted-syntax -- option pill toggles; matches card pattern in ui-design
                                <button
                                  key={key || String(opt.label)}
                                  type="button"
                                  aria-pressed={isSelected}
                                  className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                                    isSelected
                                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                                      : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300'
                                  }`}
                                  onClick={() => onChoiceChange(branch.code, key)}
                                >
                                  <span className="font-medium">{String(opt.label ?? key)}</span>
                                  {opt.description ? (
                                    <span className="mt-0.5 block text-xs font-normal text-gray-500">{opt.description}</span>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <ComboBox
                            inputId={branchComboInputId}
                            value={selected}
                            onChange={(v) => onChoiceChange(branch.code, v)}
                            options={comboOptions}
                            selectedOptionValue={selected}
                            allowCustom={false}
                            placeholder={t('capacityAssessment.conditionOptionPlaceholder')}
                            className="max-w-md"
                          />
                        )}
                      </fieldset>
                    );
                  })}
                </div>
              ) : null}

              {!isPoc && (
                <div className="min-w-0">
                  <label htmlFor={userCountInputId} className="block text-sm font-medium text-gray-700 mb-1">
                    {t('capacityAssessment.userCount')}
                  </label>
                  <PlainTextInput
                    id={userCountInputId}
                    className={`w-full max-w-xs border rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                      userCountInvalid ? 'border-red-400' : 'border-gray-300'
                    }`}
                    value={userCount}
                    onChange={(ev) => {
                      onUserCountChange(ev.target.value);
                      onClearUserCountInvalid();
                    }}
                    inputMode="numeric"
                    autoComplete="off"
                    name="capacityUserCount"
                    aria-invalid={userCountInvalid}
                  />
                  <p className={`mt-1 text-xs ${userCountInvalid ? 'text-red-600' : 'text-gray-500'}`}>
                    {t('capacityAssessment.userCountHint')}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <UiButton
              type="submit"
              disabled={
                submitting ||
                !templateCode ||
                (!isPoc && loadingTemplateDetail && !!selectedTemplate)
              }
              className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 className="animate-spin" size={16} /> : null}
              {t('capacityAssessment.calculate')}
            </UiButton>
          </div>
        </>
      )}
    </form>
  );
};

export default CapacityAssessmentEvaluateForm;
