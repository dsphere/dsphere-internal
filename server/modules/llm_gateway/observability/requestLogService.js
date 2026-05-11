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

const asNullableInteger = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.floor(n));
};

const asIntegerOrZero = (value) => asNullableInteger(value) ?? 0;

export const requestLogService = {
    async create(tenantId, data) {
        const tid = requireTenantId(tenantId);

        return prisma.llm_gateway_requests.create({
            data: {
                tenant_id: tid,
                request_id: String(data?.requestId || ''),
                user_id: String(data?.userId || 'unknown'),
                model: String(data?.model || 'unknown'),
                provider: String(data?.provider || 'unknown'),
                operation: data?.operation ? String(data.operation) : null,
                input_tokens: asIntegerOrZero(data?.inputTokens),
                output_tokens: asIntegerOrZero(data?.outputTokens),
                estimated_tokens: asNullableInteger(data?.estimatedTokens),
                cost_usd: data?.costUsd ?? null,
                latency_ms: asNullableInteger(data?.latencyMs),
                status: String(data?.status || 'success'),
                error_code: data?.errorCode ? String(data.errorCode) : null,
                dlp_findings: data?.dlpFindings ?? null,
            },
        });
    },
};

export default requestLogService;
