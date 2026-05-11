import React, { useEffect, useMemo, useState } from 'react';
import { PlugZap, Save, Cpu, Brain, FileText } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import type { VibeCodeAgentConfig, VibeCodePlatform, VibeCodingIdeType, VibeCodingRuleConfig } from '../../types';
import LLMCombox, { LLMLogo } from '../uicontrols/LLMCombox';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { UiPermissionIcon } from '../../utils/rolePermissionIcons';

const MODULE_KEYS: Array<{ key: string }> = [
  { key: 'web_ai_chat' },
  { key: 'ai_assistant_embedding' },
  { key: 'feishu_ai' },
  { key: 'rd_task_optimize' },
  { key: 'qa_automation' },
  { key: 'hr_certificate_parse' },
  { key: 'invoice_text_parse' },
  { key: 'invoice_image_parse' },
  { key: 'recruitment_resume' },
  { key: 'recruitment_evaluate' },
  { key: 'report_summary' },
  { key: 'dsphere_cli_skill_match' },
  { key: 'dsphere_cli_default' },
  { key: 'dsphere_cli_unknown_command_plan' },
  { key: 'dsphere_cli_code_plan' },
  { key: 'dsphere_cli_browser_plan' },
  { key: 'dsphere_cli_terminal_plan' },
  { key: 'dsphere_cli_filesystem_plan' },
  { key: 'dsphere_cli_extension_plan_step' },
  { key: 'dsphere_cli_computer_task_plan' },
  { key: 'dsphere_cli_embedding' },
  { key: 'dsphere_cli_runner_credential' },
  { key: 'product_requirement_doc' },
  { key: 'rd_task_translate' },
  { key: 'prd_risk_evaluate' },
];

const MODULE_KEY_TO_UI_NAV: Record<string, string> = {
  web_ai_chat: 'UI_NAV_AI_ASSISTANT',
  ai_assistant_embedding: 'UI_NAV_AI_ASSISTANT',
  feishu_ai: 'UI_NAV_TECHNICAL_CENTER',
  rd_task_optimize: 'UI_NAV_RD_PROJECTS',
  qa_automation: 'UI_NAV_QA',
  hr_certificate_parse: 'UI_NAV_HR',
  invoice_text_parse: 'UI_NAV_EXPENSE',
  invoice_image_parse: 'UI_NAV_EXPENSE',
  recruitment_resume: 'UI_NAV_RECRUITMENT',
  recruitment_evaluate: 'UI_NAV_RECRUITMENT',
  report_summary: 'UI_NAV_DASHBOARD',
  dsphere_cli_skill_match: 'UI_NAV_DSPHERE',
  dsphere_cli_default: 'UI_NAV_DSPHERE',
  dsphere_cli_unknown_command_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_code_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_browser_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_terminal_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_filesystem_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_extension_plan_step: 'UI_NAV_DSPHERE',
  dsphere_cli_computer_task_plan: 'UI_NAV_DSPHERE',
  dsphere_cli_embedding: 'UI_NAV_DSPHERE',
  dsphere_cli_runner_credential: 'UI_NAV_DSPHERE',
  product_requirement_doc: 'UI_NAV_PRODUCT_ROADMAP',
  rd_task_translate: 'UI_NAV_RD_PROJECTS',
  prd_risk_evaluate: 'UI_NAV_PRODUCT_ROADMAP',
};

const buildConfigKey = (provider: string, modelName: string) =>
  `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;
const buildAliasAssignmentValue = (alias?: string) => `alias::${String(alias || '').trim()}`;
type AssignmentOption = {
  value: string;
  label: string;
  provider?: string;
  modelName?: string;
  meta?: string;
};

const vibeIdeTitle = (t: (k: string) => string, type: VibeCodingIdeType): string => {
  const key = `technical.dspherecli.vibeIde.${type}`;
  const raw = t(key);
  if (raw && raw !== key) return raw;
  const map: Record<string, string> = {
    cursor: 'Cursor',
    qoder: 'Qoder',
    claude_code: 'Claude Code',
    trae: 'Trae',
    antigravity: 'Antigravity',
    codex: 'Codex',
    openclaw: 'OpenClaw',
    opencode: 'OpenCode',
    hermes: 'Hermes',
    gemini: 'Gemini',
    pi: 'Pi',
  };
  return map[type] || type;
};

const vibePlatformTitle = (t: (k: string) => string, platform: VibeCodePlatform): string => {
  const key = `technical.vibe.platform.${platform}`;
  const raw = t(key);
  if (raw && raw !== key) return raw;
  const map: Record<string, string> = {
    windows: 'Windows',
    mac: 'Mac',
    linux: 'Linux',
  };
  return map[platform] || platform;
};

export interface AiModuleAssignmentTableProps {
  configs: Array<{
    configKey: string;
    provider: string;
    modelName?: string;
    modelAlias?: string;
    source?: 'platform' | 'custom';
    isActive?: boolean;
    hasKey?: boolean;
  }>;
  onAssignmentsChange?: () => void;
  searchTerm?: string;
  moduleKeys?: string[];
}

const AiModuleAssignmentTable: React.FC<AiModuleAssignmentTableProps> = ({
  configs,
  onAssignmentsChange,
  searchTerm = '',
  moduleKeys,
}) => {
  const { showNotification, showApiError } = useNotification();
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const toTitleCaseFromSnake = (raw: string) =>
    String(raw || '')
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  const moduleDisplayName = (moduleKey: string) =>
    tr(`settings.ai.moduleAssignment.module.${moduleKey}.name`, toTitleCaseFromSnake(moduleKey));
  const moduleDescription = (moduleKey: string) =>
    tr(`settings.ai.moduleAssignment.module.${moduleKey}.description`, moduleKey);
  const moduleRequirements = (moduleKey: string) =>
    tr(`settings.ai.moduleAssignment.module.${moduleKey}.requirements`, '-');
  const [data, setData] = useState<{
    assignments: Record<string, string | null>;
    resolution: Record<string, 'assigned' | 'default' | 'unavailable'>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [localAssignments, setLocalAssignments] = useState<Record<string, string>>({});
  const [vibeRules, setVibeRules] = useState<VibeCodingRuleConfig[]>([]);
  const [codeAgents, setCodeAgents] = useState<VibeCodeAgentConfig[]>([]);
  const [selectedModuleKey, setSelectedModuleKey] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [hasServerDefaultModel, setHasServerDefaultModel] = useState<boolean | null>(null);
  const enabledModuleKeys = useMemo(() => {
    if (!Array.isArray(moduleKeys) || moduleKeys.length === 0) {
      return MODULE_KEYS.map((entry) => entry.key);
    }
    return moduleKeys
      .map((entry) => String(entry || '').trim())
      .filter(Boolean);
  }, [moduleKeys]);
  const enabledModules = useMemo(
    () => MODULE_KEYS.filter((entry) => enabledModuleKeys.includes(entry.key)),
    [enabledModuleKeys]
  );

  const definedModels = useMemo(() => {
    const seen = new Set<string>();
    return configs.filter((c) => {
      const aliasKey = String(c.modelAlias || '').trim().toLowerCase();
      const key = aliasKey || buildConfigKey(c.provider, c.modelName || '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [configs]);
  const hasAssignableSources = definedModels.length > 0 || vibeRules.length > 0 || codeAgents.length > 0;
  const notAssignedLabel = tr('settings.ai.moduleAssignment.notAssigned', 'Not assigned');
  const hasValidDefaultAiModelHeuristic = useMemo(
    () => configs.some((c) => Boolean(c.isActive) && Boolean(c.hasKey)),
    [configs]
  );
  const hasValidDefaultAiModel = hasServerDefaultModel ?? hasValidDefaultAiModelHeuristic;
  const modelSourceLabel = (source?: string) =>
    String(source || '').toLowerCase() === 'platform'
      ? (t('settings.ai.source.platform') || 'Platform')
      : (t('settings.ai.source.custom') || 'Custom');
  const toAiAssignmentOption = (c: AiModuleAssignmentTableProps['configs'][number]): AssignmentOption => {
    const alias = String(c.modelAlias || '').trim();
    const hasAlias = Boolean(alias);
    const modelLabel = `${c.provider} - ${c.modelName || ''}`;
    return {
      value: hasAlias ? buildAliasAssignmentValue(alias) : buildConfigKey(c.provider, c.modelName || ''),
      label: hasAlias ? `${alias} (${modelLabel})` : modelLabel,
      provider: c.provider,
      modelName: c.modelName || '',
      meta: modelSourceLabel(c.source),
    };
  };

  const optionsByModule = useMemo(() => {
    const list = definedModels.map((c) => toAiAssignmentOption(c));
    return list;
  }, [definedModels]);

  const optionsForCodePlan = useMemo(() => {
    const ai: AssignmentOption[] = definedModels.map((c) => toAiAssignmentOption(c));
    const caPfx = t('settings.ai.moduleAssignment.codeAgentPrefix') || 'Code Agent';
    const caOpts: AssignmentOption[] = codeAgents.map((a) => {
      const ide = vibeIdeTitle(t, a.agentType);
      const plat = vibePlatformTitle(t, a.platform);
      const nm = String(a.agentName || '').trim() || a.id;
      return {
        value: `codeagent::${a.id}`,
        label: `${caPfx}: ${ide} — ${plat} — ${nm}`,
      };
    });
    const sel = String(localAssignments.dsphere_cli_code_plan ?? '').trim();
    let legacyVibe: AssignmentOption[] = [];
    if (sel.startsWith('vibe::')) {
      const id = sel.slice(6).trim();
      const rule = vibeRules.find((r) => String(r.id) === id);
      const pfx = t('settings.ai.moduleAssignment.vibePrefix') || 'Vibe';
      if (rule) {
        legacyVibe = [{
          value: sel,
          label: `${pfx}: ${vibeIdeTitle(t, rule.type)} — ${String(rule.ruleName || '').trim() || rule.id}`,
        }];
      } else {
        legacyVibe = [{ value: sel, label: `${pfx}: ${id}` }];
      }
    }
    return ai.concat(caOpts).concat(legacyVibe);
  }, [definedModels, codeAgents, vibeRules, localAssignments, t]);

  const optionsForEmbedding = useMemo(() => {
    const localOpts = [{ value: 'local::qmd', label: t('settings.ai.moduleAssignment.localQmd') || 'Local - QMD (on-device)' }];
    const ai = definedModels.map((c) => toAiAssignmentOption(c));
    return localOpts.concat(ai);
  }, [definedModels, t]);

  // For the CLI Runner Credential row, derive a self-explanatory state so the
  // admin sees exactly what is wrong and how to fix it. Without a bound+active+
  // keyed model, the runner will fail tasks with "claudeApiKey is required".
  const runnerCredentialState = useMemo<'ok' | 'missing' | 'inactive' | 'no-key'>(() => {
    const sel = String(localAssignments.dsphere_cli_runner_credential ?? '').trim();
    if (!sel) return 'missing';
    const match = configs.find((c) => buildConfigKey(c.provider, c.modelName || '') === sel);
    if (!match) return 'missing';
    if (!match.isActive) return 'inactive';
    if (!match.hasKey) return 'no-key';
    return 'ok';
  }, [configs, localAssignments]);

  const optionsForRunnerCredential = useMemo(() => {
    // Unlike other modules, this row must show ALL configured rows (active or
    // not, keyed or not) so the admin sees why a chosen row is flagged.
    const list = configs.map((c) => {
      const label = `${c.provider} - ${c.modelName || ''}`;
      const marks: string[] = [];
      if (!c.isActive) marks.push('inactive');
      if (!c.hasKey) marks.push('no key');
      const suffix = marks.length > 0 ? ` [${marks.join(', ')}]` : '';
      return {
        value: buildConfigKey(c.provider, c.modelName || ''),
        label: `${label}${suffix}`,
      };
    });
    return list;
  }, [configs]);

  const filteredModules = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) return enabledModules;
    return enabledModules.filter((mod) => {
      const name = moduleDisplayName(mod.key);
      const description = moduleDescription(mod.key);
      const requirements = moduleRequirements(mod.key);
      return [mod.key, name, description, requirements]
        .map((entry) => String(entry || '').toLowerCase())
        .some((entry) => entry.includes(keyword));
    });
  }, [enabledModules, moduleDescription, moduleDisplayName, moduleRequirements, searchTerm]);
  const selectedModule = useMemo(
    () => enabledModules.find((entry) => entry.key === selectedModuleKey) || null,
    [enabledModules, selectedModuleKey]
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [res, vibes, agents, hasDefaultModel] = await Promise.all([
          api.getModuleAssignments(),
          api.getTechnicalVibeCodingRules().catch(() => []),
          api.listVibeCodeAgents().catch(() => []),
          api.getActiveAiModel().then(() => true).catch(() => false),
        ]);
        if (cancelled) return;
        setHasServerDefaultModel(Boolean(hasDefaultModel));
        setData(res);
        setVibeRules(Array.isArray(vibes) ? vibes : []);
        setCodeAgents(Array.isArray(agents) ? agents : []);
        const initial: Record<string, string> = {};
        enabledModules.forEach((m) => {
          const v = res.assignments?.[m.key];
          initial[m.key] = v ?? '';
        });
        setLocalAssignments(initial);
      } catch (e) {
        if (!cancelled) {
          showApiError(e, t('settings.ai.moduleAssignment.loadFailed') || 'Failed to load module assignments');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [enabledModules, showNotification, t]);

  useEffect(() => {
    if (selectedModuleKey && !enabledModuleKeys.includes(selectedModuleKey)) {
      setSelectedModuleKey(null);
      setIsDrawerOpen(false);
    }
  }, [enabledModuleKeys, selectedModuleKey]);

  const handleSelect = (moduleKey: string, value: string) => {
    setLocalAssignments((prev) => ({ ...prev, [moduleKey]: value ?? '' }));
  };

  const getOptionsForModule = (mod: { key: string }) => {
    if (mod.key === 'dsphere_cli_runner_credential') return optionsForRunnerCredential;
    if (mod.key === 'dsphere_cli_code_plan') return optionsForCodePlan;
    if (mod.key === 'dsphere_cli_embedding') return optionsForEmbedding;
    return optionsByModule;
  };

  const handleSave = async (closeAfterSave: boolean = false) => {
    if (!selectedModuleKey) return;
    const selectedValue = String(localAssignments[selectedModuleKey] ?? '').trim();
    if (!selectedValue && !hasValidDefaultAiModel) {
      showNotification(
        tr(
          'settings.ai.moduleAssignment.noDefaultSaveBlocked',
          'Cannot save an empty assignment because no active model with a valid API key is configured.'
        ),
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      await api.putModuleAssignments({ [selectedModuleKey]: localAssignments[selectedModuleKey] ?? '' });
      showNotification(t('settings.ai.moduleAssignment.saveSuccess') || 'Module assignments saved', 'success');
      const res = await api.getModuleAssignments();
      setData(res);
      onAssignmentsChange?.();
      if (closeAfterSave) setIsDrawerOpen(false);
    } catch (e: any) {
      const msg = e?.response?.data?.error || e?.message || (t('settings.ai.moduleAssignment.saveFailed') || 'Failed to save');
      showNotification(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const resolution = data?.resolution ?? {};
  const selectedResolution = selectedModule ? (resolution[selectedModule.key] || 'default') : 'default';
  const drawerOptions = selectedModule ? getOptionsForModule(selectedModule) : optionsByModule;
  const drawerValue = selectedModule ? (localAssignments[selectedModule.key] ?? '') : '';
  const selectedModelLabel = drawerOptions.find((entry) => entry.value === drawerValue)?.label
    || notAssignedLabel;
  const selectedModuleName = selectedModule
    ? moduleDisplayName(selectedModule.key)
    : '';
  const selectedModuleDescription = selectedModule
    ? moduleDescription(selectedModule.key)
    : '';
  const selectedModuleRequirements = selectedModule
    ? moduleRequirements(selectedModule.key)
    : '';
  const drawerLlmOptions = useMemo(
    () => drawerOptions.map((entry) => {
      if ((entry as any).provider && (entry as any).modelName) {
        return entry as any;
      }
      const rawValue = String(entry.value || '');
      const parts = rawValue.split('::');
      const provider = parts.length > 1 ? parts[0] : '';
      const modelName = parts.length > 1 ? parts.slice(1).join('::') : '';
      return {
        ...entry,
        provider,
        modelName,
      };
    }),
    [drawerOptions]
  );
  const selectedResolutionEffective =
    selectedResolution === 'default' && !hasValidDefaultAiModel ? 'unavailable' : selectedResolution;
  const selectedStatusClass =
    selectedResolutionEffective === 'assigned'
      ? 'bg-blue-100 text-blue-700'
      : selectedResolutionEffective === 'unavailable'
        ? 'bg-amber-100 text-amber-700'
        : 'bg-gray-100 text-gray-600';
  const selectedStatusLabel =
    selectedResolutionEffective === 'assigned'
      ? (t('settings.ai.moduleAssignment.statusAssigned') || 'Assigned')
      : selectedResolutionEffective === 'unavailable'
        ? (t('settings.ai.moduleAssignment.statusUnavailable') || 'Unavailable')
        : (t('settings.ai.moduleAssignment.statusDefault') || 'Default');

  return (
    <>
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
              <th className="px-6 py-4 font-medium whitespace-nowrap">{t('settings.ai.moduleAssignment.columnModule') || 'Module'}</th>
              <th className="px-6 py-4 font-medium">{t('settings.ai.moduleAssignment.columnDescription') || 'Description'}</th>
              <th className="px-6 py-4 font-medium min-w-[220px]">{t('settings.ai.moduleAssignment.columnModel') || 'Assigned Model'}</th>
              <th className="px-6 py-4 font-medium whitespace-normal">{t('settings.ai.moduleAssignment.columnRequirements') || 'Requirements'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  {t('common.loading') || 'Loading...'}
                </td>
              </tr>
            ) : !hasAssignableSources ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  {t('settings.ai.moduleAssignment.emptyHint') || 'Please add and save at least one active AI model above, then assign models per module.'}
                </td>
              </tr>
            ) : filteredModules.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  {t('customerList.noResults') || 'No results found.'}
                </td>
              </tr>
            ) : (
              filteredModules.map((mod) => {
              const value = localAssignments[mod.key] ?? '';
              const res = resolution[mod.key] || 'default';
              const options = getOptionsForModule(mod);
              const isRunnerCredential = mod.key === 'dsphere_cli_runner_credential';
              const name = moduleDisplayName(mod.key);
              const description = moduleDescription(mod.key);
              const staticRequirements = moduleRequirements(mod.key);
              const assignedLabel = value
                ? (options.find((entry) => entry.value === value)?.label || value)
                : notAssignedLabel;

              // Runner-credential row overrides requirements with self-explanatory guidance.
              let requirements: string;
              if (isRunnerCredential && runnerCredentialState !== 'ok') {
                if (runnerCredentialState === 'missing') {
                  requirements = t('settings.ai.moduleAssignment.hint.runnerCredMissing') || staticRequirements;
                } else if (runnerCredentialState === 'inactive') {
                  requirements = t('settings.ai.moduleAssignment.hint.runnerCredInactive') || staticRequirements;
                } else {
                  requirements = t('settings.ai.moduleAssignment.hint.runnerCredNoKey') || staticRequirements;
                }
              } else {
                requirements = staticRequirements;
              }

              const isAiModelAssignment =
                Boolean(value) &&
                !String(value).startsWith('codeagent::') &&
                !String(value).startsWith('vibe::') &&
                !String(value).startsWith('local::') &&
                String(value).includes('::');
              const assignedModelLogoOption = (() => {
                if (!isAiModelAssignment) return null;
                const selectedOption = options.find((entry) => entry.value === value) as any;
                if (selectedOption?.provider && selectedOption?.modelName) {
                  return {
                    value: String(value),
                    label: assignedLabel,
                    provider: selectedOption.provider,
                    modelName: selectedOption.modelName,
                  };
                }
                const [provider, ...rest] = String(value).split('::');
                const modelName = rest.join('::');
                return {
                  value: String(value),
                  label: assignedLabel,
                  provider,
                  modelName,
                };
              })();
              return (
                <tr
                  key={mod.key}
                  className="hover:bg-blue-50/30 transition-colors cursor-pointer"
                  onClick={() => {
                    setSelectedModuleKey(mod.key);
                    setIsDrawerOpen(true);
                  }}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-black whitespace-nowrap">
                      <UiPermissionIcon
                        permissionKey={MODULE_KEY_TO_UI_NAV[mod.key] || 'UI_NAV_AI_LLM'}
                        size={16}
                        className="shrink-0 text-gray-500"
                      />
                      <span>{name}</span>
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">{description}</td>
                  <td className="px-6 py-4 min-w-[220px] text-sm text-gray-700">
                    {assignedModelLogoOption ? (
                      <div className="inline-flex items-center gap-2">
                        <LLMLogo option={assignedModelLogoOption} sizeClass="w-4 h-4" />
                        <span>{assignedLabel}</span>
                      </div>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-red-50 text-red-600 px-2.5 py-0.5 text-xs font-medium border border-red-200">
                        {assignedLabel}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-xs text-gray-600 whitespace-normal max-w-[320px]">{requirements}</td>
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>
      <StandardDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={
          selectedModule
            ? moduleDisplayName(selectedModule.key)
            : (t('aiLlm.tab.assignments') || 'Model Assignments')
        }
        subtitle={t('settings.ai.moduleAssignment.title') || 'Module Model Assignment'}
        widthClass="MiddleDrawerWidth"
        headerIcon={<PlugZap size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        footerRightActions={[
          {
            id: 'assignment-save',
            label: saving ? (t('common.saving') || 'Saving...') : (t('settings.ai.moduleAssignment.save') || 'Save'),
            onClick: () => {
              void handleSave(true);
            },
            icon: saving
              ? <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
              : <Save size={14} />,
            disabled: !selectedModule || saving,
            variant: 'primary',
          },
        ]}
      >
        {selectedModule ? (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <Cpu size={16} />
                {t('settings.ai.moduleAssignment.sectionModuleInfo') || 'Module Information'}
              </h3>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('settings.ai.moduleAssignment.columnModule') || 'Module'}
                  </label>
                  <p className="text-sm font-semibold text-gray-800 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">{selectedModuleName}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('settings.ai.moduleAssignment.columnDescription') || 'Description'}
                  </label>
                  <p className="text-sm text-gray-700 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">{selectedModuleDescription}</p>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <Brain size={16} />
                {t('settings.ai.moduleAssignment.sectionModelAssignment') || 'Model Assignment'}
              </h3>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('settings.ai.moduleAssignment.columnModel') || 'Assigned Model'}
                </label>
                <LLMCombox
                  mode="single"
                  value={drawerValue}
                  onChange={(v) => handleSelect(selectedModule.key, Array.isArray(v) ? (v[0] || '') : v)}
                  options={drawerLlmOptions}
                  placeholder={tr('settings.ai.moduleAssignment.selectModelPlaceholder', 'Select a model')}
                  className="w-full"
                />
                <p className="mt-2 text-xs text-gray-500">
                  {selectedModelLabel}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('settings.ai.moduleAssignment.columnStatus') || 'Status'}
                </label>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${selectedStatusClass}`}>
                  {selectedStatusLabel}
                </span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <FileText size={16} />
                {t('settings.ai.moduleAssignment.sectionRequirements') || 'Requirements'}
              </h3>
              <p className="text-sm text-gray-700">{selectedModuleRequirements}</p>
            </div>
          </div>
        ) : null}
      </StandardDrawer>
    </>
  );
};

export default AiModuleAssignmentTable;
