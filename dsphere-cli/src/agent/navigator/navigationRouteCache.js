/**
 * Persistent disk cache for browser-navigator navigation routes.
 * Keyed by start URL pattern + target description + optional URL pattern hint.
 * Routes are invalidated after 3 consecutive replay failures.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../../config.js';
import { pushCacheEntry } from '../../memory/memoryCacheSync.js';

const normalize = (value) => String(value || '').trim();
const clampLocatorText = (value, max = 240) => normalize(value).slice(0, max);

const CONSECUTIVE_FAIL_MAX = 3;

/** @type {{ hits: number, misses: number, writes: number }} */
let sessionStats = { hits: 0, misses: 0, writes: 0 };

export const resetNavigationRouteCacheStats = () => {
    sessionStats = { hits: 0, misses: 0, writes: 0 };
};

export const getNavigationRouteCacheStats = () => ({ ...sessionStats });

const bump = (field) => {
    if (Object.prototype.hasOwnProperty.call(sessionStats, field)) {
        sessionStats[field] += 1;
    }
};

const resolveWorkspaceRoot = (workspaceDir = '') => {
    const raw = normalize(workspaceDir) || normalize(config.workspaceDir);
    return raw || path.join(process.cwd(), '.runner-workspace');
};

export const resolveNavigationRouteCacheDir = (workspaceDir = '') => path.join(
    resolveWorkspaceRoot(workspaceDir),
    '.dsphere',
    '.memory',
    'navigation-route-cache'
);

/**
 * Build a stable cache key from start URL domain, target description, and optional URL pattern.
 * @param {{ startUrl: string, target: string, targetPattern?: string }} opts
 * @returns {string} 24-char hex cache key
 */
export const computeRouteCacheKey = ({ startUrl = '', target = '', targetPattern = '' }) => {
    let urlKey = '';
    try {
        const parsed = new URL(startUrl);
        urlKey = `${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
    } catch {
        urlKey = normalize(startUrl);
    }
    const raw = [
        urlKey.toLowerCase(),
        normalize(target).toLowerCase(),
        normalize(targetPattern).toLowerCase()
    ].join('|');
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 24);
};

const isEntryUsable = (entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const cf = Number(entry.consecutiveFailures || 0);
    return cf < CONSECUTIVE_FAIL_MAX && Array.isArray(entry.route) && entry.route.length > 0;
};

const extractUrlDomain = (startUrl) => {
    try {
        const parsed = new URL(startUrl);
        return `${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase();
    } catch {
        return normalize(startUrl).toLowerCase();
    }
};

/**
 * Minimum Jaccard-like keyword overlap between donor and current target
 * required for prefix reuse.  Prevents cross-workflow matches like
 * "create customer" donating to "create sales project".
 */
const MIN_PREFIX_TARGET_SIMILARITY = 0.3;

const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g;
const STOP_WORDS = new Set([
    'a', 'an', 'the', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'and', 'or',
    'is', 'are', 'was', 'were', 'be', 'been', 'do', 'does', 'did',
    'http', 'https', 'localhost', 'www', 'com', 'cn', 'named', 'called',
    '中', '的', '在', '了', '一个', '把', '和', '是', '用', '为',
]);

const extractKeywords = (text) => {
    const s = normalize(text).toLowerCase();
    const cjkChars = s.match(CJK_RE) || [];
    const latin = s
        .replace(CJK_RE, ' ')
        .replace(/https?:\/\/[^\s]+/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
    return new Set([...latin, ...cjkChars]);
};

const targetSimilarity = (a, b) => {
    const setA = extractKeywords(a);
    const setB = extractKeywords(b);
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const w of setA) {
        if (setB.has(w)) intersection++;
    }
    return intersection / Math.min(setA.size, setB.size);
};

// Action types that always carry user-supplied / context-dependent data.
const FILTER_ACTION_TYPES = new Set(['type', 'fill', 'input', 'setvalue', 'paste']);

// Action types that are always structural navigation.
const RAW_ACTION_TYPES = new Set(['goto', 'navigate', 'scroll', 'wait']);

/**
 * Detect whether a CSS selector targets a specific named item rather than a
 * structural UI element.  Matches patterns like:
 *   :has-text("2026 春节")   text="Submit"   [title="..."]   [aria-label="..."]
 *   td >> "keyword"          'quoted literal'
 */
const selectorLooksContentDependent = (selector) => {
    const s = String(selector || '').trim();
    if (!s) return false;
    if (/has-text\s*\(/i.test(s)) return true;
    if (/text\s*=/i.test(s)) return true;
    if (/\[\s*(?:aria-label|title|alt|placeholder)\s*[~|^$*]?=\s*['"][^'"]{2,}/i.test(s)) return true;
    if (/>>\s*['"]/.test(s)) return true;
    // Quoted CJK / multi-word content literals embedded in selector (not single tag names)
    if (/['"][^'"]*[\u4e00-\u9fff\u3000-\u303f]/.test(s)) return true;
    return false;
};

/**
 * Classify a cached route step as 'raw' (replay as-is) or 'filter' (re-plan at replay time).
 *
 * Priority: explicit `step.category` from planner > action-type heuristic.
 * @param {{ action?: { type?: string, selector?: string, text?: string }, category?: string }} step
 * @returns {'raw'|'filter'}
 */
export const classifyStepCategory = (step) => {
    const explicit = String(step?.category || '').trim().toLowerCase();
    if (explicit === 'filter') return 'filter';
    if (explicit === 'navigation' || explicit === 'raw') return 'raw';

    const actionType = String(step?.action?.type || '').trim().toLowerCase();
    if (FILTER_ACTION_TYPES.has(actionType)) return 'filter';
    if (RAW_ACTION_TYPES.has(actionType)) return 'raw';

    // click / click_xy / press — check selector for content-dependent patterns
    if ((actionType === 'click' || actionType === 'click_xy') && selectorLooksContentDependent(step?.action?.selector)) {
        return 'filter';
    }

    return 'raw';
};

/**
 * Sanitize a route for caching. Filter steps are kept as markers (category='filter')
 * with sensitive text/value fields stripped. Raw steps get category='raw'.
 */
const sanitizeRouteForCache = (route) => {
    const sanitizeLocator = (locatorRaw, action = {}) => {
        const inLocator = locatorRaw && typeof locatorRaw === 'object' ? locatorRaw : {};
        const primarySelector = clampLocatorText(inLocator.primarySelector || action.selector, 240);
        const selectorHints = [];
        const hintsRaw = [
            ...(Array.isArray(inLocator.selectorHints) ? inLocator.selectorHints : []),
            ...(Array.isArray(inLocator.selectorFragments) ? inLocator.selectorFragments : []),
            primarySelector
        ];
        for (const raw of hintsRaw) {
            const hint = clampLocatorText(raw, 240);
            if (!hint || selectorHints.includes(hint)) continue;
            selectorHints.push(hint);
            if (selectorHints.length >= 8) break;
        }
        const locator = {
            version: 1,
            primarySelector,
            selectorHints,
            tag: clampLocatorText(inLocator.tag, 60),
            role: clampLocatorText(inLocator.role, 80),
            name: clampLocatorText(inLocator.name, 120),
            textSnippet: clampLocatorText(inLocator.textSnippet, 160),
            href: clampLocatorText(inLocator.href, 240),
            testId: clampLocatorText(inLocator.testId, 120),
            ariaLabel: clampLocatorText(inLocator.ariaLabel, 120),
            title: clampLocatorText(inLocator.title, 120),
            placeholder: clampLocatorText(inLocator.placeholder, 120)
        };
        const hasData = Boolean(
            locator.primarySelector
            || locator.selectorHints.length > 0
            || locator.name
            || locator.textSnippet
            || locator.ariaLabel
            || locator.testId
            || locator.href
        );
        return hasData ? locator : null;
    };

    const sanitizeFilterParams = (rawParams = []) => {
        if (!Array.isArray(rawParams)) return [];
        return rawParams
            .map((raw, index) => {
                if (!raw || typeof raw !== 'object') return null;
                const id = clampLocatorText(raw.id || `param_${index + 1}`, 128);
                if (!id) return null;
                const kindRaw = normalize(raw.kind).toLowerCase();
                const kind = kindRaw === 'text_input' || kindRaw === 'select_option' || kindRaw === 'toggle'
                    ? kindRaw
                    : 'text_input';
                const name = clampLocatorText(raw.name, 160);
                const defaultValueRaw = normalize(raw.defaultValue);
                const defaultValue = defaultValueRaw ? defaultValueRaw.slice(0, 500) : '';
                const defaultBool = typeof raw.defaultBool === 'boolean'
                    ? raw.defaultBool
                    : null;
                const paramIndex = Number.isFinite(Number(raw.paramIndex))
                    ? Math.max(0, Math.floor(Number(raw.paramIndex)))
                    : index;
                return {
                    id,
                    kind,
                    ...(name ? { name } : {}),
                    ...(defaultValue ? { defaultValue } : {}),
                    ...(defaultBool !== null ? { defaultBool } : {}),
                    paramIndex,
                    replaceable: raw.replaceable !== false
                };
            })
            .filter(Boolean)
            .slice(0, 80);
    };

    if (!Array.isArray(route)) return [];
    return route.map((step) => {
        const cat = classifyStepCategory(step);
        const action = { ...step.action };
        // Always strip sensitive text/value from cached actions
        delete action.text;
        delete action.value;
        const locator = sanitizeLocator(action.locator, action);
        if (locator) action.locator = locator;
        else delete action.locator;
        const filterParams = sanitizeFilterParams(step?.filterParams);
        return {
            ...step,
            action,
            category: cat,
            ...(filterParams.length > 0 ? { filterParams } : {})
        };
    });
};

/**
 * Look up a cached navigation route.
 * @param {{ startUrl: string, target: string, targetPattern?: string }} opts
 * @param {string} workspaceDir
 * @returns {{ route: object[], finalUrl: string, cacheKey: string, prefixOnly?: boolean }|null}
 */
export const lookupCachedRoute = (opts, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    if (!root) {
        bump('misses');
        return null;
    }
    const dir = resolveNavigationRouteCacheDir(root);
    if (!fs.existsSync(dir)) {
        bump('misses');
        return null;
    }

    // 1. Exact match — fastest path
    const key = computeRouteCacheKey(opts);
    const filePath = path.join(dir, `${key}.json`);
    try {
        if (fs.existsSync(filePath)) {
            const raw = fs.readFileSync(filePath, 'utf8');
            const entry = JSON.parse(raw);
            if (isEntryUsable(entry)) {
                bump('hits');
                return {
                    route: entry.route,
                    finalUrl: normalize(entry.finalUrl),
                    cacheKey: key
                };
            }
        }
    } catch { /* miss */ }

    // 2. Prefix match — scan all routes for the same domain
    const prefix = findBestPrefixRoute(opts, dir);
    if (prefix) {
        bump('hits');
        return prefix;
    }

    bump('misses');
    return null;
};

const MIN_PREFIX_STEPS = 1;

/**
 * Scan all cached route files for the same startUrl domain and find the one
 * whose action sequence shares the longest prefix with what this new target
 * might need. Since we don't know the new target's steps yet, we compare
 * routes that start from the same domain — the shared prefix represents
 * common navigation steps (e.g. login → dashboard → section).
 *
 * Returns the longest usable prefix (≥ MIN_PREFIX_STEPS, < full route length)
 * so the PEV loop can continue from the divergence point.
 */
const findBestPrefixRoute = (opts, cacheDir) => {
    const domain = extractUrlDomain(opts.startUrl);
    if (!domain) return null;

    let bestEntry = null;
    let bestPrefixLen = 0;
    let bestSim = 0;
    let bestKey = '';

    let files;
    try {
        files = fs.readdirSync(cacheDir).filter((f) => f.endsWith('.json'));
    } catch {
        return null;
    }

    for (const file of files) {
        try {
            const raw = fs.readFileSync(path.join(cacheDir, file), 'utf8');
            const entry = JSON.parse(raw);
            if (!isEntryUsable(entry)) continue;
            if (extractUrlDomain(entry.startUrl) !== domain) continue;
            // Skip if this is the same target (already tried as exact match and failed usability)
            if (normalize(entry.target).toLowerCase() === normalize(opts.target).toLowerCase()
                && normalize(entry.targetPattern).toLowerCase() === normalize(opts.targetPattern || '').toLowerCase()) {
                continue;
            }

            // Require minimum keyword overlap so unrelated workflows don't cross-match
            const sim = targetSimilarity(entry.target, opts.target);
            if (sim < MIN_PREFIX_TARGET_SIMILARITY) continue;

            const candidateLen = entry.route.length;
            if (candidateLen <= MIN_PREFIX_STEPS) continue;

            // Drop the last step only when it is target-specific (filter).
            // If the last step is structural (raw), keep the full route so
            // generic actions like "click submit button" are still replayed.
            const lastCat = classifyStepCategory(entry.route[candidateLen - 1]);
            const prefixLen = lastCat === 'filter' ? candidateLen - 1 : candidateLen;

            // Prefer higher similarity first, then longer prefix as tiebreaker.
            // A highly similar donor (e.g. same workflow, different parameter)
            // should win over a longer but less relevant route.
            const isBetter = bestEntry === null
                || sim > bestSim
                || (sim === bestSim && prefixLen > bestPrefixLen);
            if (isBetter) {
                bestPrefixLen = prefixLen;
                bestSim = sim;
                bestEntry = entry;
                bestKey = file.replace(/\.json$/, '');
            }
        } catch { /* skip corrupt entries */ }
    }

    if (!bestEntry || bestPrefixLen < MIN_PREFIX_STEPS) return null;

    return {
        route: bestEntry.route.slice(0, bestPrefixLen),
        finalUrl: bestEntry.route[bestPrefixLen - 1]?.resultUrl || '',
        cacheKey: bestKey,
        prefixOnly: true,
        fullDonorRoute: bestEntry.route,
        donorTarget: normalize(bestEntry.target)
    };
};

/**
 * Write a successful navigation route to cache.
 * @param {{
 *   startUrl: string, target: string, targetPattern?: string,
 *   route: object[], finalUrl: string
 * }} opts
 * @param {string} workspaceDir
 */
export const writeCachedRoute = ({
    startUrl = '',
    target = '',
    targetPattern = '',
    route = [],
    finalUrl = ''
} = {}, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    if (!root || !Array.isArray(route) || route.length === 0) return null;

    const sanitized = sanitizeRouteForCache(route);
    if (sanitized.length === 0) return null;

    const dir = resolveNavigationRouteCacheDir(root);
    fs.mkdirSync(dir, { recursive: true });
    const cacheKey = computeRouteCacheKey({ startUrl, target, targetPattern });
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
        startUrl: normalize(startUrl),
        target: normalize(target),
        targetPattern: normalize(targetPattern),
        route: sanitized,
        finalUrl: normalize(finalUrl),
        successCount: Math.max(0, Number(prev.successCount || 0)) + 1,
        failCount: Math.max(0, Number(prev.failCount || 0)),
        consecutiveFailures: 0,
        createdAt: normalize(prev.createdAt) || new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    bump('writes');
    void pushCacheEntry({
        cacheType: 'navigation-route-cache',
        cacheKey,
        payloadJson: payload,
        successCount: payload.successCount,
        failCount: payload.failCount,
        sourceUrl: payload.startUrl || null,
        targetLabel: payload.target || null
    }).catch(() => null);
    return { cacheKey, filePath };
};

/**
 * Record success/failure after replaying a cached route.
 * @param {string} cacheKey
 * @param {boolean} success
 * @param {string} workspaceDir
 */
export const recordRouteOutcome = (cacheKey, success, workspaceDir = '') => {
    const root = normalize(workspaceDir);
    const key = normalize(cacheKey);
    if (!root || !key) return;
    const filePath = path.join(resolveNavigationRouteCacheDir(root), `${key}.json`);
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
