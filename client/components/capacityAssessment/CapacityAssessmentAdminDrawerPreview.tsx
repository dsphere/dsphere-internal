import React, { useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { ComboBox, PlainTextInput, TabSelector, UiButton, type ComboBoxOption, type TabOption } from '@/components/uicontrols';
import { useLanguage } from '../../contexts/useLanguage';
import type { CapacityAssessmentEvaluateResult } from './capacityAssessmentTypes';

export type AdminDrawerPreviewTemplate = {
  code: string;
  name: string;
  description?: string | null;
  is_default?: boolean;
};

type Props = {
  templates: AdminDrawerPreviewTemplate[];
  templatesLoading: boolean;
  templateCode: string;
  onTemplateCodeChange: (code: string) => void;
  isPoc: boolean;
  onIsPocChange: (poc: boolean) => void;
  userCount: string;
  onUserCountChange: (value: string) => void;
  userCountInvalid: boolean;
  onClearUserCountInvalid: () => void;
  userCountInputId: string;
  deploymentTabs: TabOption[];
  previewSubmitting: boolean;
  onRunPreview: () => void;
  previewResult: CapacityAssessmentEvaluateResult | null;
};

const CapacityAssessmentAdminDrawerPreview: React.FC<Props> = ({
  templates,
  templatesLoading,
  templateCode,
  onTemplateCodeChange,
  isPoc,
  onIsPocChange,
  userCount,
  onUserCountChange,
  userCountInvalid,
  onClearUserCountInvalid,
  userCountInputId,
  deploymentTabs,
  previewSubmitting,
  onRunPreview,
  previewResult,
}) => {
  const { t } = useLanguage();

  const templateOptions: ComboBoxOption[] = useMemo(
    () => templates.map((tm) => ({ value: tm.code, label: `${tm.name} (${tm.code})` })),
    [templates],
  );

  const selectedTemplate = useMemo(
    () => templates.find((x) => x.code === templateCode) ?? null,
    [templates, templateCode],
  );

  const templateDisplayName = selectedTemplate?.name ?? String(previewResult?.meta?.templateCode ?? '');

  return (
    <div className="border border-gray-200 rounded-xl p-4 md:p-5 space-y-4 bg-gradient-to-b from-gray-50 to-white">
      <div>
        <h3 className="text-sm font-semibold text-gray-800">{t('capacityAssessment.admin.previewTitle')}</h3>
        <p className="mt-1 text-xs text-gray-500">{t('capacityAssessment.admin.previewHint')}</p>
      </div>

      {templatesLoading ? (
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-3 text-gray-600 text-sm">
          <Loader2 className="animate-spin shrink-0" size={18} />
          {t('capacityAssessment.loadingTemplates')}
        </div>
      ) : templates.length === 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-700">{t('capacityAssessment.noTemplates')}</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onRunPreview();
          }}
        >
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('capacityAssessment.template')}</label>
            <ComboBox
              value={templateCode}
              onChange={onTemplateCodeChange}
              options={templateOptions}
              selectedOptionValue={templateCode}
              allowCustom={false}
              placeholder={t('capacityAssessment.template')}
              className="max-w-md"
              disabled={templatesLoading}
              portalList
            />
            {selectedTemplate?.description ? (
              <p className="mt-1 text-xs text-gray-500">{selectedTemplate.description}</p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
            <div className="text-sm font-medium text-gray-700">{t('capacityAssessment.isPoc')}</div>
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

          {!isPoc && (
            <div>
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
              />
              <p className="mt-1 text-xs text-gray-500">{t('capacityAssessment.userCountHint')}</p>
            </div>
          )}

          <UiButton
            type="submit"
            disabled={previewSubmitting}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {previewSubmitting ? <Loader2 className="animate-spin" size={16} /> : null}
            {t('capacityAssessment.admin.previewRun')}
          </UiButton>
        </form>
      )}

      {previewResult ? (
        <div className="space-y-3 pt-3 border-t border-gray-200">
          <h4 className="text-sm font-medium text-gray-800">{t('capacityAssessment.resultTitle')}</h4>
          <div className="bg-white rounded-xl p-3 border border-gray-200 text-xs text-gray-700 space-y-1">
            <div className="flex flex-wrap gap-x-2 gap-y-0.5 items-baseline">
              <span className="font-medium text-gray-800">{templateDisplayName}</span>
              <span className="text-gray-400">·</span>
              <span>
                {t('capacityAssessment.versionConfig')}: {previewResult.configVersion}
              </span>
            </div>
            <div className="text-gray-600">
              {previewResult.meta?.isPoc === true ? t('capacityAssessment.summaryModePoc') : t('capacityAssessment.summaryModeProd')}
              {previewResult.meta?.isPoc !== true && typeof previewResult.meta?.userCount === 'number' ? (
                <>
                  {' '}
                  · {t('capacityAssessment.summaryUsers')}: {previewResult.meta.userCount as number}
                </>
              ) : null}
            </div>
          </div>
          {previewResult.groups.length === 0 ? (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t('capacityAssessment.emptyGroups')}</p>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {previewResult.groups.map((g) => (
                <div key={g.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden text-xs shadow-sm">
                  <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-200 font-medium text-gray-800">{g.title}</div>
                  <table className="min-w-full">
                    <thead>
                      <tr className="border-b border-gray-100 text-left text-gray-600">
                        <th className="py-1.5 px-2 font-medium">{t('capacityAssessment.colRole')}</th>
                        <th className="py-1.5 px-2 font-medium text-right tabular-nums">{t('capacityAssessment.colServers')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.rows.map((row, idx) => (
                        <tr key={idx} className="border-b border-gray-50 last:border-0">
                          <td className="py-1.5 px-2 text-gray-800">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{String(row.role ?? '')}</span>
                              {row.payg === true ? (
                                <span className="inline-flex shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-700">
                                  {t('capacityAssessment.paygBadge')}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-right font-medium tabular-nums text-gray-800">
                            {row.serverCount != null ? String(row.serverCount) : t('capacityAssessment.emptyCellDisplay')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

export default CapacityAssessmentAdminDrawerPreview;
