/**
 * DOM Fragment Virtualization Cache — bounded LRU+TTL cache for parsed DOM fragment
 * metadata. Avoids reprocessing full DOM on hot-replay and relay loops by keying on
 * `domSourceHash + extractionGoalFingerprint`.
 *
 * Integrates with the existing script cache in `extractionScriptCache.js` and the
 * planner DOM compiler snapshot (`planner-dom-compiler-snapshot.json`).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveAutomationTaskDir } from '../../automation/taskWorkspacePaths.js';

const DEFAULT_MAX_ENTRIES = 128;
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const DEFAULT_MAX_ENTRY_BYTES = 2 * 1024 * 1024;

/** @type {{ hits: number, misses: number, evictions: number }} */
let stats = { hits: 0, misses: 0, evictions: 0 };

export const getDomFragmentCacheStats = () => ({ ...stats });
export const resetDomFragmentCacheStats = () => { stats = { hits: 0, misses: 0, evictions: 0 }; };

const hash = (input) =>
    crypto.createHash('sha256').update(String(input || ''), 'utf8').digest('hex').slice(0, 32);

/**
 * @param {string} domSourceHash
 * @param {string} goalFingerprint
 */
export const buildFragmentCacheKey = (domSourceHash, goalFingerprint) =>
    `${hash(domSourceHash)}_${hash(goalFingerprint)}`;

/**
 * In-memory LRU + TTL cache.
 */
class FragmentLruCache {
    constructor({ maxEntries = DEFAULT_MAX_ENTRIES, ttlMs = DEFAULT_TTL_MS, maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES } = {}) {
        /** @type {Map<string, { value: object, addedAt: number, sizeBytes: number }>} */
        this._map = new Map();
        this._maxEntries = Math.max(1, maxEntries);
        this._ttlMs = Math.max(0, ttlMs);
        this._maxEntryBytes = Math.max(1024, maxEntryBytes);
    }

    get(key) {
        const entry = this._map.get(key);
        if (!entry) {
            stats.misses++;
            return null;
        }
        if (this._ttlMs > 0 && Date.now() - entry.addedAt > this._ttlMs) {
            this._map.delete(key);
            stats.evictions++;
            stats.misses++;
            return null;
        }
        this._map.delete(key);
        this._map.set(key, entry);
        stats.hits++;
        return entry.value;
    }

    set(key, value) {
        const serialized = JSON.stringify(value);
        const sizeBytes = Buffer.byteLength(serialized, 'utf8');
        if (sizeBytes > this._maxEntryBytes) return;
        if (this._map.has(key)) this._map.delete(key);
        while (this._map.size >= this._maxEntries) {
            const oldest = this._map.keys().next().value;
            this._map.delete(oldest);
            stats.evictions++;
        }
        this._map.set(key, { value, addedAt: Date.now(), sizeBytes });
    }

    has(key) {
        const entry = this._map.get(key);
        if (!entry) return false;
        if (this._ttlMs > 0 && Date.now() - entry.addedAt > this._ttlMs) {
            this._map.delete(key);
            stats.evictions++;
            return false;
        }
        return true;
    }

    clear() {
        this._map.clear();
    }

    get size() {
        return this._map.size;
    }
}

const globalCache = new FragmentLruCache();

/**
 * Look up a cached DOM fragment parse result.
 * @param {string} domSourceHash
 * @param {string} goalFingerprint
 * @returns {object|null}
 */
export const lookupDomFragment = (domSourceHash, goalFingerprint) => {
    const key = buildFragmentCacheKey(domSourceHash, goalFingerprint);
    return globalCache.get(key);
};

/**
 * Store a DOM fragment parse result in the cache.
 * @param {string} domSourceHash
 * @param {string} goalFingerprint
 * @param {object} fragment — parsed fragment metadata (llmMarkdownText, domCompilerJson, cleanedHtml, etc.)
 */
export const storeDomFragment = (domSourceHash, goalFingerprint, fragment) => {
    const key = buildFragmentCacheKey(domSourceHash, goalFingerprint);
    globalCache.set(key, fragment);
};

/**
 * Check whether a fragment exists without promoting in the LRU order.
 */
export const hasDomFragment = (domSourceHash, goalFingerprint) => {
    const key = buildFragmentCacheKey(domSourceHash, goalFingerprint);
    return globalCache.has(key);
};

export const clearDomFragmentCache = () => globalCache.clear();

/**
 * Persist the in-memory cache to disk under the workspace for warm-start across restarts.
 * @param {string} workspaceDir
 */
export const flushDomFragmentCacheToDisk = (workspaceDir) => {
    const dir = String(workspaceDir || '').trim();
    if (!dir) return;
    try {
        const cacheDir = path.join(dir, 'automation', 'dom-fragment-cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const entries = [];
        for (const [key, entry] of globalCache._map.entries()) {
            entries.push({ key, ...entry });
        }
        const indexPath = path.join(cacheDir, 'index.json');
        fs.writeFileSync(indexPath, JSON.stringify({ version: 1, entries }, null, 2) + '\n', 'utf8');
    } catch {
        /* non-fatal */
    }
};

/**
 * Restore cache from disk.
 * @param {string} workspaceDir
 */
export const loadDomFragmentCacheFromDisk = (workspaceDir) => {
    const dir = String(workspaceDir || '').trim();
    if (!dir) return;
    try {
        const indexPath = path.join(dir, 'automation', 'dom-fragment-cache', 'index.json');
        if (!fs.existsSync(indexPath)) return;
        const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        if (!data || data.version !== 1 || !Array.isArray(data.entries)) return;
        const now = Date.now();
        for (const entry of data.entries) {
            if (!entry.key || !entry.value) continue;
            if (DEFAULT_TTL_MS > 0 && now - (entry.addedAt || 0) > DEFAULT_TTL_MS) continue;
            globalCache.set(entry.key, entry.value);
        }
    } catch {
        /* non-fatal */
    }
};

export const _testInternals = { FragmentLruCache };
