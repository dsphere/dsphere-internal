/**
 * Per-Tenant Auth Signing Key Service
 *
 * Derives unique signing keys for each tenant using HKDF from the tenant's
 * master AES key (reconstructed from shard_1 XOR shard_2 XOR pepper).
 *
 * Purpose labels ensure cryptographic isolation between different use cases:
 *   - 'session-signing-v1' for web session cookies
 *   - 'mobile-signing-v1' for mobile access tokens
 *
 * Security model:
 *   - Each tenant gets unique signing keys derived from their unique shards
 *   - DB breach without KEY_SHARD_PEPPER env cannot derive keys
 *   - Env leak without DB shards cannot derive keys
 *   - Separate HKDF labels ensure session and mobile keys are independent
 */

import { getTenantAesKey, hkdfDeriveSubKey } from '../tenant_keys/tenantKeyService.js';

const KEY_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Get the tenant-specific signing key for session cookies.
 * @param {string} tenantId
 * @returns {Promise<Buffer>} 32-byte derived key
 */
export async function getTenantSessionSigningKey(tenantId) {
    return deriveTenantSigningKey(tenantId, 'session-signing-v1');
}

/**
 * Get the tenant-specific signing key for mobile access tokens.
 * @param {string} tenantId
 * @returns {Promise<Buffer>} 32-byte derived key
 */
export async function getTenantMobileSigningKey(tenantId) {
    return deriveTenantSigningKey(tenantId, 'mobile-signing-v1');
}

/**
 * Derive a signing key for a specific tenant and purpose.
 * Results are cached in-process for CACHE_TTL_MS.
 * @param {string} tenantId
 * @param {string} purpose - HKDF info label
 * @returns {Promise<Buffer>} 32-byte derived key
 */
async function deriveTenantSigningKey(tenantId, purpose) {
    if (!tenantId) {
        throw new Error('tenantId is required for tenant signing key derivation');
    }

    const cacheKey = `${tenantId}:${purpose}`;
    const cached = KEY_CACHE.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.key;
    }

    const masterKey = await getTenantAesKey(tenantId);
    const derivedKey = hkdfDeriveSubKey(masterKey, purpose);

    KEY_CACHE.set(cacheKey, {
        key: derivedKey,
        expiresAt: Date.now() + CACHE_TTL_MS
    });

    return derivedKey;
}

/**
 * Clear all cached signing keys.
 * Used in tests or after critical key rotation events.
 */
export function clearSigningKeyCache() {
    KEY_CACHE.clear();
}

/**
 * Evict cached signing keys for a specific tenant.
 * Called after tenant key rotation.
 * @param {string} tenantId
 */
export function evictTenantSigningKeys(tenantId) {
    for (const key of KEY_CACHE.keys()) {
        if (key.startsWith(`${tenantId}:`)) {
            KEY_CACHE.delete(key);
        }
    }
}
