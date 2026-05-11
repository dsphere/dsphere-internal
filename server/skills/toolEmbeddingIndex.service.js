/**
 * Tool Embedding Index Service — builds and maintains an in-memory vector index
 * of all skill tool definitions for semantic search.
 *
 * Used by semantic tool selection to find relevant tools based on user queries.
 */

import OpenAI from 'openai';
import { buildToolCorpus, getToolSearchTexts } from './toolTextCorpus.js';
import { getAiModelForModule, getAllActiveAiModels, getModuleAssignmentRawValue, parseModuleAssignmentStoredValue } from '../utils/aiModelHelper.js';
import logger from '../utils/logger.js';

const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const MAX_TEXT_LENGTH = 8192;

/**
 * Check if the ai_assistant_embedding assignment points to a local provider.
 * @param {string|null} [tenantId]
 * @returns {Promise<string|null>} Local provider name or null
 */
async function resolveLocalEmbeddingProvider(tenantId = null) {
  const raw = await getModuleAssignmentRawValue('ai_assistant_embedding', tenantId);
  if (!raw) return null;
  const parsed = parseModuleAssignmentStoredValue(raw);
  if (parsed.kind === 'local') return parsed.localProvider;
  return null;
}

/**
 * Resolve the embedding model from ai_assistant_embedding module assignment.
 * Falls back to: ai_assistant_embedding → web_ai_chat → first active model.
 * @param {string|null} [tenantId]
 */
async function resolveEmbeddingModel(tenantId = null) {
  const activeModelFallback = async () => {
    const allModels = await getAllActiveAiModels(tenantId);
    return allModels[0] || null;
  };
  const viaWebChat = async () => {
    const { model } = await getAiModelForModule('web_ai_chat', activeModelFallback, 'ai_assistant', tenantId);
    return model;
  };
  const { model } = await getAiModelForModule('ai_assistant_embedding', viaWebChat, 'ai_assistant', tenantId);
  return model;
}

/**
 * Generate embeddings for AI Assistant tool indexing and query matching.
 * @param {string[]} texts
 * @param {{ tenantId?: string|null }} [options]
 * @returns {Promise<{ embeddings: number[][], model: string, dimensions: number } | { local: true, provider: string }>}
 */
export async function generateToolEmbeddings(texts, options = {}) {
  const tenantId = options.tenantId || null;

  const localProvider = await resolveLocalEmbeddingProvider(tenantId);
  if (localProvider) {
    logger.info('embedding_local_mode', { provider: localProvider, tenantId, module: 'ai_assistant_embedding' });
    return { local: true, provider: localProvider };
  }

  const inputTexts = Array.isArray(texts) ? texts : [];
  if (inputTexts.length === 0) {
    return { embeddings: [], model: '', dimensions: 0 };
  }

  const aiModel = await resolveEmbeddingModel(tenantId);
  if (!aiModel?.apiKey || !aiModel?.baseURL) {
    logger.warn('embedding_no_model', { tenantId, module: 'ai_assistant_embedding' });
    throw new Error('No active AI model available for AI Assistant embedding');
  }

  const openai = new OpenAI({
    baseURL: aiModel.baseURL,
    apiKey: aiModel.apiKey,
  });

  const sanitized = inputTexts.map((t) => String(t || '').trim().slice(0, MAX_TEXT_LENGTH));
  const embeddingModel = aiModel.provider === 'openai' ? DEFAULT_EMBEDDING_MODEL : aiModel.modelName;

  const startedAt = Date.now();
  try {
    const response = await openai.embeddings.create({
      input: sanitized,
      model: embeddingModel,
    });
    const embeddings = response.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);

    const dimensions = embeddings[0]?.length || 0;
    logger.info('ai_assistant_embedding_success', {
      count: embeddings.length,
      dimensions,
      model: embeddingModel,
      provider: aiModel.provider,
      latencyMs: Date.now() - startedAt,
    });

    return { embeddings, model: embeddingModel, dimensions };
  } catch (error) {
    logger.error('ai_assistant_embedding_failed', {
      provider: aiModel.provider,
      model: embeddingModel,
      error: error?.message,
      latencyMs: Date.now() - startedAt,
    });
    throw error;
  }
}

const INDEX_VERSION = 1;

let toolIndex = {
  initialized: false,
  version: INDEX_VERSION,
  tools: [],
  embeddings: [],
  dimensions: 0,
  model: '',
  buildTime: null,
  error: null,
};

/**
 * Compute cosine similarity between two vectors.
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number} Similarity score between -1 and 1
 */
function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dotProduct / denom;
}

/**
 * Initialize the tool embedding index.
 * Builds embeddings for all tools at startup or on demand.
 *
 * @param {{ tenantId?: string, force?: boolean }} [options]
 * @returns {Promise<{ success: boolean, toolCount: number, dimensions: number, error?: string }>}
 */
export async function initializeToolIndex(options = {}) {
  const { tenantId = null, force = false } = options;

  if (toolIndex.initialized && !force) {
    logger.debug('tool_embedding_index_already_initialized', { toolCount: toolIndex.tools.length });
    return {
      success: true,
      toolCount: toolIndex.tools.length,
      dimensions: toolIndex.dimensions,
    };
  }

  const startTime = Date.now();
  logger.info('tool_embedding_index_building', { force, tenantId });

  try {
    const searchTexts = getToolSearchTexts();
    if (searchTexts.length === 0) {
      logger.warn('tool_embedding_index_no_tools');
      toolIndex = {
        initialized: true,
        version: INDEX_VERSION,
        tools: [],
        embeddings: [],
        dimensions: 0,
        model: '',
        buildTime: Date.now(),
        error: null,
      };
      return { success: true, toolCount: 0, dimensions: 0 };
    }

    const texts = searchTexts.map((t) => t.searchText);
    const batchSize = 50;
    const allEmbeddings = [];
    let embeddingModel = '';
    let dimensions = 0;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const result = await generateToolEmbeddings(batch, { tenantId });

      if (result.local) {
        logger.info('tool_embedding_index_local_mode_skip', {
          provider: result.provider,
          tenantId,
          message: 'Local embedding provider configured; tool index will use fallback selection',
        });
        toolIndex = {
          initialized: true,
          version: INDEX_VERSION,
          tools: [],
          embeddings: [],
          dimensions: 0,
          model: `local::${result.provider}`,
          buildTime: Date.now(),
          error: null,
        };
        return { success: true, toolCount: 0, dimensions: 0, localMode: true };
      }

      allEmbeddings.push(...result.embeddings);
      embeddingModel = result.model;
      dimensions = result.dimensions;

      logger.debug('tool_embedding_index_batch', {
        batch: Math.floor(i / batchSize) + 1,
        count: batch.length,
        totalSoFar: allEmbeddings.length,
      });
    }

    toolIndex = {
      initialized: true,
      version: INDEX_VERSION,
      tools: searchTexts.map((t) => t.name),
      embeddings: allEmbeddings,
      dimensions,
      model: embeddingModel,
      buildTime: Date.now(),
      error: null,
    };

    const buildTimeMs = Date.now() - startTime;
    logger.info('tool_embedding_index_built', {
      toolCount: toolIndex.tools.length,
      dimensions,
      model: embeddingModel,
      buildTimeMs,
    });

    return {
      success: true,
      toolCount: toolIndex.tools.length,
      dimensions,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error || 'Unknown error');
    logger.error('tool_embedding_index_build_failed', {
      error: errorMsg,
      stack: error instanceof Error ? error.stack : undefined,
      latencyMs: Date.now() - startTime,
    });

    toolIndex.error = errorMsg;
    return {
      success: false,
      toolCount: 0,
      dimensions: 0,
      error: errorMsg,
    };
  }
}

/**
 * Search for tools similar to the given query embedding.
 *
 * @param {number[]} queryEmbedding - The embedding vector of the user query
 * @param {number} [topK=10] - Number of results to return
 * @param {number} [minSimilarity=0] - Minimum similarity threshold
 * @returns {{ name: string, score: number }[]}
 */
export function searchTools(queryEmbedding, topK = 10, minSimilarity = 0) {
  if (!toolIndex.initialized || toolIndex.tools.length === 0) {
    logger.warn('tool_embedding_index_search_not_initialized');
    return [];
  }

  if (!queryEmbedding || queryEmbedding.length !== toolIndex.dimensions) {
    logger.warn('tool_embedding_index_search_invalid_embedding', {
      expectedDimensions: toolIndex.dimensions,
      receivedDimensions: queryEmbedding?.length || 0,
    });
    return [];
  }

  const scores = toolIndex.embeddings.map((toolEmbedding, idx) => ({
    name: toolIndex.tools[idx],
    score: cosineSimilarity(queryEmbedding, toolEmbedding),
  }));

  scores.sort((a, b) => b.score - a.score);

  const filtered = scores.filter((s) => s.score >= minSimilarity);
  return filtered.slice(0, topK);
}

/**
 * Get the current index status.
 * @returns {{ initialized: boolean, toolCount: number, dimensions: number, model: string, buildTime: number|null, error: string|null }}
 */
export function getIndexStatus() {
  return {
    initialized: toolIndex.initialized,
    toolCount: toolIndex.tools.length,
    dimensions: toolIndex.dimensions,
    model: toolIndex.model,
    buildTime: toolIndex.buildTime,
    error: toolIndex.error,
  };
}

/**
 * Check if the index is ready for queries.
 * @returns {boolean}
 */
export function isIndexReady() {
  return toolIndex.initialized && toolIndex.tools.length > 0 && !toolIndex.error;
}

/**
 * Get the embedding model used for the index.
 * @returns {string}
 */
export function getIndexEmbeddingModel() {
  return toolIndex.model;
}

/**
 * Get embedding dimensions.
 * @returns {number}
 */
export function getIndexDimensions() {
  return toolIndex.dimensions;
}

/**
 * Reset the index (for testing).
 */
export function resetIndexForTests() {
  toolIndex = {
    initialized: false,
    version: INDEX_VERSION,
    tools: [],
    embeddings: [],
    dimensions: 0,
    model: '',
    buildTime: null,
    error: null,
  };
}

/**
 * Get the full tool corpus (for debugging/admin).
 * @returns {import('./toolTextCorpus.js').ToolCorpusEntry[]}
 */
export function getToolCorpusForDebug() {
  return buildToolCorpus();
}
