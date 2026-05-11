/**
 * CLI-driven web extraction workflow (canonical order):
 *
 * 1. **Fetch first page** — Listing HTML from `--url` via extension bridge (`goto` + `captureHtml`) or caller-supplied HTML.
 * 2. **Compile** — DOM → markdown (and JSON) via `compileDom` using `plannerDomCleanProfile` when set (`minimal` | `balanced` | `aggressive`).
 * 3. **AI strategy (Top Planner)** — When detail URLs exist and policy allows, send compiled listing markdown (same bytes as
 *    `listing/listing.compiled.md` in the crawl archive) to the server `runner.cli.crawl.strategy` handler, which resolves the
 *    Technical Center model (`dsphere_cli_crawl_strategy` → `dsphere_cli_default` → active **plan** category). The model chooses
 *    `listing-extract`, `detail-crawl`, or `url-listing`.
 * 4. **Subpages if needed** — `detail-crawl` queues discovered URLs; each URL is fetched and processed via `processHtmlPage`
 *    (deterministic extract, optional Code Planner relay). `listing-extract` probes the listing page first and may skip detail visits.
 *
 * Single-page mode: when no detail URLs are found, the pipeline stays on the listing page with the same per-page extract path.
 *
 * **Principles**
 * - **Code Planner for extraction**: When a crawl WebSocket client is configured, page extraction and **url-listing** goals use
 *   Code Planner (`runner.cli.code.plan`) to synthesize an extractor script from compiled markdown (no local heuristic fallback
 *   when `codePlannerExtractionOnly` applies to per-page extract).
 * - **Archive intermediates**: Listing compile outputs, per-page raw/compiled HTML, Code Planner request/response artifacts, and
 *   AI strategy JSONL live under the runner workspace (`…/automation/<taskSessionId>/page-crawl/`).
 * - **CLI AI transparency**: Crawl-strategy WebSocket rounds and Code Planner rounds log full prompts and model responses to the
 *   terminal (unless `--json`).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { compileDomCached } from '../../agent/dom-compiler/compileCache.js';
import { createCrawlWorkspace, resolveCrawlArtifactPaths } from './crawlWorkspace.js';
import { createAiCrawlStrategyResolver } from './crawlStrategyPlanner.js';
import { summarizeCrawlCoverage, validateListingProbeAcceptance } from '../../agent/extractor/extractionQualityGate.js';
import { parseRequiredFieldsFromGoal } from '../prompt/codingAgentInterruptPrompt.js';
import { processHtmlPage, extractUrlListViaCodePlannerFromHtml } from './processHtmlPage.js';
import {
    resetExtractionScriptCacheSessionStats,
    getExtractionScriptCacheSessionStats
} from '../../agent/extractor/extractionScriptCache.js';
import { config, resolveCodePlannerWallTimeoutMs } from '../../config.js';
import { getSessionUserId } from '../../sessionStore.js';
import { withSpan } from '../../telemetry/cliTracer.js';

const defaultEntry = () => ({ state: 'queued', attempts: 0, lastError: '', requeueCycles: 0 });
const parsePositiveMs = (value, fallbackMs) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallbackMs;
};
const summarizeUrlForLog = (value, maxChars = 96) => {
    const text = String(value || '').trim();
    const max = Number.isFinite(Number(maxChars)) ? Math.max(24, Math.floor(Number(maxChars))) : 96;
    if (!text || text.length <= max) return text;
    const head = Math.max(24, Math.floor(max * 0.58));
    const tail = Math.max(16, max - head - 3);
    return `${text.slice(0, head)}...${text.slice(-tail)}`;
};
const runWithTimeout = async (label, timeoutMs, fn) => {
    const ms = parsePositiveMs(timeoutMs, 0);
    if (ms <= 0) {
        return { ok: true, timedOut: false, value: await fn() };
    }
    let timer = null;
    try {
        const out = await Promise.race([
            Promise.resolve()
                .then(() => fn())
                .then((value) => ({ ok: true, timedOut: false, value }))
                .catch((error) => ({ ok: false, timedOut: false, error })),
            new Promise((resolve) => {
                timer = setTimeout(() => {
                    resolve({
                        ok: false,
                        timedOut: true,
                        error: new Error(`${String(label || 'operation_timeout')}:${ms}ms`)
                    });
                }, ms);
            })
        ]);
        return out;
    } finally {
        if (timer) clearTimeout(timer);
    }
};

/**
 * Detect goals that ask for a URL listing (not per-page data extraction).
 * E.g. "list all exhibitor detail page urls from ..."
 */
export const isUrlListingGoal = (goal = '') => {
    const t = String(goal || '').trim().toLowerCase();
    if (!t) return false;
    return /\b(list|find|discover|get|show|collect)\b.*\b(urls?|links?|pages?|hrefs?)\b/i.test(t)
        && !/\bextract\b.*\b(data|information|detail|record|field|content)\b/i.test(t);
};

/**
 * Deterministic goal-based strategy classifier.
 * Decides crawl depth without relying on AI planner.
 *
 * @param {string} goal
 * @param {number} discoveredUrlCount
 * @returns {'url-listing'|'listing-extract'|'detail-crawl'}
 *   - url-listing:     goal asks for URLs themselves → output discovered URLs as records
 *   - listing-extract: listing page likely holds requested data → try listing extraction first
 *   - detail-crawl:    goal needs data only available on individual detail pages → multi-page crawl
 */
export const classifyGoalCrawlStrategy = (goal = '', discoveredUrlCount = 0) => {
    if (isUrlListingGoal(goal)) return 'url-listing';
    if (discoveredUrlCount === 0) return 'listing-extract';

    const t = String(goal || '').toLowerCase();

    const detailOnlyFields = /\b(email|e-mail|phone|telephone|tel|fax|address|street|city|zip|postal|description|bio|about|profile|overview|contact\s+info|contact\s+details|full\s+details|social\s+media|linkedin|facebook|twitter|instagram)\b/i;
    if (detailOnlyFields.test(t)) return 'detail-crawl';

    if (/\b(all|every|complete|comprehensive|full)\b/i.test(t) && /\b(data|information|records|fields|details)\b/i.test(t)) {
        return 'detail-crawl';
    }

    return 'listing-extract';
};

const clamp01 = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(1, n));
};

const normalizeStrategy = (value) => {
    const raw = String(value || '').trim().toLowerCase();
    return raw === 'url-listing' || raw === 'listing-extract' || raw === 'detail-crawl'
        ? raw
        : '';
};

const buildDeterministicStrategyDecision = (goal = '', discoveredUrlCount = 0) => {
    if (isUrlListingGoal(goal)) {
        return {
            strategy: 'url-listing',
            strategySource: 'deterministic',
            strategyReason: 'goal_requests_urls',
            strategyConfidence: 1,
            strategySignals: ['goal_url_listing']
        };
    }
    if (discoveredUrlCount === 0) {
        return {
            strategy: 'listing-extract',
            strategySource: 'deterministic',
            strategyReason: 'no_detail_urls_discovered',
            strategyConfidence: 1,
            strategySignals: ['no_discovered_urls']
        };
    }
    return {
        strategy: classifyGoalCrawlStrategy(goal, discoveredUrlCount),
        strategySource: 'deterministic',
        strategyReason: 'goal_regex_classifier',
        strategyConfidence: null,
        strategySignals: []
    };
};

/**
 * @param {Record<string, unknown>} strategyDecision
 * @returns {Record<string, unknown>}
 */
const buildStrategyOutcomeFields = (strategyDecision) => ({
    strategySource: strategyDecision.strategySource || 'deterministic',
    strategyReason: strategyDecision.strategyReason || null,
    strategyConfidence: strategyDecision.strategyConfidence ?? null,
    strategySignals: Array.isArray(strategyDecision.strategySignals)
        ? strategyDecision.strategySignals
        : [],
    strategyAiWorker: strategyDecision.strategyAiWorker || null,
    aiAttempted: Boolean(strategyDecision.aiAttempted),
    aiAccepted: Boolean(strategyDecision.aiAccepted),
    aiFallbackReason: strategyDecision.aiFallbackReason ?? null
});

const withDeterministicNoAi = (det) => ({
    ...det,
    aiAttempted: false,
    aiAccepted: false,
    aiFallbackReason: null
});

const resolveCrawlStrategyDecision = async ({
    goal = '',
    startUrl = '',
    listingHtml = '',
    listingMarkdown = '',
    discoveredUrls = [],
    extractionSchema = {},
    strategyResolver = null,
    onLog = () => {}
} = {}) => {
    const discoveredUrlCount = Array.isArray(discoveredUrls) ? discoveredUrls.length : 0;
    const deterministic = buildDeterministicStrategyDecision(goal, discoveredUrlCount);
    if (
        deterministic.strategy === 'url-listing'
        || deterministic.strategy === 'listing-extract' && discoveredUrlCount === 0
        || typeof strategyResolver !== 'function'
    ) {
        return withDeterministicNoAi(deterministic);
    }
    try {
        const planned = await strategyResolver({
            goal,
            startUrl,
            listingHtml,
            listingMarkdown,
            discoveredUrls,
            extractionSchema
        });
        const strategy = normalizeStrategy(planned?.strategy);
        if (!strategy) {
            return {
                ...deterministic,
                aiAttempted: true,
                aiAccepted: false,
                aiFallbackReason: 'invalid_strategy'
            };
        }
        const conf = clamp01(planned?.confidence);
        const signals = Array.isArray(planned?.signals)
            ? planned.signals.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 8)
            : [];
        const strategyAiWorker = planned?.aiWorker && typeof planned.aiWorker === 'object'
            ? {
                provider: String(planned.aiWorker.provider || '').trim() || null,
                modelName: String(planned.aiWorker.modelName || '').trim() || null
            }
            : null;

        const resolvedStrategy = strategy;
        const strategySource = String(planned?.source || 'ai').trim() || 'ai';
        const strategyReason = String(planned?.reason || '').trim() || 'ai_strategy_planner';

        return {
            strategy: resolvedStrategy,
            strategySource,
            strategyReason,
            strategyConfidence: conf,
            strategySignals: signals,
            strategyAiWorker,
            aiAttempted: true,
            aiAccepted: true,
            aiFallbackReason: null
        };
    } catch (error) {
        onLog(
            `[crawl] strategy resolver failed: ${String(error?.message || error).slice(0, 240)}; using deterministic fallback`
        );
        return {
            ...deterministic,
            aiAttempted: true,
            aiAccepted: false,
            aiFallbackReason: 'resolver_error'
        };
    }
};

/**
 * @param {string} html
 * @param {string} listingUrl
 * @returns {string[]}
 */
export const extractUrlsFromHtml = (html, listingUrl) => {
    const base = String(listingUrl || '').trim();
    if (!base || !String(html || '').trim()) return [];
    let listingOrigin = '';
    let listingPath = '';
    try {
        const u = new URL(base);
        listingOrigin = u.origin.toLowerCase();
        listingPath = u.pathname.replace(/\/+$/, '') || '';
    } catch {
        return [];
    }
    const $ = cheerio.load(String(html));
    const out = new Set();
    $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;
        const t = String(href).trim();
        if (!t || t.startsWith('#') || t.toLowerCase().startsWith('javascript:')) return;
        let abs;
        try {
            abs = new URL(t, base).href;
        } catch {
            return;
        }
        try {
            const p = new URL(abs);
            if (p.origin.toLowerCase() !== listingOrigin) return;
            const pathNorm = p.pathname.replace(/\/+$/, '') || '';
            if (listingPath && pathNorm === listingPath && !p.search) return;
            if (pathNorm === '' || pathNorm === '/') return;
            if (/\/(forms|login|register|sign-up|cart|checkout)\b/i.test(p.pathname)) return;
            const segments = p.pathname.split('/').filter(Boolean);
            if (segments.length < 2) return;
            const lastSeg = (segments[segments.length - 1] || '').replace(/\.\w+$/, '').toLowerCase();
            if (/\b(directory|directories|listing|listings|browse|search|filter|filters|categor(?:y|ies)|sitemap|index|floorplan|floor-plan|privacy|cookie|terms|faq|contact-us|about-us|help)\b/.test(lastSeg)) return;
            out.add(abs.split('#')[0]);
        } catch {
            /* skip */
        }
    });
    return [...out];
};

/**
 * When the listing URL implies a directory (e.g. /a/b/exhibitor-directory.html),
 * prefer only child URLs whose path starts with that base (e.g. /a/b/exhibitor-directory/).
 * Falls back to all URLs when no meaningful child cluster exists (< 2 children).
 */
export const filterUrlsByListingPrefix = (urls, listingUrl) => {
    if (!urls.length) return urls;
    let listingBase;
    try {
        const u = new URL(String(listingUrl || ''));
        listingBase = u.pathname.replace(/\.\w+$/, '').replace(/\/+$/, '');
    } catch {
        return urls;
    }
    if (!listingBase || listingBase === '/' || listingBase.split('/').filter(Boolean).length < 2) {
        return urls;
    }
    const childPrefix = listingBase + '/';
    const children = urls.filter((href) => {
        try {
            return new URL(href).pathname.startsWith(childPrefix);
        } catch {
            return false;
        }
    });
    return children.length >= 2 ? children : urls;
};

/**
 * @param {{
 *   startUrl: string,
 *   listingHtml?: string,
 *   discoveredUrls?: string[],
 *   extractionSchema?: object,
 *   goal?: string,
 *   workspaceDir: string,
 *   taskSessionId?: string,
 *   bridgeClient?: { executeAction: function }|null,
 *   onLog?: (s: string) => void,
 *   crawlSpec?: Record<string, unknown>,
 *   taskPayload?: Record<string, unknown>,
 *   strategyResolver?: ((input: {
 *     goal: string,
 *     startUrl: string,
 *     listingHtml: string,
 *     listingMarkdown: string,
 *     discoveredUrls: string[],
 *     extractionSchema: object
 *   }) => Promise<{
 *     strategy?: string,
 *     source?: string,
 *     reason?: string,
 *     confidence?: number,
 *     signals?: string[],
 *     aiWorker?: { provider?: string, modelName?: string }
 *   }|null>)|null,
 *   dryRun?: boolean,
 *   verbose?: boolean,
 *   codePlannerWs?: { request?: function, connect?: function }|null
 * }} options
 */
export const executeMultiPageCrawl = async (options = {}) => {
    const goalPreview = String(options.goal || '').slice(0, 256);
    return withSpan(
        'cli.crawl',
        {
            'crawl.start_url': String(options.startUrl || '').slice(0, 256),
            'crawl.task_session_id': String(options.taskSessionId || '').slice(0, 128),
            'crawl.goal_preview': goalPreview
        },
        async () => executeMultiPageCrawlInner(options)
    );
};

async function executeMultiPageCrawlInner(options = {}) {
    const workspaceDir = String(options.workspaceDir || '').trim();
    const onLog = typeof options.onLog === 'function' ? options.onLog : () => {};
    const verbose = Boolean(options.verbose);
    const vLog = (line) => {
        if (verbose) onLog(line);
    };
    const startUrl = String(options.startUrl || '').trim();
    const bridgeClient = options.bridgeClient && typeof options.bridgeClient.executeAction === 'function'
        ? options.bridgeClient
        : null;

    if (!workspaceDir) {
        return { ok: false, skipped: false, error: 'multi_page_crawl_missing_workspace_dir', crawlArchivePath: null };
    }
    if (!startUrl) {
        return { ok: false, skipped: false, error: 'multi_page_crawl_missing_start_url', crawlArchivePath: null };
    }

    let taskSessionId = String(options.taskSessionId || '').trim();
    const goal = String(options.goal || '');
    let extractionSchema = options.extractionSchema && typeof options.extractionSchema === 'object'
        ? { ...options.extractionSchema }
        : {};
    if ((!Array.isArray(extractionSchema.fields) || extractionSchema.fields.length <= 0) && goal) {
        const goalFields = parseRequiredFieldsFromGoal(goal);
        if (goalFields.length > 0) {
            const requiredCount = Math.min(1, goalFields.length);
            extractionSchema = {
                fields: goalFields.map((name, i) => ({ name, required: i < requiredCount })),
                requiredFields: goalFields.slice(0, requiredCount)
            };
        }
    }

    let listingHtml = String(options.listingHtml || '').trim();
    const captureListingFromBridge = async (waitMs) => {
        const params = { type: 'goto', url: startUrl, captureHtml: true };
        if (waitMs > 0) {
            params.waitMs = waitMs;
        } else {
            params.waitForContent = true;
        }
        const cap = await bridgeClient.executeAction(params, {
            tabUrl: startUrl,
            timeoutMs: Math.max(75_000, Number(waitMs || 0) + 30_000)
        });
        if (!taskSessionId && cap.taskSessionId) {
            taskSessionId = String(cap.taskSessionId).trim();
        }
        return String(cap.html || '').trim();
    };
    if (!listingHtml && bridgeClient && !options.dryRun) {
        onLog('[crawl] capturing listing via bridge goto+captureHtml');
        listingHtml = await captureListingFromBridge(0);
    }
    if (!taskSessionId) {
        taskSessionId = `crawl-${Date.now()}`;
    }
    if (!listingHtml && !options.dryRun) {
        return { ok: false, skipped: false, error: 'multi_page_crawl_missing_listing_html', crawlArchivePath: null };
    }

    const discoverAndFilter = (html) => {
        const raw = extractUrlsFromHtml(html, startUrl);
        let lp = '';
        try { lp = new URL(startUrl).pathname.replace(/\/+$/, ''); } catch { /* */ }
        const cleaned = raw.filter((u) => {
            try {
                const p = new URL(u).pathname;
                if (lp && p.replace(/\/+$/, '') === lp) return false;
                if (/\/(forms|login|register|sign-up|cart|checkout)\b/i.test(p)) return false;
                return true;
            } catch { return false; }
        });
        return filterUrlsByListingPrefix(cleaned, startUrl);
    };

    let urls;
    if (Array.isArray(options.discoveredUrls) && options.discoveredUrls.length > 0) {
        urls = options.discoveredUrls.map((u) => String(u || '').trim()).filter(Boolean);
    } else {
        urls = discoverAndFilter(listingHtml);
        if (urls.length === 0 && bridgeClient && !options.dryRun) {
            onLog('[crawl] 0 URLs from initial capture; re-capturing with 6s wait for JS content');
            listingHtml = await captureListingFromBridge(6000);
            urls = discoverAndFilter(listingHtml);
            if (urls.length === 0) {
                onLog('[crawl] still 0 URLs; re-capturing with 12s wait');
                listingHtml = await captureListingFromBridge(12000);
                urls = discoverAndFilter(listingHtml);
            }
        }
    }

    const crawlSpec = options.crawlSpec && typeof options.crawlSpec === 'object' ? options.crawlSpec : {};
    const detailCfg = crawlSpec.detail && typeof crawlSpec.detail === 'object' ? crawlSpec.detail : {};
    const stateCfg = crawlSpec.state && typeof crawlSpec.state === 'object' ? crawlSpec.state : {};

    const concurrency = Number.isFinite(Number(detailCfg.concurrency)) && Number(detailCfg.concurrency) > 0
        ? Math.min(16, Math.floor(Number(detailCfg.concurrency)))
        : 4;
    const maxRetries = Number.isFinite(Number(detailCfg.maxRetriesPerUrl))
        ? Math.max(0, Math.min(5, Math.floor(Number(detailCfg.maxRetriesPerUrl))))
        : 2;
    const checkpointEvery = Number.isFinite(Number(stateCfg.checkpointEvery)) && Number(stateCfg.checkpointEvery) > 0
        ? Math.floor(Number(stateCfg.checkpointEvery))
        : 25;
    const batchCaptureSize = Number.isFinite(Number(detailCfg.batchCaptureSize)) && Number(detailCfg.batchCaptureSize) > 0
        ? Math.min(32, Math.floor(Number(detailCfg.batchCaptureSize)))
        : 16;
    const pageJobTimeoutMs = parsePositiveMs(detailCfg.pageJobTimeoutMs, 90_000);
    const batchCaptureTimeoutMs = parsePositiveMs(detailCfg.batchCaptureTimeoutMs, 120_000);
    const batchProcessTimeoutMs = parsePositiveMs(
        detailCfg.batchProcessTimeoutMs,
        Math.max(180_000, pageJobTimeoutMs * 2)
    );
    const maxRequeueCyclesPerUrl = Number.isFinite(Number(detailCfg.maxRequeueCyclesPerUrl))
        ? Math.max(0, Math.min(20, Math.floor(Number(detailCfg.maxRequeueCyclesPerUrl))))
        : 2;
    const maxConsecutiveBatchCaptureTimeouts = Number.isFinite(Number(detailCfg.maxConsecutiveBatchCaptureTimeouts))
        ? Math.max(1, Math.min(20, Math.floor(Number(detailCfg.maxConsecutiveBatchCaptureTimeouts))))
        : 3;
    const maxConsecutiveBatchProcessTimeouts = Number.isFinite(Number(detailCfg.maxConsecutiveBatchProcessTimeouts))
        ? Math.max(1, Math.min(20, Math.floor(Number(detailCfg.maxConsecutiveBatchProcessTimeouts))))
        : 2;

    const browserFallback = detailCfg.browserFallback !== false;

    const closeBridgeTab = bridgeClient
        ? async (tabUrl) => {
            try {
                await bridgeClient.executeAction({
                    type: 'close-tab',
                    tabUrl: String(tabUrl || '').trim()
                }, { timeoutMs: 20_000 });
            } catch { /* non-fatal */ }
        }
        : null;

    const browserFallbackCapture = browserFallback && bridgeClient
        ? async (url) => {
            const trimmedUrl = String(url || '').trim();
            try {
                const r = await bridgeClient.executeAction({
                    type: 'goto',
                    url: trimmedUrl,
                    captureHtml: true,
                    waitForContent: true
                }, { tabUrl: trimmedUrl, timeoutMs: pageJobTimeoutMs });
                const result = { html: r.html, finalUrl: r.pageUrl || url };
                if (closeBridgeTab) await closeBridgeTab(r.pageUrl || trimmedUrl);
                return result;
            } catch {
                return null;
            }
        }
        : null;

    const minNonEmptyFields = Number.isFinite(Number(detailCfg.minNonEmptyFields))
        ? Math.max(0, Math.floor(Number(detailCfg.minNonEmptyFields)))
        : 1;
    const minUsefulFieldRatio = Object.prototype.hasOwnProperty.call(detailCfg, 'minUsefulFieldRatio')
        ? detailCfg.minUsefulFieldRatio
        : 0.3;

    const qualityOptions = {
        minNonEmptyFields,
        minUsefulFieldRatio
    };

    const taskPayload = options.taskPayload && typeof options.taskPayload === 'object' ? options.taskPayload : {};
    resetExtractionScriptCacheSessionStats();
    const crawlTaskPayload = { ...taskPayload, extractionScriptCacheWorkspaceDir: workspaceDir };
    const rawDomProf = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim().toLowerCase();
    const listingCompileProfile = ['minimal', 'balanced', 'aggressive'].includes(rawDomProf) ? rawDomProf : 'balanced';

    let listingCompiledJson = null;
    let listingCompileError = null;
    let listingCompiledMarkdown = '';
    if (String(listingHtml || '').trim()) {
        try {
            const compiled = await compileDomCached(listingHtml, { profile: listingCompileProfile });
            listingCompiledMarkdown = String(compiled?.markdown || '').trim();
            listingCompiledJson = compiled?.json ?? null;
        } catch (err) {
            listingCompileError = err;
        }
    }

    const enableArtifactArchive = stateCfg.noCrawlArtifactArchive !== true;
    let crawlArchiveAbs = null;
    /** Runner workspace page-crawl root (used for AI strategy persistence even when --no-crawl-artifact-archive). */
    const crawlFsRoot = !options.dryRun && String(listingHtml || '').trim()
        ? resolveCrawlArtifactPaths({ workspaceDir, taskSessionId }).archiveRoot
        : null;
    if (crawlFsRoot) {
        fs.mkdirSync(path.join(crawlFsRoot, 'ai'), { recursive: true });
        fs.writeFileSync(
            path.join(crawlFsRoot, 'MANIFEST.pre-strategy.json'),
            `${JSON.stringify({
                taskSessionId,
                startUrl,
                goal,
                phase: 'pre_strategy',
                createdAt: new Date().toISOString()
            }, null, 2)}\n`,
            'utf8'
        );
        crawlArchiveAbs = path.resolve(crawlFsRoot);
    }

    let effectiveStrategyResolver = typeof options.strategyResolver === 'function'
        ? options.strategyResolver
        : null;
    if (!effectiveStrategyResolver && options.aiCrawlStrategy?.ws && typeof options.aiCrawlStrategy.ws.request === 'function') {
        effectiveStrategyResolver = createAiCrawlStrategyResolver({
            ws: options.aiCrawlStrategy.ws,
            timeoutMs: options.aiCrawlStrategy.timeoutMs,
            onLog: typeof options.aiCrawlStrategy.onLog === 'function' ? options.aiCrawlStrategy.onLog : () => {},
            archiveDir: crawlFsRoot,
            onAiInteraction: options.onAiCrawlInteraction,
            compileProfile: listingCompileProfile
        });
    }

    const strategyDecision = await withSpan(
        'cli.crawl_strategy',
        {
            'crawl.discovered_url_count': urls.length,
            'crawl.start_url': startUrl.slice(0, 256)
        },
        async () => resolveCrawlStrategyDecision({
            goal,
            startUrl,
            listingHtml,
            listingMarkdown: listingCompiledMarkdown,
            discoveredUrls: urls,
            extractionSchema,
            strategyResolver: effectiveStrategyResolver,
            onLog
        })
    );
    const strategy = strategyDecision.strategy;

    const sampleUrlHash = urls.length > 0
        ? crypto.createHash('sha256').update(urls.slice(0, 24).join('\n')).digest('hex').slice(0, 16)
        : '';
    const plannerInputSummary = {
        discoveredUrlCount: urls.length,
        sampleUrlHash,
        listingHtmlUtf8Bytes: Buffer.byteLength(String(listingHtml || ''), 'utf8'),
        normalizedSchemaFieldCount: Array.isArray(extractionSchema.fields) ? extractionSchema.fields.length : 0
    };
    let plannerAttemptStatus = 'skipped';
    let plannerFallbackReason = null;
    if (strategyDecision.aiAttempted) {
        plannerFallbackReason = strategyDecision.aiFallbackReason ?? null;
        if (strategyDecision.aiAccepted) plannerAttemptStatus = 'success';
        else if (strategyDecision.aiFallbackReason === 'resolver_error') plannerAttemptStatus = 'error';
        else plannerAttemptStatus = 'rejected';
    }

    if (options.dryRun) {
        return {
            ok: true,
            skipped: false,
            dryRun: true,
            startUrl,
            goal,
            strategy,
            ...buildStrategyOutcomeFields(strategyDecision),
            plannerInputSummary,
            plannerAttemptStatus,
            plannerFallbackReason,
            discoveredUrlCount: urls.length,
            singlePageFallback: urls.length === 0,
            extractionSchema,
            crawlSpecResolved: {
                detail: { concurrency, maxRetriesPerUrl: maxRetries, browserFallback, batchCaptureSize, ...detailCfg },
                state: { checkpointEvery, ...stateCfg }
            },
            qualityOptions,
            crawlArchivePath: null
        };
    }

    const strategyMeta = [
        `strategy=${strategy}`,
        `source=${String(strategyDecision.strategySource || 'deterministic')}`,
        `urls=${urls.length}`,
        `fields=${Array.isArray(extractionSchema.fields) ? extractionSchema.fields.length : 0}`
    ];
    if (strategyDecision.strategyConfidence != null) {
        strategyMeta.push(`confidence=${Number(strategyDecision.strategyConfidence).toFixed(2)}`);
    }
    onLog(`[crawl] ${strategyMeta.join(' ')}`);

    const ws = createCrawlWorkspace({ workspaceDir, taskSessionId, enableArtifactArchive });
    if (ws.paths.archiveRoot) {
        crawlArchiveAbs = path.resolve(ws.paths.archiveRoot);
    }
    ws.writeGoalAndSchema({ goal, extractionSchema, startUrl });
    ws.writeExtractionConfig({
        startUrl,
        goal,
        strategy,
        strategySource: strategyDecision.strategySource || 'deterministic',
        strategyReason: strategyDecision.strategyReason || '',
        strategyConfidence: strategyDecision.strategyConfidence ?? null,
        strategySignals: Array.isArray(strategyDecision.strategySignals)
            ? strategyDecision.strategySignals
            : [],
        strategyAiWorker: strategyDecision.strategyAiWorker || null,
        aiAttempted: Boolean(strategyDecision.aiAttempted),
        aiAccepted: Boolean(strategyDecision.aiAccepted),
        aiFallbackReason: strategyDecision.aiFallbackReason ?? null,
        plannerInputSummary,
        plannerAttemptStatus,
        plannerFallbackReason,
        concurrency,
        maxRetriesPerUrl: maxRetries,
        maxRequeueCyclesPerUrl,
        maxConsecutiveBatchCaptureTimeouts,
        checkpointEvery,
        browserFallback,
        pageJobTimeoutMs,
        batchCaptureTimeoutMs,
        batchProcessTimeoutMs,
        minNonEmptyFields,
        minUsefulFieldRatio,
        qualityOptions,
        createdAt: new Date().toISOString()
    });
    ws.writeListingHtml(listingHtml);
    ws.writeListingCompiledBundle({
        markdown: listingCompiledMarkdown,
        json: listingCompiledJson,
        compileError: listingCompileError ? String(listingCompileError?.message || listingCompileError) : null
    });
    if (stateCfg.writeDiscoveredUrlArtifact !== false) {
        ws.writeDiscoveredBulk(urls, { seedRows: [] });
    }

    const codePlannerWs = options.codePlannerWs && typeof options.codePlannerWs.request === 'function'
        ? options.codePlannerWs
        : (options.aiCrawlStrategy?.ws && typeof options.aiCrawlStrategy.ws.request === 'function'
            ? options.aiCrawlStrategy.ws
            : null);
    const crawlCodePlannerCfg = codePlannerWs && !options.dryRun
        ? {
            ws: codePlannerWs,
            userId: getSessionUserId() || null,
            workspaceDir,
            taskSessionId,
            timeoutMs: resolveCodePlannerWallTimeoutMs(),
            forceCodePlannerInteractionLog: true
        }
        : null;

    const isLikelyDetailUrl = (value) => {
        const text = String(value || '').trim();
        if (!text) return false;
        try {
            const u = new URL(text);
            const path = String(u.pathname || '').toLowerCase().replace(/\/+$/, '');
            if (!path || path === '/') return false;
            const segments = path.split('/').filter(Boolean);
            if (segments.length <= 0) return false;
            const navLikeSegments = new Set([
                'home', 'about', 'contact', 'visit', 'exhibit', 'register', 'login', 'signin',
                'sign-in', 'signup', 'sign-up', 'search', 'sitemap', 'privacy', 'terms', 'cookie',
                'cookies', 'help', 'support', 'faq', 'forms', 'news', 'blog'
            ]);
            if (segments.every((seg) => navLikeSegments.has(seg))) return false;
            const last = segments[segments.length - 1] || '';
            const hasDetailKeyword = /(detail|details|profile|item|product|entry|record|listing|exhibitor)/i.test(last);
            const hasIdToken = /(^|[-_./])(\d{4,}|[0-9a-f]{8,}|[0-9a-f]{8}-[0-9a-f-]{27,})(?=$|[-_./])/i.test(last);
            const looksLikeSlugId = /[a-z][a-z0-9-]{5,}[-_.](\d{4,}|[0-9a-f]{8,}|[0-9a-f]{8}-[0-9a-f-]{27,})/i.test(last);
            if (hasDetailKeyword && (hasIdToken || segments.length >= 2)) return true;
            if (hasIdToken || looksLikeSlugId) return true;
            return segments.length >= 3 && !navLikeSegments.has(last);
        } catch {
            const lower = text.toLowerCase();
            if (/\/detail(s)?[/-]/i.test(lower)) return true;
            return /[-_.](\d{4,}|[0-9a-f]{8,}|[0-9a-f]{8}-[0-9a-f-]{27,})(\.html?)?$/i.test(lower);
        }
    };

    if (
        strategy === 'detail-crawl'
        && crawlCodePlannerCfg
        && String(listingHtml || '').trim()
        && (
            urls.length <= 1
            || urls.filter((u) => isLikelyDetailUrl(u)).length <= Math.max(1, Math.floor(urls.length * 0.25))
        )
    ) {
        onLog(
            `[crawl] detail URL discovery quality is low (${urls.length} URL(s), `
            + `${urls.filter((u) => isLikelyDetailUrl(u)).length} likely detail); invoking Code Planner URL recovery`
        );
        const cpRecovered = await extractUrlListViaCodePlannerFromHtml({
            html: listingHtml,
            pageUrl: startUrl,
            userGoal: goal,
            crawlCodePlanner: crawlCodePlannerCfg,
            taskPayload: crawlTaskPayload,
            workspace: ws,
            onLog
        });
        if (cpRecovered.ok && cpRecovered.urls.length > urls.length) {
            urls = cpRecovered.urls;
            onLog(`[crawl] Code Planner URL recovery replaced discovered URL set → ${urls.length} URL(s)`);
            if (stateCfg.writeDiscoveredUrlArtifact !== false) {
                ws.writeDiscoveredBulk(urls, { seedRows: [] });
            }
        } else {
            onLog(
                `[crawl] Code Planner URL recovery unavailable/unchanged (${String(cpRecovered.error || 'no_better_result')}); `
                + `continuing with ${urls.length} URL(s)`
            );
        }
    }

    /** URL-listing mode: goal asks to list/find URLs, not extract per-page data. */
    if (urls.length > 0 && strategy === 'url-listing') {
        let emitUrls = urls;
        if (crawlCodePlannerCfg) {
            onLog('[crawl] URL-listing: invoking Code Planner (url table from listing markdown)');
            const cpList = await extractUrlListViaCodePlannerFromHtml({
                html: listingHtml,
                pageUrl: startUrl,
                userGoal: goal,
                crawlCodePlanner: crawlCodePlannerCfg,
                taskPayload: crawlTaskPayload,
                workspace: ws,
                onLog
            });
            if (cpList.ok && cpList.urls.length > 0) {
                emitUrls = cpList.urls;
                onLog(
                    `[crawl] URL-listing: Code Planner produced ${emitUrls.length} URL(s) `
                    + `(cheerio discovery had ${urls.length})`
                );
            } else {
                onLog(
                    `[crawl] URL-listing: Code Planner unavailable or returned no URLs (${String(cpList.error || 'empty')}); `
                    + `using cheerio discovery (${urls.length})`
                );
            }
        }
        onLog(`[crawl] URL-listing goal detected; returning ${emitUrls.length} URL row(s)`);
        const urlCol = 'URL';
        const listingColumns = [urlCol];
        const records = emitUrls.map((u) => ({ [urlCol]: u }));
        for (const rec of records) {
            ws.appendCsvRecord({ columns: listingColumns, record: rec });
        }
        const summary = summarizeCrawlCoverage({
            processedCount: emitUrls.length,
            successCount: emitUrls.length,
            failedCount: 0,
            records,
            extractionSchema: { fields: [{ name: urlCol }] },
            retryCount: 0,
            browserFallbackCount: 0,
            extractionScriptCache: getExtractionScriptCacheSessionStats()
        });
        if (stateCfg.writeCoverageSummary !== false) ws.writeCoverageSummary(summary);
        onLog(`[crawl] done success=${emitUrls.length} failed=0 csv=${ws.paths.recordsCsv}`);
        if (closeBridgeTab) await closeBridgeTab(startUrl);
        return {
            ok: true,
            skipped: false,
            strategy,
            ...buildStrategyOutcomeFields(strategyDecision),
            successCount: emitUrls.length,
            failedCount: 0,
            summary,
            recordsCsvPath: ws.paths.recordsCsv,
            workspaceRel: ws.relCrawlDir,
            discoveredUrlCount: emitUrls.length,
            urlListingMode: true,
            crawlArchivePath: crawlArchiveAbs
        };
    }

    const fieldCols = Array.isArray(extractionSchema.fields)
        ? extractionSchema.fields.map((f) => String(f?.name || '').trim()).filter(Boolean)
        : [];
    const columns = [...fieldCols];

    let queueState = ws.readQueueState();
    if (!queueState?.urls || typeof queueState.urls !== 'object') {
        queueState = { version: 1, urls: {} };
    }
    for (const u of urls) {
        if (!queueState.urls[u]) queueState.urls[u] = defaultEntry();
        if (ws.hasCommittedSourceUrl(u)) {
            queueState.urls[u] = { ...queueState.urls[u], state: 'validated', lastError: '' };
        }
    }
    ws.writeQueueState(queueState);

    const validatedRecordsFromDisk = ws.rebuildValidatedRecordsFromArtifacts();
    const validatedRecords = [...validatedRecordsFromDisk];

    const workQueue = urls.filter((u) => {
        const st = queueState.urls[u]?.state;
        return st !== 'validated' && st !== 'failed_terminal';
    });

    let browserFallbackCount = 0;
    let retryCount = 0;
    let finishCount = 0;
    let batchCaptureTimeoutStreak = 0;
    let batchProcessTimeoutStreak = 0;

    const relayExtractor = detailCfg.enableRelayExtraction === true && typeof options.recordRelayExtractor === 'function'
        ? options.recordRelayExtractor
        : null;
    const fetchOpts = {
        crawlSpecDetail: {
            ...detailCfg,
            browserFallback,
            extractionGoal: goal,
            crawlCodePlanner: crawlCodePlannerCfg,
            ...(relayExtractor ? { relayExtractor, enableRelayExtraction: true } : {})
        },
        browserFallback,
        browserFallbackCapture
    };

    /**
     * Listing-first probe: when strategy is 'listing-extract' and sub-page URLs
     * exist, try extracting from the listing page before spawning detail crawls.
     * If the listing page yields a valid record the goal can be satisfied without
     * visiting individual detail pages.
     */
    if (strategy === 'listing-extract' && urls.length > 0 && listingHtml) {
        onLog(`[crawl] listing-extract strategy; probing listing page before detail crawl (${urls.length} URLs available)`);
        const probeRes = await withSpan(
            'cli.crawl_page',
            { 'crawl.page.url': startUrl.slice(0, 512), 'crawl.page.phase': 'listing_probe' },
            async () => processHtmlPage({
                html: listingHtml,
                url: startUrl,
                finalUrl: startUrl,
                extractionSchema,
                taskPayload: crawlTaskPayload,
                extractionDsl: detailCfg.extractionDsl,
                fetchOptions: fetchOpts,
                qualityOptions,
                workspace: ws,
                onLog,
                maxRetries: 0,
                attemptsBeforeExtract: 0
            })
        );
        browserFallbackCount += probeRes.browserFallbackCountDelta;
        const listingAccept = probeRes.record
            ? validateListingProbeAcceptance(probeRes.record, extractionSchema, {})
            : {
                accepted: false,
                validationResult: { valid: false, errors: ['no_record'], fieldCoverage: {} },
                overrideReason: 'listing_probe_no_record'
            };
        const listingProbeValidationSummary = {
            accepted: listingAccept.accepted,
            overrideReason: listingAccept.overrideReason,
            valid: listingAccept.validationResult.valid,
            errors: listingAccept.validationResult.errors,
            fieldCoverage: listingAccept.validationResult.fieldCoverage,
            at: new Date().toISOString()
        };
        ws.patchExtractionConfig({ listingProbeValidationSummary });
        if (!listingAccept.accepted && probeRes.success && probeRes.record) {
            onLog(
                `[crawl] listing probe rejected (${listingAccept.overrideReason}): ${listingAccept.validationResult.errors.join('; ')}`
            );
        }
        if (probeRes.success && probeRes.record && listingAccept.accepted) {
            onLog('[crawl] listing page extraction succeeded; skipping detail-page crawl');
            const { appended } = ws.appendCsvRecord({ columns, record: probeRes.record });
            if (appended) validatedRecords.push(probeRes.record);
            ws.writeQueueState(queueState);
            const summary = summarizeCrawlCoverage({
                processedCount: 1,
                successCount: 1,
                failedCount: 0,
                records: validatedRecords,
                extractionSchema,
                retryCount: 0,
                browserFallbackCount,
                extractionScriptCache: getExtractionScriptCacheSessionStats()
            });
            if (stateCfg.writeCoverageSummary !== false) ws.writeCoverageSummary(summary);
            onLog(`[crawl] done success=1 failed=0 csv=${ws.paths.recordsCsv}`);
            if (closeBridgeTab) await closeBridgeTab(startUrl);
            return {
                ok: true,
                skipped: false,
                strategy,
                ...buildStrategyOutcomeFields(strategyDecision),
                successCount: 1,
                failedCount: 0,
                summary,
                recordsCsvPath: ws.paths.recordsCsv,
                workspaceRel: ws.relCrawlDir,
                discoveredUrlCount: urls.length,
                singlePageFallback: true,
                listingProbeUsed: true,
                crawlArchivePath: crawlArchiveAbs
            };
        }
        onLog('[crawl] listing probe insufficient; falling through to detail-page crawl');
    }

    /**
     * URL-listing with 0 cheerio URLs (SPA / heavily scripted listing): Code Planner on listing HTML only.
     */
    if (urls.length === 0 && strategy === 'url-listing' && crawlCodePlannerCfg && String(listingHtml || '').trim()) {
        onLog('[crawl] URL-listing with 0 cheerio URLs; invoking Code Planner');
        const cpList = await extractUrlListViaCodePlannerFromHtml({
            html: listingHtml,
            pageUrl: startUrl,
            userGoal: goal,
            crawlCodePlanner: crawlCodePlannerCfg,
            taskPayload: crawlTaskPayload,
            workspace: ws,
            onLog
        });
        if (cpList.ok && cpList.urls.length > 0) {
            const urlCol = 'URL';
            const listingColumns = [urlCol];
            const records = cpList.urls.map((u) => ({ [urlCol]: u }));
            for (const rec of records) {
                ws.appendCsvRecord({ columns: listingColumns, record: rec });
            }
            const summary = summarizeCrawlCoverage({
                processedCount: cpList.urls.length,
                successCount: cpList.urls.length,
                failedCount: 0,
                records,
                extractionSchema: { fields: [{ name: urlCol }] },
                retryCount: 0,
                browserFallbackCount: 0,
                extractionScriptCache: getExtractionScriptCacheSessionStats()
            });
            if (stateCfg.writeCoverageSummary !== false) ws.writeCoverageSummary(summary);
            onLog(`[crawl] done success=${cpList.urls.length} failed=0 csv=${ws.paths.recordsCsv}`);
            if (closeBridgeTab) await closeBridgeTab(startUrl);
            return {
                ok: true,
                skipped: false,
                strategy,
                ...buildStrategyOutcomeFields(strategyDecision),
                successCount: cpList.urls.length,
                failedCount: 0,
                summary,
                recordsCsvPath: ws.paths.recordsCsv,
                workspaceRel: ws.relCrawlDir,
                discoveredUrlCount: cpList.urls.length,
                urlListingMode: true,
                crawlArchivePath: crawlArchiveAbs
            };
        }
        onLog(
            `[crawl] URL-listing Code Planner yielded no URLs (${String(cpList.error || 'unknown')}); `
            + 'falling through to single-page extract'
        );
    }

    /** Single-page: no detail URLs — process listing HTML once. */
    if (urls.length === 0) {
        onLog('[crawl] 0 detail URLs; extracting from listing page directly');
        const pageRes = await withSpan(
            'cli.crawl_page',
            { 'crawl.page.url': startUrl.slice(0, 512), 'crawl.page.phase': 'single_listing' },
            async () => processHtmlPage({
                html: listingHtml,
                url: startUrl,
                finalUrl: startUrl,
                extractionSchema,
                taskPayload: crawlTaskPayload,
                extractionDsl: detailCfg.extractionDsl,
                fetchOptions: fetchOpts,
                qualityOptions,
                workspace: ws,
                onLog,
                maxRetries,
                attemptsBeforeExtract: 0
            })
        );
        browserFallbackCount += pageRes.browserFallbackCountDelta;
        vLog(`[crawl] listing classify fetchStrategy=${pageRes.fetchRes?.fetchStrategy || ''} success=${pageRes.success}`);

        if (!pageRes.success || !pageRes.record) {
            const summary = summarizeCrawlCoverage({
                processedCount: 1,
                successCount: 0,
                failedCount: 1,
                records: [],
                extractionSchema,
                retryCount,
                browserFallbackCount,
                extractionScriptCache: getExtractionScriptCacheSessionStats()
            });
            if (stateCfg.writeCoverageSummary !== false) {
                ws.writeCoverageSummary(summary);
            }
            onLog(`[crawl] done success=0 failed=1 csv=${ws.paths.recordsCsv}`);
            if (closeBridgeTab) await closeBridgeTab(startUrl);
            return {
                ok: false,
                skipped: false,
                strategy,
                ...buildStrategyOutcomeFields(strategyDecision),
                successCount: 0,
                failedCount: 1,
                summary,
                recordsCsvPath: ws.paths.recordsCsv,
                workspaceRel: ws.relCrawlDir,
                discoveredUrlCount: 0,
                singlePageFallback: true,
                crawlArchivePath: crawlArchiveAbs,
                error: pageRes.fetchFailed
                    ? String(pageRes.validation?.errors?.[0] || 'fetch_failed')
                    : 'crawl_listing_extraction_failed'
            };
        }

        const { appended } = ws.appendCsvRecord({ columns, record: pageRes.record });
        if (appended) {
            validatedRecords.push(pageRes.record);
        }
        ws.writeQueueState(queueState);
        const listingOk = true;
        const successCount = listingOk ? 1 : 0;
        const summary = summarizeCrawlCoverage({
            processedCount: 1,
            successCount,
            failedCount: 0,
            records: validatedRecords,
            extractionSchema,
            retryCount,
            browserFallbackCount,
            extractionScriptCache: getExtractionScriptCacheSessionStats()
        });
        if (stateCfg.writeCoverageSummary !== false) {
            ws.writeCoverageSummary(summary);
        }
        onLog(`[crawl] done success=${successCount} failed=0 csv=${ws.paths.recordsCsv}`);
        if (closeBridgeTab) await closeBridgeTab(startUrl);
        return {
            ok: true,
            skipped: false,
            strategy,
            ...buildStrategyOutcomeFields(strategyDecision),
            successCount,
            failedCount: 0,
            summary,
            recordsCsvPath: ws.paths.recordsCsv,
            workspaceRel: ws.relCrawlDir,
            discoveredUrlCount: 0,
            singlePageFallback: true,
            crawlArchivePath: crawlArchiveAbs
        };
    }

    const batchSize = bridgeClient && typeof bridgeClient.batchCaptureHtml === 'function'
        ? Math.min(16, Math.max(4, concurrency * 2))
        : 1;
    const useBatchCapture = batchSize > 1;

    /**
     * Process a single URL whose HTML has already been captured.
     * Returns true when the URL should be retried (requeued).
     */
    const processUrlWithHtml = async (canonicalUrl, capturedHtml, capturedFinalUrl) => {
        let ent = queueState.urls[canonicalUrl] || defaultEntry();
        if (ent.state === 'validated' || ent.state === 'failed_terminal') return false;

        const hasHtml = Boolean(String(capturedHtml || '').trim());
        ent.state = hasHtml ? 'extracting' : 'fetching';
        queueState.urls[canonicalUrl] = ent;
        ws.writeQueueState(queueState);

        let pageRes;
        if (hasHtml) {
            const guarded = await runWithTimeout(
                'crawl_page_job_timeout',
                pageJobTimeoutMs,
                async () => withSpan(
                    'cli.crawl_page',
                    { 'crawl.page.url': canonicalUrl.slice(0, 512), 'crawl.page.phase': 'detail' },
                    async () => processHtmlPage({
                        html: capturedHtml,
                        url: canonicalUrl,
                        finalUrl: capturedFinalUrl || canonicalUrl,
                        extractionSchema,
                        taskPayload: crawlTaskPayload,
                        extractionDsl: detailCfg.extractionDsl,
                        fetchOptions: fetchOpts,
                        qualityOptions,
                        workspace: ws,
                        onLog,
                        maxRetries,
                        attemptsBeforeExtract: ent.attempts || 0
                    })
                )
            );
            if (!guarded.ok) {
                const errMsg = String(guarded.error?.message || guarded.error || 'page_job_failed');
                if (guarded.timedOut) {
                    onLog(`[crawl] page timeout (${pageJobTimeoutMs}ms) ${summarizeUrlForLog(canonicalUrl)} → recover/skip`);
                } else {
                    onLog(`[crawl] page error ${summarizeUrlForLog(canonicalUrl)}: ${errMsg.slice(0, 200)} → recover/skip`);
                }
                pageRes = {
                    success: false,
                    fetchFailed: true,
                    validation: { errors: [errMsg] },
                    browserFallbackCountDelta: 0
                };
            } else {
                pageRes = guarded.value;
            }
        } else {
            const guarded = await runWithTimeout(
                'crawl_page_job_timeout',
                pageJobTimeoutMs,
                async () => withSpan(
                    'cli.crawl_page',
                    { 'crawl.page.url': canonicalUrl.slice(0, 512), 'crawl.page.phase': 'detail' },
                    async () => processHtmlPage({
                        html: '',
                        url: canonicalUrl,
                        extractionSchema,
                        taskPayload: crawlTaskPayload,
                        extractionDsl: detailCfg.extractionDsl,
                        fetchOptions: fetchOpts,
                        qualityOptions,
                        workspace: ws,
                        onLog,
                        maxRetries,
                        attemptsBeforeExtract: ent.attempts || 0
                    })
                )
            );
            if (!guarded.ok) {
                const errMsg = String(guarded.error?.message || guarded.error || 'page_job_failed');
                if (guarded.timedOut) {
                    onLog(`[crawl] page timeout (${pageJobTimeoutMs}ms) ${summarizeUrlForLog(canonicalUrl)} → recover/skip`);
                } else {
                    onLog(`[crawl] page error ${summarizeUrlForLog(canonicalUrl)}: ${errMsg.slice(0, 200)} → recover/skip`);
                }
                pageRes = {
                    success: false,
                    fetchFailed: true,
                    validation: { errors: [errMsg] },
                    browserFallbackCountDelta: 0
                };
            } else {
                pageRes = guarded.value;
            }
        }

        browserFallbackCount += pageRes.browserFallbackCountDelta;

        if (pageRes.fetchFailed) {
            ent = queueState.urls[canonicalUrl] || ent;
            ent.attempts = (ent.attempts || 0) + 1;
            ent.lastError = String(pageRes.validation?.errors?.[0] || 'fetch_failed');
            if (ent.attempts <= maxRetries) {
                ent.state = 'queued';
                retryCount += 1;
            } else {
                ent.state = 'failed_terminal';
                ws.appendFailure({
                    url: canonicalUrl,
                    stage: 'fetch',
                    error: ent.lastError
                });
            }
            queueState.urls[canonicalUrl] = ent;
            ws.writeQueueState(queueState);
            finishCount += 1;
            return ent.state === 'queued';
        }

        ent.state = 'extracting';
        queueState.urls[canonicalUrl] = ent;
        ws.writeQueueState(queueState);

        if (!pageRes.success) {
            ent = queueState.urls[canonicalUrl] || ent;
            ent.attempts = (ent.attempts || 0) + 1;
            ent.lastError = pageRes.validation.errors.join(',');
            vLog(`[crawl] validate fail ${canonicalUrl.slice(0, 64)} errors=${ent.lastError}`);
            if (ent.attempts <= maxRetries) {
                ent.state = 'queued';
                retryCount += 1;
            } else {
                ent.state = 'failed_terminal';
                ws.appendFailure({ url: canonicalUrl, stage: 'validate', errors: pageRes.validation.errors });
            }
            queueState.urls[canonicalUrl] = ent;
            ws.writeQueueState(queueState);
            finishCount += 1;
            return ent.state === 'queued';
        }

        ent.state = 'validated';
        queueState.urls[canonicalUrl] = ent;
        ws.appendCsvRecord({ columns, record: pageRes.record });
        if (pageRes.record) {
            const su = String(pageRes.record.SourceURL || '').trim();
            const dup = su && validatedRecords.some((r) => String(r?.SourceURL || '').trim() === su);
            if (!dup) validatedRecords.push(pageRes.record);
        }
        finishCount += 1;
        ws.writeQueueState(queueState);
        if (checkpointEvery > 0 && finishCount % checkpointEvery === 0) {
            onLog(`[crawl] checkpoint finishCount=${finishCount}/${urls.length}`);
        }
        return false;
    };

    /**
     * Process a batch of captured pages with parallel workers.
     * @param {Map<string, { html: string, finalUrl: string }>} htmlMap
     * @param {string[]} batchUrls
     * @returns {Promise<string[]>} URLs that need requeue
     */
    const processBatchParallel = async (htmlMap, batchUrls) => {
        const retryUrls = [];
        const q = [...batchUrls];
        const workerCount = Math.min(concurrency, Math.max(1, q.length));
        const workers = Array.from({ length: workerCount }, async (_, wi) => {
            while (q.length > 0) {
                const u = q.shift();
                if (!u) return;
                const cap = htmlMap.get(u);
                onLog(`[crawl] [w${wi + 1}/${workerCount}] process ${summarizeUrlForLog(u)}`);
                const requeue = await processUrlWithHtml(
                    u,
                    cap?.html || '',
                    cap?.finalUrl || u
                );
                if (requeue) {
                    const entNow = queueState.urls[u] || defaultEntry();
                    entNow.requeueCycles = (entNow.requeueCycles || 0) + 1;
                    if (entNow.requeueCycles > maxRequeueCyclesPerUrl) {
                        entNow.state = 'failed_terminal';
                        entNow.lastError = entNow.lastError || 'requeue_cycle_limit_exceeded';
                        queueState.urls[u] = entNow;
                        ws.appendFailure({
                            url: u,
                            stage: 'requeue_cap',
                            error: `requeue_cycles_exceeded:${entNow.requeueCycles}>${maxRequeueCyclesPerUrl}`
                        });
                        ws.writeQueueState(queueState);
                    } else {
                        queueState.urls[u] = entNow;
                        ws.writeQueueState(queueState);
                        retryUrls.push(u);
                    }
                }
                onLog(`[crawl] [w${wi + 1}/${workerCount}] done    ${summarizeUrlForLog(u)} (${finishCount}/${urls.length})`);
            }
        });
        await Promise.all(workers);
        return retryUrls;
    };

    if (useBatchCapture) {
        const pending = [...workQueue];
        let batchIdx = 0;
        const totalBatches = Math.ceil(pending.length / batchSize);
        while (pending.length > 0) {
            const batch = pending.splice(0, batchSize);
            batchIdx += 1;
            const batchT0 = Date.now();
            onLog(`[crawl] batch ${batchIdx}/${totalBatches} (${batch.length} URLs, parallel tabs) → extension`);
            const captureGuarded = await runWithTimeout(
                'crawl_batch_capture_timeout',
                batchCaptureTimeoutMs + 5_000,
                async () => withSpan(
                    'cli.crawl_batch_capture',
                    { 'crawl.batch.index': batchIdx, 'crawl.batch.size': batch.length },
                    async () => bridgeClient.batchCaptureHtml(batch, {
                        parallelTabs: Math.min(4, batch.length),
                        timeoutMs: Math.max(30_000, batchCaptureTimeoutMs - 5_000),
                        pollRequestTimeoutMs: 15_000,
                        onProgress: ({ completed, total, url, ok }) => {
                            const elapsed = ((Date.now() - batchT0) / 1000).toFixed(1);
                            const status = ok ? 'ok' : 'FAIL';
                            onLog(`[crawl]   capture ${completed}/${total} ${status} (${elapsed}s) ${summarizeUrlForLog(url)}`);
                        }
                    })
                )
            );
            if (!captureGuarded.ok) {
                const errMsg = String(captureGuarded.error?.message || captureGuarded.error || 'batch_capture_failed');
                if (captureGuarded.timedOut) {
                    batchCaptureTimeoutStreak += 1;
                } else {
                    batchCaptureTimeoutStreak = 0;
                }
                if (captureGuarded.timedOut) {
                    onLog(
                        `[crawl] batch ${batchIdx} capture timeout (${batchCaptureTimeoutMs}ms) → `
                        + `mark/requeue ${batch.length} URL(s) without blocking`
                    );
                } else {
                    onLog(
                        `[crawl] batch ${batchIdx} capture error: ${errMsg.slice(0, 220)} → `
                        + `mark/requeue ${batch.length} URL(s)`
                    );
                }
                for (const u of batch) {
                    let ent = queueState.urls[u] || defaultEntry();
                    ent.attempts = (ent.attempts || 0) + 1;
                    ent.requeueCycles = (ent.requeueCycles || 0) + 1;
                    ent.lastError = errMsg;
                    if (
                        ent.attempts <= maxRetries
                        && ent.requeueCycles <= maxRequeueCyclesPerUrl
                    ) {
                        ent.state = 'queued';
                        retryCount += 1;
                        pending.push(u);
                    } else {
                        ent.state = 'failed_terminal';
                        ws.appendFailure({
                            url: u,
                            stage: 'capture',
                            error: ent.requeueCycles > maxRequeueCyclesPerUrl
                                ? `requeue_cycles_exceeded:${ent.requeueCycles}>${maxRequeueCyclesPerUrl}`
                                : errMsg
                        });
                    }
                    queueState.urls[u] = ent;
                    finishCount += 1;
                }
                ws.writeQueueState(queueState);
                if (batchCaptureTimeoutStreak >= maxConsecutiveBatchCaptureTimeouts) {
                    const remaining = pending.splice(0, pending.length);
                    if (remaining.length > 0) {
                        onLog(
                            `[crawl] capture timeout streak ${batchCaptureTimeoutStreak}/${maxConsecutiveBatchCaptureTimeouts} `
                            + `→ terminal-fail remaining ${remaining.length} URL(s) to avoid loop`
                        );
                    }
                    for (const u of remaining) {
                        const ent = queueState.urls[u] || defaultEntry();
                        if (ent.state === 'validated' || ent.state === 'failed_terminal') continue;
                        ent.state = 'failed_terminal';
                        ent.lastError = `batch_capture_timeout_streak_exceeded:${batchCaptureTimeoutStreak}`;
                        queueState.urls[u] = ent;
                        ws.appendFailure({
                            url: u,
                            stage: 'capture',
                            error: ent.lastError
                        });
                        finishCount += 1;
                    }
                    ws.writeQueueState(queueState);
                }
                continue;
            }
            batchCaptureTimeoutStreak = 0;
            const captured = captureGuarded.value;
            browserFallbackCount += batch.length;
            /** @type {Map<string, { html: string, finalUrl: string }>} */
            const htmlMap = new Map();
            for (const row of captured) {
                if (row.ok && row.html) {
                    htmlMap.set(row.url, { html: row.html, finalUrl: row.pageUrl || row.url });
                }
            }
            const capturedOk = captured.filter((r) => r.ok).length;
            const captureElapsed = ((Date.now() - batchT0) / 1000).toFixed(1);
            onLog(`[crawl] batch ${batchIdx} captured: ${capturedOk}/${batch.length} ok in ${captureElapsed}s → processing`);
            const processGuarded = await runWithTimeout(
                'crawl_batch_process_timeout',
                batchProcessTimeoutMs,
                async () => processBatchParallel(htmlMap, batch)
            );
            if (!processGuarded.ok) {
                const errMsg = String(processGuarded.error?.message || processGuarded.error || 'batch_process_failed');
                if (processGuarded.timedOut) {
                    batchProcessTimeoutStreak += 1;
                    onLog(
                        `[crawl] batch ${batchIdx} processing timeout (${batchProcessTimeoutMs}ms) → `
                        + `mark/requeue unresolved URL(s)`
                    );
                } else {
                    batchProcessTimeoutStreak = 0;
                    onLog(
                        `[crawl] batch ${batchIdx} processing error: ${errMsg.slice(0, 220)} → `
                        + `mark/requeue unresolved URL(s)`
                    );
                }
                for (const u of batch) {
                    let ent = queueState.urls[u] || defaultEntry();
                    if (ent.state === 'validated' || ent.state === 'failed_terminal') continue;
                    ent.attempts = (ent.attempts || 0) + 1;
                    ent.requeueCycles = (ent.requeueCycles || 0) + 1;
                    ent.lastError = errMsg;
                    if (
                        ent.attempts <= maxRetries
                        && ent.requeueCycles <= maxRequeueCyclesPerUrl
                    ) {
                        ent.state = 'queued';
                        retryCount += 1;
                        if (!pending.includes(u)) pending.push(u);
                    } else {
                        ent.state = 'failed_terminal';
                        ws.appendFailure({
                            url: u,
                            stage: 'process',
                            error: ent.requeueCycles > maxRequeueCyclesPerUrl
                                ? `requeue_cycles_exceeded:${ent.requeueCycles}>${maxRequeueCyclesPerUrl}`
                                : errMsg
                        });
                    }
                    queueState.urls[u] = ent;
                    finishCount += 1;
                }
                ws.writeQueueState(queueState);
                if (batchProcessTimeoutStreak >= maxConsecutiveBatchProcessTimeouts) {
                    const remaining = pending.splice(0, pending.length);
                    if (remaining.length > 0) {
                        onLog(
                            `[crawl] processing timeout streak ${batchProcessTimeoutStreak}/${maxConsecutiveBatchProcessTimeouts} `
                            + `→ terminal-fail remaining ${remaining.length} URL(s) to avoid loop`
                        );
                    }
                    for (const u of remaining) {
                        const ent = queueState.urls[u] || defaultEntry();
                        if (ent.state === 'validated' || ent.state === 'failed_terminal') continue;
                        ent.state = 'failed_terminal';
                        ent.lastError = `batch_process_timeout_streak_exceeded:${batchProcessTimeoutStreak}`;
                        queueState.urls[u] = ent;
                        ws.appendFailure({
                            url: u,
                            stage: 'process',
                            error: ent.lastError
                        });
                        finishCount += 1;
                    }
                    ws.writeQueueState(queueState);
                }
                continue;
            }
            batchProcessTimeoutStreak = 0;
            const retryUrls = processGuarded.value;
            if (retryUrls.length > 0) {
                pending.push(...retryUrls);
            }
        }
    } else {
        const q = [...workQueue];
        const workerCount = Math.min(concurrency, Math.max(1, q.length || 1));
        const workers = Array.from({ length: workerCount }, async (_, wi) => {
            while (q.length > 0) {
                const u = q.shift();
                if (!u) return;
                onLog(`[crawl] [w${wi + 1}/${workerCount}] start ${summarizeUrlForLog(u)}`);
                const requeue = await processUrlWithHtml(u, '', u);
                if (requeue) q.push(u);
                onLog(`[crawl] [w${wi + 1}/${workerCount}] done  ${summarizeUrlForLog(u)} (${finishCount}/${urls.length})`);
            }
        });
        await Promise.all(workers);
    }

    const successCount = urls.filter((u) => queueState.urls[u]?.state === 'validated').length;
    const failedCount = urls.filter((u) => queueState.urls[u]?.state === 'failed_terminal').length;
    const summary = summarizeCrawlCoverage({
        processedCount: urls.length,
        successCount,
        failedCount,
        records: validatedRecords,
        extractionSchema,
        retryCount,
        browserFallbackCount,
        extractionScriptCache: getExtractionScriptCacheSessionStats()
    });
    if (stateCfg.writeCoverageSummary !== false) {
        ws.writeCoverageSummary(summary);
    }

    const ok = successCount > 0;
    const esc = getExtractionScriptCacheSessionStats();
    if (esc.hits > 0 || esc.misses > 0 || esc.writes > 0) {
        onLog(
            `[crawl] extractionScriptCache hits=${esc.hits} misses=${esc.misses} writes=${esc.writes} fuzzyHits=${esc.fuzzyHits}`
        );
    }
    onLog(`[crawl] done success=${successCount} failed=${failedCount} csv=${ws.paths.recordsCsv}`);
    if (closeBridgeTab) await closeBridgeTab(startUrl);
    return {
        ok,
        skipped: false,
        strategy,
        ...buildStrategyOutcomeFields(strategyDecision),
        successCount,
        failedCount,
        summary,
        recordsCsvPath: ws.paths.recordsCsv,
        workspaceRel: ws.relCrawlDir,
        discoveredUrlCount: urls.length,
        crawlArchivePath: crawlArchiveAbs,
        ...(ok ? {} : { error: 'multi_page_crawl_no_successful_records' })
    };
}
