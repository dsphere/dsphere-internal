/**
 * Safe `decodeURIComponent` for `x-user-name` / `x-user-role` / `x-user-roles` values.
 * - Percent-encoded UTF-8 (session injection or tests) → decoded string
 * - Already plain UTF-8 (after `decodeIdentityHeadersAfterSession` or ASCII tests) → unchanged when decode throws
 *
 * @param {unknown} value
 * @returns {string}
 */
export function safeDecodeIdentityHeader(value) {
    if (value == null || value === '') return '';
    const s = typeof value === 'string' ? value : String(value);
    try {
        return decodeURIComponent(s);
    } catch {
        return s;
    }
}
