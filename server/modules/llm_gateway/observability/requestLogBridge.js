import { gatewayConfigService } from '../gatewayConfig.service.js';
import { requestLogService } from './requestLogService.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || null;

const toNonNegativeInt = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.floor(n);
};

export async function logNonGatewayAiRequest(req, payload = {}) {
    const tenantId = tenantIdFromReq(req);
    if (!tenantId) return;

    let config;
    try {
        config = await gatewayConfigService.get(tenantId);
    } catch {
        return;
    }
    if (config?.observability?.enableRequestLogging === false) {
        return;
    }

    const usage = payload.usage && typeof payload.usage === 'object' ? payload.usage : {};
    await requestLogService.create(tenantId, {
        requestId: payload.requestId,
        userId: payload.userId ?? userIdFromReq(req) ?? 'unknown',
        model: payload.model ?? 'unknown',
        provider: payload.provider ?? 'unknown',
        operation: payload.operation ?? 'non_gateway_ai',
        inputTokens: toNonNegativeInt(usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokens ?? usage.inputTokens),
        outputTokens: toNonNegativeInt(
            usage.completion_tokens ?? usage.output_tokens ?? usage.completionTokens ?? usage.outputTokens
        ),
        estimatedTokens: toNonNegativeInt(usage.total_tokens ?? usage.totalTokens),
        status: payload.status ?? 'success',
        errorCode: payload.errorCode ?? null,
        dlpFindings: payload.dlpFindings ?? null,
    });
}

export default logNonGatewayAiRequest;
