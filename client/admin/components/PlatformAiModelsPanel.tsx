import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Eye, EyeOff, Loader2, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { platformAdminService } from '../services/platformAdminService';
import { useLanguage } from '../i18n/useLanguage';
import type { PlatformAiModelAdminRow, PlatformBillingFormulaConfig } from '../types';
import UiButton from '../../components/uicontrols/UiButton';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import PriceInput from '../../components/uicontrols/PriceInput';
import StandardCardList from '../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../components/uicontrols/CardListActionButton';
import UiCheckbox from '../../components/uicontrols/UiCheckbox';
import LLMCombox, {
  GENERAL_LLM_MODEL_SUGGESTIONS,
  type LLMComboxOption
} from '../../components/uicontrols/LLMCombox';

const SECRET_MASK = '******';
const OTHER_MODEL_OPTION_VALUE = '__other_model__';
const buildModelOptionKey = (provider: string, modelName: string) =>
  `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;
const DEFAULT_FORMULA_CONFIG: PlatformBillingFormulaConfig = {
  markup_multiplier: 1,
  minimum_charge_credits: 0,
  rounding_strategy: 'ceil',
};

interface PlatformAiModelsPanelProps {
  setError: (msg: string | null) => void;
  className?: string;
}

export default function PlatformAiModelsPanel({
  setError,
  className,
}: PlatformAiModelsPanelProps) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<PlatformAiModelAdminRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [formulaLoading, setFormulaLoading] = useState(false);
  const [formulaSaving, setFormulaSaving] = useState(false);
  const [formulaConfig, setFormulaConfig] = useState<PlatformBillingFormulaConfig>(DEFAULT_FORMULA_CONFIG);
  const [savedFormulaConfig, setSavedFormulaConfig] = useState<PlatformBillingFormulaConfig>(DEFAULT_FORMULA_CONFIG);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [secretsLoading, setSecretsLoading] = useState(false);
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [modelPickerValue, setModelPickerValue] = useState('');
  const [draft, setDraft] = useState({
    display_name: '',
    provider: '',
    model_name: '',
    base_url: '',
    billing_input_credits_per_1m: 0,
    billing_output_credits_per_1m: 0,
    api_key: '',
    sort_order: 0,
    is_enabled: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setFormulaLoading(true);
    setError(null);
    const [catalogResult, formulaResult] = await Promise.allSettled([
      platformAdminService.listAiModelConfigs(),
      platformAdminService.getBillingFormulaConfig(),
    ]);

    if (catalogResult.status === 'fulfilled') {
      setRows(Array.isArray(catalogResult.value) ? catalogResult.value : []);
    } else {
      setError(catalogResult.reason instanceof Error ? catalogResult.reason.message : 'Failed to load AI model catalog');
    }

    if (formulaResult.status === 'fulfilled') {
      const nextFormulaConfig = {
        markup_multiplier: Number(formulaResult.value?.markup_multiplier || 1),
        minimum_charge_credits: Number(formulaResult.value?.minimum_charge_credits || 0),
        rounding_strategy: formulaResult.value?.rounding_strategy || 'ceil',
      } as PlatformBillingFormulaConfig;
      setFormulaConfig(nextFormulaConfig);
      setSavedFormulaConfig(nextFormulaConfig);
    } else if (catalogResult.status === 'fulfilled') {
      setError(formulaResult.reason instanceof Error ? formulaResult.reason.message : 'Failed to load billing formula config');
    }

    setLoading(false);
    setFormulaLoading(false);
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetDraft = () => {
    setSecretsLoading(false);
    setApiKeyVisible(false);
    setEditingId(null);
    setModelPickerValue('');
    setDraft({
      display_name: '',
      provider: '',
      model_name: '',
      base_url: '',
      billing_input_credits_per_1m: 0,
      billing_output_credits_per_1m: 0,
      api_key: '',
      sort_order: 0,
      is_enabled: true,
    });
  };

  const openCreate = () => {
    resetDraft();
    setDrawerOpen(true);
  };

  const openEdit = (r: PlatformAiModelAdminRow) => {
    setApiKeyVisible(false);
    setEditingId(r.id);
    setDraft({
      display_name: r.display_name || '',
      provider: r.provider || '',
      model_name: r.model_name || '',
      base_url: r.base_url || '',
      billing_input_credits_per_1m: Number(r.billing_input_credits_per_1m || 0),
      billing_output_credits_per_1m: Number(r.billing_output_credits_per_1m || 0),
      api_key: SECRET_MASK,
      sort_order: r.sort_order ?? 0,
      is_enabled: r.is_enabled !== false,
    });
    setModelPickerValue(buildModelOptionKey(r.provider || '', r.model_name || ''));
    setDrawerOpen(true);
    setSecretsLoading(true);
    setError(null);
    void (async () => {
      try {
        const d = await platformAdminService.getAiModelConfig(r.id);
        setDraft({
          display_name: d.display_name || '',
          provider: d.provider || '',
          model_name: d.model_name || '',
          base_url: d.base_url || '',
          billing_input_credits_per_1m: Number(d.billing_input_credits_per_1m || 0),
          billing_output_credits_per_1m: Number(d.billing_output_credits_per_1m || 0),
          api_key: d.api_key || '',
          sort_order: d.sort_order ?? 0,
          is_enabled: d.is_enabled !== false,
        });
        setModelPickerValue(buildModelOptionKey(d.provider || '', d.model_name || ''));
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load API key');
      } finally {
        setSecretsLoading(false);
      }
    })();
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    resetDraft();
  };

  const llmModelOptions = useCallback((): LLMComboxOption[] => {
    const seen = new Set<string>();
    const list: LLMComboxOption[] = [
      {
        value: OTHER_MODEL_OPTION_VALUE,
        label: 'Other',
        meta: 'Manual',
      },
    ];
    const append = (provider: string, modelName: string, meta: string, baseUrl?: string) => {
      const key = buildModelOptionKey(provider, modelName);
      if (!provider || !modelName || seen.has(key)) return;
      seen.add(key);
      list.push({
        value: key,
        label: `${provider} - ${modelName}`,
        provider,
        modelName,
        meta: `${meta}${baseUrl ? ` • ${baseUrl}` : ''}`,
      });
    };
    GENERAL_LLM_MODEL_SUGGESTIONS.forEach((entry) => {
      append(entry.provider, entry.modelName, 'Suggested', entry.baseUrl);
    });
    rows.forEach((entry) => {
      append(entry.provider || '', entry.model_name || '', 'Catalog');
    });
    return list;
  }, [rows]);

  const applyCustomModelInput = (raw: string) => {
    const value = String(raw || '').trim();
    if (!value) return;
    const normalized = value.replace(/\s{2,}/g, ' ');
    const separators = ['::', '/'];
    const separator = separators.find((item) => normalized.includes(item));
    if (!separator) return;
    const [providerPart, ...rest] = normalized.split(separator);
    const provider = String(providerPart || '').trim().toLowerCase();
    const modelName = rest.join(separator).trim();
    if (!provider || !modelName) return;
    setDraft((prev) => ({
      ...prev,
      provider,
      model_name: modelName,
      display_name: prev.display_name || `${provider} ${modelName}`,
    }));
    setModelPickerValue(buildModelOptionKey(provider, modelName));
  };

  const handleModelPickerChange = (next: string | string[]) => {
    const value = Array.isArray(next) ? (next[0] || '') : String(next || '');
    setModelPickerValue(value);
    if (value === OTHER_MODEL_OPTION_VALUE) {
      setDraft((prev) => ({
        ...prev,
        provider: '',
        model_name: '',
      }));
      return;
    }
    const selected = llmModelOptions().find((entry) => entry.value === value);
    if (!selected) {
      applyCustomModelInput(value);
      return;
    }
    const provider = String(selected.provider || '').trim().toLowerCase();
    const modelName = String(selected.modelName || '').trim();
    if (!provider || !modelName) return;
    const suggested = GENERAL_LLM_MODEL_SUGGESTIONS.find(
      (entry) =>
        String(entry.provider || '').trim().toLowerCase() === provider
        && String(entry.modelName || '').trim() === modelName
    );
    setDraft((prev) => ({
      ...prev,
      provider,
      model_name: modelName,
      base_url: suggested?.baseUrl || prev.base_url,
      display_name: prev.display_name || `${provider} ${modelName}`,
    }));
  };

  const onSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        display_name: draft.display_name.trim(),
        provider: draft.provider.trim().toLowerCase(),
        model_name: draft.model_name.trim(),
        base_url: draft.base_url.trim() || null,
        billing_input_credits_per_1m: Number(draft.billing_input_credits_per_1m) || 0,
        billing_output_credits_per_1m: Number(draft.billing_output_credits_per_1m) || 0,
        sort_order: Number(draft.sort_order) || 0,
        is_enabled: draft.is_enabled,
      };
      if (draft.api_key.trim() && draft.api_key.trim() !== SECRET_MASK) {
        payload.api_key = draft.api_key.trim();
      }
      if (!payload.display_name || !payload.provider || !payload.model_name) {
        setError('Display name, provider, and model name are required.');
        setSaving(false);
        return;
      }
      if (!editingId && !payload.api_key) {
        setError('API key is required for new catalog entries.');
        setSaving(false);
        return;
      }
      if (editingId) {
        await platformAdminService.updateAiModelConfig(editingId, payload);
      } else {
        await platformAdminService.createAiModelConfig(payload);
      }
      await load();
      closeDrawer();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (r: PlatformAiModelAdminRow, next: boolean) => {
    setError(null);
    try {
      await platformAdminService.setAiModelConfigEnabled(r.id, next);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update');
    }
  };

  const formulaDirty =
    formulaConfig.markup_multiplier !== savedFormulaConfig.markup_multiplier
    || formulaConfig.minimum_charge_credits !== savedFormulaConfig.minimum_charge_credits
    || formulaConfig.rounding_strategy !== savedFormulaConfig.rounding_strategy;

  const saveFormulaConfig = async () => {
    setFormulaSaving(true);
    setError(null);
    try {
      const nextConfig = await platformAdminService.updateBillingFormulaConfig({
        markup_multiplier: Number(formulaConfig.markup_multiplier) || 0,
        minimum_charge_credits: Number(formulaConfig.minimum_charge_credits) || 0,
        rounding_strategy: formulaConfig.rounding_strategy,
      });
      const normalizedConfig: PlatformBillingFormulaConfig = {
        markup_multiplier: Number(nextConfig.markup_multiplier || 1),
        minimum_charge_credits: Number(nextConfig.minimum_charge_credits || 0),
        rounding_strategy: nextConfig.rounding_strategy || 'ceil',
      };
      setFormulaConfig(normalizedConfig);
      setSavedFormulaConfig(normalizedConfig);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save billing formula config');
    } finally {
      setFormulaSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <StandardCardList
        title={t('aiModels.formulaTitle')}
        subtitle={t('aiModels.formulaSubtitle')}
        titleIcon={<SlidersHorizontal size={18} />}
        headerActions={(
          <>
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void load()}
              disabled={formulaLoading || formulaSaving}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void saveFormulaConfig()}
              disabled={formulaLoading || formulaSaving || !formulaDirty}
            >
              {formulaSaving ? <Loader2 size={14} className="animate-spin" /> : null}
              <span>{formulaSaving ? t('common.saving') : t('aiModels.saveFormula')}</span>
            </UiButton>
          </>
        )}
      >
        {formulaLoading ? (
          <div className="py-10 text-center text-sm text-gray-400">
            <Loader2 size={18} className="inline animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <PriceInput
                label={t('aiModels.markupMultiplier')}
                value={formulaConfig.markup_multiplier}
                onChange={(e) => setFormulaConfig((prev) => ({ ...prev, markup_multiplier: Number(e.target.value) }))}
                placeholder="1.00"
                showChinese={false}
              />
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">{t('aiModels.minimumCharge')}</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  value={formulaConfig.minimum_charge_credits}
                  onChange={(e) => setFormulaConfig((prev) => ({
                    ...prev,
                    minimum_charge_credits: Number(e.target.value),
                  }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">{t('aiModels.roundingStrategy')}</label>
                <select
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700"
                  value={formulaConfig.rounding_strategy}
                  onChange={(e) => setFormulaConfig((prev) => ({
                    ...prev,
                    rounding_strategy: e.target.value as PlatformBillingFormulaConfig['rounding_strategy'],
                  }))}
                >
                  <option value="ceil">{t('aiModels.roundCeil')}</option>
                  <option value="round">{t('aiModels.roundRound')}</option>
                  <option value="floor">{t('aiModels.roundFloor')}</option>
                </select>
              </div>
            </div>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
              {t('aiModels.formulaExplanation')}
            </div>
          </div>
        )}
      </StandardCardList>

      <StandardCardList
        title={t('aiModels.catalogTitle')}
        subtitle={t('aiModels.catalogSubtitle')}
        titleIcon={<Bot size={18} />}
        headerActions={(
          <>
            <CardListActionButton label={t('aiModels.addModel')} icon={<Plus size={16} />} onClick={openCreate} />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void load()}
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
                <th className="px-6 py-4 font-medium">{t('aiModels.col.name')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.provider')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.model')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.inputRate')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.outputRate')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.enabled')}</th>
                <th className="px-6 py-4 font-medium">{t('aiModels.col.sort')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-gray-400">
                    <Loader2 size={18} className="animate-spin inline" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-gray-400 text-sm">
                    {t('aiModels.noModels')}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.id}
                    className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50/80 transition-colors"
                    onClick={() => openEdit(r)}
                  >
                    <td className="px-6 py-4 text-sm font-semibold text-gray-900">{r.display_name}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.provider}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.model_name}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{Number(r.billing_input_credits_per_1m || 0).toLocaleString()}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{Number(r.billing_output_credits_per_1m || 0).toLocaleString()}</td>
                    <td className="px-6 py-4 text-sm" onClick={(e) => e.stopPropagation()}>
                      <UiCheckbox
                        checked={r.is_enabled !== false}
                        onChange={(e) => void toggleEnabled(r, e.target.checked)}
                      />
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.sort_order}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={closeDrawer}
        title={editingId ? `${t('aiModels.editModel')} #${editingId}` : t('aiModels.createModel')}
        subtitle={t('aiModels.catalogHint')}
        widthClass="MiddleDrawerWidth"
        footerRightActions={[
          {
            label: saving ? t('common.saving') : editingId ? t('storage.saveChanges') : t('common.create'),
            onClick: () => void onSave(),
            disabled: saving || Boolean(secretsLoading && editingId),
            variant: 'primary',
          },
        ]}
        footerLeftActions={[{ label: t('common.cancel'), onClick: closeDrawer, variant: 'secondary' }]}
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.displayName')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.display_name}
              onChange={(e) => setDraft((p) => ({ ...p, display_name: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.providerModel')}</label>
            <LLMCombox
              mode="single"
              value={modelPickerValue}
              onChange={handleModelPickerChange}
              options={llmModelOptions()}
              allowCustom
              onCustomSelect={applyCustomModelInput}
              placeholder="Select a suggested model or enter provider::model"
              className="w-full"
            />
            {modelPickerValue === OTHER_MODEL_OPTION_VALUE ? (
              <p className="mt-2 text-xs text-gray-500">
                {t('aiModels.providerModelHint')}
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.provider')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={draft.provider}
                onChange={(e) => setDraft((p) => ({ ...p, provider: e.target.value }))}
                placeholder="e.g. deepseek"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.modelName')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={draft.model_name}
                onChange={(e) => setDraft((p) => ({ ...p, model_name: e.target.value }))}
                placeholder="e.g. deepseek-chat"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.baseUrl')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.base_url}
              onChange={(e) => setDraft((p) => ({ ...p, base_url: e.target.value }))}
              placeholder="Optional override"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <PriceInput
              label={t('aiModels.inputRate')}
              value={draft.billing_input_credits_per_1m}
              onChange={(e) => setDraft((p) => ({ ...p, billing_input_credits_per_1m: Number(e.target.value) }))}
              placeholder="0.00"
              showChinese={false}
            />
            <PriceInput
              label={t('aiModels.outputRate')}
              value={draft.billing_output_credits_per_1m}
              onChange={(e) => setDraft((p) => ({ ...p, billing_output_credits_per_1m: Number(e.target.value) }))}
              placeholder="0.00"
              showChinese={false}
            />
          </div>
          <p className="text-xs text-gray-500">
            {t('aiModels.ratesHint')}
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('aiModels.sortOrder')}</label>
            <input
              type="number"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.sort_order}
              onChange={(e) => setDraft((p) => ({ ...p, sort_order: Number(e.target.value) }))}
            />
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-1">
              {t('aiModels.apiKey')}
              {secretsLoading && editingId ? <Loader2 size={14} className="animate-spin text-gray-400" aria-hidden /> : null}
            </label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.api_key}
                onChange={(e) => setDraft((p) => ({ ...p, api_key: e.target.value }))}
                type={apiKeyVisible ? 'text' : 'password'}
                autoComplete="off"
                disabled={Boolean(secretsLoading && editingId)}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100 disabled:opacity-40 disabled:pointer-events-none"
                onClick={() => setApiKeyVisible((v) => !v)}
                disabled={Boolean(secretsLoading && editingId)}
                aria-label={apiKeyVisible ? 'Hide API Key' : 'Show API Key'}
              >
                {apiKeyVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <UiCheckbox
              checked={draft.is_enabled}
              onChange={(e) => setDraft((p) => ({ ...p, is_enabled: e.target.checked }))}
            />
            <span className="text-sm text-gray-700">{t('common.enabled')}</span>
          </div>
        </div>
      </StandardDrawer>
    </section>
  );
}
