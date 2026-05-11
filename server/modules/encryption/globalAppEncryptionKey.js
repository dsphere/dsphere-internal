/**
 * DB-backed AES-256 global key for v0 ciphertext (encrypt(text, null) and legacy sync helpers).
 * Stored in operation_platform_config; auto-generated on first use. No ENCRYPTION_KEY env.
 */

import crypto from 'crypto';
import pool from '../../db.js';

const KEY_NAME = 'global_app_aes_key_hex';
const CACHE_TTL_MS = 10 * 60 * 1000;

let _cachedBuf = null;
let _cacheExpiresAt = 0;
/** Set by warmGlobalEncryptionKeyCache — required for encryptSync/decryptSync */
let _syncMirrorBuf = null;

/**
 * @returns {Promise<Buffer>} 32-byte AES key
 */
export async function getGlobalAppAesKeyBuffer() {
    if (_cachedBuf && Date.now() < _cacheExpiresAt) {
        return _cachedBuf;
    }

    const [rows] = await pool.execute(
        'SELECT `value` FROM `operation_platform_config` WHERE `key_name` = ? LIMIT 1',
        [KEY_NAME]
    );

    if (rows.length) {
        const hex = String(rows[0].value || '').trim();
        if (hex.length === 64) {
            _cachedBuf = Buffer.from(hex, 'hex');
            _cacheExpiresAt = Date.now() + CACHE_TTL_MS;
            return _cachedBuf;
        }
    }

    const newHex = crypto.randomBytes(32).toString('hex');
    await pool.execute(
        'INSERT INTO `operation_platform_config` (`key_name`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = `value`',
        [KEY_NAME, newHex]
    );
    const [rows2] = await pool.execute(
        'SELECT `value` FROM `operation_platform_config` WHERE `key_name` = ? LIMIT 1',
        [KEY_NAME]
    );
    if (!rows2.length) {
        throw new Error('Failed to read global_app_aes_key_hex after insert');
    }
    const hex2 = String(rows2[0].value || '').trim();
    if (hex2.length !== 64) {
        throw new Error('global_app_aes_key_hex has invalid length');
    }
    _cachedBuf = Buffer.from(hex2, 'hex');
    _cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return _cachedBuf;
}

/**
 * Load global key into memory for encryptSync/decryptSync. Call once after DB is available (server listen).
 */
export async function warmGlobalEncryptionKeyCache() {
    _syncMirrorBuf = await getGlobalAppAesKeyBuffer();
    return _syncMirrorBuf;
}

/**
 * @returns {Buffer}
 */
export function getGlobalAppAesKeyBufferSync() {
    if (!_syncMirrorBuf) {
        throw new Error(
            '[encryption] Global key not loaded: call warmGlobalEncryptionKeyCache() after database is ready'
        );
    }
    return _syncMirrorBuf;
}

/** @internal tests */
export function clearGlobalAppEncryptionKeyCache() {
    _cachedBuf = null;
    _cacheExpiresAt = 0;
    _syncMirrorBuf = null;
}
