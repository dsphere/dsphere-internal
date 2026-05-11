/**
 * AI Model Resolution - handles fetching and resolving AI model configurations.
 */

import pool from '../db.js';
import { decrypt as decryptGlobal } from '../encryption.js';

import { isWideSystemSettingsModelUseCaseColumn } from '../modules/settings/wideSystemSettingsColumns.js';
import { createAiLogger } from './logger.js';
import { mapBillingFieldsFromRow, pickEndpoint } from './modelUtils.js';
import {
  getTenantAiModeAndPlatformIds,
  fetchEnabledPlatformAiModelRows,
  mapPlatformRowToModelConfig,
  resolveApiKeyFromAiConfigRow,
} from './platformModels.js';
import { getModuleAssignment } from './moduleAssignments.js';

const logger = createAiLogger('model-resolution');

/**
 * Resolves tenant for ai_model_configs and tenant-scoped system_settings keys.
 * Fail-close: requires explicit tenantId — throws if null/undefined.
 */
export async function resolveAiModelTenantId(tenantId) {
  if (!tenantId) {
    const err = new Error('Tenant context is required for AI model resolution');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return tenantId;
}

/**
 * Get the first active AI model with decrypted API key.
 * @param {string} errorContext - Optional context for error messages
 * @returns {Promise<Object>} AI model configuration with provider, apiKey, modelName, baseURL
 * @throws {Error} If no active AI model is found or API key decryption fails
 */
export async function getActiveAiModel(errorContext = 'processing', tenantId = null) {
  const tid = await resolveAiModelTenantId(tenantId);
  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length > 0) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    if (prows.length) {
      return mapPlatformRowToModelConfig(prows[0]);
    }
  }

  const [rows] = await pool.query(
    `SELECT ai.id,
            ai.provider,
            ai.api_key,
            ai.model_name,
            ai.base_url,
            ai.endpoints,
            ai.updated_at,
            ai.source,
            ai.platform_model_config_id,
            pm.api_key_ciphertext AS platform_api_key_ciphertext,
            pm.billing_input_credits_per_1m,
            pm.billing_output_credits_per_1m
     FROM ai_model_configs ai
     LEFT JOIN platform_ai_model_configs pm
        ON pm.id = ai.platform_model_config_id
       AND pm.is_enabled = 1
     WHERE ai.tenant_id = ? AND ai.is_active = 1
     ORDER BY ai.id ASC LIMIT 1`,
    [tid]
  );

  if (rows.length === 0) {
    throw new Error(`No active AI model found for ${errorContext}`);
  }

  const model = rows[0];
  const decryptedKey = await resolveApiKeyFromAiConfigRow(model, tid);

  if (!decryptedKey) {
    throw new Error('Failed to decrypt AI model API key');
  }

  return {
    id: model.id,
    provider: model.provider.toLowerCase(),
    apiKey: decryptedKey,
    modelName: model.model_name,
    baseURL: pickEndpoint(model, 'openai') || model.base_url,
    modelVersion: model.updated_at ? new Date(model.updated_at).toISOString() : null,
    ...mapBillingFieldsFromRow(model),
  };
}

/**
 * Get first matching active config for a provider.
 * @param {string|null} tenantId
 * @param {string} providerLower e.g. 'deepseek'
 * @returns {Promise<{ apiKey: string, model_name: string, base_url: string | null } | null>}
 */
export async function getFirstActiveConfigForProvider(tenantId, providerLower) {
  const tid = await resolveAiModelTenantId(tenantId);
  const p = String(providerLower || '').trim().toLowerCase();
  if (!p) return null;
  return getActiveConfigForProviderModel(tid, p, null);
}

/**
 * Get active config for a specific provider and optionally model.
 * @param {string} tenantIdResolved
 * @param {string} providerLower
 * @param {string|null|undefined} modelName - when set, match exact model name
 * @returns {Promise<{ id: number|null, apiKey: string, model_name: string, base_url: string | null } | null>}
 */
export async function getActiveConfigForProviderModel(tenantIdResolved, providerLower, modelName) {
  const tid = String(tenantIdResolved || '').trim();
  const p = String(providerLower || '').trim().toLowerCase();
  if (!p || !tid) return null;
  const mn = modelName != null && String(modelName).trim() !== '' ? String(modelName).trim() : null;
  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    let match = (prows || []).filter((r) => String(r.provider || '').toLowerCase() === p);
    if (mn) {
      match = match.filter((r) => String(r.model_name || '') === mn);
    }
    const first = match[0];
    if (first) {
      const k = await decryptGlobal(first.api_key_ciphertext, null);
      if (!k) return null;
      return {
        id: first.id != null ? Number(first.id) : null,
        apiKey: k,
        model_name: first.model_name,
        base_url: first.base_url || null,
        _source: 'platform',
        platform_model_config_id: first.id != null ? Number(first.id) : null,
        billing_input_credits_per_1m: Number(first.billing_input_credits_per_1m || 0),
        billing_output_credits_per_1m: Number(first.billing_output_credits_per_1m || 0),
      };
    }
    return null;
  }
  let sql = `SELECT ai.id, ai.api_key, ai.model_name, ai.base_url, ai.source, ai.platform_model_config_id,
                    pm.api_key_ciphertext AS platform_api_key_ciphertext,
                    pm.billing_input_credits_per_1m, pm.billing_output_credits_per_1m
             FROM ai_model_configs ai
             LEFT JOIN platform_ai_model_configs pm
                ON pm.id = ai.platform_model_config_id
               AND pm.is_enabled = 1
             WHERE ai.tenant_id = ? AND LOWER(ai.provider) = ? AND ai.is_active = 1`;
  const params = [tid, p];
  if (mn) {
    sql += ' AND ai.model_name = ?';
    params.push(mn);
  }
  sql += ' ORDER BY ai.updated_at DESC, ai.id DESC LIMIT 1';
  const [rows] = await pool.query(sql, params);
  if (!rows?.length) return null;
  const d = await resolveApiKeyFromAiConfigRow(rows[0], tid);
  if (!d) return null;
  return {
    id: rows[0].id != null ? Number(rows[0].id) : null,
    apiKey: d,
    model_name: rows[0].model_name,
    base_url: rows[0].base_url || null,
    ...mapBillingFieldsFromRow(rows[0]),
  };
}

/**
 * Resolve AI model by use-case setting key, fallback to first active.
 * @param {string} settingKey - e.g. 'prd_risk_model'
 */
export async function getAiModelForUseCase(settingKey, errorContext = 'processing', tenantId = null) {
  if (!settingKey) return getActiveAiModel(errorContext, tenantId);
  const tid = await resolveAiModelTenantId(tenantId);
  if (!isWideSystemSettingsModelUseCaseColumn(settingKey)) {
    return getActiveAiModel(errorContext, tenantId);
  }
  const [settingRows] = await pool.query(
    `SELECT \`${settingKey}\` AS setting_value FROM system_settings WHERE tenant_id = ? LIMIT 1`,
    [tid]
  );
  const targetProvider = (settingRows?.[0]?.setting_value || '').toLowerCase().trim();
  if (!targetProvider) return getActiveAiModel(errorContext, tenantId);

  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    const match = (prows || []).find(
      (r) => String(r.provider || '').toLowerCase() === targetProvider
    );
    if (match) {
      return mapPlatformRowToModelConfig(match);
    }
  }

  const [rows] = await pool.query(
    `SELECT ai.id,
            ai.provider,
            ai.api_key,
            ai.model_name,
            ai.base_url,
            ai.endpoints,
            ai.updated_at,
            ai.source,
            ai.platform_model_config_id,
            pm.api_key_ciphertext AS platform_api_key_ciphertext,
            pm.billing_input_credits_per_1m,
            pm.billing_output_credits_per_1m
     FROM ai_model_configs ai
     LEFT JOIN platform_ai_model_configs pm
        ON pm.id = ai.platform_model_config_id
       AND pm.is_enabled = 1
     WHERE ai.tenant_id = ? AND ai.is_active = 1 AND LOWER(ai.provider) = ?
     ORDER BY ai.id ASC LIMIT 1`,
    [tid, targetProvider]
  );
  if (!rows.length) return getActiveAiModel(errorContext, tenantId);
  const model = rows[0];
  const decryptedKey = await resolveApiKeyFromAiConfigRow(model, tid);
  if (!decryptedKey) return getActiveAiModel(errorContext, tenantId);
  return {
    id: model.id,
    provider: model.provider.toLowerCase(),
    apiKey: decryptedKey,
    modelName: model.model_name,
    baseURL: pickEndpoint(model, 'openai') || model.base_url,
    modelVersion: model.updated_at ? new Date(model.updated_at).toISOString() : null,
    ...mapBillingFieldsFromRow(model),
  };
}

/**
 * Get all active AI models (for scenarios where multiple models might be active).
 * @returns {Promise<Array>} Array of AI model configurations
 */
export async function getAllActiveAiModels(tenantId = null) {
  const tid = await resolveAiModelTenantId(tenantId);
  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    const out = await Promise.all(
      prows.map(async (p) => {
        try {
          const key = await decryptGlobal(p.api_key_ciphertext, null);
          if (!key) {
            console.warn(`Failed to decrypt platform API key for provider: ${p.provider}`);
            return null;
          }
          return {
            id: p.id,
            provider: String(p.provider || '').toLowerCase(),
            apiKey: key,
            modelName: p.model_name,
            baseURL: p.base_url,
            isActive: true,
            modelVersion: p.updated_at ? new Date(p.updated_at).toISOString() : null
          };
        } catch (e) {
          console.warn('Platform AI model map failed', e?.message);
          return null;
        }
      })
    );
    return out.filter((m) => m != null);
  }

  const [rows] = await pool.query(
    `SELECT ai.id,
            ai.provider,
            ai.api_key,
            ai.model_name,
            ai.base_url,
            ai.is_active,
            ai.updated_at,
            ai.source,
            ai.platform_model_config_id,
            pm.api_key_ciphertext AS platform_api_key_ciphertext,
            pm.billing_input_credits_per_1m,
            pm.billing_output_credits_per_1m
     FROM ai_model_configs ai
     LEFT JOIN platform_ai_model_configs pm
        ON pm.id = ai.platform_model_config_id
       AND pm.is_enabled = 1
     WHERE ai.tenant_id = ? AND ai.is_active = 1
     ORDER BY ai.id ASC`,
    [tid]
  );

  const mapped = await Promise.all(rows.map(async (model) => {
    const decryptedKey = await resolveApiKeyFromAiConfigRow(model, tid);

    if (!decryptedKey) {
      console.warn(`Failed to decrypt API key for provider: ${model.provider}`);
      return null;
    }

    return {
      id: model.id,
      provider: model.provider.toLowerCase(),
      apiKey: decryptedKey,
      modelName: model.model_name,
      baseURL: model.base_url,
      isActive: model.is_active === 1 || model.is_active === true,
      modelVersion: model.updated_at ? new Date(model.updated_at).toISOString() : null
    };
  }));
  return mapped.filter(model => model !== null);
}

/**
 * Check if an active AI model is configured.
 * @returns {Promise<boolean>} True if at least one active AI model exists
 */
export async function hasActiveAiModel(tenantId = null) {
  const tid = await resolveAiModelTenantId(tenantId);
  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    return prows.length > 0;
  }
  const [rows] = await pool.query(
    'SELECT COUNT(*) as count FROM ai_model_configs WHERE tenant_id = ? AND is_active = 1',
    [tid]
  );

  return rows[0].count > 0;
}

/**
 * Resolve AI model by module assignment, then fallback.
 * @param {string} moduleKey - e.g. 'web_ai_chat', 'invoice_parse'
 * @param {Function} fallback - async () => Promise<Object> returning model config
 * @param {string} [errorContext] - for fallback errors
 * @returns {Promise<{ model: Object, fromAssignment: boolean }>}
 */
export async function getAiModelForModule(moduleKey, fallback, _errorContext = 'processing', tenantId = null) {
  if (!moduleKey || typeof moduleKey !== 'string') {
    logger.debug('[getAiModelForModule] No moduleKey, using fallback');
    const model = await fallback();
    return { model, fromAssignment: false };
  }
  const assignment = await getModuleAssignment(moduleKey, tenantId);
  logger.info('[getAiModelForModule] Module assignment lookup', {
    moduleKey,
    tenantId,
    hasAssignment: !!assignment,
    assignmentProvider: assignment?.provider || null,
    assignmentModel: assignment?.modelName || null,
  });
  if (!assignment) {
    logger.info('[getAiModelForModule] No assignment found, using fallback');
    const model = await fallback();
    return { model, fromAssignment: false };
  }
  const tid = await resolveAiModelTenantId(tenantId);
  const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
  if (usePlatform && platformIds.length) {
    const prows = await fetchEnabledPlatformAiModelRows(platformIds);
    const pmatch = (prows || []).find(
      (r) =>
        String(r.provider || '').toLowerCase() === assignment.provider
        && String(r.model_name || '') === String(assignment.modelName)
    );
    if (pmatch) {
      try {
        const model = await mapPlatformRowToModelConfig(pmatch);
        return { model, fromAssignment: true };
      } catch (e) {
        logger.warn('Platform module assignment decrypt failed', { moduleKey, err: e?.message });
      }
    } else {
      logger.warn('Module assignment not in platform selection', { moduleKey, value: `${assignment.provider}::${assignment.modelName}` });
    }
    const model = await fallback();
    return { model, fromAssignment: false };
  }

  const [rows] = await pool.query(
    `SELECT ai.id,
            ai.provider,
            ai.api_key,
            ai.model_name,
            ai.base_url,
            ai.endpoints,
            ai.updated_at,
            ai.source,
            ai.platform_model_config_id,
            pm.api_key_ciphertext AS platform_api_key_ciphertext,
            pm.billing_input_credits_per_1m,
            pm.billing_output_credits_per_1m
     FROM ai_model_configs ai
     LEFT JOIN platform_ai_model_configs pm
        ON pm.id = ai.platform_model_config_id
       AND pm.is_enabled = 1
     WHERE ai.tenant_id = ? AND ai.is_active = 1 AND LOWER(ai.provider) = ? AND ai.model_name = ? LIMIT 1`,
    [tid, assignment.provider, assignment.modelName]
  );
  if (!rows || rows.length === 0) {
    logger.warn('Module assignment config not found or inactive', { moduleKey, value: `${assignment.provider}::${assignment.modelName}` });
    const model = await fallback();
    return { model, fromAssignment: false };
  }
  const row = rows[0];
  const decryptedKey = await resolveApiKeyFromAiConfigRow(row, tid);
  if (!decryptedKey) {
    logger.warn('Module assignment API key decrypt failed', { moduleKey, provider: assignment.provider });
    const model = await fallback();
    return { model, fromAssignment: false };
  }
  const model = {
    id: row.id,
    provider: row.provider.toLowerCase(),
    apiKey: decryptedKey,
    modelName: row.model_name,
    baseURL: pickEndpoint(row, 'openai') || row.base_url,
    modelVersion: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    ...mapBillingFieldsFromRow(row),
  };
  return { model, fromAssignment: true };
}
