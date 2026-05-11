import React from 'react';
import { Loader2, Plus, RefreshCw, Settings, FileText, CheckSquare, Grid } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import UiButton from '../../../../components/uicontrols/UiButton';
import UiCheckbox from '../../../../components/uicontrols/UiCheckbox';
import PlainTextInput from '../../../../components/uicontrols/PlainTextInput';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../../../components/uicontrols/CardListActionButton';
import type { ClientNavCatalogItem, PlanCreatePayload, PlanDisplayFeature, TenantPlan } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

export interface PlansPanelProps {
  plans: TenantPlan[];
  plansLoading: boolean;
  loadPlans: () => void | Promise<void>;
  resetPlanDraft: () => void;
  setIsPlanDrawerOpen: Dispatch<SetStateAction<boolean>>;
  isPlanDrawerOpen: boolean;
  closePlanDrawer: () => void;
  editingPlanId: number | null;
  planDrawerTab: 'details' | 'features' | 'product-menu';
  setPlanDrawerTab: Dispatch<SetStateAction<'details' | 'features' | 'product-menu'>>;
  planSaving: boolean;
  onSavePlan: () => void;
  planDraft: PlanCreatePayload;
  setPlanDraft: Dispatch<SetStateAction<PlanCreatePayload>>;
  planFeatureDraft: PlanDisplayFeature[];
  setPlanFeatureDraft: Dispatch<SetStateAction<PlanDisplayFeature[]>>;
  addPlanFeatureRow: () => void;
  removePlanFeatureRow: (index: number) => void;
  planNavCatalog: ClientNavCatalogItem[];
  planMenuRestricted: boolean;
  setPlanMenuRestricted: Dispatch<SetStateAction<boolean>>;
  planNavBaseChecks: Record<string, boolean>;
  setPlanNavBaseChecks: Dispatch<SetStateAction<Record<string, boolean>>>;
  planNavTrialChecks: Record<string, boolean>;
  setPlanNavTrialChecks: Dispatch<SetStateAction<Record<string, boolean>>>;
  planMenuTrialDays: number | '';
  setPlanMenuTrialDays: Dispatch<SetStateAction<number | ''>>;
  planMenuTrialDesc: string;
  setPlanMenuTrialDesc: Dispatch<SetStateAction<string>>;
  beginEditPlan: (plan: TenantPlan) => void;
  className?: string;
};

export default function PlansPanel(p: PlansPanelProps) {
  const {
    plans,
    plansLoading,
    loadPlans,
    resetPlanDraft,
    setIsPlanDrawerOpen,
    isPlanDrawerOpen,
    closePlanDrawer,
    editingPlanId,
    planDrawerTab,
    setPlanDrawerTab,
    planSaving,
    onSavePlan,
    planDraft,
    setPlanDraft,
    planFeatureDraft,
    setPlanFeatureDraft,
    addPlanFeatureRow,
    removePlanFeatureRow,
    planNavCatalog,
    planMenuRestricted,
    setPlanMenuRestricted,
    planNavBaseChecks,
    setPlanNavBaseChecks,
    planNavTrialChecks,
    setPlanNavTrialChecks,
    planMenuTrialDays,
    setPlanMenuTrialDays,
    planMenuTrialDesc,
    setPlanMenuTrialDesc,
    beginEditPlan
  } = p;
  const { t } = useLanguage();
  return (
    <section>
      <StandardCardList
        title={t('plans.title')}
        subtitle={t('plans.subtitle')}
        titleIcon={<Settings size={18} />}
        headerActions={(
          <>
            <CardListActionButton
              label={t('plans.createPlan')}
              icon={<Plus size={16} />}
              onClick={() => { resetPlanDraft(); setIsPlanDrawerOpen(true); }}
            />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void loadPlans()}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
          </>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-medium">{t('plans.col.name')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.unitMonth')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.unitYear')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.yearlyDiscount')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.maxMembers')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.public')}</th>
                <th className="px-6 py-4 font-medium">{t('plans.col.description')}</th>
              </tr>
            </thead>
            <tbody>
              {plansLoading ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-gray-400">
                    <Loader2 size={18} className="animate-spin inline" />
                  </td>
                </tr>
              ) : plans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-gray-400 text-sm">
                    {t('plans.noPlans')}
                  </td>
                </tr>
              ) : (
                plans.map((plan) => (
                  <tr
                    key={plan.id}
                    className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50/80 transition-colors"
                    onClick={() => { void beginEditPlan(plan); }}
                  >
                    <td className="px-6 py-4 text-sm font-semibold text-gray-900">{plan.name}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">¥{Number(plan.unit_price_monthly || 0).toFixed(2)}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">¥{Number(plan.unit_price_yearly || 0).toFixed(2)}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{Number(plan.yearly_discount_rate || 0).toFixed(2)}%</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{plan.max_members ?? '∞'}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{plan.is_public ? 'Yes' : 'No'}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">{plan.description || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      {/* Plan create / edit drawer */}
      <StandardDrawer
        isOpen={isPlanDrawerOpen}
        onClose={closePlanDrawer}
        title={editingPlanId ? t('plans.editPlan') : t('plans.createPlan')}
        subtitle={editingPlanId ? `${t('plans.editPlan')} #${editingPlanId}` : t('plans.addNewPlan')}
        widthClass="MiddleDrawerWidth"
        headerTabItems={[
          {
            id: 'details',
            label: t('plans.tab.details'),
            icon: <FileText size={14} />,
            isActive: planDrawerTab === 'details',
            onClick: () => setPlanDrawerTab('details')
          },
          {
            id: 'features',
            label: t('plans.tab.features'),
            icon: <CheckSquare size={14} />,
            isActive: planDrawerTab === 'features',
            onClick: () => setPlanDrawerTab('features')
          },
          {
            id: 'product-menu',
            label: t('plans.tab.productMenu'),
            icon: <Grid size={14} />,
            isActive: planDrawerTab === 'product-menu',
            onClick: () => setPlanDrawerTab('product-menu')
          }
        ]}
        footerRightActions={[
          {
            label: planSaving ? t('common.saving') : editingPlanId ? t('plans.updatePlan') : t('plans.createPlan'),
            onClick: onSavePlan,
            disabled: planSaving,
            variant: 'primary'
          }
        ]}
        footerLeftActions={[
          {
            label: t('common.cancel'),
            onClick: closePlanDrawer,
            variant: 'secondary'
          }
        ]}
      >
        <div className="flex flex-col gap-4">
          {planDrawerTab === 'details' && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.col.name')}</label>
                <PlainTextInput
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  value={planDraft.name || ''}
                  onChange={(e) => setPlanDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Enterprise, Starter…"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.unitPriceMonth')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.unit_price_monthly ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, unit_price_monthly: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.perSeatMonth')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.unitPriceYear')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.unit_price_yearly ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, unit_price_yearly: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.perSeatYear')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.storageMonth')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.storage_unit_price_monthly ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, storage_unit_price_monthly: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.meteredStorage')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.storageYear')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.storage_unit_price_yearly ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, storage_unit_price_yearly: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.yearlyBilling')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.includedStorage')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.included_storage_gb ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, included_storage_gb: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.includedStorageHint')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.maxMembersInfo')}</label>
                  <input
                    type="number"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.max_members ?? ''}
                    placeholder={t('plans.maxMembersPlaceholder')}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, max_members: e.target.value ? Number(e.target.value) : null }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.maxMembersHint')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.yearlyDiscountRate')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planDraft.yearly_discount_rate ?? 0}
                    onChange={(e) => setPlanDraft((prev) => ({ ...prev, yearly_discount_rate: Number(e.target.value || 0) }))}
                  />
                  <p className="mt-1 text-xs text-gray-400">{t('plans.yearlyDiscountHint')}</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.description')}</label>
                <textarea
                  rows={3}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
                  value={planDraft.description || ''}
                  onChange={(e) => setPlanDraft((prev) => ({ ...prev, description: e.target.value }))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <UiCheckbox
                  type="checkbox"
                  className="w-4 h-4 accent-blue-600"
                  checked={!!planDraft.is_public}
                  onChange={(e) => setPlanDraft((prev) => ({ ...prev, is_public: e.target.checked }))}
                />
                <span>{t('plans.publiclySelectable')}</span>
              </label>
            </>
          )}

          {planDrawerTab === 'features' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-600">{t('plans.featureConfigHint')}</p>
                <UiButton
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-medium"
                  onClick={addPlanFeatureRow}
                >
                  <Plus size={14} />
                  {t('plans.addFeature')}
                </UiButton>
              </div>
              <div className="space-y-2">
                {planFeatureDraft.length === 0 ? (
                  <div className="text-xs text-gray-400">{t('plans.noFeatures')}</div>
                ) : (
                  planFeatureDraft.map((feature, idx) => (
                    <div key={feature.feature_key || `${idx}`} className="grid grid-cols-[1fr_auto_auto] gap-2 items-center">
                      <PlainTextInput
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                        placeholder={t('plans.featurePlaceholder')}
                        value={feature.label}
                        onChange={(e) => {
                          const value = e.target.value;
                          setPlanFeatureDraft((prev) => prev.map((item, itemIdx) => itemIdx === idx ? { ...item, label: value } : item));
                        }}
                      />
                      <label className="inline-flex items-center gap-2 text-xs text-gray-600">
                        <UiCheckbox
                          type="checkbox"
                          checked={feature.enabled !== false}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPlanFeatureDraft((prev) => prev.map((item, itemIdx) => itemIdx === idx ? { ...item, enabled: checked } : item));
                          }}
                        />
                        {t('common.enabled')}
                      </label>
                      <UiButton
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-medium"
                        onClick={() => removePlanFeatureRow(idx)}
                      >
                        {t('common.remove')}
                      </UiButton>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {planDrawerTab === 'product-menu' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                {t('plans.productMenuHint')}
              </p>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <UiCheckbox
                  type="checkbox"
                  className="w-4 h-4 accent-blue-600"
                  checked={planMenuRestricted}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPlanMenuRestricted(checked);
                    if (checked && planNavCatalog.length) {
                      setPlanNavBaseChecks((prev) => {
                        if (Object.keys(prev).length) return prev;
                        const o: Record<string, boolean> = {};
                        for (const { key } of planNavCatalog) o[key] = false;
                        return o;
                      });
                      setPlanNavTrialChecks((prev) => {
                        if (Object.keys(prev).length) return prev;
                        const o: Record<string, boolean> = {};
                        for (const { key } of planNavCatalog) o[key] = false;
                        return o;
                      });
                    }
                  }}
                />
                <span>{t('plans.restrictMenu')}</span>
              </label>

              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
                <h4 className="text-sm font-semibold text-gray-800">{t('plans.trial')}</h4>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.trialPeriod')}</label>
                  <input
                    type="number"
                    min={0}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                    value={planMenuTrialDays === '' ? '' : planMenuTrialDays}
                    placeholder={t('plans.trialPeriodPlaceholder')}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === '') {
                        setPlanMenuTrialDays('');
                        return;
                      }
                      const n = Number(v);
                      if (!Number.isFinite(n) || n < 0) {
                        setPlanMenuTrialDays('');
                        return;
                      }
                      setPlanMenuTrialDays(Math.trunc(n));
                    }}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('plans.trialDescription')}</label>
                  <textarea
                    rows={3}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
                    value={planMenuTrialDesc}
                    onChange={(e) => setPlanMenuTrialDesc(e.target.value)}
                    placeholder={t('plans.trialDescPlaceholder')}
                  />
                </div>
              </div>

              {!planMenuRestricted ? (
                <p className="text-xs text-gray-500">
                  {t('plans.menuOffHint')}
                </p>
              ) : planNavCatalog.length === 0 ? (
                <p className="text-xs text-amber-600">{t('plans.loadingCatalog')}</p>
              ) : (
                <div className="max-h-[420px] overflow-y-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 sticky top-0 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t('plans.col.entry')}</th>
                        <th className="px-3 py-2 font-medium w-24 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span>{t('plans.col.basePlan')}</span>
                            <UiCheckbox
                              type="checkbox"
                              checked={planNavCatalog.length > 0 && planNavCatalog.every(({ key }) => planNavBaseChecks[key])}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setPlanNavBaseChecks((prev) => {
                                  const next: Record<string, boolean> = {};
                                  for (const { key } of planNavCatalog) next[key] = checked;
                                  return next;
                                });
                              }}
                            />
                          </div>
                        </th>
                        <th className="px-3 py-2 font-medium w-24 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span>{t('plans.col.trial')}</span>
                            <UiCheckbox
                              type="checkbox"
                              checked={planNavCatalog.length > 0 && planNavCatalog.every(({ key }) => planNavTrialChecks[key])}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setPlanNavTrialChecks((prev) => {
                                  const next: Record<string, boolean> = {};
                                  for (const { key } of planNavCatalog) next[key] = checked;
                                  return next;
                                });
                              }}
                            />
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {planNavCatalog.map(({ key, label }) => (
                        <tr key={key} className="border-t border-gray-100">
                          <td className="px-3 py-2 text-gray-800">
                            <div className="font-medium text-gray-900">{label}</div>
                            <div className="text-xs text-gray-400 font-mono">{key}</div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <UiCheckbox
                              type="checkbox"
                              checked={!!planNavBaseChecks[key]}
                              onChange={(e) => {
                                const v = e.target.checked;
                                setPlanNavBaseChecks((prev) => ({ ...prev, [key]: v }));
                              }}
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <UiCheckbox
                              type="checkbox"
                              checked={!!planNavTrialChecks[key]}
                              onChange={(e) => {
                                const v = e.target.checked;
                                setPlanNavTrialChecks((prev) => ({ ...prev, [key]: v }));
                              }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </StandardDrawer>
    </section>  );
}
