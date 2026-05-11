/**
 * Operation Platform Deterministic AES Email Encryption
 *
 * Emails are encrypted with AES-256-CBC using a fixed IV derived from the key,
 * so the same normalized email always produces the same ciphertext. This allows
 * DB equality lookups (WHERE email_encrypted = ?) without storing plaintext.
 *
 * Key material lives in operation_platform_config.email_aes_key (hex-encoded).
 * If absent on first use, a fresh key is auto-generated and stored.
 */

import crypto from 'crypto';
import pool from '../../db.js';

const CONFIG_KEY_NAME = 'email_aes_key';
const CACHE_TTL_MS = 10 * 60 * 1000;

let _cachedKeyHex = null;
let _cacheExpiresAt = 0;

/**
 * Derive a deterministic 16-byte IV from the AES key.
 * Same key → same IV → same ciphertext for same plaintext.
 * @param {string} keyHex
 * @returns {Buffer}
 */
function deriveIv(keyHex) {
    return crypto.createHash('sha256').update(Buffer.from(keyHex, 'hex')).digest().subarray(0, 16);
}

/**
 * Load AES key from DB. Auto-generates and stores if absent.
 * @returns {Promise<string>} hex-encoded 32-byte key
 */
export async function getOpPlatformAesKey() {
    if (_cachedKeyHex && Date.now() < _cacheExpiresAt) return _cachedKeyHex;

    const [rows] = await pool.execute(
        'SELECT `value` FROM `operation_platform_config` WHERE `key_name` = ? LIMIT 1',
        [CONFIG_KEY_NAME]
    );

    if (rows.length) {
        _cachedKeyHex = rows[0].value;
        _cacheExpiresAt = Date.now() + CACHE_TTL_MS;
        return _cachedKeyHex;
    }

    // Auto-generate on first call
    const newKeyHex = crypto.randomBytes(32).toString('hex');
    await pool.execute(
        'INSERT INTO `operation_platform_config` (`key_name`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = `value`',
        [CONFIG_KEY_NAME, newKeyHex]
    );
    const [rows2] = await pool.execute(
        'SELECT `value` FROM `operation_platform_config` WHERE `key_name` = ? LIMIT 1',
        [CONFIG_KEY_NAME]
    );
    if (!rows2.length) throw new Error('Failed to read operation platform AES key after insert');
    _cachedKeyHex = rows2[0].value;
    _cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return _cachedKeyHex;
}

/** Normalize an email address before encryption. */
export function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

/**
 * Deterministically encrypt a normalized email.
 * @param {string} email - plaintext email
 * @returns {Promise<string>} hex-encoded ciphertext
 */
export async function encryptEmail(email) {
    const keyHex = await getOpPlatformAesKey();
    return encryptEmailWithKey(email, keyHex);
}

/**
 * Encrypt email synchronously given a hex key (used in migrations).
 * @param {string} email
 * @param {string} keyHex
 * @returns {string} hex-encoded ciphertext
 */
export function encryptEmailWithKey(email, keyHex) {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const iv = deriveIv(keyHex);
    const normalized = normalizeEmail(email);
    const cipher = crypto.createCipheriv('aes-256-cbc', keyBuf, iv);
    const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
    return encrypted.toString('hex');
}

/**
 * Decrypt a hex-encoded ciphertext back to plaintext email.
 * @param {string} encryptedHex
 * @returns {Promise<string>} plaintext email
 */
export async function decryptEmail(encryptedHex) {
    const keyHex = await getOpPlatformAesKey();
    const keyBuf = Buffer.from(keyHex, 'hex');
    const iv = deriveIv(keyHex);
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuf, iv);
    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedHex, 'hex')),
        decipher.final(),
    ]);
    return decrypted.toString('utf8');
}

/** Evict cached key (for tests or key rotation). */
export function clearOpPlatformKeyCache() {
    _cachedKeyHex = null;
    _cacheExpiresAt = 0;
}
