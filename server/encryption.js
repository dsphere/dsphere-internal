/**
 * Application Data Encryption (AES-256-CBC)
 *
 * Ciphertext version formats:
 *   v0 (legacy): "ivHex:cipherHex"        — global DB-backed key (operation_platform_config)
 *   v1 (tenant):  "v1:ivHex:cipherHex"    — per-tenant AES key via tenantKeyService
 *
 * New encryptions always produce v1 when tenantId is supplied.
 *
 * Global key: see modules/encryption/globalAppEncryptionKey.js (no ENCRYPTION_KEY env).
 */

import crypto from 'crypto';
import dotenv from 'dotenv';
import { getTenantAesKey } from './modules/tenant_keys/tenantKeyService.js';
import {
    getGlobalAppAesKeyBuffer,
    getGlobalAppAesKeyBufferSync,
    warmGlobalEncryptionKeyCache,
} from './modules/encryption/globalAppEncryptionKey.js';

dotenv.config();

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;

export { warmGlobalEncryptionKeyCache };

/**
 * Encrypt text.
 * @param {string} text
 * @param {string|null} [tenantId] - When provided, uses tenant AES key (v1 format).
 * @returns {Promise<string>}
 */
export const encrypt = async (text, tenantId = null) => {
    if (!text) return text;
    try {
        const key = tenantId ? await getTenantAesKey(tenantId) : await getGlobalAppAesKeyBuffer();
        const iv = crypto.randomBytes(IV_LENGTH);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(text);
        encrypted = Buffer.concat([encrypted, cipher.final()]);
        const payload = `${iv.toString('hex')}:${encrypted.toString('hex')}`;
        return tenantId ? `v1:${payload}` : payload;
    } catch (error) {
        console.error('[encryption] encrypt failed:', error);
        return text;
    }
};

/**
 * Decrypt text.
 * @param {string} text - Ciphertext (v0 or v1 format)
 * @param {string|null} [tenantId] - Required for v1 ciphertext.
 * @returns {Promise<string>}
 */
export const decrypt = async (text, tenantId = null) => {
    if (!text) return text;
    if (!text.includes(':')) return text; // legacy plain text

    try {
        let key;
        let payload;

        if (text.startsWith('v1:')) {
            if (!tenantId) {
                console.warn('[encryption] v1 ciphertext requires tenantId — using global key');
                key = await getGlobalAppAesKeyBuffer();
            } else {
                key = await getTenantAesKey(tenantId);
            }
            payload = text.slice(3); // strip "v1:"
        } else {
            key = await getGlobalAppAesKeyBuffer();
            payload = text;
        }

        const parts = payload.split(':');
        const iv = Buffer.from(parts.shift(), 'hex');
        const encryptedText = Buffer.from(parts.join(':'), 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        let decrypted = decipher.update(encryptedText);
        decrypted = Buffer.concat([decrypted, decipher.final()]);
        return decrypted.toString();
    } catch {
        return text; // return original on error to prevent data loss
    }
};

/**
 * Synchronous v0-compatible encrypt (used by legacy callers). Does NOT support tenant keys.
 * Requires warmGlobalEncryptionKeyCache() after DB is ready.
 * @deprecated Use async encrypt(text, tenantId) instead.
 */
export const encryptSync = (text) => {
    if (!text) return text;
    try {
        const key = getGlobalAppAesKeyBufferSync();
        const iv = crypto.randomBytes(IV_LENGTH);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(text);
        encrypted = Buffer.concat([encrypted, cipher.final()]);
        return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
    } catch (error) {
        console.error('[encryption] encryptSync failed:', error);
        return text;
    }
};

/**
 * Synchronous v0-compatible decrypt (for legacy callers).
 * @deprecated Use async decrypt(text, tenantId) instead.
 */
export const decryptSync = (text) => {
    if (!text) return text;
    if (!text.includes(':')) return text;
    const payload = text.startsWith('v1:') ? text.slice(3) : text;
    try {
        const key = getGlobalAppAesKeyBufferSync();
        const parts = payload.split(':');
        const iv = Buffer.from(parts.shift(), 'hex');
        const encryptedText = Buffer.from(parts.join(':'), 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        let decrypted = decipher.update(encryptedText);
        decrypted = Buffer.concat([decrypted, decipher.final()]);
        return decrypted.toString();
    } catch {
        return text;
    }
};
