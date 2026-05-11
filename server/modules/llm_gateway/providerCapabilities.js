/**
 * LLM Provider Capabilities Registry
 *
 * Central registry of provider-specific capabilities and constraints.
 * This replaces scattered `if (provider === 'xxx')` checks in business logic.
 *
 * IMPORTANT: Provider-level capabilities are defaults. Model-specific capabilities
 * take precedence. Model capabilities are keyed by exact model name.
 *
 * Usage:
 *   import { getModelCapabilities } from './providerCapabilities.js';
 *   const caps = getModelCapabilities(aiModel.modelName, aiModel.provider);
 */

// Model-specific capabilities (take precedence over provider defaults)
// Keyed by exact model name
export const MODEL_CAPABILITIES = {
  // Doubao-Seed-2-0-pro series
  'doubao-seed-2-0-pro-260215': {
    contextWindowTokens: 256000,
    maxInputTokens: 256000,
    maxOutputTokens: 128000,
    maxThinkingTokens: 128000,
    tpm: 5000000,
    rpm: 30000,
    maxContextTurns: 100,
  },
  'doubao-seed-2-0-pro-250915': {
    contextWindowTokens: 256000,
    maxInputTokens: 256000,
    maxOutputTokens: 128000,
    maxThinkingTokens: 128000,
    tpm: 5000000,
    rpm: 30000,
    maxContextTurns: 100,
  },
  // Doubao-Seed-1.8 series
  'doubao-seed-1-8-250115': {
    contextWindowTokens: 224000,
    maxInputTokens: 224000,
    maxOutputTokens: 64000,
    maxThinkingTokens: 32000,
    tpm: 5000000,
    rpm: 30000,
    maxContextTurns: 80,
  },
};

export const PROVIDER_CAPABILITIES = {
  minimax: {
    name: 'MiniMax',
    maxContextTurns: 6,
    maxToolRounds: 6,
    supportsTemperatureZero: false,
    requiresMaxTokens: true,
    supportsMultipleSystemMessages: false,
    modelNameNormalization: null,
    supportsTools: true,
    requiresToolsFallback: false,
    errorCodes: {
      invalidChatSetting: '2013',
      contextWindowExceeded: 'context window',
    },
  },
  deepseek: {
    name: 'DeepSeek',
    maxContextTurns: 12,
    supportsTemperatureZero: true,
    requiresMaxTokens: false,
    supportsMultipleSystemMessages: true,
    modelNameNormalization: 'lowercase',
    supportsTools: true,
    requiresToolsFallback: false,
    maxThinkingTokens: 32000, // Default thinking budget; specific models may override
    maxToolRounds: 10,
    errorCodes: {},
  },
  doubao: {
    name: 'Doubao',
    maxContextTurns: 100, // 256K tokens / ~2.5K per turn ≈ 100 turns
    maxToolRounds: 10,
    supportsTemperatureZero: true,
    requiresMaxTokens: false,
    supportsMultipleSystemMessages: true,
    modelNameNormalization: null,
    supportsTools: true,
    requiresToolsFallback: false,
    errorCodes: {},
  },
  tongyi: {
    name: 'Tongyi/Qianwen',
    maxContextTurns: 10,
    supportsTemperatureZero: true,
    requiresMaxTokens: false,
    supportsMultipleSystemMessages: true,
    modelNameNormalization: null,
    supportsTools: 'partial', // may not support all tools configurations
    requiresToolsFallback: false, // NO fallback - throw detailed error instead
    errorCodes: {
      multiModalParameters: 'MultiModalParameters',
    },
  },
  openai: {
    name: 'OpenAI',
    maxContextTurns: 20,
    supportsTemperatureZero: true,
    requiresMaxTokens: false,
    supportsMultipleSystemMessages: true,
    modelNameNormalization: null,
    supportsTools: true,
    requiresToolsFallback: false,
    errorCodes: {},
  },
  anthropic: {
    name: 'Anthropic',
    maxContextTurns: 20,
    supportsTemperatureZero: true,
    requiresMaxTokens: false,
    supportsMultipleSystemMessages: false, // system message in separate field
    modelNameNormalization: null,
    supportsTools: true,
    requiresToolsFallback: false,
    errorCodes: {},
  },
};

/**
 * Get capabilities for a model (model-specific overrides + provider defaults merged)
 * @param {string} modelName - model name (case-insensitive)
 * @param {string} provider - provider name (case-insensitive)
 * @returns {object} merged model + provider capabilities
 */
export function getModelCapabilities(modelName, provider) {
  const normalizedModel = String(modelName || '').toLowerCase().trim();
  const normalizedProvider = String(provider || '').toLowerCase().trim();

  // Start with provider defaults
  const providerCaps = PROVIDER_CAPABILITIES[normalizedProvider] || PROVIDER_CAPABILITIES.openai;

  // Check for model-specific overrides
  const modelCaps = MODEL_CAPABILITIES[normalizedModel];

  if (modelCaps) {
    // Merge: model-specific values override provider defaults
    return {
      ...providerCaps,
      ...modelCaps,
    };
  }

  return providerCaps;
}

/**
 * Get provider-level capabilities only (no model overrides)
 * @param {string} provider - provider name (case-insensitive)
 * @returns {object} provider capabilities
 */
export function getProviderCapabilities(provider) {
  const normalized = String(provider || '').toLowerCase().trim();
  return PROVIDER_CAPABILITIES[normalized] || PROVIDER_CAPABILITIES.openai;
}

/**
 * Check if provider supports temperature of 0
 * @param {string} provider
 * @returns {boolean}
 */
export function supportsTemperatureZero(provider) {
  return getModelCapabilities(null, provider).supportsTemperatureZero;
}

/**
 * Check if provider requires max_tokens to be set
 * @param {string} provider
 * @returns {boolean}
 */
export function requiresMaxTokens(provider) {
  return getModelCapabilities(null, provider).requiresMaxTokens;
}

/**
 * Check if provider supports multiple system messages
 * @param {string} provider
 * @returns {boolean}
 */
export function supportsMultipleSystemMessages(provider) {
  return getModelCapabilities(null, provider).supportsMultipleSystemMessages;
}

/**
 * Normalize model name for provider (if needed)
 * @param {string} provider
 * @param {string} modelName
 * @returns {string} normalized model name
 */
export function normalizeModelName(provider, modelName) {
  const caps = getModelCapabilities(modelName, provider);
  if (caps.modelNameNormalization === 'lowercase') {
    return String(modelName || '').toLowerCase();
  }
  return modelName;
}

/**
 * Get max context turns for a model (model-specific or provider default)
 * @param {string} modelName
 * @param {string} provider
 * @returns {number}
 */
export function getMaxContextTurns(modelName, provider) {
  return getModelCapabilities(modelName, provider).maxContextTurns;
}

/**
 * Async version: Get model capabilities with DB override + hardcoded fallback.
 * Use this when you need the most up-to-date values from database.
 *
 * @param {string} modelName
 * @param {string} provider
 * @returns {Promise<object>} merged model + provider capabilities
 */
export async function getModelCapabilitiesFromDb(modelName, provider) {
  // Dynamic import to avoid circular dependency and allow DB to be optional
  const { getModelCapabilitiesWithDbFallback } = await import('./modelCapabilities.service.js');
  return getModelCapabilitiesWithDbFallback(modelName, provider);
}

export default {
  MODEL_CAPABILITIES,
  PROVIDER_CAPABILITIES,
  getModelCapabilities,
  getProviderCapabilities,
  supportsTemperatureZero,
  requiresMaxTokens,
  supportsMultipleSystemMessages,
  normalizeModelName,
  getMaxContextTurns,
  getModelCapabilitiesFromDb,
};
