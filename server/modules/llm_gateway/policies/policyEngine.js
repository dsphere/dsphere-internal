import prisma from '../../../utils/prisma.js';
import { ModelAllowlistPolicy } from './modelAllowlistPolicy.js';
import { RateLimitPolicy } from './rateLimitPolicy.js';
import { MaxTokensPolicy } from './maxTokensPolicy.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

export class PolicyFactory {
    static create(policyRow) {
        const config = typeof policyRow.config === 'string' 
            ? JSON.parse(policyRow.config) 
            : policyRow.config;

        switch (policyRow.type) {
            case 'model_allowlist':
                return new ModelAllowlistPolicy({
                    id: policyRow.id,
                    name: policyRow.name,
                    priority: policyRow.priority,
                    ...config,
                });
            case 'rate_limit':
                return new RateLimitPolicy({
                    id: policyRow.id,
                    name: policyRow.name,
                    priority: policyRow.priority,
                    ...config,
                });
            case 'max_tokens':
                return new MaxTokensPolicy({
                    id: policyRow.id,
                    name: policyRow.name,
                    priority: policyRow.priority,
                    ...config,
                });
            default:
                return null;
        }
    }
}

export class PolicyEngine {
    constructor() {
        this.policyCache = new Map();
        this.cacheTTL = 60000;
    }

    async evaluate(request, context) {
        const { tenantId } = context;
        const tid = requireTenantId(tenantId);

        const policies = await this.loadPolicies(tid);

        for (const policy of policies) {
            if (!policy) continue;
            
            try {
                const result = await policy.check(request, context);
                if (!result.allowed) {
                    return {
                        allowed: false,
                        reason: result.reason,
                        policyId: policy.id,
                        policyName: policy.name,
                        policyType: policy.type,
                    };
                }
            } catch (error) {
                console.error(`Policy ${policy.name} check failed:`, error);
            }
        }

        return { allowed: true };
    }

    async loadPolicies(tenantId) {
        const tid = requireTenantId(tenantId);
        const cacheKey = `policies:${tid}`;
        const cached = this.policyCache.get(cacheKey);

        if (cached && Date.now() - cached.timestamp < this.cacheTTL) {
            return cached.policies;
        }

        const rows = await prisma.llm_gateway_policies.findMany({
            where: {
                tenant_id: tid,
                enabled: true,
                type: { in: ['model_allowlist', 'rate_limit', 'max_tokens'] },
            },
            orderBy: { priority: 'asc' },
        });

        const policies = rows
            .map(row => PolicyFactory.create(row))
            .filter(p => p !== null);

        this.policyCache.set(cacheKey, {
            policies,
            timestamp: Date.now(),
        });

        return policies;
    }

    clearCache(tenantId = null) {
        if (tenantId) {
            this.policyCache.delete(`policies:${tenantId}`);
        } else {
            this.policyCache.clear();
        }
    }

    async listPolicies(tenantId) {
        const tid = requireTenantId(tenantId);
        
        return prisma.llm_gateway_policies.findMany({
            where: {
                tenant_id: tid,
                type: { in: ['model_allowlist', 'rate_limit', 'max_tokens'] },
            },
            orderBy: { priority: 'asc' },
        });
    }
}

export const policyEngine = new PolicyEngine();
export default policyEngine;
