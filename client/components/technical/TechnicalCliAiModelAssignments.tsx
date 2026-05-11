import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import AiModuleAssignmentTable from '../ailm/AiModuleAssignmentTable';

const DSPHERE_CLI_MODULE_KEYS = [
  'dsphere_cli_default',
  'dsphere_cli_unknown_command_plan',
  'dsphere_cli_code_plan',
  'dsphere_cli_browser_plan',
  'dsphere_cli_terminal_plan',
  'dsphere_cli_filesystem_plan',
  'dsphere_cli_skill_match',
  'dsphere_cli_extension_plan_step',
  'dsphere_cli_computer_task_plan',
  'dsphere_cli_embedding',
];

const buildConfigKey = (provider: string, modelName: string) =>
  `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;

const TechnicalCliAiModelAssignments: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const [loading, setLoading] = useState(false);
  const [configs, setConfigs] = useState<
    Array<{
      configKey: string;
      provider: string;
      modelName?: string;
      modelAlias?: string;
      source?: 'platform' | 'custom';
      isActive?: boolean;
      hasKey?: boolean;
    }>
  >([]);

  const loadAiModels = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.getAiConfigs();
      const normalized = Array.isArray(rows)
        ? rows.map((item: any) => ({
            configKey: buildConfigKey(item.provider, item.model_name),
            provider: String(item.provider || ''),
            modelName: String(item.model_name || ''),
            modelAlias: String(item.model_alias || ''),
            source: (String(item._aiSource || '').toLowerCase() === 'platform' ? 'platform' : 'custom') as 'platform' | 'custom',
            isActive: item.is_active === 1 || item.is_active === true,
            hasKey: item.hasKey === true || item.has_key === 1 || item.has_key === true,
          }))
        : [];
      setConfigs(normalized);
    } catch (error) {
      showApiError(error, t('technical.dspherecli.aiModel.loadFailed') || 'Failed to load AI model routing.');
    } finally {
      setLoading(false);
    }
  }, [showApiError, t]);

  useEffect(() => {
    void loadAiModels();
  }, [loadAiModels]);

  if (loading && configs.length === 0) {
    return <p className="px-6 py-10 text-sm text-gray-500">{t('common.loading') || 'Loading...'}</p>;
  }

  return (
    <AiModuleAssignmentTable
      configs={configs}
      moduleKeys={DSPHERE_CLI_MODULE_KEYS}
      onAssignmentsChange={() => { void loadAiModels(); }}
    />
  );
};

export default TechnicalCliAiModelAssignments;
