import React, { useMemo } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import UiSelect from '../uicontrols/UiSelect';
import UiCheckbox from '../uicontrols/UiCheckbox';

export interface AiPlatformModelCatalogItem {
  id: number;
  display_name: string;
  provider: string;
  model_name: string;
  base_url: string | null;
  is_enabled: boolean;
  sort_order: number;
}

const cardClass = 'rounded-xl border border-gray-200 bg-white p-5 shadow-sm';
const fieldLabelClass = 'block text-sm font-medium text-gray-700 mb-1';
const selectClassName =
  'w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm text-gray-800';

function parseIdList(raw: string | undefined): number[] {
  if (!raw || String(raw).trim() === '') return [];
  try {
    const p = JSON.parse(String(raw));
    if (!Array.isArray(p)) return [];
    return p.map((x) => Math.floor(Number(x))).filter((n) => n > 0);
  } catch {
    return [];
  }
}

interface AiModelSourceSettingsProps {
  settings: Record<string, string>;
  aiPlatformModelsCatalog: AiPlatformModelCatalogItem[];
  onSyntheticChange: (name: string, value: string) => void;
  canManage: boolean;
}

const AiModelSourceSettings: React.FC<AiModelSourceSettingsProps> = ({
  settings,
  aiPlatformModelsCatalog,
  onSyntheticChange,
  canManage,
}) => {
  const { t } = useLanguage();
  const mode = (settings.ai_models_mode || 'custom').trim().toLowerCase() === 'platform' ? 'platform' : 'custom';
  const selectedIds = useMemo(() => new Set(parseIdList(settings.ai_platform_model_ids)), [settings.ai_platform_model_ids]);

  const toggleId = (id: number, on: boolean) => {
    const next = new Set(selectedIds);
    if (on) next.add(id);
    else next.delete(id);
    const arr = [...next].sort((a, b) => a - b);
    onSyntheticChange('ai_platform_model_ids', JSON.stringify(arr));
  };

  const catalogSorted = useMemo(
    () =>
      [...aiPlatformModelsCatalog].sort((a, b) => {
        const so = (a.sort_order ?? 0) - (b.sort_order ?? 0);
        if (so !== 0) return so;
        return a.id - b.id;
      }),
    [aiPlatformModelsCatalog]
  );

  return (
    <div className={cardClass}>
      <p className="text-sm text-gray-600 mb-4">
        {t('settings.ai.source.help') ||
          'Use platform-managed models from your operator, or keep custom API keys stored only in your workspace (BYOK).'}
      </p>
      <div className="space-y-4">
        <div>
          <label className={fieldLabelClass}>{t('settings.ai.source.mode') || 'Configuration Mode'}</label>
          <UiSelect
            name="ai_models_mode_select"
            value={mode}
            onChange={(e) => {
              const v = e.target.value === 'platform' ? 'platform' : 'custom';
              onSyntheticChange('ai_models_mode', v);
            }}
            className={selectClassName}
            disabled={!canManage}
          >
            <option value="platform">{t('settings.ai.source.platform') || 'Platform Catalog'}</option>
            <option value="custom">{t('settings.ai.source.custom') || 'Custom (BYOK)'}</option>
          </UiSelect>
        </div>
        {mode === 'platform' && (
          <div>
            <label className={fieldLabelClass}>{t('settings.ai.source.selectModels') || 'Enabled Models'}</label>
            {catalogSorted.length > 0 ? (
              <ul className="mt-2 space-y-2 border border-gray-200 rounded-lg p-3 bg-gray-50/50 max-h-56 overflow-y-auto">
                {catalogSorted.map((row) => (
                  <li key={row.id} className="flex items-start gap-2">
                    <UiCheckbox
                      id={`ai-platform-m-${row.id}`}
                      checked={selectedIds.has(row.id)}
                      onChange={(e) => toggleId(row.id, e.target.checked)}
                      disabled={!canManage}
                    />
                    <label htmlFor={`ai-platform-m-${row.id}`} className="text-sm text-gray-800 cursor-pointer select-none">
                      <span className="font-medium">{row.display_name}</span>
                      <span className="text-gray-500">
                        {' '}
                        — {row.provider} / {row.model_name}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                {t('settings.ai.source.catalogEmpty') ||
                  'No platform models are available yet. Ask your operator to add entries, or switch to Custom Mode.'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AiModelSourceSettings;
