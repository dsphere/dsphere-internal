import { getAllActiveAiModels } from '../../../../utils/aiModelHelper.js';
import { requireTenantId } from '../../../../utils/tenantScope.js';

export const getActiveAiModelSummaries = async (tenantId) => {
    const tid = requireTenantId(tenantId, 'getActiveAiModelSummaries');
    const models = await getAllActiveAiModels(tid);
    if (!Array.isArray(models) || models.length <= 0) {
        return {
            count: 0,
            models: []
        };
    }
    return {
        count: models.length,
        models: models.map((model) => ({
            id: model?.id || null,
            provider: String(model?.provider || '').trim() || null,
            modelName: String(model?.modelName || '').trim() || null,
            baseURL: String(model?.baseURL || '').trim() || null,
            isActive: model?.isActive === true || model?.isActive === 1,
            modelVersion: model?.modelVersion || null
        }))
    };
};

export const getActiveAiModelRuntimeSecrets = async (tenantId) => {
    const tid = requireTenantId(tenantId, 'getActiveAiModelRuntimeSecrets');
    const models = await getAllActiveAiModels(tid);
    if (!Array.isArray(models) || models.length <= 0) {
        return {
            count: 0,
            models: []
        };
    }
    return {
        count: models.length,
        models: models.map((model) => ({
            id: model?.id || null,
            provider: String(model?.provider || '').trim() || null,
            modelName: String(model?.modelName || '').trim() || null,
            baseURL: String(model?.baseURL || '').trim() || null,
            apiKey: String(model?.apiKey || '').trim() || null,
            isActive: model?.isActive === true || model?.isActive === 1,
            modelVersion: model?.modelVersion || null
        }))
    };
};
