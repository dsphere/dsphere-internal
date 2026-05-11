/**
 * Navigator Plan Cache — LRU cache for planner responses keyed by page fingerprint.
 *
 * Caches AI planner responses so identical page states can skip the LLM call.
 * Invalidation: entries are evicted on verify failure or TTL expiry.
 */
import crypto from 'node:crypto';

const MAX_ENTRIES = 64;
const MAX_AGE_MS = 300_000;

/** @type {Map<string, { response: object, cachedAt: number }>} */
const cache = new Map();

const hashKey = (url, target, domHtml, actionCandidates = []) => {
    const skeleton = String(domHtml || '').replace(/>([^<]*)</g, '><').slice(0, 50_000);
    const candidateDigest = Array.isArray(actionCandidates)
        ? actionCandidates
            .slice(0, 20)
            .map((item) => [
                String(item?.candidateId || '').trim(),
                String(item?.kind || '').trim(),
                String(item?.label || '').trim().toLowerCase(),
                String(item?.selectorHint || '').trim().toLowerCase()
            ].join(':'))
            .join('|')
        : '';
    const raw = `${String(url || '').trim()}|${String(target || '').trim()}|${skeleton}|${candidateDigest}`;
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 32);
};

const touchLru = (key, entry) => {
    cache.delete(key);
    cache.set(key, entry);
};

const evictOldestIfNeeded = () => {
    if (cache.size < MAX_ENTRIES) return;
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [key, entry] of cache) {
        if (entry.cachedAt < oldestTime) {
            oldestTime = entry.cachedAt;
            oldestKey = key;
        }
    }
    if (oldestKey) cache.delete(oldestKey);
};

/**
 * Look up a cached plan response.
 * @returns {object|null} The cached plan response, or null on miss.
 */
export const lookupCachedPlan = (url, target, domHtml, actionCandidates = []) => {
    const key = hashKey(url, target, domHtml, actionCandidates);
    const entry = cache.get(key);
    if (!entry) return null;
    if ((Date.now() - entry.cachedAt) >= MAX_AGE_MS) {
        cache.delete(key);
        return null;
    }
    touchLru(key, entry);
    return { ...entry.response, planCacheHit: true };
};

/**
 * Store a plan response in the cache.
 */
export const storePlanResponse = (url, target, domHtml, response, actionCandidates = []) => {
    if (!response) return;
    const key = hashKey(url, target, domHtml, actionCandidates);
    evictOldestIfNeeded();
    touchLru(key, { response: { ...response }, cachedAt: Date.now() });
};

/**
 * Invalidate (evict) a cached plan for the given page state.
 * Called when verification fails to prevent reusing a bad plan.
 */
export const invalidateCachedPlan = (url, target, domHtml, actionCandidates = []) => {
    const key = hashKey(url, target, domHtml, actionCandidates);
    cache.delete(key);
};

/**
 * Clear all cached plans (useful for testing).
 */
export const clearPlanCache = () => {
    cache.clear();
};

/**
 * Current cache size (useful for diagnostics).
 */
export const planCacheSize = () => cache.size;
