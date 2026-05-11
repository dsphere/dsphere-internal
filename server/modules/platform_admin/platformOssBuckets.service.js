/**
 * Operation Platform — catalog of primary OSS buckets (credentials encrypted with global app key).
 */

import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';

const SECRET_PLACEHOLDER = '******';

const mapRowForAdmin = (row) => ({
    id: row.id,
    display_name: row.display_name,
    region: row.region,
    endpoint: row.endpoint,
    bucket: row.bucket,
    is_enabled: Boolean(row.is_enabled),
    sort_order: Number(row.sort_order) || 0,
    access_key_id: SECRET_PLACEHOLDER,
    access_key_secret: SECRET_PLACEHOLDER,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

export async function listPlatformOssBucketsForAdmin() {
    const [rows] = await pool.execute(
        `SELECT id, display_name, region, endpoint, bucket, is_enabled, sort_order, created_at, updated_at
         FROM platform_oss_buckets
         ORDER BY sort_order ASC, id ASC`
    );
    return (rows || []).map(mapRowForAdmin);
}

export async function getPlatformOssBucketByIdForAdmin(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const [rows] = await pool.execute(
        `SELECT id, display_name, region, endpoint, bucket, is_enabled, sort_order, created_at, updated_at
         FROM platform_oss_buckets WHERE id = ? LIMIT 1`,
        [numericId]
    );
    const row = rows?.[0];
    return row ? mapRowForAdmin(row) : null;
}

/**
 * Single bucket for Operation Platform drawer — includes decrypted access keys (OP admin routes only).
 * @returns {Promise<object|null>}
 */
export async function getPlatformOssBucketByIdWithSecrets(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const [rows] = await pool.execute(
        `SELECT id, display_name, region, endpoint, bucket, is_enabled, sort_order,
                access_key_id_ciphertext, access_key_secret_ciphertext, created_at, updated_at
         FROM platform_oss_buckets WHERE id = ? LIMIT 1`,
        [numericId]
    );
    const row = rows?.[0];
    if (!row) return null;
    const accessKeyId = await decrypt(row.access_key_id_ciphertext, null);
    const accessKeySecret = await decrypt(row.access_key_secret_ciphertext, null);
    return {
        id: row.id,
        display_name: row.display_name,
        region: row.region,
        endpoint: row.endpoint,
        bucket: row.bucket,
        is_enabled: Boolean(row.is_enabled),
        sort_order: Number(row.sort_order) || 0,
        access_key_id: accessKeyId || '',
        access_key_secret: accessKeySecret || '',
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

/**
 * @param {object} payload
 * @param {string} payload.display_name
 * @param {string} payload.region
 * @param {string} [payload.endpoint]
 * @param {string} payload.bucket
 * @param {string} payload.access_key_id
 * @param {string} payload.access_key_secret
 * @param {boolean} [payload.is_enabled]
 * @param {number} [payload.sort_order]
 */
export async function createPlatformOssBucket(payload = {}) {
    const displayName = String(payload.display_name || '').trim();
    const region = String(payload.region || '').trim() || 'oss-cn-hangzhou';
    const endpoint = payload.endpoint != null && String(payload.endpoint).trim() !== ''
        ? String(payload.endpoint).trim()
        : null;
    const bucket = String(payload.bucket || '').trim();
    const accessKeyId = String(payload.access_key_id || '').trim();
    const accessKeySecret = String(payload.access_key_secret || '').trim();
    if (!displayName) throw new Error('display_name is required');
    if (!bucket) throw new Error('bucket is required');
    if (!accessKeyId || !accessKeySecret) throw new Error('access_key_id and access_key_secret are required');

    const isEnabled = payload.is_enabled !== false;
    const sortOrder = Number.isFinite(Number(payload.sort_order)) ? Math.floor(Number(payload.sort_order)) : 0;

    const akCipher = await encrypt(accessKeyId, null);
    const skCipher = await encrypt(accessKeySecret, null);

    const [result] = await pool.execute(
        `INSERT INTO platform_oss_buckets
            (display_name, region, endpoint, bucket, access_key_id_ciphertext, access_key_secret_ciphertext, is_enabled, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [displayName, region, endpoint, bucket, akCipher, skCipher, isEnabled ? 1 : 0, sortOrder]
    );
    const insertId = result?.insertId;
    return insertId ? getPlatformOssBucketByIdForAdmin(insertId) : null;
}

/**
 * Secret fields: omit or send SECRET_PLACEHOLDER to leave unchanged.
 */
export async function updatePlatformOssBucket(id, payload = {}) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) throw new Error('Invalid id');

    const [existingRows] = await pool.execute(
        `SELECT id, access_key_id_ciphertext, access_key_secret_ciphertext FROM platform_oss_buckets WHERE id = ? LIMIT 1`,
        [numericId]
    );
    const existing = existingRows?.[0];
    if (!existing) throw new Error('Bucket not found');

    const fields = [];
    const vals = [];

    if (payload.display_name != null) {
        const v = String(payload.display_name).trim();
        if (!v) throw new Error('display_name cannot be empty');
        fields.push('display_name = ?');
        vals.push(v);
    }
    if (payload.region != null) {
        const v = String(payload.region).trim() || 'oss-cn-hangzhou';
        fields.push('region = ?');
        vals.push(v);
    }
    if (payload.endpoint !== undefined) {
        const raw = payload.endpoint;
        const v = raw != null && String(raw).trim() !== '' ? String(raw).trim() : null;
        fields.push('endpoint = ?');
        vals.push(v);
    }
    if (payload.bucket != null) {
        const v = String(payload.bucket).trim();
        if (!v) throw new Error('bucket cannot be empty');
        fields.push('bucket = ?');
        vals.push(v);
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

    if (payload.access_key_id != null && String(payload.access_key_id).trim() !== ''
        && String(payload.access_key_id).trim() !== SECRET_PLACEHOLDER) {
        const akCipher = await encrypt(String(payload.access_key_id).trim(), null);
        fields.push('access_key_id_ciphertext = ?');
        vals.push(akCipher);
    }
    if (payload.access_key_secret != null && String(payload.access_key_secret).trim() !== ''
        && String(payload.access_key_secret).trim() !== SECRET_PLACEHOLDER) {
        const skCipher = await encrypt(String(payload.access_key_secret).trim(), null);
        fields.push('access_key_secret_ciphertext = ?');
        vals.push(skCipher);
    }

    if (!fields.length) {
        return getPlatformOssBucketByIdForAdmin(numericId);
    }

    fields.push('updated_at = NOW()');
    await pool.execute(
        `UPDATE platform_oss_buckets SET ${fields.join(', ')} WHERE id = ?`,
        [...vals, numericId]
    );
    return getPlatformOssBucketByIdForAdmin(numericId);
}

export async function setPlatformOssBucketEnabled(id, isEnabled) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) throw new Error('Invalid id');
    await pool.execute(
        'UPDATE platform_oss_buckets SET is_enabled = ?, updated_at = NOW() WHERE id = ?',
        [isEnabled ? 1 : 0, numericId]
    );
    return getPlatformOssBucketByIdForAdmin(numericId);
}

/** Catalog for tenant dropdown — no secrets. */
export async function listEnabledPlatformOssBucketsCatalog() {
    const [rows] = await pool.execute(
        `SELECT id, display_name AS name, region, endpoint, bucket, sort_order
         FROM platform_oss_buckets
         WHERE is_enabled = 1
         ORDER BY sort_order ASC, id ASC`
    );
    return rows || [];
}

export async function assertPlatformOssBucketEnabled(id) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId) || numericId <= 0) return false;
    const [rows] = await pool.execute(
        'SELECT id FROM platform_oss_buckets WHERE id = ? AND is_enabled = 1 LIMIT 1',
        [numericId]
    );
    return Boolean(rows?.[0]);
}

export { SECRET_PLACEHOLDER };
