/**
 * In-memory LRU-style cache for `compileDom` keyed by HTML content hash + compile options.
 * Reduces repeated full cheerio pipelines during relay retries, crawl phases, and hot-replay.
 *
 * On cache miss the compilation runs in a worker thread (via compileDomInThread) so
 * the main event loop stays responsive for I/O-bound work (bridge messages, WS frames).
 * Falls back to in-process compilation if the worker fails.
 */

import crypto from 'node:crypto';
import { compileDom as compileDomRaw } from './pipeline.js';
import { compileDomInThread } from './compileDomInThread.js';

const MAX_ENTRIES = 32;
const MAX_AGE_MS = 300_000;
const THREAD_HTML_MIN_BYTES = 4_096;

/** @type {Map<string, { result: object, cachedAt: number }>} */
const cache = new Map();

export const hashHtmlContent = (html) => (
    crypto.createHash('sha256').update(String(html ?? ''), 'utf8').digest('hex').slice(0, 32)
);

/**
 * @param {string} html
 * @param {{ profile?: string, scoreThreshold?: number }} [options]
 */
const VALID_PROFILES = ['minimal', 'balanced', 'aggressive', 'navigate'];

const cacheKeyFor = (html, options = {}) => {
    const profile = VALID_PROFILES.includes(String(options.profile || '').trim().toLowerCase())
        ? String(options.profile).trim().toLowerCase()
        : 'balanced';
    const th = options.scoreThreshold !== undefined && options.scoreThreshold !== null
        ? String(options.scoreThreshold)
        : '';
    return `${hashHtmlContent(html)}|${profile}|${th}`;
};

const touchLru = (key, value) => {
    cache.delete(key);
    cache.set(key, value);
};

const evictOldestIfNeeded = () => {
    if (cache.size < MAX_ENTRIES) return;
    let oldestKey = null;
    let oldestAt = Infinity;
    for (const [k, v] of cache.entries()) {
        if (v.cachedAt < oldestAt) {
            oldestAt = v.cachedAt;
            oldestKey = k;
        }
    }
    if (oldestKey != null) cache.delete(oldestKey);
};

/**
 * Run compilation — prefer worker thread for large HTML payloads,
 * fall back to in-process if the worker errors.
 */
const compileWithFallback = async (html, options) => {
    const useThread = Buffer.byteLength(String(html || ''), 'utf8') >= THREAD_HTML_MIN_BYTES;
    if (useThread) {
        try {
            return await compileDomInThread(html, options);
        } catch {
            // Worker failed (timeout, OOM, unsupported env) — fall through
        }
    }
    return compileDomRaw(html, options);
};

/**
 * Same contract as `compileDom` plus optional `cacheHit?: boolean`.
 *
 * @param {string} html
 * @param {{ profile?: 'minimal'|'balanced'|'aggressive'|'navigate', scoreThreshold?: number }} [options]
 */
export const compileDomCached = async (html, options = {}) => {
    const key = cacheKeyFor(html, options);
    const now = Date.now();
    const existing = cache.get(key);
    if (existing && (now - existing.cachedAt) < MAX_AGE_MS) {
        touchLru(key, existing);
        return { ...existing.result, cacheHit: true };
    }
    const result = await compileWithFallback(html, options);
    evictOldestIfNeeded();
    const entry = { result, cachedAt: now };
    touchLru(key, entry);
    return { ...result, cacheHit: false };
};

/**
 * Compile the same HTML for multiple profiles in a single logical pass.
 * Each profile is individually cached; this avoids redundant HTML parsing
 * when the source is identical (e.g. `html === navHtml`).
 *
 * @param {string} html
 * @param {string[]} profiles - e.g. ['balanced', 'navigate']
 * @returns {Promise<Record<string, object>>} keyed by profile name
 */
export const compileDomMultiProfile = async (html, profiles) => {
    const results = {};
    const uncachedProfiles = [];
    const now = Date.now();

    for (const profile of profiles) {
        const key = cacheKeyFor(html, { profile });
        const existing = cache.get(key);
        if (existing && (now - existing.cachedAt) < MAX_AGE_MS) {
            touchLru(key, existing);
            results[profile] = { ...existing.result, cacheHit: true };
        } else {
            uncachedProfiles.push(profile);
        }
    }

    if (uncachedProfiles.length > 0) {
        const compiled = await Promise.all(
            uncachedProfiles.map(profile => compileWithFallback(html, { profile }))
        );
        for (let i = 0; i < uncachedProfiles.length; i++) {
            const profile = uncachedProfiles[i];
            const result = compiled[i];
            const key = cacheKeyFor(html, { profile });
            evictOldestIfNeeded();
            touchLru(key, { result, cachedAt: now });
            results[profile] = { ...result, cacheHit: false };
        }
    }

    return results;
};

export const clearCompileCache = () => {
    cache.clear();
};

export const compileCacheStats = () => ({
    size: cache.size,
    maxEntries: MAX_ENTRIES,
    maxAgeMs: MAX_AGE_MS
});
