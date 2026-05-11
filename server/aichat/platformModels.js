/**
 * Platform AI model functions - handles platform model configuration.
 */

import pool from '../db.js';
import { decrypt as decryptGlobal } from '../encryption.js';
import { decryptApiKey } from '../utils/apiKeyEncryption.js';
import { createAiLogger } from './logger.js';
import { normalizeAiSource as _normalizeAiSource, isPlatformRefRow } from './modelUtils.js';

const _logger = createAiLogger('platform-models');

/**
 * Get tenant AI mode and platform model IDs.
 * @returns {Promise<{ usePlatform: boolean, platformIds: number[] }>}
 */
export async function getTenantAiModeAndPlatformIds(tid) {
  const tenantId = String(tid || '').trim();
  if (!tenantId) return { usePlatform: false, platformIds: [] };
  try {
    const [rows] = await pool.query(
      'SELECT ai_models_mode, ai_platform_model_ids FROM tenant_ai_settings WHERE tenant_id = ? LIMIT 1',
      [tenantId]
    );
    const row = rows?.[0];
    if (!row) return { usePlatform: false, platformIds: [] };
    const mode = String(row.ai_models_mode || 'custom').trim().toLowerCase();
    if (mode !== 'platform') return { usePlatform: false, platformIds: [] };
    const raw = row.ai_platform_model_ids;
    let ids = [];
    if (Array.isArray(raw)) {
      ids = raw.map((x) => Math.floor(Number(x))).filter((n) => n > 0);
    } else if (raw != null && String(raw).trim() !== '') {
      try {
        const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(p)) ids = p.map((x) => Math.floor(Number(x))).filter((n) => n > 0);
      } catch { /* empty */ }
    }
    return { usePlatform: true, platformIds: ids };
  } catch {
    return { usePlatform: false, platformIds: [] };
  }
}

/**
 * Fetch enabled platform AI model rows.
 * @param {number[]} platformIds
 * @returns {Promise<object[]>} DB rows from platform_ai_model_configs
 */
export async function fetchEnabledPlatformAiModelRows(platformIds) {
  const ids = (platformIds || []).map((x) => Math.floor(Number(x))).filter((n) => n > 0);
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT id, provider, api_key_ciphertext, model_name, base_url,
            billing_input_credits_per_1m, billing_output_credits_per_1m,
            updated_at, sort_order, is_enabled
     FROM platform_ai_model_configs
     WHERE is_enabled = 1 AND id IN (${ph})
     ORDER BY sort_order ASC, id ASC`,
    ids
  );
  return rows || [];
}

/**
 * Map platform row to model config.
 * @param {object} row
 * @returns {Promise<object>} Same shape as getActiveAiModel / getAllActiveAiModels entries
 */
export async function mapPlatformRowToModelConfig(row) {
  const key = await decryptGlobal(row.api_key_ciphertext, null);
  if (!key) {
    throw new Error('Failed to decrypt platform AI model API key');
  }
  return {
    id: row.id,
    provider: String(row.provider || '').toLowerCase(),
    apiKey: key,
    modelName: row.model_name,
    baseURL: row.base_url,
    modelVersion: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    _source: 'platform',
    platformModelConfigId: row.id != null ? Number(row.id) : null,
    billingInputCreditsPer1mTokens: Number(row.billing_input_credits_per_1m || 0),
    billingOutputCreditsPer1mTokens: Number(row.billing_output_credits_per_1m || 0),
  };
}

/**
 * Resolve API key from AI config row (handles both platform and custom sources).
 */
export async function resolveApiKeyFromAiConfigRow(row, tenantIdResolved) {
  if (!row) return '';
  if (isPlatformRefRow(row)) {
    const ciphertext = row.platform_api_key_ciphertext || row.api_key_ciphertext || '';
    return ciphertext ? ((await decryptGlobal(ciphertext, null)) || '') : '';
  }
  const encrypted = row.api_key;
  return encrypted ? ((await decryptApiKey(encrypted, tenantIdResolved)) || '') : '';
}
