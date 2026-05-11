import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Brain, Cpu, MessageSquare, PlugZap, Plus, Power, Save, Search, Settings2, Shield, Trash2, Zap } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { type AiPlatformModelCatalogItem } from './AiModelSourceSettings';
import AiModelSettings from './AiModelSettings';
import AiModuleAssignmentTable from './AiModuleAssignmentTable';
import AiAssistantAccessTable from './AiAssistantAccessTable';
import AiAssistantMemoryTable from './AiAssistantMemoryTable';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import CardListActionButton from '../uicontrols/CardListActionButton';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import ListHoverActionButton from '../uicontrols/ListHoverActionButton';
import LLMCombox, { LLMLogo, type LLMComboxOption } from '../uicontrols/LLMCombox';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { hasApiPermission } from '../../utils/accessControl';
import { type WalletAiUsageRow } from '../wallet/WalletPage/components/WalletAiUsageTable';

type AiLlmSubTab = 'llm' | 'assignments' | 'assistantAccess' | 'assistantMemory' | 'aiConsume' | 'gatewayConfig';
type GatewayConfigDrawerTab = 'core' | 'routing' | 'policies' | 'providers' | 'security' | 'observability';
const getSourceBadgeClass = (source?: 'platform' | 'custom') =>
  source === 'platform'
    ? 'bg-blue-100 text-blue-700 border border-blue-200'
    : 'bg-violet-100 text-violet-700 border border-violet-200';

const STATUS_STYLES: Record<string, string> = {
  charged: 'bg-red-50 text-red-700',
  skipped: 'bg-gray-100 text-gray-500',
  estimated: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-100 text-red-600',
};

function formatTokens(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

function formatMillionUnit(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const inMillions = value / 1_000_000;
  return Number.isInteger(inMillions) ? String(inMillions) : inMillions.toFixed(2);
}

const AiLlmPage: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const { user } = useAuth();
  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const subTab: AiLlmSubTab = tabParam === 'assignments'
    ? 'assignments'
    : tabParam === 'assistantAccess'
      ? 'assistantAccess'
      : tabParam === 'assistantMemory'
        ? 'assistantMemory'
        : tabParam === 'aiConsume'
          ? 'aiConsume'
          : tabParam === 'gatewayConfig'
            ? 'gatewayConfig'
          : 'llm';
  const setSubTab = useCallback(
    (id: string) => {
      const next = id === 'assignments'
        ? 'assignments'
        : id === 'assistantAccess'
          ? 'assistantAccess'
          : id === 'assistantMemory'
            ? 'assistantMemory'
            : id === 'aiConsume'
              ? 'aiConsume'
              : id === 'gatewayConfig'
                ? 'gatewayConfig'
              : 'llm';
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', next);
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const canManageSettings = hasApiPermission(user, 'SETTINGS', 'EDIT');
  const [aiModelsLoading, setAiModelsLoading] = useState(false);
  const buildAiConfigKey = (provider?: string, modelName?: string) =>
    `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;
  const [aiModelRows, setAiModelRows] = useState<
    Array<{
      configKey: string;
      provider: string;
      modelName?: string;
      modelAlias?: string;
      baseUrl?: string;
      source?: 'platform' | 'custom';
      isActive?: boolean;
      hasKey?: boolean;
      updatedAt?: string;
    }>
  >([]);
  const [hasLoadedAiModels, setHasLoadedAiModels] = useState(false);

  const [aiPlatformModelsCatalog, setAiPlatformModelsCatalog] = useState<AiPlatformModelCatalogItem[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedAiConfigKey, setSelectedAiConfigKey] = useState<string | null>(null);
  const [aiDrawerMode, setAiDrawerMode] = useState<'edit' | 'add'>('edit');
  const [aiDrawerMeta, setAiDrawerMeta] = useState({
    ready: false,
    canTest: false,
    providerName: '',
    isActive: false,
    canActivate: false,
    canDelete: false,
    saving: false,
    testing: false,
    mode: 'edit' as 'edit' | 'add',
  });
  const [llmSearchTerm, setLlmSearchTerm] = useState('');
  const [assignmentSearchTerm, setAssignmentSearchTerm] = useState('');
  const [rowActionLoading, setRowActionLoading] = useState<Record<string, boolean>>({});
  const [aiUsageRows, setAiUsageRows] = useState<WalletAiUsageRow[]>([]);
  const [aiUsageLoading, setAiUsageLoading] = useState(false);
  const [aiUsageLoaded, setAiUsageLoaded] = useState(false);
  const [aiUsagePage, setAiUsagePage] = useState(1);
  const [aiUsagePageSize, setAiUsagePageSize] = useState(20);
  const [aiUsageTotal, setAiUsageTotal] = useState(0);
  const [gatewayConfigLoading, setGatewayConfigLoading] = useState(false);
  const [gatewayConfigLoaded, setGatewayConfigLoaded] = useState(false);
  const [gatewayConfigSaving, setGatewayConfigSaving] = useState(false);
  const [gatewayDrawerOpen, setGatewayDrawerOpen] = useState(false);
  const [gatewayDrawerTab, setGatewayDrawerTab] = useState<GatewayConfigDrawerTab>('core');
  const [gatewayDraft, setGatewayDraft] = useState<any | null>(null);
  const [gatewayConfig, setGatewayConfig] = useState<any>({
    enabled: true,
    dlpEnabled: true,
    routing: {
      defaultModel: '',
      fallbackModel: '',
      aliasesText: '',
    },
    policies: {
      allowedModelsText: '',
      maxTokensLimit: '',
      requestRateLimitPerMinute: '',
    },
    enabledModelKeys: [] as string[],
    observability: {
      enableMetrics: true,
      enableRequestLogging: true,
    },
    security: {
      threatLevel: 'moderate',
      promptInjection: {
        enabled: true,
        blockJailbreakPatterns: true,
        blockSpecialTokens: true,
      },
      inputSanitization: {
        normalizeUnicode: true,
        stripInvisibleChars: true,
        decodeEncodings: false,
      },
      outputProtection: {
        enabled: true,
        blockSystemPromptLeakage: true,
        dlpAction: 'log',
      },
      ueba: {
        enabled: false,
        analysisIntervalHours: 4,
        sensitivityLevel: 'moderate',
        enabledDetectors: [
          'UNUSUAL_ACCESS_PATTERN',
          'BULK_DATA_EXPORT',
          'ACCESS_PROBING',
          'AI_ABUSE_PATTERN',
          'AFTER_HOURS_ACTIVITY',
          'SESSION_ANOMALY',
          'PRIVILEGE_ESCALATION',
          'DATA_EXFILTRATION_RISK',
          'COST_ANOMALY',
        ],
      },
    },
  });

  const copyGatewayConfigForDraft = useCallback((source: any) => ({
    enabled: Boolean(source?.enabled),
    dlpEnabled: Boolean(source?.dlpEnabled),
    routing: {
      defaultModel: String(source?.routing?.defaultModel || ''),
      fallbackModel: String(source?.routing?.fallbackModel || ''),
      aliasesText: String(source?.routing?.aliasesText || ''),
    },
    policies: {
      allowedModelsText: String(source?.policies?.allowedModelsText || ''),
      maxTokensLimit: String(source?.policies?.maxTokensLimit || ''),
      requestRateLimitPerMinute: String(source?.policies?.requestRateLimitPerMinute || ''),
    },
    enabledModelKeys: Array.isArray(source?.enabledModelKeys)
      ? source.enabledModelKeys.map((item: any) => String(item || ''))
      : [],
    observability: {
      enableMetrics: source?.observability?.enableMetrics ?? true,
      enableRequestLogging: source?.observability?.enableRequestLogging ?? true,
    },
    security: {
      threatLevel: source?.security?.threatLevel || 'moderate',
      promptInjection: {
        enabled: source?.security?.promptInjection?.enabled ?? true,
        blockJailbreakPatterns: source?.security?.promptInjection?.blockJailbreakPatterns ?? true,
        blockSpecialTokens: source?.security?.promptInjection?.blockSpecialTokens ?? true,
      },
      inputSanitization: {
        normalizeUnicode: source?.security?.inputSanitization?.normalizeUnicode ?? true,
        stripInvisibleChars: source?.security?.inputSanitization?.stripInvisibleChars ?? true,
        decodeEncodings: source?.security?.inputSanitization?.decodeEncodings ?? false,
      },
      outputProtection: {
        enabled: source?.security?.outputProtection?.enabled ?? true,
        blockSystemPromptLeakage: source?.security?.outputProtection?.blockSystemPromptLeakage ?? true,
        dlpAction: source?.security?.outputProtection?.dlpAction || 'log',
      },
      ueba: {
        enabled: source?.security?.ueba?.enabled ?? false,
        analysisIntervalHours: source?.security?.ueba?.analysisIntervalHours ?? 4,
        sensitivityLevel: source?.security?.ueba?.sensitivityLevel || 'moderate',
        enabledDetectors: Array.isArray(source?.security?.ueba?.enabledDetectors)
          ? source.security.ueba.enabledDetectors
          : [
            'UNUSUAL_ACCESS_PATTERN',
            'BULK_DATA_EXPORT',
            'ACCESS_PROBING',
            'AI_ABUSE_PATTERN',
            'AFTER_HOURS_ACTIVITY',
            'SESSION_ANOMALY',
            'PRIVILEGE_ESCALATION',
            'DATA_EXFILTRATION_RISK',
            'COST_ANOMALY',
          ],
      },
    },
  }), []);

  const operationLabels: Record<string, string> = {
    ai_usage: t('wallet.aiOperation.aiUsage'),
    ai_chat: t('wallet.aiOperation.aiChat'),
    web_chat: t('wallet.aiOperation.webChat'),
    mobile_chat: t('wallet.aiOperation.mobileChat'),
    coding_instruction: t('wallet.aiOperation.codingInstruction'),
    prd_generation: t('wallet.aiOperation.prdGeneration'),
    skill_marketplace: t('wallet.aiOperation.skillMarketplace'),
  };
  const statusLabels: Record<string, string> = {
    charged: t('wallet.aiStatus.charged'),
    skipped: t('wallet.aiStatus.skipped'),
    estimated: t('wallet.aiStatus.estimated'),
    failed: t('wallet.aiStatus.failed'),
  };

  const aiDrawerActionsRef = useRef<{
    save: () => void;
    toggleActive: () => void;
    delete: () => void;
    testConnectivity: () => void;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const data = await api.getSettings();
      const raw = data as Record<string, unknown>;
      const aiCat = raw?.ai_platform_models_catalog;
      setAiPlatformModelsCatalog(Array.isArray(aiCat) ? (aiCat as AiPlatformModelCatalogItem[]) : []);
    } catch (error) {
      console.error('Failed to load settings', error);
      showApiError(error, t('settings.error') || 'Failed to load settings');
    }
  }, [showApiError, t]);

  const loadAiModels = useCallback(async () => {
    setAiModelsLoading(true);
    try {
      const rows = await api.getAiConfigs();
      const normalized = Array.isArray(rows)
        ? rows.map((item: any) => ({
            configKey: buildAiConfigKey(item.provider, item.model_name),
            provider: String(item.provider || ''),
            modelName: String(item.model_name || ''),
            modelAlias: String(item.model_alias || ''),
            baseUrl: String(item.base_url || ''),
            source: (String(item._aiSource || '').toLowerCase() === 'platform' ? 'platform' : 'custom') as 'platform' | 'custom',
            isActive: item.is_active === 1 || item.is_active === true,
            hasKey: item.hasKey === true || item.has_key === 1 || item.has_key === true,
            updatedAt: String(item.updated_at || item.updatedAt || ''),
          }))
        : [];
      setAiModelRows(normalized);
      setHasLoadedAiModels(true);
    } catch (error) {
      setHasLoadedAiModels(true);
      showApiError(error, t('settings.error') || 'Failed to load settings');
    } finally {
      setAiModelsLoading(false);
    }
  }, [showApiError, t]);

  const loadAiUsage = useCallback(async (page = aiUsagePage, pageSize = aiUsagePageSize) => {
    setAiUsageLoading(true);
    try {
      const { rows, total } = await api.getWalletAiUsage(page, pageSize);
      setAiUsageRows(Array.isArray(rows) ? rows : []);
      setAiUsageTotal(total || 0);
      setAiUsagePage(page);
      setAiUsagePageSize(pageSize);
    } catch (error) {
      showApiError(error, t('wallet.error.loadAiUsageHistory'));
    } finally {
      setAiUsageLoading(false);
    }
  }, [aiUsagePage, aiUsagePageSize, showApiError, t]);

  const loadGatewayConfig = useCallback(async () => {
    setGatewayConfigLoading(true);
    try {
      const config = await api.getLlmGatewayConfig();
      const aliasesText = Array.isArray(config?.routing?.aliases)
        ? config.routing.aliases
          .map((item: any) => `${String(item?.sourceModel || '').trim()}=${String(item?.targetModel || '').trim()}`)
          .filter(Boolean)
          .join('\n')
        : '';
      const allowedModelsText = Array.isArray(config?.policies?.allowedModels)
        ? config.policies.allowedModels.map((item: any) => String(item || '').trim()).filter(Boolean).join('\n')
        : '';
      const normalized = {
        enabled: config?.enabled !== false,
        dlpEnabled: config?.dlpEnabled !== false,
        routing: {
          defaultModel: String(config?.routing?.defaultModel || ''),
          fallbackModel: String(config?.routing?.fallbackModel || ''),
          aliasesText,
        },
        policies: {
          allowedModelsText,
          maxTokensLimit: formatMillionUnit(Number(config?.policies?.maxTokensLimit || 0)),
          requestRateLimitPerMinute: String(config?.policies?.requestRateLimitPerMinute || ''),
        },
        enabledModelKeys: Array.isArray(config?.enabledModelKeys)
          ? config.enabledModelKeys.map((item: any) => String(item || ''))
          : [],
        observability: {
          enableMetrics: config?.observability?.enableMetrics ?? true,
          enableRequestLogging: config?.observability?.enableRequestLogging ?? true,
        },
        security: config?.security || {},
      };
      setGatewayConfig(normalized);
      setGatewayConfigLoaded(true);
    } catch (error) {
      showApiError(error, tr('aiLlm.gatewayConfig.loadError', 'Failed to load gateway config'));
    } finally {
      setGatewayConfigLoading(false);
    }
  }, [showApiError, tr]);

  const openGatewayConfigDrawer = useCallback(() => {
    setGatewayDraft(copyGatewayConfigForDraft(gatewayConfig));
    setGatewayDrawerTab('core');
    setGatewayDrawerOpen(true);
  }, [copyGatewayConfigForDraft, gatewayConfig]);

  const buildGatewayPayloadFromDraft = useCallback((draft: any) => {
    const aliases = String(draft?.routing?.aliasesText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [sourceModel, targetModel] = line.split('=');
        return {
          sourceModel: String(sourceModel || '').trim(),
          targetModel: String(targetModel || '').trim(),
        };
      })
      .filter((item) => item.sourceModel && item.targetModel);
    const allowedModels = String(draft?.policies?.allowedModelsText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return {
      enabled: Boolean(draft?.enabled),
      dlpEnabled: Boolean(draft?.dlpEnabled),
      routing: {
        defaultModel: String(draft?.routing?.defaultModel || '').trim(),
        fallbackModel: String(draft?.routing?.fallbackModel || '').trim(),
        aliases,
      },
      policies: {
        allowedModels,
        maxTokensLimit: Math.floor(Number(draft?.policies?.maxTokensLimit || 0) * 1_000_000),
        requestRateLimitPerMinute: Number(draft?.policies?.requestRateLimitPerMinute || 0),
      },
      enabledModelKeys: Array.isArray(draft?.enabledModelKeys)
        ? draft.enabledModelKeys.map((item: any) => String(item || '').trim()).filter(Boolean)
        : [],
      observability: draft?.observability || {},
      security: draft?.security || {},
    };
  }, []);

  const saveGatewayConfigFromDraft = useCallback(async () => {
    if (!gatewayDraft) return;
    setGatewayConfigSaving(true);
    try {
      await api.updateLlmGatewayConfig(buildGatewayPayloadFromDraft(gatewayDraft));
      await loadGatewayConfig();
      setGatewayDrawerOpen(false);
    } catch (error) {
      showApiError(error, tr('aiLlm.gatewayConfig.saveError', 'Failed to save gateway config'));
    } finally {
      setGatewayConfigSaving(false);
    }
  }, [buildGatewayPayloadFromDraft, gatewayDraft, loadGatewayConfig, showApiError, tr]);

  useEffect(() => {
    if (subTab !== 'llm') {
      setIsDrawerOpen(false);
    }
  }, [subTab]);

  useEffect(() => {
    if (subTab !== 'aiConsume' || aiUsageLoaded) return;
    let cancelled = false;
    void (async () => {
      await loadAiUsage();
      if (!cancelled) setAiUsageLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [subTab, aiUsageLoaded, loadAiUsage]);

  useEffect(() => {
    if (subTab !== 'gatewayConfig' || gatewayConfigLoaded) return;
    void loadGatewayConfig();
  }, [subTab, gatewayConfigLoaded, loadGatewayConfig]);

  useEffect(() => {
    void loadSettings();
    void loadAiModels();
  }, [loadSettings, loadAiModels]);

  useEffect(() => {
    if (subTab !== 'llm') {
      setIsDrawerOpen(false);
    }
  }, [subTab]);

  const showAddAction = subTab === 'llm' && canManageSettings;

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    setAiDrawerMode('edit');
  };

  const topTabs = useMemo(
    () => [
      {
        id: 'llm' as const,
        label: t('aiLlm.tab.llm') || 'LLM',
        icon: <Brain size={16} />,
        accent: 'indigo' as const,
      },
      {
        id: 'assignments' as const,
        label: t('aiLlm.tab.assignments') || 'Model Assignments',
        icon: <Brain size={16} />,
        accent: 'indigo' as const,
      },
      {
        id: 'assistantAccess' as const,
        label: t('aiLlm.tab.assistantAccess') || 'AI Assistant Access',
        icon: <MessageSquare size={16} />,
        accent: 'indigo' as const,
      },
      {
        id: 'assistantMemory' as const,
        label: t('aiLlm.tab.assistantMemory') || 'AI Assistant Memory',
        icon: <Zap size={16} />,
        accent: 'indigo' as const,
      },
      {
        id: 'aiConsume' as const,
        label: t('wallet.tab.aiConsume') || 'AI Consume',
        icon: <Cpu size={16} />,
        accent: 'indigo' as const,
      },
      {
        id: 'gatewayConfig' as const,
        label: tr('aiLlm.tab.gatewayConfig', 'Gateway Config'),
        icon: <Settings2 size={16} />,
        accent: 'indigo' as const,
      },
    ],
    [t, tr]
  );

  const filteredAiModelRows = useMemo(() => {
    const keyword = llmSearchTerm.trim().toLowerCase();
    if (!keyword) return aiModelRows;
    return aiModelRows.filter((row) => {
      const sourceText = row.source === 'platform'
        ? (t('settings.ai.source.platform') || 'Platform')
        : (t('settings.ai.source.customer') || t('settings.ai.source.custom') || 'Customer');
      return [row.provider, row.modelName, row.modelAlias, row.baseUrl, row.updatedAt, sourceText]
        .map((entry) => String(entry || '').toLowerCase())
        .some((entry) => entry.includes(keyword));
    });
  }, [aiModelRows, llmSearchTerm, t]);

  const renderLlmTab = () => (
    <div className="min-h-[400px]">
      <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                <th className="px-6 py-4 font-medium">{tr('settings.ai.modelAlias', 'Model Alias')}</th>
                <th className="px-6 py-4 font-medium">{t('settings.ai.model') || 'Model'}</th>
                <th className="px-6 py-4 font-medium">{t('settings.ai.baseUrl') || 'Base URL'}</th>
                <th className="px-6 py-4 font-medium">{t('settings.ai.source.mode') || 'Source'}</th>
                <th className="px-6 py-4 font-medium whitespace-nowrap">{t('settings.ai.status') || 'Status'}</th>
                <th className="px-6 py-4 font-medium">{t('settings.ai.updatedAt') || 'Updated At'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {aiModelsLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-sm text-gray-500 text-center">
                    {t('common.loading') || 'Loading...'}
                  </td>
                </tr>
              ) : filteredAiModelRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-sm text-gray-500 text-center">
                    {t('customerList.noResults') || 'No results found.'}
                  </td>
                </tr>
              ) : (
                filteredAiModelRows.map((row) => (
                  <tr
                    key={row.configKey}
                    className="group text-sm text-gray-700 transition-colors hover:bg-indigo-50/30 cursor-pointer"
                    onClick={() => {
                      setAiDrawerMode('edit');
                      setSelectedAiConfigKey(row.configKey);
                      setIsDrawerOpen(true);
                    }}
                  >
                    <td className="px-6 py-4 font-mono text-xs">{row.modelAlias || '-'}</td>
                    <td className="px-6 py-4 font-medium text-gray-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <LLMLogo
                          option={{
                            value: row.configKey,
                            label: `${row.provider || '-'} - ${row.modelName || '-'}`,
                            provider: row.provider,
                            modelName: row.modelName,
                          }}
                          sizeClass="w-5 h-5"
                        />
                        <span className="truncate">{`${row.provider || '-'} - ${row.modelName || '-'}`}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 break-all">{row.baseUrl || '-'}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${getSourceBadgeClass(row.source)}`}
                      >
                        {row.source === 'platform'
                          ? (t('settings.ai.source.platform') || 'Platform')
                          : (t('settings.ai.source.customer') || t('settings.ai.source.custom') || 'Customer')}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                            row.isActive ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {row.isActive
                            ? t('settings.status.active') || 'Active'
                            : t('settings.status.inactive') || 'Inactive'}
                        </span>
                        {canManageSettings ? (
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                            <ListHoverActionButton
                              label={row.isActive ? (t('settings.ai.deactivate') || 'Deactivate') : (t('settings.ai.setAsActive') || 'Set as Active')}
                              icon={<Power size={12} />}
                              variant={row.isActive ? 'neutral' : 'primary'}
                              disabled={Boolean(rowActionLoading[row.configKey]) || (!row.hasKey && !row.isActive)}
                              onClick={async () => {
                                const provider = String(row.provider || '').trim();
                                const modelName = String(row.modelName || '').trim();
                                if (!provider || !modelName) return;
                                setRowActionLoading((prev) => ({ ...prev, [row.configKey]: true }));
                                try {
                                  await api.setActiveAiConfig(provider, !Boolean(row.isActive), modelName);
                                  await loadAiModels();
                                } catch (error) {
                                  showApiError(error, t('settings.ai.notifications.statusUpdateFailed') || 'Failed to update provider status');
                                } finally {
                                  setRowActionLoading((prev) => ({ ...prev, [row.configKey]: false }));
                                }
                              }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-6 py-4">{row.updatedAt ? new Date(row.updatedAt).toLocaleString() : '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
    </div>
  );

  const renderAssignmentsTab = () => (
    <div className="min-h-[400px]">
      {hasLoadedAiModels ? (
        <AiModuleAssignmentTable
          configs={aiModelRows}
          onAssignmentsChange={() => { void loadAiModels(); }}
          searchTerm={assignmentSearchTerm}
        />
      ) : (
        <p className="text-sm text-gray-500">{t('common.loading') || 'Loading...'}</p>
      )}
    </div>
  );

  const renderAssistantAccessTab = () => (
    <div className="min-h-[400px]">
      <AiAssistantAccessTable
        searchTerm={assignmentSearchTerm}
        canManage={canManageSettings}
      />
    </div>
  );

  const renderAssistantMemoryTab = () => (
    <div className="min-h-[400px]">
      <AiAssistantMemoryTable canManage={canManageSettings} />
    </div>
  );

  const renderAiConsumeTab = () => (
    <div className="min-h-[400px]">
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.user')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.model')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.module')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.tokens')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.creditsCharged')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.status')}</th>
              <th className="px-6 py-4 font-medium">{t('wallet.aiTable.time')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {aiUsageLoading ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-sm text-gray-500 text-center">
                  {t('common.loading') || 'Loading...'}
                </td>
              </tr>
            ) : aiUsageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-sm text-gray-500 text-center">
                  {t('wallet.aiUsage.empty') || 'No AI usage records found.'}
                </td>
              </tr>
            ) : (
              aiUsageRows.map((row) => (
                <tr key={row.id} className="text-sm text-gray-700 hover:bg-indigo-50/30 transition-colors">
                  <td className="px-6 py-4">
                    <UserNameAvatar name={row.user_name} avatarUrl={row.user_avatar_url} />
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2.5">
                      <LLMLogo
                        option={{
                          value: row.id,
                          label: `${row.provider || '-'} - ${row.model_name || '-'}`,
                          provider: row.provider,
                          modelName: row.model_name,
                        }}
                        sizeClass="w-6 h-6"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-gray-800">{row.model_name || '-'}</div>
                        <div className="truncate text-xs text-gray-400">{row.provider || '-'}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                      <Zap size={10} />
                      {operationLabels[row.operation] || row.operation}
                    </span>
                  </td>
                  <td className="px-6 py-4 tabular-nums">
                    <div className="text-gray-700">{formatTokens(row.total_tokens)} {t('wallet.aiToken.total')}</div>
                    <div className="text-xs text-gray-400">
                      {formatTokens(row.prompt_tokens)} {t('wallet.aiToken.input')} / {formatTokens(row.completion_tokens)} {t('wallet.aiToken.output')}
                    </div>
                  </td>
                  <td className="px-6 py-4 font-medium tabular-nums text-red-600">
                    {row.charged_credits > 0 ? `-${row.charged_credits.toLocaleString()}` : '0'} {t('wallet.unit.credits')}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[row.status] || 'bg-gray-100 text-gray-600'}`}>
                      {statusLabels[row.status] || row.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-gray-500">
                    {row.created_at ? new Date(row.created_at).toLocaleString() : '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <CardListFooterPager
        totalItems={aiUsageTotal}
        currentPage={aiUsagePage}
        pageSize={aiUsagePageSize}
        onPageChange={(page) => void loadAiUsage(page, aiUsagePageSize)}
        onPageSizeChange={(size) => void loadAiUsage(1, size)}
        labels={{
          showing: t('common.showing'),
          to: t('common.to'),
          of: t('common.of'),
          results: t('common.results'),
          page: t('common.page'),
          go: t('customerList.pagination.go'),
        }}
        pageSizeOptions={[10, 20, 50, 100]}
      />
    </div>
  );

  const formatBool = useCallback(
    (value: boolean) => (value ? tr('common.enabled', 'Enabled') : tr('common.disabled', 'Disabled')),
    [tr]
  );

  const renderGatewayConfigTab = () => {
    const aliases = String(gatewayConfig?.routing?.aliasesText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const aiModelOptionByValue = new Map(
      aiModelRows.map((row) => [
        row.configKey,
        `${row.provider || '-'} - ${row.modelName || '-'}`,
      ])
    );
    const aiModelByModelName = new Map(
      aiModelRows
        .filter((row) => String(row.modelName || '').trim())
        .map((row) => [String(row.modelName || '').trim(), row])
    );
    const enabledModelKeys = Array.isArray(gatewayConfig?.enabledModelKeys) ? gatewayConfig.enabledModelKeys : [];
    const enabledModelItems = enabledModelKeys.map((value) => {
      const configRow = aiModelRows.find((row) => row.configKey === value);
      if (configRow) {
        return {
          key: value,
          label: `${configRow.provider || '-'} - ${configRow.modelName || '-'}`,
          provider: configRow.provider,
          modelName: configRow.modelName,
        };
      }
      const [provider, modelName] = String(value || '').split('::');
      return {
        key: value,
        label: aiModelOptionByValue.get(value) || value,
        provider: provider || '',
        modelName: modelName || value,
      };
    });
    const defaultModelRow = aiModelByModelName.get(String(gatewayConfig?.routing?.defaultModel || '').trim());
    const fallbackModelRow = aiModelByModelName.get(String(gatewayConfig?.routing?.fallbackModel || '').trim());

    return (
      <div className="min-h-[400px] p-6 space-y-6">
        {gatewayConfigLoading ? (
          <p className="text-sm text-gray-500">{t('common.loading') || 'Loading...'}</p>
        ) : (
          <>
            <div>
              <h3 className="text-sm font-semibold text-gray-700">{tr('aiLlm.gatewayConfig.readonlyTitle', 'Gateway Parameters')}</h3>
              <p className="text-xs text-gray-500 mt-1">{tr('aiLlm.gatewayConfig.readonlySubtitle', 'All parameters are displayed in read-only mode here.')}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.section.core', 'Core')}</p>
                <div className="space-y-2 text-sm">
                  <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.field.gateway', 'Gateway')}:</span> <span className="font-medium text-gray-800">{formatBool(Boolean(gatewayConfig.enabled))}</span></p>
                  <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.field.dlp', 'DLP')}:</span> <span className="font-medium text-gray-800">{formatBool(Boolean(gatewayConfig.dlpEnabled))}</span></p>
                </div>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.section.routing', 'Routing')}</p>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">{tr('aiLlm.gatewayConfig.defaultModel', 'Default Model')}:</span>
                    {gatewayConfig?.routing?.defaultModel ? (
                      <span className="inline-flex items-center gap-2 font-medium text-gray-800">
                        <LLMLogo
                          option={{
                            value: String(gatewayConfig.routing.defaultModel),
                            label: defaultModelRow
                              ? `${defaultModelRow.provider || '-'} - ${defaultModelRow.modelName || '-'}`
                              : String(gatewayConfig.routing.defaultModel),
                            provider: defaultModelRow?.provider || '',
                            modelName: defaultModelRow?.modelName || String(gatewayConfig.routing.defaultModel),
                          }}
                          sizeClass="w-4 h-4"
                        />
                        {gatewayConfig.routing.defaultModel}
                      </span>
                    ) : (
                      <span className="font-medium text-gray-800">-</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">{tr('aiLlm.gatewayConfig.fallbackModel', 'Fallback Model')}:</span>
                    {gatewayConfig?.routing?.fallbackModel ? (
                      <span className="inline-flex items-center gap-2 font-medium text-gray-800">
                        <LLMLogo
                          option={{
                            value: String(gatewayConfig.routing.fallbackModel),
                            label: fallbackModelRow
                              ? `${fallbackModelRow.provider || '-'} - ${fallbackModelRow.modelName || '-'}`
                              : String(gatewayConfig.routing.fallbackModel),
                            provider: fallbackModelRow?.provider || '',
                            modelName: fallbackModelRow?.modelName || String(gatewayConfig.routing.fallbackModel),
                          }}
                          sizeClass="w-4 h-4"
                        />
                        {gatewayConfig.routing.fallbackModel}
                      </span>
                    ) : (
                      <span className="font-medium text-gray-800">-</span>
                    )}
                  </div>
                  <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.aliasCount', 'Alias Count')}:</span> <span className="font-medium text-gray-800">{aliases.length}</span></p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.section.policies', 'Policies')}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.maxTokens', 'Max Tokens Limit (Million)')}:</span> <span className="font-medium text-gray-800">{gatewayConfig?.policies?.maxTokensLimit || '0'} M</span></p>
                <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.rateLimit', 'Request Rate Limit / Min')}:</span> <span className="font-medium text-gray-800">{gatewayConfig?.policies?.requestRateLimitPerMinute || '0'}</span></p>
              </div>
              <p className="text-xs text-gray-500 mt-3">
                {tr('aiLlm.gatewayConfig.modelAllowlistHint', 'Model allowlist is configured in the Enabled AI Models tab.')}
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.aliases', 'Model Aliases')}</p>
              <div className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-700 whitespace-pre-wrap">
                {aliases.length ? aliases.join('\n') : '-'}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.section.enabledModels', 'Enabled AI Models')}</p>
                <div className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-700">
                  {enabledModelItems.length ? (
                    <div className="space-y-2">
                      {enabledModelItems.map((item) => (
                        <div key={item.key} className="flex items-center gap-2">
                          <LLMLogo
                            option={{
                              value: item.key,
                              label: item.label,
                              provider: item.provider,
                              modelName: item.modelName,
                            }}
                            sizeClass="w-4 h-4"
                          />
                          <span>{item.label}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    '-'
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500 font-semibold mb-3">{tr('aiLlm.gatewayConfig.section.observability', 'Observability')}</p>
                <div className="space-y-2 text-sm">
                  <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.enableMetrics', 'Enable Metrics')}:</span> <span className="font-medium text-gray-800">{formatBool(Boolean(gatewayConfig?.observability?.enableMetrics))}</span></p>
                  <p><span className="text-gray-500">{tr('aiLlm.gatewayConfig.enableRequestLogging', 'Enable Request Logging')}:</span> <span className="font-medium text-gray-800">{formatBool(Boolean(gatewayConfig?.observability?.enableRequestLogging))}</span></p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  const gatewayDrawerTabs = [
    { id: 'core' as const, label: tr('aiLlm.gatewayConfig.tab.core', 'Core'), icon: <Power size={14} /> },
    { id: 'routing' as const, label: tr('aiLlm.gatewayConfig.tab.routing', 'Routing'), icon: <PlugZap size={14} /> },
    { id: 'policies' as const, label: tr('aiLlm.gatewayConfig.tab.policies', 'Policies'), icon: <Settings2 size={14} /> },
    { id: 'providers' as const, label: tr('aiLlm.gatewayConfig.tab.providers', 'Enabled AI Models'), icon: <Brain size={14} /> },
    { id: 'security' as const, label: tr('aiLlm.gatewayConfig.tab.security', 'Security'), icon: <Shield size={14} /> },
    { id: 'observability' as const, label: tr('aiLlm.gatewayConfig.tab.observability', 'Observability'), icon: <Cpu size={14} /> },
  ];

  const drawerFooterActions = [
    {
      id: 'ai-test-connectivity',
      label: aiDrawerMeta.testing
        ? t('settings.ai.testingConnectivity') || 'Testing...'
        : t('settings.ai.testConnectivity') || 'Test Connectivity',
      onClick: () => {
        aiDrawerActionsRef.current?.testConnectivity();
      },
      icon: aiDrawerMeta.testing ? (
        <span className="animate-spin w-3.5 h-3.5 border-2 border-gray-500 border-t-transparent rounded-full" />
      ) : (
        <PlugZap size={14} />
      ),
      disabled: !aiDrawerMeta.canTest || aiDrawerMeta.saving || aiDrawerMeta.testing,
      variant: 'secondary' as const,
    },
    ...(aiDrawerMeta.mode === 'edit'
      ? [
          {
            id: 'ai-delete',
            label: t('common.delete') || 'Delete',
            onClick: () => {
              aiDrawerActionsRef.current?.delete();
            },
            icon: <Trash2 size={14} />,
            disabled: !aiDrawerMeta.ready || !aiDrawerMeta.canDelete || aiDrawerMeta.saving,
            variant: 'secondary' as const,
          },
        ]
      : []),
    {
      id: 'ai-save',
      label: aiDrawerMeta.saving ? t('settings.saving') || 'Saving...' : t('settings.save') || 'Save',
      onClick: () => {
        aiDrawerActionsRef.current?.save();
      },
      icon: aiDrawerMeta.saving ? (
        <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
      ) : (
        <Save size={14} />
      ),
      disabled: !aiDrawerMeta.ready || aiDrawerMeta.saving,
      variant: 'primary' as const,
    },
  ];

  const renderGatewayDrawerContent = () => {
    if (!gatewayDraft) return null;
    const routingModelOptions: LLMComboxOption[] = [];
    const seenRoutingModels = new Set<string>();
    aiModelRows.forEach((row) => {
      const modelName = String(row.modelName || '').trim();
      if (!modelName || seenRoutingModels.has(modelName)) return;
      seenRoutingModels.add(modelName);
      routingModelOptions.push({
        value: modelName,
        label: `${row.provider || '-'} - ${modelName}`,
        provider: row.provider,
        modelName,
        meta: row.source === 'platform' ? tr('settings.ai.source.platform', 'Platform') : tr('settings.ai.source.custom', 'Custom'),
      });
    });
    const enabledModelOptions: LLMComboxOption[] = aiModelRows.map((row) => ({
      value: row.configKey,
      label: `${row.provider || '-'} - ${row.modelName || '-'}`,
      provider: row.provider,
      modelName: row.modelName,
      meta: row.source === 'platform' ? 'Platform' : 'Custom',
    }));

    if (gatewayDrawerTab === 'core') {
      return (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <Power size={16} /> {tr('aiLlm.gatewayConfig.tab.core', 'Core')}
            </h3>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.enabled)}
                onChange={(e) => setGatewayDraft((prev: any) => ({ ...prev, enabled: e.target.checked }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.enabled', 'Enable Gateway')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.dlpEnabled)}
                onChange={(e) => setGatewayDraft((prev: any) => ({ ...prev, dlpEnabled: e.target.checked }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.dlpEnabled', 'Enable DLP')}</span>
            </label>
          </div>
        </div>
      );
    }

    if (gatewayDrawerTab === 'routing') {
      return (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <PlugZap size={16} /> {tr('aiLlm.gatewayConfig.tab.routing', 'Routing')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.defaultModel', 'Default Model')}</label>
                <LLMCombox
                  options={routingModelOptions}
                  value={String(gatewayDraft.routing.defaultModel || '')}
                  onChange={(value) => {
                    setGatewayDraft((prev: any) => ({
                      ...prev,
                      routing: { ...prev.routing, defaultModel: String(value || '') },
                    }));
                  }}
                  mode="single"
                  allowCustom
                  disabled={gatewayConfigSaving}
                  placeholder={tr('aiLlm.gatewayConfig.defaultModel.placeholder', 'Select or input default model')}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.fallbackModel', 'Fallback Model')}</label>
                <LLMCombox
                  options={routingModelOptions}
                  value={String(gatewayDraft.routing.fallbackModel || '')}
                  onChange={(value) => {
                    setGatewayDraft((prev: any) => ({
                      ...prev,
                      routing: { ...prev.routing, fallbackModel: String(value || '') },
                    }));
                  }}
                  mode="single"
                  allowCustom
                  disabled={gatewayConfigSaving}
                  placeholder={tr('aiLlm.gatewayConfig.fallbackModel.placeholder', 'Select or input fallback model')}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.aliases', 'Model Aliases')}</label>
              <textarea
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm min-h-[220px] bg-white"
                value={gatewayDraft.routing.aliasesText}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  routing: { ...prev.routing, aliasesText: e.target.value },
                }))}
                disabled={gatewayConfigSaving}
                placeholder={'alias-model=target-model\nclaude-4=claude-3-sonnet-20240229'}
              />
              <p className="text-xs text-gray-500 mt-1">One alias per line. Format: `sourceModel=targetModel`</p>
            </div>
          </div>
        </div>
      );
    }

    if (gatewayDrawerTab === 'policies') {
      return (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <Settings2 size={16} /> {tr('aiLlm.gatewayConfig.tab.policies', 'Policies')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.maxTokens', 'Max Tokens Limit (Million)')}</label>
                <input
                  type="number"
                  step="0.01"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
                  value={gatewayDraft.policies.maxTokensLimit}
                  onChange={(e) => setGatewayDraft((prev: any) => ({
                    ...prev,
                    policies: { ...prev.policies, maxTokensLimit: e.target.value },
                  }))}
                  disabled={gatewayConfigSaving}
                  placeholder="0"
                />
                <p className="text-xs text-gray-500 mt-1">{tr('aiLlm.gatewayConfig.maxTokens.help', 'Unit: million tokens')}</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.rateLimit', 'Request Rate Limit / Min')}</label>
                <input
                  type="number"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
                  value={gatewayDraft.policies.requestRateLimitPerMinute}
                  onChange={(e) => setGatewayDraft((prev: any) => ({
                    ...prev,
                    policies: { ...prev.policies, requestRateLimitPerMinute: e.target.value },
                  }))}
                  disabled={gatewayConfigSaving}
                  placeholder="0"
                />
              </div>
            </div>
            <p className="text-xs text-gray-500">
              {tr('aiLlm.gatewayConfig.modelAllowlistHint', 'Model allowlist is configured in the Enabled AI Models tab.')}
            </p>
          </div>
        </div>
      );
    }

    if (gatewayDrawerTab === 'providers') {
      return (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <Brain size={16} /> {tr('aiLlm.gatewayConfig.tab.providers', 'Enabled AI Models')}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">
                {tr('aiLlm.gatewayConfig.enabledModels', 'Select Enabled AI Models')}
              </label>
              <LLMCombox
                options={enabledModelOptions}
                value={Array.isArray(gatewayDraft.enabledModelKeys) ? gatewayDraft.enabledModelKeys : []}
                onChange={(value) => {
                  const next = Array.isArray(value) ? value.map((item) => String(item || '')) : [];
                  setGatewayDraft((prev: any) => ({ ...prev, enabledModelKeys: next }));
                }}
                mode="multi"
                disabled={gatewayConfigSaving || enabledModelOptions.length === 0}
                placeholder={tr('aiLlm.gatewayConfig.enabledModels.placeholder', 'Select enabled models')}
              />
              <p className="text-xs text-gray-500 mt-1">
                {enabledModelOptions.length === 0
                  ? tr('aiLlm.gatewayConfig.enabledModels.empty', 'No AI models available. Configure AI models first.')
                  : tr('aiLlm.gatewayConfig.enabledModels.hint', 'Only selected models can be used by the LLM gateway.')}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (gatewayDrawerTab === 'security') {
      const threatLevels = [
        { value: 'strict', label: tr('aiLlm.gatewayConfig.threatLevel.strict', 'Strict'), desc: tr('aiLlm.gatewayConfig.threatLevel.strict.desc', 'Block on any pattern match. Maximum security.') },
        { value: 'moderate', label: tr('aiLlm.gatewayConfig.threatLevel.moderate', 'Moderate'), desc: tr('aiLlm.gatewayConfig.threatLevel.moderate.desc', 'Block high-confidence threats, log medium.') },
        { value: 'permissive', label: tr('aiLlm.gatewayConfig.threatLevel.permissive', 'Permissive'), desc: tr('aiLlm.gatewayConfig.threatLevel.permissive.desc', 'Log all, block none (testing only).') },
      ];
      const uebaDetectors = [
        { id: 'UNUSUAL_ACCESS_PATTERN', label: tr('aiLlm.gatewayConfig.ueba.detector.unusualAccess', 'Unusual Access Pattern') },
        { id: 'BULK_DATA_EXPORT', label: tr('aiLlm.gatewayConfig.ueba.detector.bulkExport', 'Bulk Data Export') },
        { id: 'ACCESS_PROBING', label: tr('aiLlm.gatewayConfig.ueba.detector.accessProbing', 'Access Probing') },
        { id: 'AI_ABUSE_PATTERN', label: tr('aiLlm.gatewayConfig.ueba.detector.aiAbuse', 'AI Abuse Pattern') },
        { id: 'AFTER_HOURS_ACTIVITY', label: tr('aiLlm.gatewayConfig.ueba.detector.afterHours', 'After Hours Activity') },
        { id: 'SESSION_ANOMALY', label: tr('aiLlm.gatewayConfig.ueba.detector.sessionAnomaly', 'Session Anomaly') },
        { id: 'PRIVILEGE_ESCALATION', label: tr('aiLlm.gatewayConfig.ueba.detector.privilegeEscalation', 'Privilege Escalation') },
        { id: 'DATA_EXFILTRATION_RISK', label: tr('aiLlm.gatewayConfig.ueba.detector.dataExfiltration', 'Data Exfiltration Risk') },
        { id: 'COST_ANOMALY', label: tr('aiLlm.gatewayConfig.ueba.detector.costAnomaly', 'Cost Anomaly') },
      ];
      const intervalOptions = [
        { value: 1, label: tr('aiLlm.gatewayConfig.ueba.interval.1h', 'Every hour') },
        { value: 4, label: tr('aiLlm.gatewayConfig.ueba.interval.4h', 'Every 4 hours') },
        { value: 12, label: tr('aiLlm.gatewayConfig.ueba.interval.12h', 'Every 12 hours') },
        { value: 24, label: tr('aiLlm.gatewayConfig.ueba.interval.24h', 'Daily') },
      ];
      const sensitivityLevels = [
        { value: 'low', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.low', 'Low') },
        { value: 'moderate', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.moderate', 'Moderate') },
        { value: 'high', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.high', 'High') },
      ];
      const dlpActions = [
        { value: 'log', label: tr('aiLlm.gatewayConfig.output.dlpAction.log', 'Log Only') },
        { value: 'mask', label: tr('aiLlm.gatewayConfig.output.dlpAction.mask', 'Mask Sensitive Data') },
        { value: 'block', label: tr('aiLlm.gatewayConfig.output.dlpAction.block', 'Block Response') },
      ];

      return (
        <div className="space-y-5">
          {/* Threat Level */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <Shield size={16} /> {tr('aiLlm.gatewayConfig.section.threatLevel', 'Threat Level')}
            </h3>
            <div className="space-y-2">
              {threatLevels.map((level) => (
                <label key={level.value} className={`flex items-start gap-3 rounded-lg border px-4 py-3 cursor-pointer ${gatewayDraft.security?.threatLevel === level.value ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-gray-50'}`}>
                  <input
                    type="radio"
                    name="threatLevel"
                    value={level.value}
                    checked={gatewayDraft.security?.threatLevel === level.value}
                    onChange={(e) => setGatewayDraft((prev: any) => ({
                      ...prev,
                      security: { ...prev.security, threatLevel: e.target.value },
                    }))}
                    disabled={gatewayConfigSaving}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="text-sm font-medium text-gray-700">{level.label}</span>
                    <p className="text-xs text-gray-500">{level.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Prompt Injection Protection */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
              {tr('aiLlm.gatewayConfig.section.promptInjection', 'Prompt Injection Protection')}
            </h3>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.promptInjection?.enabled)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, promptInjection: { ...prev.security?.promptInjection, enabled: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.enabled', 'Enable Prompt Injection Detection')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.promptInjection?.blockJailbreakPatterns)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, promptInjection: { ...prev.security?.promptInjection, blockJailbreakPatterns: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.blockJailbreak', 'Block Jailbreak Patterns')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.promptInjection?.blockSpecialTokens)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, promptInjection: { ...prev.security?.promptInjection, blockSpecialTokens: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.blockSpecialTokens', 'Block Special Token Injection')}</span>
            </label>
          </div>

          {/* Input Sanitization */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
              {tr('aiLlm.gatewayConfig.section.inputSanitization', 'Input Sanitization')}
            </h3>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.inputSanitization?.normalizeUnicode)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, inputSanitization: { ...prev.security?.inputSanitization, normalizeUnicode: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.normalizeUnicode', 'Normalize Unicode Confusables')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.inputSanitization?.stripInvisibleChars)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, inputSanitization: { ...prev.security?.inputSanitization, stripInvisibleChars: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.stripInvisible', 'Strip Invisible Characters')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.inputSanitization?.decodeEncodings)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, inputSanitization: { ...prev.security?.inputSanitization, decodeEncodings: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.decodeEncodings', 'Decode Base64/URL Encoding')}</span>
            </label>
          </div>

          {/* Output Protection */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
              {tr('aiLlm.gatewayConfig.section.outputProtection', 'Output Protection')}
            </h3>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.outputProtection?.enabled)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, outputProtection: { ...prev.security?.outputProtection, enabled: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.output.enabled', 'Scan Model Responses')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.outputProtection?.blockSystemPromptLeakage)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, outputProtection: { ...prev.security?.outputProtection, blockSystemPromptLeakage: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.output.blockLeakage', 'Block System Prompt Leakage')}</span>
            </label>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.output.dlpAction', 'Output DLP Action')}</label>
              <select
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
                value={gatewayDraft.security?.outputProtection?.dlpAction || 'log'}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, outputProtection: { ...prev.security?.outputProtection, dlpAction: e.target.value } },
                }))}
                disabled={gatewayConfigSaving}
              >
                {dlpActions.map((action) => (
                  <option key={action.value} value={action.value}>{action.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Behavior Analytics (UEBA) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
              {tr('aiLlm.gatewayConfig.section.ueba', 'Behavior Analytics (UEBA)')}
            </h3>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <input
                type="checkbox"
                checked={Boolean(gatewayDraft.security?.ueba?.enabled)}
                onChange={(e) => setGatewayDraft((prev: any) => ({
                  ...prev,
                  security: { ...prev.security, ueba: { ...prev.security?.ueba, enabled: e.target.checked } },
                }))}
                disabled={gatewayConfigSaving}
              />
              <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.ueba.enabled', 'Enable User Behavior Analysis')}</span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.ueba.interval', 'Analysis Interval')}</label>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
                  value={gatewayDraft.security?.ueba?.analysisIntervalHours || 4}
                  onChange={(e) => setGatewayDraft((prev: any) => ({
                    ...prev,
                    security: { ...prev.security, ueba: { ...prev.security?.ueba, analysisIntervalHours: Number(e.target.value) } },
                  }))}
                  disabled={gatewayConfigSaving || !gatewayDraft.security?.ueba?.enabled}
                >
                  {intervalOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.ueba.sensitivity', 'Sensitivity')}</label>
                <div className="flex gap-4">
                  {sensitivityLevels.map((level) => (
                    <label key={level.value} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="uebaSensitivity"
                        value={level.value}
                        checked={gatewayDraft.security?.ueba?.sensitivityLevel === level.value}
                        onChange={(e) => setGatewayDraft((prev: any) => ({
                          ...prev,
                          security: { ...prev.security, ueba: { ...prev.security?.ueba, sensitivityLevel: e.target.value } },
                        }))}
                        disabled={gatewayConfigSaving || !gatewayDraft.security?.ueba?.enabled}
                      />
                      <span className="text-sm text-gray-700">{level.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-2">{tr('aiLlm.gatewayConfig.ueba.detectors', 'Enabled Detectors')}</label>
              <div className="grid grid-cols-2 gap-2">
                {uebaDetectors.map((detector) => (
                  <label key={detector.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={gatewayDraft.security?.ueba?.enabledDetectors?.includes(detector.id) ?? false}
                      onChange={(e) => {
                        const currentDetectors = gatewayDraft.security?.ueba?.enabledDetectors || [];
                        const newDetectors = e.target.checked
                          ? [...currentDetectors, detector.id]
                          : currentDetectors.filter((d: string) => d !== detector.id);
                        setGatewayDraft((prev: any) => ({
                          ...prev,
                          security: { ...prev.security, ueba: { ...prev.security?.ueba, enabledDetectors: newDetectors } },
                        }));
                      }}
                      disabled={gatewayConfigSaving || !gatewayDraft.security?.ueba?.enabled}
                    />
                    <span className="text-gray-700">{detector.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Cpu size={16} /> {tr('aiLlm.gatewayConfig.tab.observability', 'Observability')}
          </h3>
          <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
            <input
              type="checkbox"
              checked={Boolean(gatewayDraft.observability.enableMetrics)}
              onChange={(e) => setGatewayDraft((prev: any) => ({
                ...prev,
                observability: { ...prev.observability, enableMetrics: e.target.checked },
              }))}
              disabled={gatewayConfigSaving}
            />
            <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.enableMetrics', 'Enable Metrics')}</span>
          </label>
          <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
            <input
              type="checkbox"
              checked={Boolean(gatewayDraft.observability.enableRequestLogging)}
              onChange={(e) => setGatewayDraft((prev: any) => ({
                ...prev,
                observability: { ...prev.observability, enableRequestLogging: e.target.checked },
              }))}
              disabled={gatewayConfigSaving}
            />
            <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.enableRequestLogging', 'Enable Request Logging')}</span>
          </label>
        </div>
      </div>
    );
  };

  const headerActions = useMemo(() => {
    if (subTab === 'llm') {
      return (
        <>
          {showAddAction ? (
            <CardListActionButton
              label={t('common.add') || 'Add'}
              icon={<Plus size={16} />}
              onClick={() => {
                setAiDrawerMode('add');
                setSelectedAiConfigKey(null);
                setIsDrawerOpen(true);
              }}
            />
          ) : null}
        </>
      );
    }

    if (subTab === 'gatewayConfig' && canManageSettings) {
      return (
        <CardListActionButton
          label={tr('aiLlm.gatewayConfig.configure', 'Configure')}
          icon={<Settings2 size={16} />}
          onClick={openGatewayConfigDrawer}
        />
      );
    }

    if (subTab === 'assignments' || subTab === 'assistantAccess' || subTab === 'aiConsume' || subTab === 'gatewayConfig') return null;

    return null;
  }, [canManageSettings, openGatewayConfigDrawer, showAddAction, subTab, t, tr]);

  return (
    <>
      <StandardMainPage
        pageIcon={<Brain className="text-indigo-600" size={22} />}
        title={t('aiLlm.title') || 'AI LLM'}
        subtitle={t('aiLlm.subtitle') || 'Configure models and per-module assignments.'}
        middleClassName="space-y-6"
      >
        <StandardCardList
          hideTitleBlock={false}
          title={t('aiLlm.title') || 'AI LLM'}
          subtitle={
            subTab === 'llm'
              ? (t('settings.tab.aiModels') || 'AI Models')
              : subTab === 'assignments'
                ? (t('aiLlm.tab.assignments') || 'Model Assignments')
                : subTab === 'aiConsume'
                  ? (t('wallet.tab.aiConsume') || 'AI Consume')
                  : subTab === 'gatewayConfig'
                    ? tr('aiLlm.tab.gatewayConfig', 'Gateway Config')
                  : (t('aiLlm.tab.assistantAccess') || 'AI Assistant Access')
          }
          tabs={topTabs}
          activeTab={subTab}
          onTabChange={setSubTab}
          searchPlaceholder={
            subTab === 'llm'
              ? (t('settings.ai.searchPlaceholder') || 'Search provider, model, or base URL')
              : subTab === 'assignments'
                ? (t('settings.ai.moduleAssignment.searchPlaceholder') || 'Search module, description, or requirements')
                : subTab === 'aiConsume'
                  ? (t('wallet.aiUsage.searchPlaceholder') || 'Search AI usage...')
                  : subTab === 'gatewayConfig'
                    ? ''
                  : (t('settings.ai.assistantAccess.searchPlaceholder') || 'Search component or description')
          }
          searchValue={subTab === 'gatewayConfig' ? undefined : (subTab === 'llm' ? llmSearchTerm : assignmentSearchTerm)}
          onSearchChange={subTab === 'gatewayConfig' ? undefined : ((value) => {
            if (subTab === 'llm') {
              setLlmSearchTerm(value);
            } else {
              setAssignmentSearchTerm(value);
            }
          })}
          onSearchClear={subTab === 'gatewayConfig' ? undefined : (() => {
            if (subTab === 'llm') {
              setLlmSearchTerm('');
            } else {
              setAssignmentSearchTerm('');
            }
          })}
          headerActions={headerActions}
        >
          {subTab === 'llm'
            ? renderLlmTab()
            : subTab === 'assignments'
              ? renderAssignmentsTab()
              : subTab === 'aiConsume'
                ? renderAiConsumeTab()
                : subTab === 'gatewayConfig'
                  ? renderGatewayConfigTab()
                  : subTab === 'assistantMemory'
                    ? renderAssistantMemoryTab()
                    : renderAssistantAccessTab()}
        </StandardCardList>
      </StandardMainPage>

      <StandardDrawer
        isOpen={isDrawerOpen}
        onClose={closeDrawer}
        title={t('settings.tab.aiModels') || 'AI Models'}
        subtitle={t('settings.subtitle') || ''}
        widthClass="MiddleDrawerWidth"
        headerIcon={<Settings2 size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        footerRightActions={drawerFooterActions}
      >
        {subTab === 'llm' ? (
          <AiModelSettings
            mode={aiDrawerMode}
            focusProviderId={selectedAiConfigKey}
            platformModelCatalog={aiPlatformModelsCatalog}
            onChanged={() => {
              void loadAiModels();
            }}
            onSaved={() => {
              void loadAiModels();
              closeDrawer();
            }}
            onSingleModelMetaChange={setAiDrawerMeta}
            onRegisterSingleModelActions={(actions) => {
              aiDrawerActionsRef.current = actions;
            }}
          />
        ) : null}
      </StandardDrawer>

      <StandardDrawer
        isOpen={gatewayDrawerOpen}
        onClose={() => setGatewayDrawerOpen(false)}
        title={tr('aiLlm.gatewayConfig.drawerTitle', 'Configure LLM Gateway')}
        subtitle={tr('aiLlm.gatewayConfig.drawerSubtitle', 'Edit gateway runtime parameters by category')}
        widthClass="w-full md:w-[750px]"
        headerIcon={<Settings2 size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        headerTabItems={gatewayDrawerTabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon,
          isActive: gatewayDrawerTab === tab.id,
          onClick: () => setGatewayDrawerTab(tab.id),
          disabled: gatewayConfigSaving,
        }))}
        footerRightActions={[
          {
            id: 'gateway-config-cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: () => setGatewayDrawerOpen(false),
            variant: 'secondary',
            disabled: gatewayConfigSaving,
          },
          {
            id: 'gateway-config-save',
            label: gatewayConfigSaving
              ? tr('aiLlm.gatewayConfig.saving', 'Saving...')
              : tr('aiLlm.gatewayConfig.save', 'Save Gateway Config'),
            icon: gatewayConfigSaving ? (
              <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <Save size={14} />
            ),
            onClick: () => { void saveGatewayConfigFromDraft(); },
            variant: 'primary',
            disabled: gatewayConfigSaving,
          },
        ]}
      >
        {renderGatewayDrawerContent()}
      </StandardDrawer>
    </>
  );
};

export default AiLlmPage;
