import prisma from '../../utils/prisma.js';

const CONFIG_POLICY_TYPE = 'gateway_config';
const CONFIG_POLICY_NAME = 'LLM Gateway Configuration';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const defaultConfig = () => ({
    enabled: true,
    dlpEnabled: true,
    routing: {
        defaultModel: '',
        fallbackModel: '',
        aliases: [],
    },
    policies: {
        allowedModels: [],
        maxTokensLimit: 0,
        requestRateLimitPerMinute: 0,
    },
    enabledModelKeys: [],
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
            failMode: 'fail_closed',
        },
        inputSanitization: {
            normalizeUnicode: true,
            stripInvisibleChars: true,
            decodeEncodings: false,
            failMode: 'fail_open',
        },
        outputProtection: {
            enabled: true,
            blockSystemPromptLeakage: true,
            dlpAction: 'log',
            failMode: 'fail_closed',
        },
        ueba: {
            enabled: false,
            analysisIntervalHours: 4,
            baselineWindowDays: 30,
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
            excludedUserIds: [],
        },
    },
});

const normalizeStringList = (raw) => {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((item) => String(item || '').trim())
        .filter(Boolean);
};

const normalizeAliases = (raw) => {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((entry) => ({
            sourceModel: String(entry?.sourceModel || '').trim(),
            targetModel: String(entry?.targetModel || '').trim(),
        }))
        .filter((entry) => entry.sourceModel && entry.targetModel);
};

const asPositiveInt = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
};

const asBoolean = (value, defaultValue = true) => {
    if (value === undefined || value === null) return defaultValue;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === 'true') return true;
        if (normalized === 'false') return false;
    }
    return Boolean(value);
};

const normalizeThreatLevel = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (['strict', 'moderate', 'permissive'].includes(normalized)) {
        return normalized;
    }
    return 'moderate';
};

const normalizeDlpAction = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (['log', 'mask', 'block'].includes(normalized)) {
        return normalized;
    }
    return 'log';
};

const normalizeSensitivityLevel = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (['low', 'moderate', 'high'].includes(normalized)) {
        return normalized;
    }
    return 'moderate';
};

const normalizeFailMode = (value, defaultValue = 'fail_closed') => {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'fail_open' || normalized === 'fail_closed') {
        return normalized;
    }
    return defaultValue;
};

const normalizeConfig = (input) => {
    const base = defaultConfig();
    const raw = input && typeof input === 'object' ? input : {};

    return {
        enabled: raw.enabled !== false,
        dlpEnabled: raw.dlpEnabled !== false,
        routing: {
            defaultModel: String(raw.routing?.defaultModel || '').trim(),
            fallbackModel: String(raw.routing?.fallbackModel || '').trim(),
            aliases: normalizeAliases(raw.routing?.aliases),
        },
        policies: {
            allowedModels: normalizeStringList(raw.policies?.allowedModels),
            maxTokensLimit: asPositiveInt(raw.policies?.maxTokensLimit),
            requestRateLimitPerMinute: asPositiveInt(raw.policies?.requestRateLimitPerMinute),
        },
        enabledModelKeys: normalizeStringList(raw.enabledModelKeys),
        observability: {
            enableMetrics: asBoolean(raw.observability?.enableMetrics, base.observability.enableMetrics),
            enableRequestLogging: asBoolean(
                raw.observability?.enableRequestLogging,
                base.observability.enableRequestLogging
            ),
        },
        security: {
            threatLevel: normalizeThreatLevel(raw.security?.threatLevel),
            promptInjection: {
                enabled: asBoolean(raw.security?.promptInjection?.enabled, base.security.promptInjection.enabled),
                blockJailbreakPatterns: asBoolean(raw.security?.promptInjection?.blockJailbreakPatterns, base.security.promptInjection.blockJailbreakPatterns),
                blockSpecialTokens: asBoolean(raw.security?.promptInjection?.blockSpecialTokens, base.security.promptInjection.blockSpecialTokens),
                failMode: normalizeFailMode(raw.security?.promptInjection?.failMode, base.security.promptInjection.failMode),
            },
            inputSanitization: {
                normalizeUnicode: asBoolean(raw.security?.inputSanitization?.normalizeUnicode, base.security.inputSanitization.normalizeUnicode),
                stripInvisibleChars: asBoolean(raw.security?.inputSanitization?.stripInvisibleChars, base.security.inputSanitization.stripInvisibleChars),
                decodeEncodings: asBoolean(raw.security?.inputSanitization?.decodeEncodings, base.security.inputSanitization.decodeEncodings),
                failMode: normalizeFailMode(raw.security?.inputSanitization?.failMode, base.security.inputSanitization.failMode),
            },
            outputProtection: {
                enabled: asBoolean(raw.security?.outputProtection?.enabled, base.security.outputProtection.enabled),
                blockSystemPromptLeakage: asBoolean(raw.security?.outputProtection?.blockSystemPromptLeakage, base.security.outputProtection.blockSystemPromptLeakage),
                dlpAction: normalizeDlpAction(raw.security?.outputProtection?.dlpAction),
                failMode: normalizeFailMode(raw.security?.outputProtection?.failMode, base.security.outputProtection.failMode),
            },
            ueba: {
                enabled: asBoolean(raw.security?.ueba?.enabled, base.security.ueba.enabled),
                analysisIntervalHours: asPositiveInt(raw.security?.ueba?.analysisIntervalHours) || base.security.ueba.analysisIntervalHours,
                baselineWindowDays: asPositiveInt(raw.security?.ueba?.baselineWindowDays) || base.security.ueba.baselineWindowDays,
                sensitivityLevel: normalizeSensitivityLevel(raw.security?.ueba?.sensitivityLevel),
                enabledDetectors: normalizeStringList(raw.security?.ueba?.enabledDetectors).length > 0
                    ? normalizeStringList(raw.security?.ueba?.enabledDetectors)
                    : base.security.ueba.enabledDetectors,
                excludedUserIds: normalizeStringList(raw.security?.ueba?.excludedUserIds),
            },
        },
    };
};

const mergeConfig = (currentConfig, patch) => {
    if (!patch || typeof patch !== 'object') return currentConfig;
    const base = defaultConfig();
    const currentSecurity = currentConfig.security || base.security;
    const patchSecurity = patch.security && typeof patch.security === 'object' ? patch.security : {};

    return normalizeConfig({
        ...currentConfig,
        ...patch,
        routing: {
            ...(currentConfig.routing || {}),
            ...(patch.routing && typeof patch.routing === 'object' ? patch.routing : {}),
        },
        policies: {
            ...(currentConfig.policies || {}),
            ...(patch.policies && typeof patch.policies === 'object' ? patch.policies : {}),
        },
        enabledModelKeys: patch.enabledModelKeys !== undefined ? patch.enabledModelKeys : currentConfig.enabledModelKeys,
        observability: {
            ...(currentConfig.observability || {}),
            ...(patch.observability && typeof patch.observability === 'object' ? patch.observability : {}),
        },
        security: {
            ...currentSecurity,
            ...patchSecurity,
            promptInjection: {
                ...(currentSecurity.promptInjection || {}),
                ...(patchSecurity.promptInjection && typeof patchSecurity.promptInjection === 'object' ? patchSecurity.promptInjection : {}),
            },
            inputSanitization: {
                ...(currentSecurity.inputSanitization || {}),
                ...(patchSecurity.inputSanitization && typeof patchSecurity.inputSanitization === 'object' ? patchSecurity.inputSanitization : {}),
            },
            outputProtection: {
                ...(currentSecurity.outputProtection || {}),
                ...(patchSecurity.outputProtection && typeof patchSecurity.outputProtection === 'object' ? patchSecurity.outputProtection : {}),
            },
            ueba: {
                ...(currentSecurity.ueba || {}),
                ...(patchSecurity.ueba && typeof patchSecurity.ueba === 'object' ? patchSecurity.ueba : {}),
            },
        },
    });
};

class GatewayConfigService {
    constructor() {
        this.cache = new Map();
        this.cacheTTL = 30000;
    }

    cacheKey(tenantId) {
        return `gateway_config:${tenantId}`;
    }

    setCache(tenantId, config) {
        this.cache.set(this.cacheKey(tenantId), {
            config,
            timestamp: Date.now(),
        });
    }

    getCache(tenantId) {
        const cached = this.cache.get(this.cacheKey(tenantId));
        if (!cached) return null;
        if (Date.now() - cached.timestamp > this.cacheTTL) return null;
        return cached.config;
    }

    clearCache(tenantId = null) {
        if (tenantId) {
            this.cache.delete(this.cacheKey(tenantId));
            return;
        }
        this.cache.clear();
    }

    async get(tenantId) {
        const tid = requireTenantId(tenantId);
        const cached = this.getCache(tid);
        if (cached) return cached;

        const row = await prisma.llm_gateway_policies.findFirst({
            where: {
                tenant_id: tid,
                type: CONFIG_POLICY_TYPE,
            },
            orderBy: { id: 'desc' },
        });
        const config = normalizeConfig(row?.config || {});
        this.setCache(tid, config);
        return config;
    }

    async update(tenantId, patch, actorUserId = null) {
        const tid = requireTenantId(tenantId);
        const current = await this.get(tid);
        const merged = mergeConfig(current, patch);

        const existing = await prisma.llm_gateway_policies.findFirst({
            where: {
                tenant_id: tid,
                type: CONFIG_POLICY_TYPE,
            },
            orderBy: { id: 'desc' },
        });

        if (existing) {
            await prisma.llm_gateway_policies.update({
                where: { id: existing.id },
                data: {
                    name: CONFIG_POLICY_NAME,
                    enabled: true,
                    config: merged,
                },
            });
        } else {
            await prisma.llm_gateway_policies.create({
                data: {
                    tenant_id: tid,
                    name: CONFIG_POLICY_NAME,
                    type: CONFIG_POLICY_TYPE,
                    enabled: true,
                    priority: 0,
                    created_by: actorUserId != null ? String(actorUserId) : null,
                    config: merged,
                },
            });
        }

        this.setCache(tid, merged);
        return merged;
    }
}

export const gatewayConfigService = new GatewayConfigService();
export default gatewayConfigService;
