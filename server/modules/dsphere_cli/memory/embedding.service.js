/**
 * Embedding generation service for CLI memory vector indexing.
 *
 * Uses the configured AI model's OpenAI-compatible embeddings API.
 * Resolution chain: dsphere_cli_embedding → dsphere_cli_default → first active model.
 */
import OpenAI from 'openai';
import { getAiModelForModule, getAllActiveAiModels, getModuleAssignmentRawValue, parseModuleAssignmentStoredValue } from '../../../utils/aiModelHelper.js';
import logger from '../../../utils/logger.js';

const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const MAX_TEXTS_PER_BATCH = 64;
const MAX_TEXT_LENGTH = 8192;

/**
 * Check if the dsphere_cli_embedding assignment points to a local provider.
 * Returns the local provider name (e.g. 'qmd') or null.
 * @param {string|null} [tenantId] - Tenant context for model resolution.
 */
export const resolveLocalEmbeddingProvider = async (tenantId = null) => {
    const raw = await getModuleAssignmentRawValue('dsphere_cli_embedding', tenantId);
    if (!raw) return null;
    const parsed = parseModuleAssignmentStoredValue(raw);
    if (parsed.kind === 'local') return parsed.localProvider;
    return null;
};

/**
 * Resolve the embedding model from module assignment chain.
 * @param {string|null} [tenantId] - Tenant context for model resolution.
 */
const resolveEmbeddingModel = async (tenantId = null) => {
    const activeModelFallback = async () => {
        const allModels = await getAllActiveAiModels(tenantId);
        return allModels[0] || null;
    };
    const viaDefault = async () => {
        const { model } = await getAiModelForModule(
            'dsphere_cli_default',
            activeModelFallback,
            'dsphere_cli',
            tenantId
        );
        return model;
    };
    const { model } = await getAiModelForModule('dsphere_cli_embedding', viaDefault, 'dsphere_cli', tenantId);
    return model;
};

/**
 * Generate embeddings for an array of text strings.
 *
 * When the module assignment is `local::qmd`, returns a sentinel object
 * `{ local: true, provider: 'qmd' }` so the CLI knows to handle embedding locally.
 *
 * @param {string[]} texts
 * @param {{ model?: string, dimensions?: number, tenantId?: string|null }} [options]
 * @returns {Promise<{ embeddings: number[][], model: string, dimensions: number } | { local: true, provider: string }>}
 */
export const generateEmbeddings = async (texts, options = {}) => {
    const tenantId = options.tenantId || null;
    const localProvider = await resolveLocalEmbeddingProvider(tenantId);
    if (localProvider) {
        logger.info('embedding_local_mode', { provider: localProvider, tenantId });
        return { local: true, provider: localProvider };
    }

    const inputTexts = Array.isArray(texts) ? texts : [];
    if (inputTexts.length === 0) {
        return { embeddings: [], model: '', dimensions: 0 };
    }
    if (inputTexts.length > MAX_TEXTS_PER_BATCH) {
        throw new Error(`Batch size ${inputTexts.length} exceeds max ${MAX_TEXTS_PER_BATCH}`);
    }

    const aiModel = await resolveEmbeddingModel(tenantId);
    if (!aiModel?.apiKey || !aiModel?.baseURL) {
        logger.warn('embedding_no_model', { tenantId, hasApiKey: !!aiModel?.apiKey, hasBaseURL: !!aiModel?.baseURL });
        throw new Error('No active AI model available for embedding generation');
    }

    const openai = new OpenAI({
        baseURL: aiModel.baseURL,
        apiKey: aiModel.apiKey,
    });

    const sanitized = inputTexts.map((t) =>
        String(t || '').trim().slice(0, MAX_TEXT_LENGTH)
    );

    const embeddingModel = options.model
        || (aiModel.provider === 'openai' ? DEFAULT_EMBEDDING_MODEL : aiModel.modelName);

    const requestBody = {
        input: sanitized,
        model: embeddingModel,
    };
    if (options.dimensions && Number.isFinite(options.dimensions)) {
        requestBody.dimensions = options.dimensions;
    }

    const startedAt = Date.now();
    try {
        const response = await openai.embeddings.create(requestBody);
        const embeddings = response.data
            .sort((a, b) => a.index - b.index)
            .map((item) => item.embedding);

        const dimensions = embeddings[0]?.length || 0;
        logger.info('embedding_generate_success', {
            count: embeddings.length,
            dimensions,
            model: embeddingModel,
            provider: aiModel.provider,
            latencyMs: Date.now() - startedAt
        });

        return { embeddings, model: embeddingModel, dimensions };
    } catch (error) {
        logger.error('embedding_generate_failed', {
            provider: aiModel.provider,
            model: embeddingModel,
            error: error?.message,
            latencyMs: Date.now() - startedAt
        });
        throw error;
    }
};
