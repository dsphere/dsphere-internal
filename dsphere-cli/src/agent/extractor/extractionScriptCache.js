/**
 * Persistent disk cache for Code Planner extraction scripts (markdown extractors).
 * Keyed by URL pattern + goal + layout fingerprint; optional fuzzy match on markdown structure.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../../config.js';
import { computeMarkdownSimilarity } from './pageFingerprint.js';
import { pushCacheEntry } from '../../memory/memoryCacheSync.js';

const normalize = (value) => String(value || '').trim();

const CONSECUTIVE_FAIL_MAX = 3;
const FUZZY_SIM_THRESHOLD = 0.75;

/** @type {{ hits: number, misses: number, writes: number, fuzzyHits: number }} */
let sessionStats = { hits: 0, misses: 0, writes: 0, fuzzyHits: 0 };

export const resetExtractionScriptCacheSessionStats = () => {
    sessionStats = { hits: 0, misses: 0, writes: 0, fuzzyHits: 0 };
};

export const getExtractionScriptCacheSessionStats = () => ({ ...sessionStats });

const bump = (field) => {
    if (Object.prototype.hasOwnProperty.call(sessionStats, field)) {
        sessionStats[field] += 1;
    }
};

const resolveWorkspaceRoot = (workspaceDir = '') => {
    const raw = normalize(workspaceDir) || normalize(config.workspaceDir);
    return raw || path.join(process.cwd(), '.runner-workspace');
};

export const resolveExtractionScriptCacheDir = (workspaceDir = '') => path.join(
    resolveWorkspaceRoot(workspaceDir),
    '.dsphere',
    '.memory',
    'extraction-script-cache'
);

/**
 * @param {{ urlPatternKey: string, goalHash: string, layoutFingerprint: string }} fingerprint
 * @returns {string} 24-char hex cache key
 */
export const computeCacheKey = (fingerprint) => {
    const raw = `${fingerprint.urlPatternKey}|${fingerprint.goalHash}|${fingerprint.layoutFingerprint}`;
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 24);
};

const isEntryUsable = (entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const cf = Number(entry.consecutiveFailures || 0);
    return cf < CONSECUTIVE_FAIL_MAX && normalize(entry.script).length > 0;
};

const matchesExactFingerprint = (entry, fp) => (
    entry.urlPatternKey === fp.urlPatternKey
    && entry.goalHash === fp.goalHash
    && entry.layoutFingerprint === fp.layoutFingerprint
);

/**
 * @param {object} fingerprint — from buildPageFingerprint
 * @param {string} workspaceDir
 * @returns {{ script: string, cacheKey: string, columns?: string[], fromFuzzy?: boolean }|null}
 */
export const lookupCachedScript = (fingerprint, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    if (!root) {
        bump('misses');
        return null;
    }
    const dir = resolveExtractionScriptCacheDir(root);
    if (!fs.existsSync(dir)) {
        bump('misses');
        return null;
    }
    const key = computeCacheKey(fingerprint);
    const exactPath = path.join(dir, `${key}.json`);
    try {
        if (fs.existsSync(exactPath)) {
            const raw = fs.readFileSync(exactPath, 'utf8');
            const entry = JSON.parse(raw);
            if (isEntryUsable(entry) && matchesExactFingerprint(entry, fingerprint)) {
                bump('hits');
                return {
                    script: String(entry.script || ''),
                    cacheKey: key,
                    columns: Array.isArray(entry.columns) ? entry.columns : undefined,
                    fromFuzzy: false
                };
            }
        }
    } catch { /* miss */ }

    /** @type {{ score: number, entry: object, fileKey: string }|null} */
    let best = null;
    try {
        const names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
        for (const name of names) {
            let entry;
            try {
                entry = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
            } catch {
                continue;
            }
            if (!isEntryUsable(entry)) continue;
            if (entry.urlPatternKey !== fingerprint.urlPatternKey || entry.goalHash !== fingerprint.goalHash) continue;
            if (entry.layoutFingerprint === fingerprint.layoutFingerprint) continue;
            const storedTokens = Array.isArray(entry.markdownSigTokens) ? entry.markdownSigTokens : [];
            const score = computeMarkdownSimilarity(storedTokens, fingerprint.markdownSigTokens);
            if (score < FUZZY_SIM_THRESHOLD) continue;
            if (!best || score > best.score) {
                best = { score, entry, fileKey: name.replace(/\.json$/i, '') };
            }
        }
    } catch { /* no fuzzy */ }

    if (best?.entry?.script) {
        bump('hits');
        bump('fuzzyHits');
        return {
            script: String(best.entry.script || ''),
            cacheKey: best.fileKey,
            columns: Array.isArray(best.entry.columns) ? best.entry.columns : undefined,
            fromFuzzy: true
        };
    }

    bump('misses');
    return null;
};

/**
 * @param {{
 *   fingerprint: object,
 *   script: string,
 *   columns?: string[],
 *   validationStats?: object
 * }} opts
 * @param {string} workspaceDir
 */
export const writeCachedScript = ({
    fingerprint,
    script = '',
    columns = [],
    validationStats = null
} = {}, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    if (!root || !fingerprint || typeof fingerprint !== 'object') return null;
    const text = normalize(script);
    if (!text) return null;

    const dir = resolveExtractionScriptCacheDir(root);
    fs.mkdirSync(dir, { recursive: true });
    const cacheKey = computeCacheKey(fingerprint);
    const filePath = path.join(dir, `${cacheKey}.json`);

    let prev = {};
    if (fs.existsSync(filePath)) {
        try {
            prev = JSON.parse(fs.readFileSync(filePath, 'utf8') || '{}');
        } catch {
            prev = {};
        }
    }

    const payload = {
        cacheKey,
        urlPatternKey: fingerprint.urlPatternKey,
        layoutFingerprint: fingerprint.layoutFingerprint,
        markdownSignature: fingerprint.markdownSignature,
        markdownSigTokens: Array.isArray(fingerprint.markdownSigTokens) ? fingerprint.markdownSigTokens : [],
        goalHash: fingerprint.goalHash,
        script: text,
        columns: Array.isArray(columns) ? columns.map((c) => normalize(c)).filter(Boolean).slice(0, 64) : [],
        validationStats: validationStats && typeof validationStats === 'object' ? validationStats : null,
        successCount: Math.max(0, Number(prev.successCount || 0)) + 1,
        failCount: Math.max(0, Number(prev.failCount || 0)),
        consecutiveFailures: 0,
        createdAt: normalize(prev.createdAt) || new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    bump('writes');
    void pushCacheEntry({
        cacheType: 'extraction-script-cache',
        cacheKey,
        payloadJson: payload,
        successCount: payload.successCount,
        failCount: payload.failCount,
        sourceUrl: payload.urlPatternKey || null,
        targetLabel: payload.goalHash || null
    }).catch(() => null);
    return { cacheKey, filePath };
};

/**
 * Update hit/fail counters after executing a cached script.
 * @param {string} cacheKey
 * @param {boolean} success
 * @param {string} workspaceDir
 */
export const recordScriptOutcome = (cacheKey, success, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    const key = normalize(cacheKey);
    if (!root || !key) return;
    const filePath = path.join(resolveExtractionScriptCacheDir(root), `${key}.json`);
    if (!fs.existsSync(filePath)) return;
    try {
        const entry = JSON.parse(fs.readFileSync(filePath, 'utf8') || '{}');
        if (!entry || typeof entry !== 'object') return;
        if (success) {
            entry.successCount = Math.max(0, Number(entry.successCount || 0)) + 1;
            entry.consecutiveFailures = 0;
        } else {
            entry.failCount = Math.max(0, Number(entry.failCount || 0)) + 1;
            entry.consecutiveFailures = Math.max(0, Number(entry.consecutiveFailures || 0)) + 1;
        }
        entry.updatedAt = new Date().toISOString();
        fs.writeFileSync(filePath, `${JSON.stringify(entry, null, 2)}\n`, 'utf8');
    } catch { /* ignore */ }
};
