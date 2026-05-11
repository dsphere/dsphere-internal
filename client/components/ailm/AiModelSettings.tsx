
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { Key, Globe, Box, Power, Eye, EyeOff, Search, ChevronDown, Cpu, Tag, Settings2, Sliders } from 'lucide-react';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ComboBox from '../uicontrols/ComboBox';
import { llmGatewayService } from '../../services/api/llmGateway';
import LLMCombox, {
    GENERAL_LLM_MODEL_SUGGESTIONS,
    LLM_PROVIDER_PRESETS,
    LLMLogo,
    type LLMComboxOption,
    type LLMProviderPreset
} from '../uicontrols/LLMCombox';
import type { AiPlatformModelCatalogItem } from './AiModelSourceSettings';

interface AiAppConfig {
    provider: string;
    apiKey: string;
    baseUrl: string;
    modelName: string;
    modelAlias?: string;
    source?: 'platform' | 'custom';
    platformModelConfigId?: number | null;
    isActive: boolean;
    hasKey?: boolean;
    endpoints?: Array<{ dialect: string; base_url: string; is_default: boolean }>;
}

interface ModelTemplateOption extends LLMComboxOption {
    baseUrl?: string;
    source?: 'platform' | 'custom';
    platformModelConfigId?: number;
}
const OTHER_PROVIDER_VALUE = '__other_provider__';

interface AiModelSettingsProps {
    mode?: 'edit' | 'add';
    focusProviderId?: string | null;
    platformModelCatalog?: AiPlatformModelCatalogItem[];
    onSaved?: () => void;
    onChanged?: () => void;
    onSingleModelMetaChange?: (meta: {
        ready: boolean;
        canTest: boolean;
        providerName: string;
        isActive: boolean;
        canActivate: boolean;
        canDelete: boolean;
        saving: boolean;
        testing: boolean;
        mode: 'edit' | 'add';
    }) => void;
    onRegisterSingleModelActions?: (actions: {
        save: () => void;
        toggleActive: () => void;
        delete: () => void;
        testConnectivity: () => void;
    } | null) => void;
}

const CARD_CLASS = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4';
const CARD_TITLE_CLASS = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
const FIELD_LABEL_CLASS = 'block text-sm font-medium text-gray-700 mb-1';

const AiModelSettings: React.FC<AiModelSettingsProps> = ({
    mode = 'edit',
    focusProviderId = null,
    platformModelCatalog = [],
    onSaved,
    onChanged,
    onSingleModelMetaChange,
    onRegisterSingleModelActions
}) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };

    const [configs, setConfigs] = useState<Record<string, AiAppConfig>>({});
    const [providersList, setProvidersList] = useState<LLMProviderPreset[]>(LLM_PROVIDER_PRESETS);
    const [loading, setLoading] = useState<Record<string, boolean>>({});

    const [providerInput, setProviderInput] = useState('');
    const [formData, setFormData] = useState({
        apiKey: '',
        baseUrl: '',
        modelName: '',
        modelAlias: ''
    });
    const [modelPickerValue, setModelPickerValue] = useState('');
    const [creationSource, setCreationSource] = useState<'platform' | 'custom'>('platform');
    const [showApiKey, setShowApiKey] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [isTestingConnectivity, setIsTestingConnectivity] = useState(false);
    const [advancedExpanded, setAdvancedExpanded] = useState(false);
    const [advancedParams, setAdvancedParams] = useState({
        contextWindowTokens: '',
        maxInputTokens: '',
        maxOutputTokens: '',
        maxThinkingTokens: '',
        tpm: '',
        rpm: '',
    });
    type UiEndpoint = { dialect: 'openai' | 'anthropic'; base_url: string; is_default: boolean };
    const [endpoints, setEndpoints] = useState<UiEndpoint[]>([]);
    const [endpointsError, setEndpointsError] = useState<string | null>(null);
    const getDefaultEndpointBaseUrl = (list: UiEndpoint[], fallback = '') => {
        if (!Array.isArray(list) || list.length === 0) return String(fallback || '');
        const defaultItem = list.find((item) => item.is_default) || list[0];
        return String(defaultItem?.base_url || fallback || '');
    };
    const setDefaultEndpointBaseUrl = (baseUrl: string) => {
        const nextBaseUrl = String(baseUrl || '');
        setEndpoints((prev) => {
            if (!Array.isArray(prev) || prev.length === 0) {
                return [{ dialect: 'openai', base_url: nextBaseUrl, is_default: true }];
            }
            if (prev.some((entry) => entry.is_default)) {
                return prev.map((entry) => (entry.is_default ? { ...entry, base_url: nextBaseUrl } : entry));
            }
            return prev.map((entry, idx) => (idx === 0 ? { ...entry, is_default: true, base_url: nextBaseUrl } : entry));
        });
    };

    const resolveProviderId = (raw: string) => String(raw || '').trim().toLowerCase().replace(/\s+/g, '-');
    const buildConfigKey = (provider: string, modelName: string) => `${resolveProviderId(provider)}::${String(modelName || '').trim()}`;
    const providerLabel = (providerId: string) => {
        const id = resolveProviderId(providerId);
        const fromPreset = LLM_PROVIDER_PRESETS.find((entry) => entry.id === id)?.name;
        if (fromPreset) return fromPreset;
        return id ? `${id.charAt(0).toUpperCase()}${id.slice(1)}` : '';
    };
    const parseConfigKey = (raw: string) => {
        const text = String(raw || '');
        const idx = text.indexOf('::');
        if (idx < 0) {
            return { provider: resolveProviderId(text), modelName: '' };
        }
        return {
            provider: resolveProviderId(text.slice(0, idx)),
            modelName: String(text.slice(idx + 2) || '').trim()
        };
    };
    const isCreate = mode === 'add';
    const { provider: focusId, modelName: focusModelName } = parseConfigKey(String(focusProviderId || ''));
    const editingConfigKey = buildConfigKey(focusId, focusModelName);

    const activeProviderId = useMemo(() => {
        if (isCreate) return resolveProviderId(providerInput);
        return resolveProviderId(providerInput || focusId);
    }, [isCreate, providerInput, focusId]);

    const activeProvider = useMemo(
        () => providersList.find((item) => item.id === activeProviderId),
        [providersList, activeProviderId]
    );
    const platformModelOptions = useMemo<ModelTemplateOption[]>(() => {
        const options: ModelTemplateOption[] = [];
        const seen = new Set<string>();
        const append = (option: ModelTemplateOption) => {
            const key = buildConfigKey(option.provider || '', option.modelName || '');
            if (!key || seen.has(key)) return;
            seen.add(key);
            options.push({
                ...option,
                value: key
            });
        };
        (platformModelCatalog || [])
            .filter((item) => item.is_enabled)
            .forEach((item) => {
                const provider = resolveProviderId(item.provider);
                const modelName = String(item.model_name || '').trim();
                append({
                    value: buildConfigKey(provider, modelName),
                    label: String(item.display_name || `${provider} - ${modelName}`),
                    provider,
                    modelName,
                    platformModelConfigId: Number(item.id),
                    baseUrl: String(item.base_url || '').trim(),
                    meta: t('settings.ai.source.platform') || 'Platform',
                    source: 'platform'
                });
            });
        return options;
    }, [platformModelCatalog, t]);
    const modelTemplateOptions = useMemo<ModelTemplateOption[]>(() => {
        const options: ModelTemplateOption[] = [];
        const seen = new Set<string>();
        const append = (option: ModelTemplateOption) => {
            const key = buildConfigKey(option.provider || '', option.modelName || '');
            if (!key || seen.has(key)) return;
            seen.add(key);
            options.push({
                ...option,
                value: key
            });
        };
        platformModelOptions.forEach((option) => append(option));
        Object.values(configs).forEach((cfg) => {
            const cfgSource: 'platform' | 'custom' = cfg.source === 'platform' ? 'platform' : 'custom';
            append({
                value: buildConfigKey(cfg.provider, cfg.modelName),
                label: `${cfg.provider} - ${cfg.modelName}`,
                provider: cfg.provider,
                modelName: cfg.modelName,
                baseUrl: cfg.baseUrl,
                meta: cfgSource === 'platform'
                    ? (t('settings.ai.source.platform') || 'Platform')
                    : (t('settings.ai.source.custom') || 'Custom'),
                source: cfgSource
            });
        });
        return options;
    }, [configs, platformModelOptions, t]);
    const customProviderOptions = useMemo<ModelTemplateOption[]>(() => {
        const options: ModelTemplateOption[] = [{
            value: OTHER_PROVIDER_VALUE,
            label: tr('settings.ai.otherProvider', 'Other Provider'),
            provider: '',
            modelName: '',
            baseUrl: '',
            meta: tr('settings.ai.source.custom', 'Custom'),
            source: 'custom'
        }];
        const seen = new Set<string>();
        const appendProvider = (providerId: string, defaultUrl: string) => {
            const normalized = resolveProviderId(providerId);
            if (!normalized || seen.has(normalized)) return;
            seen.add(normalized);
            options.push({
                value: normalized,
                label: providerLabel(normalized),
                provider: normalized,
                modelName: '',
                baseUrl: String(defaultUrl || '').trim(),
                meta: tr('settings.ai.source.custom', 'Custom'),
                source: 'custom'
            });
        };
        GENERAL_LLM_MODEL_SUGGESTIONS.forEach((entry) => appendProvider(entry.provider, entry.baseUrl));
        LLM_PROVIDER_PRESETS.forEach((entry) => appendProvider(entry.id, entry.defaultUrl));
        return options;
    }, [tr]);
    const modelTemplateMap = useMemo(() => {
        const map = new Map<string, ModelTemplateOption>();
        [...modelTemplateOptions, ...customProviderOptions].forEach((option) => {
            map.set(String(option.value || ''), option);
        });
        return map;
    }, [customProviderOptions, modelTemplateOptions]);
    const isCreatePlatformCatalog = isCreate && creationSource === 'platform';
    const isCreateCustomByok = isCreate && creationSource === 'custom';
    const isOtherCustomProvider = isCreateCustomByok && modelPickerValue === OTHER_PROVIDER_VALUE;

    useEffect(() => {
        const loadConfigs = async () => {
            try {
                const data = await api.getAiConfigs();
                const configMap: Record<string, AiAppConfig> = {};
                const defaultIds = new Set(LLM_PROVIDER_PRESETS.map((p) => p.id));
                const customProviderIds = Array.from(new Set(
                    data
                        .map((d: any) => resolveProviderId(String(d.provider || '')))
                        .filter((id: string) => id && !defaultIds.has(id))
                ));
                const customProviders = customProviderIds
                    .map((d: any) => ({
                        id: String(d),
                        name: String(d).charAt(0).toUpperCase() + String(d).slice(1),
                        defaultUrl: ''
                    }));
                const mergedProviders = [...LLM_PROVIDER_PRESETS, ...customProviders];
                setProvidersList(mergedProviders);

                data.forEach((row: any) => {
                    const providerId = resolveProviderId(String(row.provider || ''));
                    const modelName = String(row.model_name || '').trim();
                    const key = buildConfigKey(providerId, modelName);
                    configMap[key] = {
                        provider: providerId,
                        apiKey: String(row.apiKey || ''),
                        baseUrl: String(row.base_url || ''),
                        modelName,
                        modelAlias: String(row.model_alias || '').trim(),
                        source: String(row._aiSource || row.source || '').toLowerCase() === 'platform' ? 'platform' : 'custom',
                        platformModelConfigId: Number(row.platform_model_config_id || 0) || null,
                        isActive: row.is_active === 1 || row.is_active === true,
                        hasKey: row.hasKey === true,
                        endpoints: Array.isArray(row.endpoints) ? row.endpoints : undefined
                    };
                });
                setConfigs(configMap);
            } catch (error) {
                console.error(error);
                showNotification(t('settings.ai.notifications.loadFailed') || 'Failed to load AI configurations', 'error');
            }
        };
        void loadConfigs();
    }, [showNotification, t]);

    useEffect(() => {
        setShowApiKey(false);
        if (isCreate) {
            setProviderInput('');
            setModelPickerValue(OTHER_PROVIDER_VALUE);
            setCreationSource((platformModelCatalog || []).some((item) => item.is_enabled) ? 'platform' : 'custom');
            setFormData({
                apiKey: '',
                baseUrl: '',
                modelName: '',
                modelAlias: ''
            });
            setEndpoints([{ dialect: 'openai', base_url: '', is_default: true }]);
            setEndpointsError(null);
            return;
        }
        if (!focusId) return;
        const config = configs[editingConfigKey];
        if (!config) return;
        setProviderInput(config.provider || focusId);
        setModelPickerValue(buildConfigKey(config.provider || focusId, config.modelName || focusModelName));
        const focusedProviderDefaultUrl = providersList.find((item) => item.id === focusId)?.defaultUrl || '';
        setFormData({
            apiKey: String(config.apiKey || '').trim(),
            baseUrl: config.baseUrl || focusedProviderDefaultUrl,
            modelName: config.modelName || focusModelName,
            modelAlias: String(config.modelAlias || '').trim()
        });
        const rawEps = config.endpoints;
        setEndpoints(
            Array.isArray(rawEps) && rawEps.length > 0
                ? rawEps.map((e: any) => ({
                    dialect: e.dialect === 'anthropic' ? 'anthropic' : 'openai' as 'openai' | 'anthropic',
                    base_url: String(e.base_url || ''),
                    is_default: Boolean(e.is_default),
                }))
                : [{ dialect: 'openai' as const, base_url: String(config.baseUrl || focusedProviderDefaultUrl), is_default: true }]
        );
        setEndpointsError(null);
    }, [isCreate, focusId, focusModelName, configs, providersList, editingConfigKey, platformModelCatalog]);

    useEffect(() => {
        if (!isCreate) return;
        if (creationSource !== 'custom') return;
        if (!customProviderOptions.some((entry) => entry.value === modelPickerValue)) {
            setModelPickerValue(OTHER_PROVIDER_VALUE);
            setProviderInput('');
        }
    }, [isCreate, creationSource, customProviderOptions, modelPickerValue]);

    // Load existing model capabilities when editing
    useEffect(() => {
        if (isCreate) {
            setAdvancedParams({
                contextWindowTokens: '',
                maxInputTokens: '',
                maxOutputTokens: '',
                maxThinkingTokens: '',
                tpm: '',
                rpm: '',
            });
            return;
        }
        if (!focusId || !focusModelName) return;
        llmGatewayService.getEffectiveCapabilities(focusId, focusModelName)
            .then((response) => {
                if (response.code === 0 && response.data?.capabilities) {
                    const caps = response.data.capabilities;
                    setAdvancedParams({
                        contextWindowTokens: caps.context_window_tokens?.toString() || '',
                        maxInputTokens: caps.max_input_tokens?.toString() || '',
                        maxOutputTokens: caps.max_output_tokens?.toString() || '',
                        maxThinkingTokens: caps.max_thinking_tokens?.toString() || '',
                        tpm: caps.tpm?.toString() || '',
                        rpm: caps.rpm?.toString() || '',
                    });
                }
            })
            .catch((err) => {
                console.error('Failed to load model capabilities:', err);
            });
    }, [isCreate, focusId, focusModelName]);

    const handleModelTemplateChange = (nextValue: string | string[]) => {
        const value = Array.isArray(nextValue) ? (nextValue[0] || '') : String(nextValue || '');
        setModelPickerValue(value);
        if (isCreateCustomByok) {
            if (value === OTHER_PROVIDER_VALUE) {
                setProviderInput('');
                return;
            }
            const providerName = resolveProviderId(value);
            const providerDefaultUrl = customProviderOptions.find((entry) => entry.value === value)?.baseUrl || '';
            setProviderInput(providerName);
            setFormData((prev) => ({
                ...prev,
                baseUrl: providerDefaultUrl || prev.baseUrl
            }));
            if (providerDefaultUrl) {
                setDefaultEndpointBaseUrl(providerDefaultUrl);
            }
            return;
        }
        const selected = modelTemplateMap.get(value);
        if (!selected) {
            return;
        }
        const providerName = resolveProviderId(selected.provider || '');
        setProviderInput(providerName);
        setFormData((prev) => ({
            ...prev,
            modelName: String(selected.modelName || '').trim(),
            baseUrl: selected.baseUrl || prev.baseUrl
        }));
    };

    function validateEndpoints(list: Array<{ dialect: string; base_url: string; is_default: boolean }>): string | null {
        if (list.length === 0) return 'settings.ai.endpoints.error.baseUrlRequired';
        const seen = new Set<string>();
        let defaults = 0;
        for (const e of list) {
            if (!e.base_url || !e.base_url.trim()) return 'settings.ai.endpoints.error.baseUrlRequired';
            if (seen.has(e.dialect)) return 'settings.ai.endpoints.error.duplicate';
            seen.add(e.dialect);
            if (e.is_default) defaults++;
        }
        if (defaults !== 1) return 'settings.ai.endpoints.error.defaultRequired';
        return null;
    }

    const handleSave = async () => {
        const selectedPlatformOption = (isCreate && creationSource === 'platform')
            ? platformModelOptions.find((option) => option.value === modelPickerValue)
            : null;
        const effectiveSource: 'platform' | 'custom' = isCreate
            ? creationSource
            : (currentConfig?.source || 'custom');
        const platformRefId = effectiveSource === 'platform'
            ? (selectedPlatformOption?.platformModelConfigId
                || Number(currentConfig?.platformModelConfigId || 0)
                || null)
            : null;
        const providerId = activeProviderId;
        const modelName = String(formData.modelName || '').trim();
        const modelAlias = String(formData.modelAlias || '').trim();
        const trimmedApiKey = String(formData.apiKey || '').trim();
        const hasNewApiKeyInput = Boolean(trimmedApiKey);
        const canReuseExistingApiKey = !isCreate && Boolean(currentConfig?.hasKey);
        if (!providerId) {
            showNotification(t('settings.ai.notifications.providerNameRequired') || 'Provider Name is required', 'error');
            return;
        }
        if (!modelName) {
            showNotification(t('settings.ai.modelNameRequired') || 'Model Name is required', 'error');
            return;
        }
        if (!modelAlias) {
            showNotification(t('settings.ai.modelAliasRequired') || 'Model Alias is required', 'error');
            return;
        }
        if (effectiveSource === 'platform' && (!platformRefId || platformRefId <= 0)) {
            showNotification(t('settings.ai.source.platformHint') || 'Please select a platform model.', 'error');
            return;
        }
        if (effectiveSource !== 'platform' && !hasNewApiKeyInput && !canReuseExistingApiKey) {
            showNotification(t('settings.ai.apiKeyRequired') || 'Required for API authentication', 'error');
            return;
        }
        if (effectiveSource !== 'platform') {
            const endpointsErr = validateEndpoints(endpoints);
            if (endpointsErr) { setEndpointsError(endpointsErr); return; }
            setEndpointsError(null);
        }
        const baseUrlToSend = effectiveSource !== 'platform'
            ? getDefaultEndpointBaseUrl(endpoints, formData.baseUrl).trim()
            : String(formData.baseUrl || '').trim();

        const loadingKey = isCreate ? buildConfigKey(providerId, modelName) : editingConfigKey;
        setLoading((prev) => ({ ...prev, [loadingKey]: true }));
        try {
            await api.saveAiConfig({
                provider: providerId,
                apiKey: effectiveSource === 'platform' ? undefined : (hasNewApiKeyInput ? trimmedApiKey : undefined),
                baseUrl: baseUrlToSend,
                endpoints: effectiveSource !== 'platform' ? endpoints : undefined,
                modelName,
                modelAlias,
                source: effectiveSource,
                platformModelConfigId: effectiveSource === 'platform' ? platformRefId : undefined,
                isActive: isCreate ? false : Boolean(configs[editingConfigKey]?.isActive),
                originalProvider: isCreate ? undefined : focusId,
                originalModelName: isCreate ? undefined : focusModelName
            });

            // Save advanced params (capability limits) if any are filled
            const hasAdvancedParams = advancedParams.contextWindowTokens ||
                advancedParams.maxInputTokens ||
                advancedParams.maxOutputTokens ||
                advancedParams.maxThinkingTokens ||
                advancedParams.tpm ||
                advancedParams.rpm;
            if (hasAdvancedParams) {
                await llmGatewayService.saveModelCapabilities({
                    provider: providerId,
                    model_name: modelName,
                    context_window_tokens: advancedParams.contextWindowTokens ? Number(advancedParams.contextWindowTokens) : null,
                    max_input_tokens: advancedParams.maxInputTokens ? Number(advancedParams.maxInputTokens) : null,
                    max_output_tokens: advancedParams.maxOutputTokens ? Number(advancedParams.maxOutputTokens) : null,
                    max_thinking_tokens: advancedParams.maxThinkingTokens ? Number(advancedParams.maxThinkingTokens) : null,
                    tpm: advancedParams.tpm ? Number(advancedParams.tpm) : null,
                    rpm: advancedParams.rpm ? Number(advancedParams.rpm) : null,
                });
            }

            const nextKey = buildConfigKey(providerId, modelName);
            setConfigs((prev) => {
                const next = { ...prev };
                if (!isCreate && editingConfigKey !== nextKey) {
                    delete next[editingConfigKey];
                }
                next[nextKey] = {
                    provider: providerId,
                    apiKey: effectiveSource === 'platform'
                        ? ''
                        : (hasNewApiKeyInput ? trimmedApiKey : (prev[nextKey]?.apiKey || '')),
                    baseUrl: baseUrlToSend,
                    modelName,
                    modelAlias,
                    source: effectiveSource,
                    platformModelConfigId: effectiveSource === 'platform' ? platformRefId || null : null,
                    isActive: isCreate ? false : Boolean(prev[editingConfigKey]?.isActive),
                    hasKey: effectiveSource === 'platform' ? false : (Boolean(prev[editingConfigKey]?.hasKey) || hasNewApiKeyInput || canReuseExistingApiKey)
                };
                return next;
            });
            showNotification(t('settings.ai.notifications.configurationSaved') || 'configuration saved', 'success');
            onChanged?.();
            onSaved?.();
        } catch (error) {
            console.error(error);
            showNotification(t('settings.ai.notifications.saveFailed') || 'Failed to save configuration', 'error');
        } finally {
            setLoading((prev) => ({ ...prev, [loadingKey]: false }));
        }
    };

    const handleToggleActive = async () => {
        if (isCreate || !activeProviderId) return;
        const providerId = focusId || activeProviderId;
        const modelName = focusModelName || String(formData.modelName || '').trim();
        const current = configs[editingConfigKey];
        const newStatus = !Boolean(current?.isActive);
        const loadingKey = editingConfigKey || buildConfigKey(providerId, modelName);
        setLoading((prev) => ({ ...prev, [loadingKey]: true }));
        try {
            await api.setActiveAiConfig(providerId, newStatus, modelName);
            setConfigs((prev) => ({
                ...prev,
                [editingConfigKey]: { ...prev[editingConfigKey], isActive: newStatus }
            }));
            onChanged?.();
        } catch (error: any) {
            console.error(error);
            if (error?.response?.status === 404) {
                showNotification(t('settings.ai.notifications.configureBeforeActivate') || 'Please configure and save this provider before activating.', 'error');
            } else {
                showNotification(t('settings.ai.notifications.statusUpdateFailed') || 'Failed to update provider status', 'error');
            }
        } finally {
            setLoading((prev) => ({ ...prev, [loadingKey]: false }));
        }
    };

    const handleDelete = async () => {
        if (isCreate || !activeProviderId) return;
        const providerId = focusId || activeProviderId;
        const modelName = focusModelName || String(formData.modelName || '').trim();
        const loadingKey = editingConfigKey || buildConfigKey(providerId, modelName);
        setLoading((prev) => ({ ...prev, [loadingKey]: true }));
        try {
            await api.deleteAiConfig(providerId, modelName);
            setConfigs((prev) => {
                const next = { ...prev };
                delete next[editingConfigKey];
                return next;
            });
            setDeleteConfirmOpen(false);
            showNotification(t('settings.ai.notifications.deleted') || 'Configuration deleted', 'success');
            onChanged?.();
            onSaved?.();
        } catch (error: any) {
            console.error(error);
            showNotification(
                error?.response?.status === 404
                    ? (t('settings.ai.notifications.notFound') || 'Provider configuration not found')
                    : (t('settings.ai.notifications.deleteFailed') || 'Failed to delete configuration'),
                'error'
            );
        } finally {
            setLoading((prev) => ({ ...prev, [loadingKey]: false }));
        }
    };

    const handleTestConnectivity = async () => {
        const providerId = activeProviderId || focusId;
        const modelName = String(formData.modelName || focusModelName || '').trim();
        const effectiveSource: 'platform' | 'custom' = isCreate
            ? creationSource
            : (currentConfig?.source || 'custom');
        const baseUrl = effectiveSource === 'platform'
            ? String(formData.baseUrl || '').trim()
            : getDefaultEndpointBaseUrl(endpoints, formData.baseUrl).trim();
        const apiKey = String(formData.apiKey || '').trim();
        if (!providerId) {
            showNotification(t('settings.ai.notifications.providerNameRequired') || 'Provider Name is required', 'error');
            return;
        }
        if (!modelName) {
            showNotification(t('settings.ai.modelNameRequired') || 'Model Name is required', 'error');
            return;
        }
        if (!baseUrl) {
            showNotification(t('settings.ai.baseUrlRequired') || 'Base URL is required', 'error');
            return;
        }
        if (!apiKey && !(currentConfig?.hasKey && !isCreate)) {
            showNotification(t('settings.ai.apiKeyRequired') || 'Required for API authentication', 'error');
            return;
        }
        setIsTestingConnectivity(true);
        try {
            const response = await api.testAiConfigConnectivity({
                provider: providerId,
                modelName,
                baseUrl,
                apiKey: apiKey || undefined
            });
            showNotification(
                response?.message || (t('settings.ai.notifications.connectivitySuccess') || 'AI model connectivity test passed'),
                'success'
            );
        } catch (error: any) {
            console.error(error);
            showNotification(
                error?.response?.data?.error
                    || error?.message
                    || (t('settings.ai.notifications.connectivityFailed') || 'AI model connectivity test failed'),
                'error'
            );
        } finally {
            setIsTestingConnectivity(false);
        }
    };

    useEffect(() => {
        onRegisterSingleModelActions?.({
            save: () => { void handleSave(); },
            toggleActive: () => { void handleToggleActive(); },
            delete: () => { setDeleteConfirmOpen(true); },
            testConnectivity: () => { void handleTestConnectivity(); },
        });
        return () => onRegisterSingleModelActions?.(null);
    });

    useEffect(() => {
        const current = isCreate
            ? configs[buildConfigKey(activeProviderId, String(formData.modelName || '').trim())]
            : configs[editingConfigKey];
        const savingKey = isCreate
            ? buildConfigKey(activeProviderId, String(formData.modelName || '').trim())
            : editingConfigKey;
        const modelName = String(formData.modelName || '').trim();
        const modelAlias = String(formData.modelAlias || '').trim();
        const baseUrl = String(formData.baseUrl || '').trim();
        const hasApiKeyForTest = Boolean(String(formData.apiKey || '').trim()) || (!isCreate && Boolean(current?.hasKey));
        const isPlatformCreate = isCreate && creationSource === 'platform';
        const selectedPlatformOption = isPlatformCreate
            ? platformModelOptions.find((option) => option.value === modelPickerValue)
            : null;
        onSingleModelMetaChange?.({
            ready: isCreate
                ? (isPlatformCreate
                    ? Boolean(activeProviderId && modelName && modelAlias && selectedPlatformOption?.platformModelConfigId)
                    : Boolean(activeProviderId && modelAlias && formData.apiKey.trim()))
                : Boolean(activeProviderId),
            canTest: isPlatformCreate ? false : Boolean(activeProviderId && modelName && baseUrl && hasApiKeyForTest),
            providerName: isCreate
                ? (providerInput.trim() || (t('settings.ai.addModel') || 'Add Model'))
                : (activeProvider?.name || activeProviderId || (t('settings.ai.modelName') || 'Model')),
            isActive: Boolean(current?.isActive),
            canActivate: !isCreate && Boolean(current?.hasKey),
            canDelete: !isCreate && Boolean(activeProviderId),
            saving: Boolean(savingKey && loading[savingKey]),
            testing: isTestingConnectivity,
            mode
        });
    }, [onSingleModelMetaChange, isCreate, creationSource, activeProviderId, providerInput, t, activeProvider?.name, configs, loading, mode, formData.apiKey, formData.modelName, formData.modelAlias, editingConfigKey, isTestingConnectivity, modelPickerValue, platformModelOptions, formData.baseUrl]);

    if (!isCreate && !activeProviderId) {
        return <div className="p-8 text-sm text-gray-500 text-center">{t('settings.ai.loadingModelConfiguration') || 'Loading model configuration...'}</div>;
    }

    const currentConfig = isCreate
        ? configs[buildConfigKey(activeProviderId, String(formData.modelName || '').trim())]
        : configs[editingConfigKey];
    const isPlatformReadonlyDetail = !isCreate && currentConfig?.source === 'platform';

    const headerModelName = String(formData.modelName || focusModelName || '').trim();
    const detailHeaderLogoOption: LLMComboxOption = {
        value: editingConfigKey,
        label: headerModelName || activeProviderId,
        provider: activeProviderId,
        modelName: headerModelName
    };

    return (
        <div className="space-y-6">
            {!isCreate ? (
                <div className={CARD_CLASS}>
                    <h3 className={CARD_TITLE_CLASS}>
                        <Cpu size={16} />
                        {t('settings.ai.modelStatus') || 'Model Status'}
                    </h3>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                            <LLMLogo option={detailHeaderLogoOption} sizeClass="w-10 h-10" />
                            <div className="min-w-0">
                                <p className="text-lg font-semibold text-gray-800 truncate">
                                    {headerModelName || (t('settings.ai.modelName') || 'Model')}
                                </p>
                                <p className="text-sm text-gray-500 truncate">
                                    {activeProvider?.name || activeProviderId}
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${currentConfig?.isActive ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                                {currentConfig?.isActive ? (t('settings.status.active') || 'Active') : (t('settings.status.inactive') || 'Inactive')}
                            </span>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    void handleToggleActive();
                                }}
                                disabled={!activeProviderId || loading[editingConfigKey] || (!currentConfig?.hasKey && !currentConfig?.isActive)}
                                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                                    currentConfig?.isActive
                                        ? 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                }`}
                            >
                                <Power size={14} />
                                {currentConfig?.isActive
                                    ? (t('settings.ai.deactivate') || 'Deactivate')
                                    : (t('settings.ai.setAsActive') || 'Set as Active')}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            {!isCreate ? (
                <div className={CARD_CLASS}>
                    <h3 className={CARD_TITLE_CLASS}>
                        <Tag size={16} />
                        {t('settings.ai.modelAliasSection') || 'Model Alias'}
                    </h3>
                    <div>
                        <label className={FIELD_LABEL_CLASS}>{t('settings.ai.modelAlias') || 'Model Alias'}</label>
                        <input
                            type="text"
                            value={formData.modelAlias}
                            onChange={(e) => setFormData((prev) => ({ ...prev, modelAlias: String(e.target.value || '') }))}
                            placeholder={t('settings.ai.placeholders.modelAlias') || 'e.g. CLI Planner'}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <p className="mt-1 text-xs text-gray-500">
                            {t('settings.ai.modelAliasHint') || 'Use a stable unique alias for module assignment bindings.'}
                        </p>
                    </div>
                </div>
            ) : null}

            {isCreate ? (
                <div className={CARD_CLASS}>
                    <h3 className={CARD_TITLE_CLASS}>
                        <Tag size={16} />
                        {tr('settings.ai.modelAliasSection', 'Model Alias')}
                    </h3>
                    <div>
                        <label className={FIELD_LABEL_CLASS}>{tr('settings.ai.modelAlias', 'Model Alias')}</label>
                        <input
                            type="text"
                            value={formData.modelAlias}
                            onChange={(e) => setFormData((prev) => ({ ...prev, modelAlias: String(e.target.value || '') }))}
                            placeholder={tr('settings.ai.placeholders.modelAlias', 'e.g. CLI Planner')}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <p className="mt-1 text-xs text-gray-500">
                            {tr('settings.ai.modelAliasHint', 'Use a stable unique alias for module assignment bindings.')}
                        </p>
                    </div>
                </div>
            ) : null}

            {isCreate ? (
                <div className={CARD_CLASS}>
                    <h3 className={CARD_TITLE_CLASS}>
                        <Settings2 size={16} />
                        {tr('settings.ai.source.mode', 'Configuration Mode')}
                    </h3>
                    <div>
                        <ComboBox
                            value={creationSource}
                            selectedOptionValue={creationSource}
                            onChange={(value) => setCreationSource(value === 'platform' ? 'platform' : 'custom')}
                            options={[
                                { value: 'platform', label: t('settings.ai.source.platform') || 'Platform Catalog' },
                                { value: 'custom', label: t('settings.ai.source.custom') || 'Custom (BYOK)' }
                            ]}
                            allowCustom={false}
                            displaySelectedOptionLabel
                            showAllOptionsOnFocus
                            placeholder={tr('settings.ai.source.mode', 'Configuration Mode')}
                            className="w-full"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                            {creationSource === 'platform'
                                ? tr(
                                    'settings.ai.source.platformHint',
                                    'Platform: use operator-managed models and keys from the shared platform catalog (read-only in tenant workspace).'
                                )
                                : tr(
                                    'settings.ai.source.customHint',
                                    'Custom (BYOK): create and manage your own model configuration with your own API key in this tenant workspace.'
                                )}
                        </p>
                    </div>
                </div>
            ) : null}

            <div className={CARD_CLASS}>
                <h3 className={CARD_TITLE_CLASS}>
                    <Box size={16} />
                    {t('settings.ai.providerAndModel') || 'Provider & Model'}
                </h3>
                <div className="space-y-4">
                    <div>
                        <label className={FIELD_LABEL_CLASS}>
                            {isCreateCustomByok
                                ? (t('settings.ai.provider') || 'Provider')
                                : `${t('settings.ai.provider') || 'Provider'} / ${t('settings.ai.modelName') || 'Model Name'}`}
                        </label>
                        <LLMCombox
                            mode="single"
                            value={modelPickerValue}
                            onChange={handleModelTemplateChange}
                            options={
                                isCreatePlatformCatalog
                                    ? platformModelOptions
                                    : isCreateCustomByok
                                        ? customProviderOptions
                                        : modelTemplateOptions
                            }
                            allowCustom={false}
                            showOptionMeta
                            placeholder={
                                isCreateCustomByok
                                    ? (t('settings.ai.placeholders.providerName') || 'Select provider')
                                    : (t('settings.ai.placeholders.modelName') || 'e.g. gpt-4, deepseek-chat')
                            }
                            className="w-full"
                        />
                    </div>
                    {!isCreateCustomByok || isOtherCustomProvider ? (
                    <div>
                        <label className={FIELD_LABEL_CLASS}>
                            {isCreateCustomByok && isOtherCustomProvider
                                ? (t('settings.ai.providerNameRequired') || 'Provider Name')
                                : (t('settings.ai.provider') || 'Provider')}
                        </label>
                        <input
                            type="text"
                            value={providerInput}
                            readOnly={isPlatformReadonlyDetail || isCreatePlatformCatalog}
                            onChange={(e) => setProviderInput(e.target.value)}
                            placeholder={t('settings.ai.placeholders.providerName') || 'e.g. openai'}
                            className={`w-full py-2 border border-gray-300 rounded-lg outline-none ${
                                isPlatformReadonlyDetail || isCreatePlatformCatalog
                                    ? 'px-3 bg-gray-50 text-gray-600 cursor-not-allowed'
                                    : 'px-3 focus:ring-2 focus:ring-blue-500'
                            }`}
                        />
                    </div>
                    ) : null}
                    <div>
                        <label className={FIELD_LABEL_CLASS}>{t('settings.ai.modelName') || 'Model Name'}</label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Box size={16} className="text-gray-400" />
                            </div>
                            <input
                                type="text"
                                value={formData.modelName}
                                readOnly={isPlatformReadonlyDetail || isCreatePlatformCatalog}
                                onChange={(e) => setFormData((prev) => ({ ...prev, modelName: e.target.value }))}
                                placeholder={t('settings.ai.placeholders.modelName') || 'e.g. gpt-4, deepseek-chat'}
                                className={`w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg outline-none ${
                                    isPlatformReadonlyDetail || isCreatePlatformCatalog
                                        ? 'bg-gray-50 text-gray-600 cursor-not-allowed'
                                        : 'focus:ring-2 focus:ring-blue-500'
                                }`}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {!isCreatePlatformCatalog ? (
            <div className={CARD_CLASS}>
                <h3 className={CARD_TITLE_CLASS}>
                    <Key size={16} />
                    {t('settings.ai.credentialsSection') || 'Credentials & Endpoint'}
                </h3>
                {!isPlatformReadonlyDetail ? (
                    <div>
                        <label className={FIELD_LABEL_CLASS}>
                            {t('settings.ai.apiKey') || 'API Key'} {!isCreate && currentConfig?.hasKey ? <span className="text-green-600 text-xs">({t('settings.status.configured') || 'Configured'})</span> : null}
                        </label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Key size={16} className="text-gray-400" />
                            </div>
                            <input
                                type={showApiKey ? 'text' : 'password'}
                                value={formData.apiKey}
                                onChange={(e) => setFormData((prev) => ({ ...prev, apiKey: e.target.value }))}
                                placeholder={!isCreate && currentConfig?.hasKey ? (t('settings.ai.placeholders.apiKeyUpdate') || 'Enter new key to update') : (t('settings.ai.placeholders.apiKey') || 'Enter API key')}
                                className="w-full pl-10 pr-12 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => setShowApiKey((prev) => !prev)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                                title={showApiKey ? (t('settings.ai.hideApiKey') || 'Hide API Key') : (t('settings.ai.showApiKey') || 'Show API Key')}
                            >
                                {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                        {!isCreate ? (
                            <p className="text-xs text-gray-500 mt-1">
                                {currentConfig?.hasKey
                                    ? (t('settings.ai.apiKeyKeepExisting') || 'Current key is loaded. You can keep it or replace it.')
                                    : (t('settings.ai.apiKeyRequired') || 'Required for API authentication')}
                            </p>
                        ) : null}
                    </div>
                ) : null}
                <div>
                    <label className={FIELD_LABEL_CLASS}>{t('settings.ai.defaultEndpointBaseUrl') || 'Default Endpoint URL'}</label>
                    <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Globe size={16} className="text-gray-400" />
                        </div>
                        <input
                            type="text"
                            value={formData.baseUrl}
                            onChange={(e) => {
                                const nextValue = String(e.target.value || '');
                                setFormData((prev) => ({ ...prev, baseUrl: nextValue }));
                                setDefaultEndpointBaseUrl(nextValue);
                                setEndpointsError(null);
                            }}
                            placeholder={activeProvider?.defaultUrl || t('settings.ai.placeholders.baseUrl') || 'https://api.example.com/v1'}
                            readOnly={isPlatformReadonlyDetail}
                            className={`w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg outline-none ${
                                isPlatformReadonlyDetail ? 'bg-gray-50 text-gray-600 cursor-not-allowed' : 'focus:ring-2 focus:ring-blue-500'
                            }`}
                        />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                        {t('settings.ai.defaultEndpointBaseUrlHint') || 'Used as the default endpoint and for connectivity tests.'}
                    </p>
                </div>
                {!isPlatformReadonlyDetail ? (
                <div className="border border-gray-200 rounded-lg p-4 mt-4">
                    <div className="flex justify-between items-center mb-2">
                        <div>
                            <div className="text-sm font-medium text-gray-800">{t('settings.ai.endpoints.title') || 'Endpoints'}</div>
                            <div className="text-xs text-gray-500">{t('settings.ai.endpoints.description') || 'Configure per-dialect API endpoints (openai / anthropic).'}</div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setEndpoints((prev) => [...prev, { dialect: 'openai', base_url: '', is_default: false }])}
                            className="text-sm text-blue-600 hover:text-blue-800"
                        >
                            {t('settings.ai.endpoints.add') || '+ Add'}
                        </button>
                    </div>
                    <div className="space-y-2">
                        {endpoints.map((ep, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                                <select
                                    value={ep.dialect}
                                    onChange={(e) => {
                                        setEndpoints((prev) => prev.map((x, i) => i === idx ? { ...x, dialect: e.target.value as 'openai' | 'anthropic' } : x));
                                        setEndpointsError(null);
                                    }}
                                    className="border border-gray-300 rounded px-2 py-1 text-sm"
                                    aria-label={t('settings.ai.endpoints.dialect') || 'Dialect'}
                                >
                                    <option value="openai">openai</option>
                                    <option value="anthropic">anthropic</option>
                                </select>
                                <input
                                    type="text"
                                    value={ep.base_url}
                                    onChange={(e) => {
                                        const nextValue = String(e.target.value || '');
                                        setEndpoints((prev) => prev.map((x, i) => i === idx ? { ...x, base_url: nextValue } : x));
                                        if (ep.is_default) {
                                            setFormData((prev) => ({ ...prev, baseUrl: nextValue }));
                                        }
                                        setEndpointsError(null);
                                    }}
                                    placeholder="https://..."
                                    className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                    aria-label={t('settings.ai.endpoints.baseUrl') || 'Base URL'}
                                />
                                <label className="inline-flex items-center gap-1 text-xs text-gray-700">
                                    <input
                                        type="radio"
                                        name="endpoint-default"
                                        checked={ep.is_default}
                                        onChange={() => {
                                            setEndpoints((prev) => prev.map((x, i) => ({ ...x, is_default: i === idx })));
                                            setFormData((prev) => ({ ...prev, baseUrl: String(ep.base_url || '') }));
                                            setEndpointsError(null);
                                        }}
                                        aria-label={t('settings.ai.endpoints.default') || 'Default'}
                                    />
                                    {t('settings.ai.endpoints.default') || 'Default'}
                                </label>
                                <button
                                    type="button"
                                    disabled={ep.is_default || endpoints.length <= 1}
                                    onClick={() => {
                                        setEndpoints((prev) => prev.filter((_, i) => i !== idx));
                                        setEndpointsError(null);
                                    }}
                                    className="text-xs text-red-600 hover:text-red-800 disabled:text-gray-300 disabled:cursor-not-allowed"
                                >
                                    {t('settings.ai.endpoints.remove') || 'Remove'}
                                </button>
                            </div>
                        ))}
                    </div>
                    {endpointsError ? (
                        <div className="text-xs text-red-600 mt-2">{t(endpointsError) || endpointsError}</div>
                    ) : null}
                </div>
                ) : null}
            </div>
            ) : null}

            <div className={CARD_CLASS}>
                <button
                    type="button"
                    onClick={() => setAdvancedExpanded((prev) => !prev)}
                    className="w-full flex justify-between items-center text-left"
                >
                    <h3 className={CARD_TITLE_CLASS.replace('mb-2', 'mb-0')}>
                        <Sliders size={16} />
                        {t('settings.ai.advancedSettings') || 'Advanced Settings'}
                    </h3>
                    <ChevronDown size={16} className={`text-gray-500 transition-transform ${advancedExpanded ? 'rotate-180' : ''}`} />
                </button>
                {advancedExpanded && (
                    <div className="mt-4 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.contextWindowTokens') || 'Context Window Tokens'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.contextWindowTokens}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, contextWindowTokens: e.target.value }))}
                                    placeholder="e.g. 200000"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.maxInputTokensField') || 'Max Input Tokens'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.maxInputTokens}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, maxInputTokens: e.target.value }))}
                                    placeholder="e.g. 200000"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.maxOutputTokensField') || 'Max Output Tokens'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.maxOutputTokens}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, maxOutputTokens: e.target.value }))}
                                    placeholder="e.g. 8000"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.maxThinkingTokensField') || 'Max Thinking Tokens'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.maxThinkingTokens}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, maxThinkingTokens: e.target.value }))}
                                    placeholder="e.g. 64000"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.tpmField') || 'TPM'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.tpm}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, tpm: e.target.value }))}
                                    placeholder="e.g. 100000"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className={FIELD_LABEL_CLASS}>{t('settings.ai.rpmField') || 'RPM'}</label>
                                <input
                                    type="number"
                                    value={advancedParams.rpm}
                                    onChange={(e) => setAdvancedParams((prev) => ({ ...prev, rpm: e.target.value }))}
                                    placeholder="e.g. 500"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('dialog.confirmDelete.title') || 'Confirm Delete'}
                message={t('settings.ai.deleteConfirmMessage') || 'Are you sure you want to delete this AI model configuration?'}
                onConfirm={() => { void handleDelete(); }}
                onCancel={() => setDeleteConfirmOpen(false)}
                variant="danger"
                confirmText={t('common.delete') || 'Delete'}
                cancelText={t('common.cancel') || 'Cancel'}
            />
        </div>
    );
};

export default AiModelSettings;
