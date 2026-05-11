/**
 * Model Capabilities Service
 *
 * Provides database-backed model capability configuration.
 * Falls back to hardcoded defaults from providerCapabilities.js when DB values are absent.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const logger = {
  info: (msg, meta) => console.info(`[ModelCapabilities] ${msg}`, meta || ''),
  warn: (msg, meta) => console.warn(`[ModelCapabilities] ${msg}`, meta || ''),
  error: (msg, meta) => console.error(`[ModelCapabilities] ${msg}`, meta || ''),
};

// Cache for model capabilities to avoid excessive DB queries
// In production, this should be handled by Redis or similar
let capabilitiesCache = new Map();
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute

/**
 * Get model capabilities from database
 * @param {string} modelName - model name (case-insensitive)
 * @param {string} provider - provider name (case-insensitive)
 * @returns {object|null} DB capabilities or null if not found
 */
async function getDbCapabilities(modelName, provider) {
  const normalizedModel = String(modelName || '').toLowerCase().trim();
  const normalizedProvider = String(provider || '').toLowerCase().trim();

  try {
    const dbCaps = await prisma.model_capabilities.findFirst({
      where: {
        provider: normalizedProvider,
        model_name: normalizedModel,
      },
    });

    if (!dbCaps) {
      return null;
    }

    return {
      contextWindowTokens: dbCaps.context_window_tokens,
      maxInputTokens: dbCaps.max_input_tokens,
      maxOutputTokens: dbCaps.max_output_tokens,
      maxThinkingTokens: dbCaps.max_thinking_tokens,
      maxToolRounds: dbCaps.max_tool_rounds,
      tpm: dbCaps.tpm,
      rpm: dbCaps.rpm,
      maxContextTurns: dbCaps.max_context_turns,
      supportsTemperatureZero: dbCaps.supports_temperature_zero,
      requiresMaxTokens: dbCaps.requires_max_tokens,
      supportsMultipleSystemMessages: dbCaps.supports_multiple_system_msgs,
      modelNameNormalization: dbCaps.model_name_normalization,
      supportsTools: dbCaps.supports_tools,
      requiresToolsFallback: dbCaps.requires_tools_fallback,
      requiresToolNameSanitization: dbCaps.requires_tool_name_sanitization,
      maxToolsPerRequest: dbCaps.max_tools_per_request,
      toolDescriptionMaxLength: dbCaps.tool_description_max_length,
    };
  } catch (error) {
    logger.error('Failed to fetch model capabilities from DB', {
      modelName: normalizedModel,
      provider: normalizedProvider,
      error: error.message,
    });
    return null;
  }
}

/**
 * Get all model capabilities from database (for admin listing)
 * @returns {Array} all model capabilities records
 */
async function getAllDbCapabilities() {
  try {
    return await prisma.model_capabilities.findMany({
      orderBy: [{ provider: 'asc' }, { model_name: 'asc' }],
    });
  } catch (error) {
    logger.error('Failed to fetch all model capabilities', { error: error.message });
    throw error;
  }
}

/**
 * Get model capabilities by provider from database
 * @param {string} provider - provider name
 * @returns {Array} model capabilities for provider
 */
async function getDbCapabilitiesByProvider(provider) {
  const normalizedProvider = String(provider || '').toLowerCase().trim();

  try {
    return await prisma.model_capabilities.findMany({
      where: { provider: normalizedProvider },
      orderBy: { model_name: 'asc' },
    });
  } catch (error) {
    logger.error('Failed to fetch provider capabilities', { provider: normalizedProvider, error: error.message });
    throw error;
  }
}

/**
 * Create or update model capabilities
 * @param {object} data - capability data
 * @returns {object} created/updated record
 */
async function upsertModelCapabilities(data) {
  const {
    provider,
    model_name,
    context_window_tokens,
    max_input_tokens,
    max_output_tokens,
    max_thinking_tokens,
    max_tool_rounds,
    tpm,
    rpm,
    max_context_turns,
    supports_temperature_zero,
    requires_max_tokens,
    supports_multiple_system_msgs,
    model_name_normalization,
    supports_tools,
    requires_tools_fallback,
    requires_tool_name_sanitization,
    max_tools_per_request,
    tool_description_max_length,
  } = data;

  if (!provider || !model_name) {
    throw new Error('provider and model_name are required');
  }

  try {
    const normalizedProvider = String(provider).toLowerCase().trim();
    const normalizedModelName = String(model_name).toLowerCase().trim();
    const result = await prisma.model_capabilities.upsert({
      where: {
        provider_model_name: {
          provider: normalizedProvider,
          model_name: normalizedModelName,
        },
      },
      update: {
        context_window_tokens,
        max_input_tokens,
        max_output_tokens,
        max_thinking_tokens,
        max_tool_rounds,
        tpm,
        rpm,
        max_context_turns,
        supports_temperature_zero,
        requires_max_tokens,
        supports_multiple_system_msgs,
        model_name_normalization,
        supports_tools,
        requires_tools_fallback,
        requires_tool_name_sanitization,
        max_tools_per_request,
        tool_description_max_length,
        updated_at: new Date(),
      },
      create: {
        provider: normalizedProvider,
        model_name: normalizedModelName,
        context_window_tokens,
        max_input_tokens,
        max_output_tokens,
        max_thinking_tokens,
        max_tool_rounds,
        tpm,
        rpm,
        max_context_turns,
        supports_temperature_zero,
        requires_max_tokens,
        supports_multiple_system_msgs,
        model_name_normalization,
        supports_tools,
        requires_tools_fallback,
        requires_tool_name_sanitization,
        max_tools_per_request,
        tool_description_max_length,
      },
    });

    // Invalidate cache
    invalidateCache();

    logger.info('Upserted model capabilities', { provider, model_name });
    return result;
  } catch (error) {
    logger.error('Failed to upsert model capabilities', { provider, model_name, error: error.message });
    throw error;
  }
}

/**
 * Delete model capabilities
 * @param {string} provider
 * @param {string} modelName
 * @returns {boolean} true if deleted
 */
async function deleteModelCapabilities(provider, modelName) {
  const normalizedProvider = String(provider || '').toLowerCase().trim();
  const normalizedModel = String(modelName || '').toLowerCase().trim();

  try {
    const result = await prisma.model_capabilities.deleteMany({
      where: {
        provider: normalizedProvider,
        model_name: normalizedModel,
      },
    });

    invalidateCache();

    logger.info('Deleted model capabilities', { provider: normalizedProvider, modelName: normalizedModel, count: result.count });
    return result.count > 0;
  } catch (error) {
    logger.error('Failed to delete model capabilities', { provider: normalizedProvider, modelName: normalizedModel, error: error.message });
    throw error;
  }
}

/**
 * Invalidate the in-memory cache
 */
function invalidateCache() {
  capabilitiesCache.clear();
  cacheTimestamp = 0;
}

/**
 * Get model capabilities with DB override + hardcoded fallback.
 * This is the main function used by providerCapabilities.js.
 *
 * @param {string|null} modelName - model name (case-insensitive)
 * @param {string|null} provider - provider name (case-insensitive)
 * @returns {object} merged capabilities
 */
async function getModelCapabilitiesWithDbFallback(modelName, provider) {
  const normalizedModel = String(modelName || '').toLowerCase().trim();
  const normalizedProvider = String(provider || '').toLowerCase().trim();
  const cacheKey = `${normalizedProvider}::${normalizedModel}`;

  // Check cache first
  const now = Date.now();
  if (capabilitiesCache.has(cacheKey) && (now - cacheTimestamp) < CACHE_TTL_MS) {
    return capabilitiesCache.get(cacheKey);
  }

  // Import hardcoded defaults
  const { getModelCapabilities: getHardcodedCapabilities } = await import('./providerCapabilities.js');
  const hardcodedCaps = getHardcodedCapabilities(modelName, provider);

  // Try to get DB override
  const dbCaps = await getDbCapabilities(modelName, provider);

  if (!dbCaps) {
    // No DB override, use hardcoded
    capabilitiesCache.set(cacheKey, hardcodedCaps);
    cacheTimestamp = now;
    return hardcodedCaps;
  }

  // Merge: DB values override hardcoded, but undefined/null DB values fall back to hardcoded
  const merged = {
    // Provider name comes from hardcoded
    name: hardcodedCaps.name,

    // Model-specific from DB
    contextWindowTokens: dbCaps.contextWindowTokens ?? hardcodedCaps.contextWindowTokens,
    maxInputTokens: dbCaps.maxInputTokens ?? hardcodedCaps.maxInputTokens,
    maxOutputTokens: dbCaps.maxOutputTokens ?? hardcodedCaps.maxOutputTokens,
    maxThinkingTokens: dbCaps.maxThinkingTokens ?? hardcodedCaps.maxThinkingTokens,
    maxToolRounds: dbCaps.maxToolRounds ?? hardcodedCaps.maxToolRounds,
    tpm: dbCaps.tpm ?? hardcodedCaps.tpm,
    rpm: dbCaps.rpm ?? hardcodedCaps.rpm,
    maxContextTurns: dbCaps.maxContextTurns ?? hardcodedCaps.maxContextTurns,

    // Provider-level from DB or hardcoded
    supportsTemperatureZero: dbCaps.supportsTemperatureZero ?? hardcodedCaps.supportsTemperatureZero,
    requiresMaxTokens: dbCaps.requiresMaxTokens ?? hardcodedCaps.requiresMaxTokens,
    supportsMultipleSystemMessages: dbCaps.supportsMultipleSystemMessages ?? hardcodedCaps.supportsMultipleSystemMessages,
    modelNameNormalization: dbCaps.modelNameNormalization ?? hardcodedCaps.modelNameNormalization,
    supportsTools: dbCaps.supportsTools ?? hardcodedCaps.supportsTools,
    requiresToolsFallback: dbCaps.requiresToolsFallback ?? hardcodedCaps.requiresToolsFallback,

    // Tool selection fields (new)
    requiresToolNameSanitization: dbCaps.requiresToolNameSanitization ?? hardcodedCaps.requiresToolNameSanitization ?? false,
    maxToolsPerRequest: dbCaps.maxToolsPerRequest ?? hardcodedCaps.maxToolsPerRequest,
    toolDescriptionMaxLength: dbCaps.toolDescriptionMaxLength ?? hardcodedCaps.toolDescriptionMaxLength,

    // Error codes from hardcoded (not stored in DB)
    errorCodes: hardcodedCaps.errorCodes || {},
  };

  capabilitiesCache.set(cacheKey, merged);
  cacheTimestamp = now;

  return merged;
}

export {
  getDbCapabilities,
  getAllDbCapabilities,
  getDbCapabilitiesByProvider,
  upsertModelCapabilities,
  deleteModelCapabilities,
  getModelCapabilitiesWithDbFallback,
  invalidateCache,
};

export default {
  getDbCapabilities,
  getAllDbCapabilities,
  getDbCapabilitiesByProvider,
  upsertModelCapabilities,
  deleteModelCapabilities,
  getModelCapabilitiesWithDbFallback,
  invalidateCache,
};
