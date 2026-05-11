/**
 * Normalize legacy `system_settings` secret blobs to v1 tenant AES ciphertext.
 * Used by knex migrations when moving EAV values into wide tables.
 */

/**
 * @param {string|Buffer|null|undefined} stored
 * @param {string} tenantId
 * @param {function(string, string|null): Promise<string>} decryptFn
 * @returns {Promise<string>}
 */
export async function migratePlainCredential(stored, tenantId, decryptFn) {
  if (stored == null || stored === '') return '';
  const s = String(stored);
  let out = await decryptFn(s, tenantId);
  if (out === s && s.includes(':')) {
    out = await decryptFn(s, null);
  }
  return out || '';
}
