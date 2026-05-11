/**
 * API Key Encryption/Decryption Utility
 *
 * Ciphertext version formats:
 *   v0 (legacy): raw hex — hardcoded scryptSync key + static zero IV (weak!)
 *     DEPRECATED: Only for backward-compatible decryption of existing v0 data.
 *     New encryptions must NOT use v0.
 *   v1 (tenant): "v1:ivHex:cipherHex" — per-tenant AES key + random IV per encrypt
 *
 * All new encryptions produce v1 format (tenantId required).
 * v0 decryption is supported for backward compatibility only.
 */

import crypto from 'crypto';
import { getTenantAesKey } from '../modules/tenant_keys/tenantKeyService.js';

const ALGORITHM = 'aes-256-cbc';

// Legacy v0 key — DEPRECATED. Only used for backward-compatible decryption of existing v0 ciphertext.
// Never use for new encryptions.
const LEGACY_KEY = crypto.scryptSync('dsphere-secret-key-v1', 'salt', 32);
const LEGACY_IV = Buffer.alloc(16, 0); // static zero IV (weakness acknowledged; v0 only)

/**
 * Encrypt an API key / credential for storage.
 * Produces v1 format with tenantId. tenantId is REQUIRED.
 * @param {string} plainText
 * @param {string} tenantId - Required for new encryptions
 * @returns {Promise<string|null>}
 */
export const encryptApiKey = async (plainText, tenantId = null) => {
    if (!plainText) return null;
    if (!tenantId) {
        console.error('[apiKeyEncryption] tenantId is required for new encryptions. Use v1 format.');
        return null;
    }
    try {
        const key = await getTenantAesKey(tenantId);
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(plainText, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return `v1:${iv.toString('hex')}:${encrypted}`;
    } catch (error) {
        console.error('[apiKeyEncryption] encrypt failed:', error.message);
        return null;
    }
};

/**
 * Decrypt an encrypted API key / credential.
 * Auto-detects v0 vs v1 format.
 * @param {string} encryptedText
 * @param {string|null} [tenantId] - Required for v1 ciphertext.
 * @returns {Promise<string|null>}
 */
export const decryptApiKey = async (encryptedText, tenantId = null) => {
    if (!encryptedText) return null;
    try {
        if (encryptedText.startsWith('v1:')) {
            if (!tenantId) {
                console.error('[apiKeyEncryption] tenantId is required for v1 decryption.');
                return null;
            }
            const parts = encryptedText.slice(3).split(':');
            if (parts.length < 2) throw new Error('Malformed v1 ciphertext');
            const iv = Buffer.from(parts.shift(), 'hex');
            const cipherHex = parts.join(':');
            const key = await getTenantAesKey(tenantId);
            const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
            let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
            decrypted += decipher.final('utf8');
            return decrypted;
        }
        // v0 legacy: raw hex with zero IV — DEPRECATED, only for backward compatibility
        console.warn('[apiKeyEncryption] Decrypting legacy v0 ciphertext. Consider re-encrypting with v1.');
        const decipher = crypto.createDecipheriv(ALGORITHM, LEGACY_KEY, LEGACY_IV);
        let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (error) {
        console.error('[apiKeyEncryption] decrypt failed:', error.message);
        return null;
    }
};

/**
 * Check whether a stored ciphertext is in legacy v0 format (needs re-encryption).
 * @param {string} value
 * @returns {boolean}
 */
export const isLegacyApiKeyCiphertext = (value) => {
    return !!value && !value.startsWith('v1:');
};
