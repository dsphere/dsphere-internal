import prisma from '../../../utils/prisma.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const DLP_POLICY_TYPES = [
    'email',
    'phone',
    'credit_card',
    'ssn',
    'api_key',
    'custom_regex',
    'dlp_email',
    'dlp_phone',
    'dlp_credit_card',
    'dlp_ssn',
    'dlp_api_key',
    'dlp_custom_regex',
];

const enrichPoliciesWithCreator = async (tenantId, policies) => {
    if (!Array.isArray(policies) || policies.length === 0) {
        return [];
    }

    const numericCreatorIds = [...new Set(
        policies
            .map((policy) => parseInt(String(policy.created_by || ''), 10))
            .filter((id) => Number.isFinite(id) && id > 0)
    )];

    const users = numericCreatorIds.length > 0
        ? await prisma.users.findMany({
            where: {
                tenant_id: tenantId,
                id: { in: numericCreatorIds },
            },
            select: {
                id: true,
                name: true,
                avatar_url: true,
            },
        })
        : [];

    const userById = new Map(users.map((user) => [String(user.id), user]));
    return policies.map((policy) => {
        const creatorId = String(policy.created_by || '').trim();
        const creatorUser = creatorId ? userById.get(creatorId) : null;
        return {
            ...policy,
            created_by_name: creatorUser?.name || creatorId || null,
            created_by_avatar_url: creatorUser?.avatar_url || null,
        };
    });
};

export const dlpPolicyService = {
    async list(tenantId) {
        const tid = requireTenantId(tenantId);
        
        const policies = await prisma.llm_gateway_policies.findMany({
            where: {
                tenant_id: tid,
                type: { in: DLP_POLICY_TYPES },
            },
            orderBy: [
                { priority: 'asc' },
                { created_at: 'desc' },
            ],
        });
        return enrichPoliciesWithCreator(tid, policies);
    },

    async listEnabled(tenantId) {
        const tid = requireTenantId(tenantId);
        
        return prisma.llm_gateway_policies.findMany({
            where: {
                tenant_id: tid,
                enabled: true,
                type: { in: DLP_POLICY_TYPES },
            },
            orderBy: { priority: 'asc' },
        });
    },

    async getById(tenantId, id) {
        const tid = requireTenantId(tenantId);
        
        const policy = await prisma.llm_gateway_policies.findFirst({
            where: {
                id: parseInt(id, 10),
                tenant_id: tid,
            },
        });

        if (!policy) {
            const err = new Error('Policy not found');
            err.code = 'NOT_FOUND';
            err.statusCode = 404;
            throw err;
        }

        const [enrichedPolicy] = await enrichPoliciesWithCreator(tid, [policy]);
        return enrichedPolicy;
    },

    async create(tenantId, data, actorUserId = null) {
        const tid = requireTenantId(tenantId);

        if (!data.name || !data.type) {
            const err = new Error('Name and type are required');
            err.code = 'VALIDATION_ERROR';
            err.statusCode = 400;
            throw err;
        }

        if (!DLP_POLICY_TYPES.includes(data.type)) {
            const err = new Error(`Invalid policy type. Must be one of: ${DLP_POLICY_TYPES.join(', ')}`);
            err.code = 'VALIDATION_ERROR';
            err.statusCode = 400;
            throw err;
        }

        const config = data.config || {};
        if (data.type === 'custom_regex' && !config.pattern) {
            const err = new Error('Custom regex policies require a pattern');
            err.code = 'VALIDATION_ERROR';
            err.statusCode = 400;
            throw err;
        }

        return prisma.llm_gateway_policies.create({
            data: {
                tenant_id: tid,
                name: data.name,
                type: data.type,
                config: config,
                priority: data.priority ?? 0,
                enabled: data.enabled ?? true,
                created_by: actorUserId != null ? String(actorUserId) : null,
            },
        });
    },

    async update(tenantId, id, data) {
        const tid = requireTenantId(tenantId);

        const existing = await this.getById(tid, id);

        const updateData = {};
        
        if (data.name !== undefined) {
            updateData.name = data.name;
        }
        if (data.type !== undefined) {
            if (!DLP_POLICY_TYPES.includes(data.type)) {
                const err = new Error(`Invalid policy type. Must be one of: ${DLP_POLICY_TYPES.join(', ')}`);
                err.code = 'VALIDATION_ERROR';
                err.statusCode = 400;
                throw err;
            }
            updateData.type = data.type;
        }
        if (data.config !== undefined) {
            updateData.config = data.config;
        }
        if (data.priority !== undefined) {
            updateData.priority = data.priority;
        }
        if (data.enabled !== undefined) {
            updateData.enabled = data.enabled;
        }

        return prisma.llm_gateway_policies.update({
            where: { id: existing.id },
            data: updateData,
        });
    },

    async delete(tenantId, id) {
        const tid = requireTenantId(tenantId);

        const existing = await this.getById(tid, id);

        await prisma.llm_gateway_policies.delete({
            where: { id: existing.id },
        });
    },

    async toggle(tenantId, id, enabled) {
        const tid = requireTenantId(tenantId);

        const existing = await this.getById(tid, id);

        return prisma.llm_gateway_policies.update({
            where: { id: existing.id },
            data: { enabled: Boolean(enabled) },
        });
    },
};

export default dlpPolicyService;
