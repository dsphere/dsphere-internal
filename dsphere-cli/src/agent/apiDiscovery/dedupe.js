/**
 * Deduplicate captured HTTP rows by method + origin + pathname (query stripped for key).
 */

const norm = (s) => String(s || '').trim();

export const dedupeKeyForEntry = (entry) => {
    const method = norm(entry?.method).toUpperCase() || 'GET';
    let pathname = '';
    let origin = '';
    try {
        const u = new URL(String(entry?.url || ''));
        origin = u.origin;
        pathname = u.pathname;
    } catch {
        pathname = String(entry?.url || '');
    }
    return `${method} ${origin}${pathname}`;
};

/**
 * Keeps the entry with larger body / more recent index last-wins.
 * @param {object[]} entries
 * @returns {object[]}
 */
export const dedupeCandidates = (entries) => {
    const map = new Map();
    for (const e of entries || []) {
        const k = dedupeKeyForEntry(e);
        const prev = map.get(k);
        if (!prev || (Number(e.bodyLength) || 0) >= (Number(prev.bodyLength) || 0)) {
            map.set(k, e);
        }
    }
    return [...map.values()];
};
