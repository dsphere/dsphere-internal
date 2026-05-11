/**
 * Operation Platform — global AI model catalog (API key encrypted with global app key, tenantId = null).
 */

import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';

const SECRET_PLACEHOLDER = '******';

const mapRowForAdmin = (row) => {
    if (!row) return null;
    const hasKey = Boolean(row.api_key_ciphertext && String(row.api_key_ciphertext).length > 0);
    return {
        id: row.id,
        display_name: row.display_name,
        provider: row.provider,
        model_name: row.model_name,
        base_url: row.base_url,
        billing_input_credits_per_1m: Number(row.billing_input_credits_per_1m || 0),
        billing_output_credits_per_1m: Number(row.billing_output_credits_per_1m || 0),
        is_enabled: Boolean(row.is_enabled),
        sort_order: Number(row.sort_order) || 0,
        api_key: SECRET_PLACEHOLDER,
        has_key: hasKey,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
};

export async function listPlatformAiModelConfigsForAdmin() {
    const [rows] = await pool.execute(
        `SELECT id, display_name, provider, model_name, base_url,
                billing_input_credits_per_1m, billing_output_credits_per_1m,
                is_enabled, sort_order, api_key_ciphertext, created_at, updated_at
         FROM platform_ai_model_configs
         ORDER BY sort_order ASC, id ASC`
    );
    return (rows || []).map((r) => mapRowForAdmin(r));
}

export async function getPlatformAiModelConfigByIdForAdmin(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const [rows] = await pool.execute(
        `SELECT id, display_name, provider, model_name, base_url,
                billing_input_credits_per_1m, billing_output_credits_per_1m,
                is_enabled, sort_order, api_key_ciphertext, created_at, updated_at
         FROM platform_ai_model_configs WHERE id = ? LIMIT 1`,
        [numericId]
    );
    return rows?.[0] ? mapRowForAdmin(rows[0]) : null;
}

export async function getPlatformAiModelConfigByIdWithSecrets(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const [rows] = await pool.execute(
        `SELECT id, display_name, provider, model_name, base_url,
                billing_input_credits_per_1m, billing_output_credits_per_1m,
                is_enabled, sort_order, api_key_ciphertext, created_at, updated_at
         FROM platform_ai_model_configs WHERE id = ? LIMIT 1`,
        [numericId]
    );
    const row = rows?.[0];
    if (!row) return null;
    const plain = row.api_key_ciphertext ? (await decrypt(row.api_key_ciphertext, null)) || '' : '';
    return {
        id: row.id,
        display_name: row.display_name,
        provider: row.provider,
        model_name: row.model_name,
        base_url: row.base_url,
        billing_input_credits_per_1m: Number(row.billing_input_credits_per_1m || 0),
        billing_output_credits_per_1m: Number(row.billing_output_credits_per_1m || 0),
        is_enabled: Boolean(row.is_enabled),
        sort_order: Number(row.sort_order) || 0,
        api_key: plain,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

/**
 * @param {object} payload
 */
export async function createPlatformAiModelConfig(payload = {}) {
    const displayName = String(payload.display_name || '').trim();
    const provider = String(payload.provider || '').trim().toLowerCase();
    const modelName = String(payload.model_name || payload.modelName || '').trim();
    const baseUrl = payload.base_url != null && String(payload.base_url).trim() !== '' ? String(payload.base_url).trim() : null;
    const apiKey = String(payload.api_key || payload.apiKey || '').trim();
    const billingInputCreditsPer1m = Number(payload.billing_input_credits_per_1m ?? payload.billingInputCreditsPer1m ?? 0);
    const billingOutputCreditsPer1m = Number(payload.billing_output_credits_per_1m ?? payload.billingOutputCreditsPer1m ?? 0);
    if (!displayName) throw new Error('display_name is required');
    if (!provider) throw new Error('provider is required');
    if (!modelName) throw new Error('model_name is required');
    if (!apiKey) throw new Error('api_key is required');
    if (!Number.isFinite(billingInputCreditsPer1m) || billingInputCreditsPer1m < 0) {
        throw new Error('billing_input_credits_per_1m must be a non-negative number');
    }
    if (!Number.isFinite(billingOutputCreditsPer1m) || billingOutputCreditsPer1m < 0) {
        throw new Error('billing_output_credits_per_1m must be a non-negative number');
    }

    const isEnabled = payload.is_enabled !== false;
    const sortOrder = Number.isFinite(Number(payload.sort_order)) ? Math.floor(Number(payload.sort_order)) : 0;

    const keyCipher = await encrypt(apiKey, null);

    const [result] = await pool.execute(
        `INSERT INTO platform_ai_model_configs
            (display_name, provider, model_name, base_url, api_key_ciphertext,
             billing_input_credits_per_1m, billing_output_credits_per_1m, is_enabled, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            displayName,
            provider,
            modelName,
            baseUrl,
            keyCipher,
            billingInputCreditsPer1m,
            billingOutputCreditsPer1m,
            isEnabled ? 1 : 0,
            sortOrder,
        ]
    );
    const insertId = result?.insertId;
    return insertId ? getPlatformAiModelConfigByIdForAdmin(insertId) : null;
}

export async function updatePlatformAiModelConfig(id, payload = {}) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) throw new Error('Invalid id');

    const [existingRows] = await pool.execute(
        'SELECT id, api_key_ciphertext FROM platform_ai_model_configs WHERE id = ? LIMIT 1',
        [numericId]
    );
    if (!existingRows?.[0]) throw new Error('Model not found');

    const fields = [];
    const vals = [];

    if (payload.display_name != null) {
        const v = String(payload.display_name).trim();
        if (!v) throw new Error('display_name cannot be empty');
        fields.push('display_name = ?');
        vals.push(v);
    }
    if (payload.provider != null) {
        const v = String(payload.provider).trim().toLowerCase();
        if (!v) throw new Error('provider cannot be empty');
        fields.push('provider = ?');
        vals.push(v);
    }
    if (payload.model_name != null || payload.modelName != null) {
        const v = String(payload.model_name ?? payload.modelName ?? '').trim();
        if (!v) throw new Error('model_name cannot be empty');
        fields.push('model_name = ?');
        vals.push(v);
    }
    if (payload.base_url !== undefined) {
        const raw = payload.base_url;
        const v = raw != null && String(raw).trim() !== '' ? String(raw).trim() : null;
        fields.push('base_url = ?');
        vals.push(v);
    }
    if (payload.billing_input_credits_per_1m !== undefined || payload.billingInputCreditsPer1m !== undefined) {
        const n = Number(payload.billing_input_credits_per_1m ?? payload.billingInputCreditsPer1m);
        if (!Number.isFinite(n) || n < 0) throw new Error('billing_input_credits_per_1m must be a non-negative number');
        fields.push('billing_input_credits_per_1m = ?');
        vals.push(n);
    }
    if (payload.billing_output_credits_per_1m !== undefined || payload.billingOutputCreditsPer1m !== undefined) {
        const n = Number(payload.billing_output_credits_per_1m ?? payload.billingOutputCreditsPer1m);
        if (!Number.isFinite(n) || n < 0) throw new Error('billing_output_credits_per_1m must be a non-negative number');
        fields.push('billing_output_credits_per_1m = ?');
        vals.push(n);
    }
    if (payload.is_enabled !== undefined) {
        fields.push('is_enabled = ?');
        vals.push(payload.is_enabled ? 1 : 0);
    }
    if (payload.sort_order !== undefined) {
        const n = Number(payload.sort_order);
        if (!Number.isFinite(n)) throw new Error('sort_order must be a number');
        fields.push('sort_order = ?');
        vals.push(Math.floor(n));
    }
    const rawKey = payload.api_key ?? payload.apiKey;
    if (rawKey != null && String(rawKey).trim() !== '' && String(rawKey).trim() !== SECRET_PLACEHOLDER) {
        const keyCipher = await encrypt(String(rawKey).trim(), null);
        fields.push('api_key_ciphertext = ?');
        vals.push(keyCipher);
    }

    if (!fields.length) {
        return getPlatformAiModelConfigByIdForAdmin(numericId);
    }

    fields.push('updated_at = NOW()');
    await pool.execute(
        `UPDATE platform_ai_model_configs SET ${fields.join(', ')} WHERE id = ?`,
        [...vals, numericId]
    );
    return getPlatformAiModelConfigByIdForAdmin(numericId);
}

export async function setPlatformAiModelConfigEnabled(id, isEnabled) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) throw new Error('Invalid id');
    await pool.execute(
        'UPDATE platform_ai_model_configs SET is_enabled = ?, updated_at = NOW() WHERE id = ?',
        [isEnabled ? 1 : 0, numericId]
    );
    return getPlatformAiModelConfigByIdForAdmin(numericId);
}

/** Catalog for tenant settings merge — no secrets. */
export async function listEnabledPlatformAiModelsCatalog() {
    const [rows] = await pool.execute(
        `SELECT id, display_name, provider, model_name, base_url,
                billing_input_credits_per_1m, billing_output_credits_per_1m,
                is_enabled, sort_order
         FROM platform_ai_model_configs
         WHERE is_enabled = 1
         ORDER BY sort_order ASC, id ASC`
    );
    return (rows || []).map((r) => ({
        id: r.id,
        name: r.display_name,
        provider: r.provider,
        model_name: r.model_name,
        base_url: r.base_url,
        billing_input_credits_per_1m: Number(r.billing_input_credits_per_1m || 0),
        billing_output_credits_per_1m: Number(r.billing_output_credits_per_1m || 0),
        is_enabled: Boolean(r.is_enabled),
        sort_order: Number(r.sort_order) || 0,
    }));
}

export async function assertPlatformAiModelConfigEnabled(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return false;
    const [rows] = await pool.execute(
        'SELECT id FROM platform_ai_model_configs WHERE id = ? AND is_enabled = 1 LIMIT 1',
        [numericId]
    );
    return Boolean(rows?.[0]);
}

export { SECRET_PLACEHOLDER };
