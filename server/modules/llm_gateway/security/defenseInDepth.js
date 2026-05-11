import logger from '../../../utils/logger.js';

export class EgressController {
    constructor(config = {}) {
        this.config = {
            requireExplicitAllowlist: false,
            allowedProviders: ['openai', 'anthropic', 'azure', 'deepseek', 'tongyi', 'minimax', 'doubao'],
            rateLimitPerProvider: {},
            apiKeyRotationIntervalMs: 24 * 60 * 60 * 1000,
            ...config,
        };
        this.providerCounts = new Map();
        this.lastKeyRotation = new Map();
    }

    validateProvider(provider) {
        const normalizedProvider = String(provider || '').toLowerCase();

        if (this.config.requireExplicitAllowlist) {
            if (!this.config.allowedProviders.includes(normalizedProvider)) {
                return {
                    allowed: false,
                    reason: `Provider '${provider}' is not in the allowlist`,
                };
            }
        }

        return { allowed: true };
    }

    checkProviderRateLimit(provider, tenantId) {
        const limit = this.config.rateLimitPerProvider[provider];
        if (!limit) return { allowed: true };

        const key = `${tenantId}:${provider}:${Math.floor(Date.now() / 60000)}`;
        const count = (this.providerCounts.get(key) || 0) + 1;
        this.providerCounts.set(key, count);

        if (count > limit) {
            return {
                allowed: false,
                reason: `Rate limit exceeded for provider ${provider}`,
            };
        }

        return { allowed: true };
    }

    shouldRotateApiKey(provider) {
        const lastRotation = this.lastKeyRotation.get(provider);
        if (!lastRotation) return false;
        return Date.now() - lastRotation > this.config.apiKeyRotationIntervalMs;
    }

    recordApiKeyRotation(provider) {
        this.lastKeyRotation.set(provider, Date.now());
    }

    cleanup() {
        const cutoffMinute = Math.floor(Date.now() / 60000) - 5;
        for (const key of this.providerCounts.keys()) {
            const minute = parseInt(key.split(':').pop(), 10);
            if (minute < cutoffMinute) {
                this.providerCounts.delete(key);
            }
        }
    }
}

export class FailSecureController {
    constructor() {
        this.failureThresholds = {
            dlpScanner: 3,
            policyEngine: 3,
            rateLimit: 5,
        };
        this.failureCounts = new Map();
        this.circuitBreakerOpen = new Map();
        this.circuitBreakerResetMs = 60000;
    }

    recordFailure(component) {
        const count = (this.failureCounts.get(component) || 0) + 1;
        this.failureCounts.set(component, count);

        const threshold = this.failureThresholds[component] || 3;
        if (count >= threshold) {
            this.openCircuitBreaker(component);
        }

        return count >= threshold;
    }

    openCircuitBreaker(component) {
        this.circuitBreakerOpen.set(component, Date.now());
        logger.warn('fail_secure_circuit_breaker_opened', { component });
    }

    isCircuitBreakerOpen(component) {
        const openedAt = this.circuitBreakerOpen.get(component);
        if (!openedAt) return false;

        if (Date.now() - openedAt > this.circuitBreakerResetMs) {
            this.circuitBreakerOpen.delete(component);
            this.failureCounts.delete(component);
            logger.info('fail_secure_circuit_breaker_reset', { component });
            return false;
        }

        return true;
    }

    getFailSecureAction(component, defaultAction = 'block') {
        if (this.isCircuitBreakerOpen(component)) {
            return {
                action: defaultAction,
                reason: `Circuit breaker open for ${component}`,
            };
        }
        return { action: 'proceed' };
    }

    recordSuccess(component) {
        const current = this.failureCounts.get(component) || 0;
        if (current > 0) {
            this.failureCounts.set(component, Math.max(0, current - 1));
        }
    }

    getStatus() {
        return {
            failureCounts: Object.fromEntries(this.failureCounts),
            openCircuitBreakers: [...this.circuitBreakerOpen.keys()],
        };
    }
}

export class TenantIsolationController {
    constructor() {
        this.tenantContextStack = [];
    }

    validateTenantContext(tenantId, requiredTenantId) {
        if (!tenantId) {
            return {
                valid: false,
                reason: 'Missing tenant context',
            };
        }

        if (requiredTenantId && tenantId !== requiredTenantId) {
            logger.error('tenant_isolation_violation', {
                expected: requiredTenantId,
                actual: tenantId,
            });
            return {
                valid: false,
                reason: 'Tenant context mismatch',
            };
        }

        return { valid: true };
    }

    validateQueryTenantScope(query, tenantId) {
        const queryString = JSON.stringify(query).toLowerCase();

        if (!queryString.includes(tenantId.toLowerCase())) {
            return {
                valid: false,
                reason: 'Query may not be properly scoped to tenant',
            };
        }

        return { valid: true };
    }

    pushTenantContext(tenantId) {
        this.tenantContextStack.push({
            tenantId,
            timestamp: Date.now(),
        });
    }

    popTenantContext() {
        return this.tenantContextStack.pop();
    }

    getCurrentTenant() {
        const current = this.tenantContextStack[this.tenantContextStack.length - 1];
        return current?.tenantId || null;
    }

    validateApiKeyIsolation(tenantId, apiKeyTenantId) {
        if (apiKeyTenantId && apiKeyTenantId !== tenantId) {
            logger.error('api_key_tenant_isolation_violation', {
                requestTenant: tenantId,
                apiKeyTenant: apiKeyTenantId,
            });
            return {
                valid: false,
                reason: 'API key belongs to different tenant',
            };
        }
        return { valid: true };
    }
}

export class SecurityPipelineOrchestrator {
    constructor(options = {}) {
        this.egressController = options.egressController || new EgressController();
        this.failSecureController = options.failSecureController || new FailSecureController();
        this.tenantIsolationController = options.tenantIsolationController || new TenantIsolationController();
    }

    async preFlightChecks(request, context) {
        const checks = [];

        const tenantCheck = this.tenantIsolationController.validateTenantContext(
            context.tenantId,
            request.metadata?.tenantId
        );
        checks.push({ name: 'tenant_isolation', ...tenantCheck });

        if (!tenantCheck.valid) {
            return { passed: false, checks, failedAt: 'tenant_isolation' };
        }

        const provider = this.inferProvider(request.model);
        const providerCheck = this.egressController.validateProvider(provider);
        checks.push({ name: 'provider_allowlist', ...providerCheck });

        if (!providerCheck.allowed) {
            return { passed: false, checks, failedAt: 'provider_allowlist' };
        }

        const rateLimitCheck = this.egressController.checkProviderRateLimit(provider, context.tenantId);
        checks.push({ name: 'provider_rate_limit', ...rateLimitCheck });

        if (!rateLimitCheck.allowed) {
            return { passed: false, checks, failedAt: 'provider_rate_limit' };
        }

        const dlpCheck = this.failSecureController.getFailSecureAction('dlpScanner');
        checks.push({ name: 'dlp_circuit_breaker', action: dlpCheck.action });

        if (dlpCheck.action === 'block') {
            return { passed: false, checks, failedAt: 'dlp_circuit_breaker' };
        }

        return { passed: true, checks };
    }

    inferProvider(model) {
        if (!model) return 'openai';
        const modelLower = model.toLowerCase();
        if (modelLower.includes('claude')) return 'anthropic';
        if (modelLower.includes('gpt') || modelLower.includes('o1') || modelLower.includes('o3')) return 'openai';
        if (modelLower.includes('deepseek')) return 'deepseek';
        if (modelLower.includes('minimax') || modelLower.includes('abab')) return 'minimax';
        if (modelLower.includes('qwen') || modelLower.includes('tongyi')) return 'tongyi';
        if (modelLower.includes('doubao')) return 'doubao';
        return 'openai';
    }

    recordComponentFailure(component) {
        return this.failSecureController.recordFailure(component);
    }

    recordComponentSuccess(component) {
        this.failSecureController.recordSuccess(component);
    }

    getSecurityStatus() {
        return {
            failSecure: this.failSecureController.getStatus(),
            egressAllowedProviders: this.egressController.config.allowedProviders,
        };
    }
}

export const egressController = new EgressController();
export const failSecureController = new FailSecureController();
export const tenantIsolationController = new TenantIsolationController();
export const securityPipelineOrchestrator = new SecurityPipelineOrchestrator();

export default {
    EgressController,
    FailSecureController,
    TenantIsolationController,
    SecurityPipelineOrchestrator,
    egressController,
    failSecureController,
    tenantIsolationController,
    securityPipelineOrchestrator,
};
