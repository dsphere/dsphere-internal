/**
 * Model Capabilities Admin Controller
 *
 * Admin API for managing model capability configurations.
 * These are global (system-wide) settings, not per-tenant.
 */

import {
  getAllDbCapabilities,
  getDbCapabilitiesByProvider,
  upsertModelCapabilities,
  deleteModelCapabilities,
  getModelCapabilitiesWithDbFallback,
  invalidateCache,
} from './modelCapabilities.service.js';

const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || null;

/**
 * GET /api/admin/model-capabilities
 * List all model capabilities
 */
async function listAll(req, res) {
  try {
    const capabilities = await getAllDbCapabilities();
    res.json({
      code: 0,
      data: capabilities,
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to fetch model capabilities',
      detail: error.message,
    });
  }
}

/**
 * GET /api/admin/model-capabilities/:provider
 * List model capabilities for a specific provider
 */
async function listByProvider(req, res) {
  try {
    const { provider } = req.params;
    const capabilities = await getDbCapabilitiesByProvider(provider);
    res.json({
      code: 0,
      data: capabilities,
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to fetch provider model capabilities',
      detail: error.message,
    });
  }
}

/**
 * GET /api/admin/model-capabilities/check/:provider/:modelName
 * Check effective capabilities (DB + hardcoded fallback)
 */
async function checkEffective(req, res) {
  try {
    const { provider, modelName } = req.params;
    const capabilities = await getModelCapabilitiesWithDbFallback(modelName, provider);
    res.json({
      code: 0,
      data: {
        provider,
        modelName,
        capabilities,
      },
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to fetch effective capabilities',
      detail: error.message,
    });
  }
}

/**
 * POST /api/admin/model-capabilities
 * Create or update model capabilities
 */
async function upsert(req, res) {
  try {
    const _userId = userIdFromReq(req);
    const {
      provider,
      model_name,
      context_window_tokens,
      max_input_tokens,
      max_output_tokens,
      max_thinking_tokens,
      tpm,
      rpm,
      max_context_turns,
      supports_temperature_zero,
      requires_max_tokens,
      supports_multiple_system_msgs,
      model_name_normalization,
      supports_tools,
      requires_tools_fallback,
    } = req.body;

    if (!provider || !model_name) {
      return res.status(400).json({
        code: 1,
        error: 'provider and model_name are required',
      });
    }

    const result = await upsertModelCapabilities({
      provider,
      model_name,
      context_window_tokens,
      max_input_tokens,
      max_output_tokens,
      max_thinking_tokens,
      tpm,
      rpm,
      max_context_turns,
      supports_temperature_zero,
      requires_max_tokens,
      supports_multiple_system_msgs,
      model_name_normalization,
      supports_tools,
      requires_tools_fallback,
    });

    res.json({
      code: 0,
      data: result,
      message: `Model capabilities ${req.body.id ? 'updated' : 'created'} successfully`,
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to upsert model capabilities',
      detail: error.message,
    });
  }
}

/**
 * DELETE /api/admin/model-capabilities/:provider/:modelName
 * Delete model capabilities (reverts to hardcoded defaults)
 */
async function remove(req, res) {
  try {
    const { provider, modelName } = req.params;
    const deleted = await deleteModelCapabilities(provider, modelName);

    if (!deleted) {
      return res.status(404).json({
        code: 1,
        error: 'Model capabilities not found',
      });
    }

    res.json({
      code: 0,
      message: 'Model capabilities deleted, will revert to hardcoded defaults',
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to delete model capabilities',
      detail: error.message,
    });
  }
}

/**
 * POST /api/admin/model-capabilities/invalidate-cache
 * Invalidate the in-memory cache (for admin debugging)
 */
async function invalidateCacheHandler(req, res) {
  try {
    invalidateCache();
    res.json({
      code: 0,
      message: 'Cache invalidated successfully',
    });
  } catch (error) {
    res.status(500).json({
      code: 1,
      error: 'Failed to invalidate cache',
      detail: error.message,
    });
  }
}

export {
  listAll,
  listByProvider,
  checkEffective,
  upsert,
  remove,
  invalidateCacheHandler,
};

export default {
  listAll,
  listByProvider,
  checkEffective,
  upsert,
  remove,
  invalidateCacheHandler,
};
