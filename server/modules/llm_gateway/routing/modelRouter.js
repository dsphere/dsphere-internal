const DEFAULT_MODEL_ALIASES = {
    'gpt-4': 'gpt-4o',
    'gpt-4-latest': 'gpt-4o',
    'claude': 'claude-3-sonnet-20240229',
    'claude-3': 'claude-3-sonnet-20240229',
    'claude-4': 'claude-4-sonnet-20250514',
};

const MODEL_PROVIDER_MAP = {
    gpt: 'openai',
    'o1': 'openai',
    'o3': 'openai',
    claude: 'anthropic',
    deepseek: 'deepseek',
    minimax: 'minimax',
    abab: 'minimax',
    qwen: 'tongyi',
    doubao: 'doubao',
};

const DEFAULT_FAILOVER_CHAINS = {
    openai: ['openai'],
    anthropic: ['anthropic'],
    deepseek: ['deepseek', 'openai'],
    minimax: ['minimax', 'openai'],
    tongyi: ['tongyi', 'openai'],
    doubao: ['doubao', 'openai'],
};

export class ModelRouter {
    constructor(options = {}) {
        this.globalAliases = { ...DEFAULT_MODEL_ALIASES, ...options.aliases };
        this.tenantAliases = new Map();
        this.failoverChains = { ...DEFAULT_FAILOVER_CHAINS, ...options.failoverChains };
        this.modelProviderMap = { ...MODEL_PROVIDER_MAP, ...options.modelProviderMap };
        this.aliasCache = new Map();
        this.cacheTTL = options.cacheTTL || 60000;
    }

    async resolve(requestedModel, context) {
        const { tenantId } = context;
        
        const alias = await this.getAlias(requestedModel, tenantId);
        const resolvedModel = alias?.targetModel || requestedModel;
        const provider = alias?.provider || this.inferProvider(resolvedModel);

        return {
            originalModel: requestedModel,
            model: resolvedModel,
            provider,
            config: alias?.config || {},
            isAlias: alias !== null,
        };
    }

    async getAlias(model, tenantId) {
        if (!model) return null;
        const modelLower = model.toLowerCase();

        if (tenantId) {
            const tenantAlias = await this.getTenantAlias(modelLower, tenantId);
            if (tenantAlias) return tenantAlias;
        }

        if (this.globalAliases[modelLower]) {
            return {
                targetModel: this.globalAliases[modelLower],
                provider: this.inferProvider(this.globalAliases[modelLower]),
            };
        }

        return null;
    }

    async getTenantAlias(model, tenantId) {
        const cacheKey = `${tenantId}:${model}`;
        const cached = this.aliasCache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < this.cacheTTL) {
            return cached.alias;
        }

        const tenantAliases = this.tenantAliases.get(tenantId);
        const alias = tenantAliases?.get(model) || null;

        this.aliasCache.set(cacheKey, {
            alias,
            timestamp: Date.now(),
        });

        return alias;
    }

    setTenantAlias(tenantId, sourceModel, targetModel, config = {}) {
        if (!this.tenantAliases.has(tenantId)) {
            this.tenantAliases.set(tenantId, new Map());
        }
        
        this.tenantAliases.get(tenantId).set(sourceModel.toLowerCase(), {
            targetModel,
            provider: this.inferProvider(targetModel),
            config,
        });

        this.clearCache(tenantId);
    }

    setTenantAliases(tenantId, aliases = []) {
        const aliasMap = new Map();
        for (const alias of Array.isArray(aliases) ? aliases : []) {
            const sourceModel = String(alias?.sourceModel || '').trim().toLowerCase();
            const targetModel = String(alias?.targetModel || '').trim();
            if (!sourceModel || !targetModel) continue;
            aliasMap.set(sourceModel, {
                targetModel,
                provider: this.inferProvider(targetModel),
                config: alias?.config && typeof alias.config === 'object' ? alias.config : {},
            });
        }
        this.tenantAliases.set(tenantId, aliasMap);
        this.clearCache(tenantId);
    }

    clearTenantAliases(tenantId) {
        this.tenantAliases.delete(tenantId);
        this.clearCache(tenantId);
    }

    removeTenantAlias(tenantId, sourceModel) {
        const tenantAliases = this.tenantAliases.get(tenantId);
        if (tenantAliases) {
            tenantAliases.delete(sourceModel.toLowerCase());
            this.clearCache(tenantId);
        }
    }

    setGlobalAlias(sourceModel, targetModel) {
        this.globalAliases[sourceModel.toLowerCase()] = targetModel;
    }

    inferProvider(model) {
        if (!model) return 'openai';
        const modelLower = model.toLowerCase();

        for (const [pattern, provider] of Object.entries(this.modelProviderMap)) {
            if (modelLower.includes(pattern)) {
                return provider;
            }
        }

        return 'openai';
    }

    getFailoverChain(provider) {
        return this.failoverChains[provider] || [provider, 'openai'];
    }

    setFailoverChain(provider, chain) {
        this.failoverChains[provider] = chain;
    }

    clearCache(tenantId = null) {
        if (tenantId) {
            for (const key of this.aliasCache.keys()) {
                if (key.startsWith(`${tenantId}:`)) {
                    this.aliasCache.delete(key);
                }
            }
        } else {
            this.aliasCache.clear();
        }
    }
}

export const modelRouter = new ModelRouter();
export default modelRouter;
