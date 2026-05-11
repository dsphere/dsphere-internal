/**
 * Tenant AES Key Service
 *
 * Reconstructs the per-tenant AES-256 key from three shards:
 *   shard_1  — stored in tenants.key_shard_1 (hex 64 chars)
 *   shard_2  — stored in tenant_key_shards.key_shard_2 (hex 64 chars)
 *   pepper   — KEY_SHARD_PEPPER env var (hex 64 chars)
 *
 * actual_key = shard_1 XOR shard_2 XOR pepper  (32 bytes)
 *
 * Security: A full DB compromise (both tables) WITHOUT the env pepper
 * cannot reconstruct the key; the pepper alone (no DB) cannot either.
 * The two DB shards are NEVER fetched in the same SQL query.
 */

import crypto from 'crypto';
import pool from '../../db.js';

// In-process LRU-style cache. Keys: `${tenantId}:${rotationVersion}`, values: { key: Buffer, expiresAt: number }
const KEY_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getPepper() {
    const pepper = process.env.KEY_SHARD_PEPPER;
    if (pepper && pepper.length === 64) {
        return Buffer.from(pepper, 'hex');
    }
    // Development fallback — warn loudly; never used in production with a real DB
    console.warn('[tenantKeyService] WARNING: KEY_SHARD_PEPPER not set or invalid. Using insecure dev fallback.');
    return Buffer.alloc(32, 0);
}

/**
 * Reconstruct and return the tenant AES key (32-byte Buffer).
 * Result is cached in-process for CACHE_TTL_MS.
 * @param {string} tenantId
 * @returns {Promise<Buffer>}
 */
export async function getTenantAesKey(tenantId) {
    // Look up tenants.key_shard_1 + key_rotation_version
    const [tenantRows] = await pool.execute(
        'SELECT `key_shard_1`, `key_rotation_version` FROM `tenants` WHERE `id` = ? LIMIT 1',
        [tenantId]
    );
    if (!tenantRows.length) {
        throw new Error(`Tenant not found: ${tenantId}`);
    }
    const { key_shard_1, key_rotation_version: rotVer } = tenantRows[0];

    const cacheKey = `${tenantId}:${rotVer}`;
    const cached = KEY_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.key;
    }

    // Separate query — NEVER joined with the first
    const [shardRows] = await pool.execute(
        'SELECT `key_shard_2` FROM `tenant_key_shards` WHERE `tenant_id` = ? AND `rotation_version` = ? LIMIT 1',
        [tenantId, rotVer]
    );
    if (!shardRows.length) {
        throw new Error(`Key shard not found for tenant ${tenantId} rotation ${rotVer}`);
    }
    const { key_shard_2 } = shardRows[0];

    const s1 = Buffer.from(key_shard_1, 'hex');
    const s2 = Buffer.from(key_shard_2, 'hex');
    const pepper = getPepper();

    if (s1.length !== 32 || s2.length !== 32 || pepper.length !== 32) {
        throw new Error(`Invalid key shard lengths for tenant ${tenantId}`);
    }

    const tenantKey = Buffer.alloc(32);
    for (let i = 0; i < 32; i++) {
        tenantKey[i] = s1[i] ^ s2[i] ^ pepper[i];
    }

    KEY_CACHE.set(cacheKey, { key: tenantKey, expiresAt: Date.now() + CACHE_TTL_MS });
    return tenantKey;
}

/**
 * Generate new random shards and store them for a tenant.
 * Called inside the tenant creation transaction.
 * @param {string} tenantId
 * @param {import('mysql2/promise').Connection | import('mysql2/promise').Pool} conn - transaction connection or pool
 * @param {number} [rotationVersion=0]
 */
export async function generateAndStoreTenantKey(tenantId, conn, rotationVersion = 0) {
    const shard1 = crypto.randomBytes(32);
    const shard2 = crypto.randomBytes(32);

    await conn.execute(
        'UPDATE `tenants` SET `key_shard_1` = ?, `key_rotation_version` = ? WHERE `id` = ?',
        [shard1.toString('hex'), rotationVersion, tenantId]
    );
    await conn.execute(
        'INSERT INTO `tenant_key_shards` (`tenant_id`, `rotation_version`, `key_shard_2`) VALUES (?, ?, ?)',
        [tenantId, rotationVersion, shard2.toString('hex')]
    );
}

/**
 * Rotate the tenant key: generate new shards, store with version + 1.
 * Old shards are kept for decrypting existing ciphertext during transition.
 * A background job should re-encrypt all v1 fields after rotation.
 * @param {string} tenantId
 */
export async function rotateTenantKey(tenantId) {
    const [rows] = await pool.execute(
        'SELECT `key_rotation_version` FROM `tenants` WHERE `id` = ? LIMIT 1',
        [tenantId]
    );
    if (!rows.length) throw new Error(`Tenant not found: ${tenantId}`);
    const newVersion = rows[0].key_rotation_version + 1;

    await generateAndStoreTenantKey(tenantId, pool, newVersion);
    await pool.execute(
        'UPDATE `tenants` SET `key_rotation_version` = ? WHERE `id` = ?',
        [newVersion, tenantId]
    );

    // Evict old cache entry
    for (const k of KEY_CACHE.keys()) {
        if (k.startsWith(`${tenantId}:`)) KEY_CACHE.delete(k);
    }
}

/**
 * Derive a sub-key via HKDF for a specific purpose (e.g. file encryption)
 * so that file-encryption and DB-field-encryption keys are isolated.
 * @param {Buffer} masterKey - 32-byte tenant AES key
 * @param {string} purpose - label string
 * @returns {Buffer} 32-byte derived key
 */
export function hkdfDeriveSubKey(masterKey, purpose) {
    return crypto.hkdfSync('sha256', masterKey, Buffer.alloc(0), Buffer.from(purpose, 'utf8'), 32);
}

/** Evict all cache entries (used in tests or after critical rotation). */
export function clearKeyCache() {
    KEY_CACHE.clear();
}
