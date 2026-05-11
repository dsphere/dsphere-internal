/**
 * Semantic Tool Selector — selects relevant tools for a user query using
 * embedding-based semantic search.
 *
 * Replaces the LLM-based module detection + keyword filtering approach
 * with faster, more accurate semantic matching.
 */

import {
  initializeToolIndex,
  searchTools,
  isIndexReady,
  getIndexDimensions,
  generateToolEmbeddings,
} from '../skills/toolEmbeddingIndex.service.js';
import { getModelCapabilitiesWithDbFallback } from '../modules/llm_gateway/modelCapabilities.service.js';
import {
  lookupMemory,
  recordSelection,
  isMemoryEnabled,
} from './toolCallMemory.service.js';
import { createAiLogger } from './logger.js';
import {
  recordToolSelection,
  recordEmbeddingCacheHit,
  recordEmbeddingCacheMiss,
} from './semanticToolMetrics.service.js';

const logger = createAiLogger('semantic-tool-selector');

const QUERY_EMBEDDING_CACHE_SIZE = parseInt(process.env.SEMANTIC_TOOL_SELECTION_CACHE_SIZE || '500', 10);
const QUERY_EMBEDDING_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TOP_K = parseInt(process.env.SEMANTIC_TOOL_SELECTION_TOP_K || '8', 10);
const DEFAULT_MIN_SIMILARITY = parseFloat(process.env.SEMANTIC_TOOL_SELECTION_MIN_SIMILARITY || '0.25');
const MODEL_AWARE_ENABLED = process.env.SEMANTIC_TOOL_SELECTION_MODEL_AWARE !== 'false';

const queryEmbeddingCache = new Map();

/**
 * Normalize a query for caching (lowercase, trim, collapse whitespace).
 * @param {string} query
 * @returns {string}
 */
function normalizeQuery(query) {
  return String(query || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Get cached query embedding or generate a new one.
 * @param {string} query
 * @param {{ tenantId?: string }} [options]
 * @returns {Promise<number[]|null>}
 */
async function getQueryEmbedding(query, options = {}) {
  const normalizedQuery = normalizeQuery(query);
  if (!normalizedQuery) {
    return null;
  }

  const cacheKey = normalizedQuery;
  const cached = queryEmbeddingCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < QUERY_EMBEDDING_CACHE_TTL_MS) {
    logger.debug('query_embedding_cache_hit', { queryLength: normalizedQuery.length });
    recordEmbeddingCacheHit();
    return cached.embedding;
  }

  const embeddingStartTime = Date.now();
  try {
    const result = await generateToolEmbeddings([normalizedQuery], { tenantId: options.tenantId });

    if (result.local) {
      logger.warn('query_embedding_local_not_supported', { provider: result.provider });
      return null;
    }

    if (!result.embeddings || result.embeddings.length === 0) {
      return null;
    }

    const embedding = result.embeddings[0];

    if (queryEmbeddingCache.size >= QUERY_EMBEDDING_CACHE_SIZE) {
      const oldestKey = queryEmbeddingCache.keys().next().value;
      queryEmbeddingCache.delete(oldestKey);
    }
    queryEmbeddingCache.set(cacheKey, {
      embedding,
      timestamp: Date.now(),
    });

    recordEmbeddingCacheMiss(Date.now() - embeddingStartTime);
    return embedding;
  } catch (error) {
    logger.error('query_embedding_failed', { error: error?.message });
    return null;
  }
}

/**
 * Calculate max tool count based on model capabilities.
 * @param {{ modelName?: string, provider?: string }} [modelInfo]
 * @returns {Promise<number>}
 */
async function calculateModelAwareMaxTools(modelInfo = {}) {
  if (!MODEL_AWARE_ENABLED || !modelInfo.modelName) {
    return DEFAULT_TOP_K;
  }

  try {
    const caps = await getModelCapabilitiesWithDbFallback(modelInfo.modelName, modelInfo.provider);

    if (caps.supportsTools === false) {
      logger.debug('model_no_tool_support', { modelName: modelInfo.modelName });
      return 0;
    }

    if (caps.maxToolsPerRequest) {
      return Math.min(caps.maxToolsPerRequest, DEFAULT_TOP_K * 2);
    }

    if (caps.contextWindowTokens) {
      const toolBudget = Math.floor(caps.contextWindowTokens * 0.3);
      const avgTokensPerTool = 70;
      const maxFromBudget = Math.floor(toolBudget / avgTokensPerTool);
      return Math.min(maxFromBudget, DEFAULT_TOP_K * 2);
    }

    return DEFAULT_TOP_K;
  } catch (error) {
    logger.debug('model_caps_lookup_failed', { error: error?.message });
    return DEFAULT_TOP_K;
  }
}

/**
 * @typedef {Object} ToolSelectionResult
 * @property {Object[]} tools - Selected tool definitions
 * @property {number[]} scores - Similarity scores for each selected tool
 * @property {boolean} fallbackUsed - Whether fallback was used due to index issues
 * @property {boolean} fromMemory - Whether result came from memory cache (Phase 2)
 * @property {number} [confidence] - Confidence score if from memory
 * @property {string} [reason] - Reason if no tools returned
 */

/**
 * Select tools for a user query using semantic search.
 *
 * @param {string} userMessage - The user's message/query
 * @param {Object[]} allTools - All available tool definitions
 * @param {Object} [options]
 * @param {string} [options.tenantId] - Tenant ID for embedding generation
 * @param {number} [options.topK] - Maximum number of tools to return
 * @param {number} [options.minSimilarity] - Minimum similarity threshold
 * @param {string} [options.modelName] - Model name for capability checking
 * @param {string} [options.provider] - Provider for capability checking
 * @param {boolean} [options.bypassMemory] - Skip memory lookup (Phase 2)
 * @returns {Promise<ToolSelectionResult>}
 */
export async function selectToolsByQuery(userMessage, allTools, options = {}) {
  const {
    tenantId = null,
    topK = DEFAULT_TOP_K,
    minSimilarity = DEFAULT_MIN_SIMILARITY,
    modelName,
    provider,
    bypassMemory = false,
    userId = null,
  } = options;

  const startTime = Date.now();

  if (!userMessage || !allTools || allTools.length === 0) {
    logger.debug('select_tools_empty_input', { hasMessage: !!userMessage, toolCount: allTools?.length || 0 });
    return {
      tools: [],
      scores: [],
      fallbackUsed: false,
      fromMemory: false,
      reason: 'empty_input',
    };
  }

  // FAST PATH: Check memory first (if enabled and not bypassed)
  if (tenantId && isMemoryEnabled() && !bypassMemory) {
    const memoryResult = await lookupMemory(tenantId, userMessage, { userId });
    
    if (memoryResult && memoryResult.tools.length > 0) {
      const toolMap = new Map();
      for (const tool of allTools) {
        const name = tool.function?.name;
        if (name) {
          toolMap.set(name, tool);
        }
      }

      const memoryTools = [];
      for (const toolName of memoryResult.tools) {
        const tool = toolMap.get(toolName);
        if (tool) {
          memoryTools.push(tool);
        }
      }

      if (memoryTools.length > 0) {
        const latencyMs = Date.now() - startTime;
        logger.info('select_tools_from_memory', {
          confidence: memoryResult.confidence,
          toolCount: memoryTools.length,
          latencyMs,
        });

        const result = {
          tools: memoryTools,
          scores: [],
          fallbackUsed: false,
          fromMemory: true,
          confidence: memoryResult.confidence,
        };
        recordToolSelection({ ...result, latencyMs });
        return result;
      }
    }
  }

  if (!isIndexReady()) {
    logger.info('select_tools_index_not_ready_initializing');
    await initializeToolIndex({ tenantId });

    if (!isIndexReady()) {
      logger.warn('select_tools_index_init_failed');
      const result = {
        tools: allTools.slice(0, topK),
        scores: [],
        fallbackUsed: true,
        fromMemory: false,
        reason: 'index_not_ready',
      };
      recordToolSelection({ ...result, latencyMs: Date.now() - startTime });
      return result;
    }
  }

  const queryEmbedding = await getQueryEmbedding(userMessage, { tenantId });
  if (!queryEmbedding) {
    logger.warn('select_tools_embedding_failed');
    const result = {
      tools: allTools.slice(0, topK),
      scores: [],
      fallbackUsed: true,
      fromMemory: false,
      reason: 'embedding_failed',
    };
    recordToolSelection({ ...result, latencyMs: Date.now() - startTime });
    return result;
  }

  const expectedDimensions = getIndexDimensions();
  if (queryEmbedding.length !== expectedDimensions) {
    logger.warn('select_tools_dimension_mismatch', {
      queryDimensions: queryEmbedding.length,
      indexDimensions: expectedDimensions,
    });
    const result = {
      tools: allTools.slice(0, topK),
      scores: [],
      fallbackUsed: true,
      fromMemory: false,
      reason: 'dimension_mismatch',
    };
    recordToolSelection({ ...result, latencyMs: Date.now() - startTime });
    return result;
  }

  const maxTools = await calculateModelAwareMaxTools({ modelName, provider });
  if (maxTools === 0) {
    return {
      tools: [],
      scores: [],
      fallbackUsed: false,
      fromMemory: false,
      reason: 'model_no_tool_support',
    };
  }

  const effectiveTopK = Math.min(topK, maxTools);
  const searchResults = searchTools(queryEmbedding, effectiveTopK, minSimilarity);

  const toolMap = new Map();
  for (const tool of allTools) {
    const name = tool.function?.name;
    if (name) {
      toolMap.set(name, tool);
    }
  }

  const selectedTools = [];
  const scores = [];
  for (const result of searchResults) {
    const tool = toolMap.get(result.name);
    if (tool) {
      selectedTools.push(tool);
      scores.push(result.score);
    }
  }

  const latencyMs = Date.now() - startTime;
  logger.info('select_tools_complete', {
    queryLength: userMessage.length,
    selectedCount: selectedTools.length,
    maxScore: scores[0] || 0,
    minScore: scores[scores.length - 1] || 0,
    latencyMs,
    modelName,
    effectiveTopK,
  });

  // Record selection for learning (if memory is enabled)
  if (tenantId && isMemoryEnabled() && selectedTools.length > 0) {
    const toolNames = selectedTools.map(t => t.function?.name).filter(Boolean);
    recordSelection(tenantId, userMessage, toolNames, { userId }).catch(err => {
      logger.warn('select_tools_record_selection_failed', { error: err?.message });
    });
  }

  const result = {
    tools: selectedTools,
    scores,
    fallbackUsed: false,
    fromMemory: false,
  };
  recordToolSelection({ ...result, latencyMs });
  return result;
}

/**
 * Check if semantic tool selection is enabled.
 * @returns {boolean}
 */
export function isSemanticSelectionEnabled() {
  return process.env.SEMANTIC_TOOL_SELECTION_ENABLED !== 'false';
}

/**
 * Get statistics about the query embedding cache.
 * @returns {{ size: number, maxSize: number }}
 */
export function getQueryCacheStats() {
  return {
    size: queryEmbeddingCache.size,
    maxSize: QUERY_EMBEDDING_CACHE_SIZE,
  };
}

/**
 * Clear the query embedding cache (for testing).
 */
export function clearQueryCacheForTests() {
  queryEmbeddingCache.clear();
}

/**
 * Ensure the tool index is initialized.
 * Call this at application startup to pre-build the index.
 * @param {{ tenantId?: string }} [options]
 */
export async function ensureToolIndexInitialized(options = {}) {
  if (!isSemanticSelectionEnabled()) {
    logger.info('semantic_selection_disabled');
    return;
  }

  if (isIndexReady()) {
    logger.debug('tool_index_already_ready');
    return;
  }

  logger.info('tool_index_initializing_on_startup');
  await initializeToolIndex(options);
}
