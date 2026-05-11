/**
 * In-memory DOM snapshot cache for extension planStep (per bridge taskSessionId).
 * Invalidated when the bridge task completes or fails.
 */

const cache = new Map();

/**
 * Canonical URL match — keep aligned with extension `normalizePageUrlForMatch` in taskRunner.js.
 * @param {string} raw
 * @returns {string}
 */
export const normalizePageUrlForPlannerDomCache = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
        const u = new URL(s);
        if (!/^https?:$/i.test(u.protocol)) {
            return s.split('#')[0];
        }
        u.hash = '';
        u.hostname = u.hostname.toLowerCase();
        let path = u.pathname;
        if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
        u.pathname = path || '/';
        const sorted = new URLSearchParams();
        const keys = [...new Set([...u.searchParams.keys()])].sort((a, b) => a.localeCompare(b));
        for (const k of keys) {
            const vals = u.searchParams.getAll(k).sort((a, b) => String(a).localeCompare(String(b)));
            for (const v of vals) sorted.append(k, v);
        }
        const q = sorted.toString();
        return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`;
    } catch {
        return s.split('#')[0];
    }
};

/**
 * @param {string} taskSessionId
 * @param {{ urlNorm: string, domHtml: string, domHtmlSegments?: string[], domLlmStructuredText?: string, domSnapshotMeta?: object }} entry
 */
export const storeExtensionPlannerDom = (taskSessionId, entry) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return;
    const domHtml = String(entry?.domHtml || '').trim();
    if (!domHtml) return;
    const urlNorm = String(entry?.urlNorm || '').trim();
    if (!urlNorm) return;
    const domHtmlSegments = Array.isArray(entry?.domHtmlSegments) && entry.domHtmlSegments.length > 1
        ? entry.domHtmlSegments.map((s) => String(s ?? ''))
        : undefined;
    const domLlmStructuredText = String(entry?.domLlmStructuredText || '').trim() || undefined;
    cache.set(id, {
        urlNorm,
        domHtml,
        domHtmlSegments,
        domLlmStructuredText,
        domSnapshotMeta: entry?.domSnapshotMeta && typeof entry.domSnapshotMeta === 'object'
            ? entry.domSnapshotMeta
            : {},
        updatedAt: Date.now()
    });
};

/**
 * @param {string} taskSessionId
 * @param {string} pageUrlRaw
 * @returns {{ urlNorm: string, domHtml: string, domHtmlSegments?: string[], domLlmStructuredText?: string, domSnapshotMeta: object } | null}
 */
export const getExtensionPlannerDom = (taskSessionId, pageUrlRaw) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return null;
    const row = cache.get(id);
    if (!row) return null;
    const want = normalizePageUrlForPlannerDomCache(pageUrlRaw);
    if (!want || row.urlNorm !== want) return null;
    return {
        urlNorm: row.urlNorm,
        domHtml: row.domHtml,
        domHtmlSegments: Array.isArray(row.domHtmlSegments) ? row.domHtmlSegments : undefined,
        domLlmStructuredText: row.domLlmStructuredText ? String(row.domLlmStructuredText) : undefined,
        domSnapshotMeta: row.domSnapshotMeta && typeof row.domSnapshotMeta === 'object' ? row.domSnapshotMeta : {}
    };
};

/**
 * @param {string} taskSessionId
 */
export const invalidateExtensionPlannerDom = (taskSessionId) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return;
    cache.delete(id);
};

/** @test-only */
export const __plannerDomCacheTestOnly = {
    reset() {
        cache.clear();
    },
    size() {
        return cache.size;
    }
};
