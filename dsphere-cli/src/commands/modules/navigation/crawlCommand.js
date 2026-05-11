/**
 * `dsphere crawl` — unified crawl command with subcommands:
 *
 *   dsphere crawl list --url "<url>" --goal "<fields>"   (web extraction)
 *   dsphere crawl html                                    (browser extension HTML capture)
 *
 * Legacy aliases (`crawl-html`, `multi-page-crawl`, `web-crawl`) are handled by
 * the command registry in tools.js and routed here.
 */
import fs from 'fs';
import path from 'path';
import { config } from '../../../config.js';
import { readSession } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { createBridgeActionClient } from '../../../automation/executor/bridgeActionClient.js';
import { executeMultiPageCrawl } from '../../../automation/executor/multiPageCrawlExecutor.js';
import { createCrawlRecordRelayExtractor } from '../../../automation/executor/crawlStrategyPlanner.js';
import { printStyledCrawlAiStrategyInteraction } from '../../../automation/executor/crawlAiInteractionPrint.js';
import { cmdCrawlHtml } from './crawlHtmlCommand.js';
import {
    printJson,
    printError,
    printWarn,
    printSuccess,
    printInfo,
    printKv,
    c,
    GRAY
} from '../../commandHandlers.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import {
    resolveSessionUserId,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    buildAuthHeaders,
    normalizeServerUrl,
    buildBridgeUrl
} from '../browser/bridgeClientHelpers.js';

const TERMINAL_STATES = new Set(['completed', 'failed', 'expired']);

const ensureSignedInSession = () => {
    const session = readSession();
    if (!resolveSessionUserId(session)) {
        throw new Error('Not signed in. Run `dsphere signin` first.');
    }
    return session;
};

const localhostToIPv4Url = (rawUrl) => {
    try {
        const u = new URL(rawUrl);
        if (u.hostname === 'localhost') {
            u.hostname = '127.0.0.1';
            return u.toString();
        }
    } catch { /* keep original */ }
    return rawUrl;
};

const isLikelyConnectFailure = (err) => {
    const code = String(err?.cause?.code || err?.code || '').trim();
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') return true;
    const msg = String(err?.message || err || '').toLowerCase();
    return msg.includes('fetch failed') || msg.includes('network') || msg.includes('econnrefused');
};

const requestJson = async ({ url, method = 'GET', headers = {}, body }) => {
    const doFetch = async (targetUrl) => {
        const response = await fetch(targetUrl, {
            method,
            headers,
            body: body == null ? undefined : JSON.stringify(body)
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            const message = String(payload?.error || payload?.message || `Request failed (${response.status})`);
            const error = new Error(message);
            error.code = String(payload?.errorCode || '').trim() || `http_${response.status}`;
            error.status = response.status;
            throw error;
        }
        return payload;
    };
    try {
        return await doFetch(url);
    } catch (err) {
        const alt = localhostToIPv4Url(url);
        if (alt !== url && isLikelyConnectFailure(err)) {
            try { return await doFetch(alt); } catch (err2) { err = err2; }
        }
        const causeCode = err?.cause?.code || err?.cause?.errno;
        const causeMsg = err?.cause?.message ? String(err.cause.message) : '';
        const bits = [
            `${method} ${url} failed`,
            String(err?.message || err),
            causeCode ? `(cause: ${causeCode})` : '',
            causeMsg && causeMsg !== String(err?.message) ? causeMsg : ''
        ].filter(Boolean);
        const wrapped = new Error(bits.join(' '));
        wrapped.cause = err;
        throw wrapped;
    }
};

const pickFirst = (...values) => {
    for (const value of values) {
        const normalized = String(value || '').trim();
        if (normalized) return normalized;
    }
    return '';
};

const parsePositiveInt = (value, fallback) => {
    const n = Number.parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

const parseOptionalNumber = (value) => {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(String(value).trim());
    return Number.isFinite(n) ? n : undefined;
};

/**
 * Build crawlSpec from CLI flags (optional keys omitted when unset).
 * @param {Record<string, unknown>} flags
 */
const buildCrawlTaskPayloadFromFlags = (flags = {}) => {
    const prof = String(flags['planner-dom-clean-profile'] || '').trim().toLowerCase();
    if (!['minimal', 'balanced', 'aggressive'].includes(prof)) return undefined;
    return { plannerDomCleanProfile: prof };
};

const buildCrawlSpecFromFlags = (flags = {}) => {
    const detail = {};
    const state = {};

    const conc = parsePositiveInt(flags.concurrency, null);
    if (conc != null) detail.concurrency = Math.min(16, conc);

    const retries = parsePositiveInt(flags['max-retries'], null);
    if (retries != null) detail.maxRetriesPerUrl = Math.min(5, retries);

    if (flags['checkpoint-every'] != null && String(flags['checkpoint-every']).trim()) {
        const ce = parsePositiveInt(flags['checkpoint-every'], null);
        if (ce != null) state.checkpointEvery = ce;
    }

    if (flags['no-browser-fallback'] === true) {
        detail.browserFallback = false;
    }

    if (flags['min-quality'] != null && String(flags['min-quality']).trim()) {
        const mq = parsePositiveInt(flags['min-quality'], null);
        if (mq != null) detail.minNonEmptyFields = mq;
    }

    if (Object.prototype.hasOwnProperty.call(flags, 'min-useful-ratio')) {
        const r = parseOptionalNumber(flags['min-useful-ratio']);
        detail.minUsefulFieldRatio = r == null ? null : Math.max(0, Math.min(1, r));
    }

    if (flags['enable-relay-extraction'] === true) {
        detail.enableRelayExtraction = true;
    }

    if (flags['no-crawl-artifact-archive'] === true) {
        state.noCrawlArtifactArchive = true;
    }

    return { detail, state };
};

const cmdCrawlList = async ({ positional = [], flags = {} } = {}) => {
    try {
        const startUrl = String(
            pickFirst(flags?.url, flags?.['tab-url'], positional?.[0]) || ''
        ).trim();
        const goalText = String(
            pickFirst(flags?.goal, positional?.slice(1).join(' ')) || ''
        ).trim();
        if (!startUrl) {
            throw new Error(
                'Missing URL. Usage: dsphere crawl list "<url>" "<goal>" or --url "<url>" --goal "<goal>"'
            );
        }
        if (!goalText) {
            throw new Error(
                'Missing goal / field instructions. Usage: dsphere crawl list "<url>" "<goal>" or --goal "…"'
            );
        }

        const dryRun = flags['dry-run'] === true;
        const verbose = flags.verbose === true;
        const crawlSpec = buildCrawlSpecFromFlags(flags);
        const crawlTaskPayload = buildCrawlTaskPayloadFromFlags(flags);

        if (dryRun) {
            const useAiStrategyPolicy = flags['no-ai-strategy-policy'] !== true;
            const crawlResult = await executeMultiPageCrawl({
                startUrl,
                goal: goalText,
                workspaceDir: config.workspaceDir,
                bridgeClient: null,
                dryRun: true,
                crawlSpec,
                taskPayload: crawlTaskPayload,
                verbose
            });
            const aiStrategyPolicy = {
                enabled: useAiStrategyPolicy,
                mode: 'deterministic_preview'
            };
            if (flags?.json) {
                printJson({
                    ok: Boolean(crawlResult.ok),
                    dryRun: true,
                    aiStrategyPolicy,
                    strategyResolutionMode: 'deterministic_preview',
                    ...crawlResult
                });
            } else {
                printInfo('Dry run (no bridge / no filesystem writes).');
                printKv('AI strategy policy (live)', c(GRAY, useAiStrategyPolicy ? 'enabled' : 'disabled (--no-ai-strategy-policy)'));
                printKv('Strategy resolution (this dry-run)', c(GRAY, 'deterministic_preview (no WebSocket planner)'));
                printKv('URL', c(GRAY, startUrl));
                printKv('Strategy', c(GRAY, String(crawlResult.strategy || 'auto')));
                printKv('Discovered URL count (estimated)', c(GRAY, String(crawlResult.discoveredUrlCount ?? '?')));
                printKv('Single-page fallback', c(GRAY, String(Boolean(crawlResult.singlePageFallback))));
                if (crawlResult.extractionSchema?.fields?.length) {
                    printKv('Inferred fields', c(GRAY, String(crawlResult.extractionSchema.fields.length)));
                }
                printSuccess('Dry run complete.');
            }
            return;
        }

        const crawlSessionId = `crawl-list-${Date.now()}`;

        const session = ensureSignedInSession();
        const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
        const bridgeClient = createBridgeActionClient({
            session,
            serverUrl,
            flags,
            requestJson,
            buildBridgeUrl,
            buildAuthHeaders,
            withBridgeUserIdQuery,
            bridgeActorBodyFields,
            TERMINAL_STATES
        });
        const useAiStrategyPolicy = flags['no-ai-strategy-policy'] !== true;
        const wsCrawl = new WsClient({ serverUrl });
        const guard = createShutdownGuard({ label: 'Stopping crawl', silent: flags?.json });
        guard.register(() => { try { wsCrawl.socket?.terminate(); } catch { /* ignore */ } });

        try {
            const recordRelayExtractor = crawlSpec.detail?.enableRelayExtraction === true
                ? createCrawlRecordRelayExtractor({
                    ws: wsCrawl,
                    onLog: (line) => {
                        if (!flags?.json && verbose) printInfo(line);
                    }
                })
                : null;
            void recordSubInteraction({
                sessionId: crawlSessionId, commandName: 'crawl',
                category: 'automation_execution', status: 'running', goalKey: goalText,
                payload: { summary: `Crawl list started: ${startUrl}`, event: { type: 'ai_interaction', stage: 'crawl_start', url: startUrl } }
            }).catch(() => null);
            const crawlResult = await executeMultiPageCrawl({
                startUrl,
                goal: goalText,
                workspaceDir: config.workspaceDir,
                bridgeClient,
                crawlSpec,
                taskPayload: crawlTaskPayload,
                codePlannerWs: wsCrawl,
                aiCrawlStrategy: useAiStrategyPolicy
                    ? {
                        ws: wsCrawl,
                        onLog: (line) => {
                            if (!flags?.json && verbose) printInfo(line);
                        }
                    }
                    : null,
                onAiCrawlInteraction: !flags?.json
                    ? printStyledCrawlAiStrategyInteraction
                    : undefined,
                recordRelayExtractor,
                verbose,
                onLog: (line) => {
                    if (!flags?.json) printInfo(line);
                }
            });
            const outPath = String(flags?.output || '').trim();
            if (outPath && crawlResult.recordsCsvPath && fs.existsSync(crawlResult.recordsCsvPath)) {
                fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
                fs.copyFileSync(crawlResult.recordsCsvPath, path.resolve(outPath));
                if (!flags?.json) printKv('Output', c(GRAY, path.resolve(outPath)));
            } else if (!flags?.json && crawlResult.recordsCsvPath) {
                printKv('Records CSV', c(GRAY, crawlResult.recordsCsvPath));
            }
            if (!flags?.json && crawlResult.crawlArchivePath) {
                printKv('Crawl archive', c(GRAY, crawlResult.crawlArchivePath));
            }
            if (!flags?.json && crawlResult.summary?.perFieldFillRate && typeof crawlResult.summary.perFieldFillRate === 'object') {
                const fill = crawlResult.summary.perFieldFillRate;
                for (const [k, v] of Object.entries(fill)) {
                    printKv(`Fill rate ${k}`, c(GRAY, String(v)));
                }
            }
            if (!flags?.json && crawlResult.strategy) {
                printKv('Strategy', c(GRAY, String(crawlResult.strategy)));
                if (crawlResult.strategySource) {
                    printKv('Strategy Source', c(GRAY, String(crawlResult.strategySource)));
                }
                if (crawlResult.strategyReason) {
                    printKv('Strategy Reason', c(GRAY, String(crawlResult.strategyReason)));
                }
            }
            if (flags?.json) {
                printJson({
                    ok: Boolean(crawlResult.ok),
                    strategy: crawlResult.strategy || null,
                    strategySource: crawlResult.strategySource || null,
                    strategyReason: crawlResult.strategyReason || null,
                    strategyConfidence: crawlResult.strategyConfidence ?? null,
                    successCount: crawlResult.successCount,
                    failedCount: crawlResult.failedCount,
                    recordsCsvPath: crawlResult.recordsCsvPath || null,
                    workspaceRel: crawlResult.workspaceRel || null,
                    crawlArchivePath: crawlResult.crawlArchivePath || null,
                    singlePageFallback: Boolean(crawlResult.singlePageFallback),
                    error: crawlResult.error || null
                });
            } else if (crawlResult.ok) {
                const mode = crawlResult.urlListingMode ? 'url-listing'
                    : crawlResult.listingProbeUsed ? 'listing-extract'
                    : crawlResult.singlePageFallback ? 'single-page' : 'multi-page';
                printSuccess(`Extraction finished (${mode}): ${crawlResult.successCount} record(s).`);
                void recordSubInteraction({
                    sessionId: crawlSessionId, commandName: 'crawl',
                    category: 'automation_execution', status: 'succeeded', goalKey: goalText,
                    payload: { summary: `Crawl finished (${mode}): ${crawlResult.successCount} records`, event: { type: 'ai_interaction', stage: 'crawl_finished', mode, records: crawlResult.successCount } }
                }).catch(() => null);
            } else {
                printWarn(`Extraction finished with issues: ${String(crawlResult.error || 'failed')}`);
                void recordSubInteraction({
                    sessionId: crawlSessionId, commandName: 'crawl',
                    category: 'automation_execution', status: 'failed', goalKey: goalText,
                    payload: { summary: `Crawl failed: ${crawlResult.error || 'unknown'}`, event: { type: 'ai_interaction', stage: 'crawl_failed' } }
                }).catch(() => null);
                process.exitCode = 1;
            }
        } finally {
            guard.dispose();
            try { wsCrawl.socket?.close(1000, 'crawl-list-done'); } catch { /* ignore */ }
            if (wsCrawl.closeTimer) clearTimeout(wsCrawl.closeTimer);
        }
    } catch (err) {
        printError(String(err?.message || err));
        process.exitCode = 1;
    }
};

const CRAWL_SUBCOMMANDS = new Set(['list', 'html']);

const printCrawlUsage = () => {
    printInfo('Usage: dsphere crawl <subcommand> [options]');
    printInfo('');
    printInfo('Subcommands:');
    printInfo('  list   Web extraction via extension bridge: listing capture, URL discovery, per-page extract to CSV');
    printInfo('         dsphere crawl list --url "<url>" --goal "<fields>"');
    printInfo('  html   Browser extension HTML capture with incremental monitoring, compile to markdown');
    printInfo('         dsphere crawl html');
    printInfo('');
    printInfo('Legacy aliases: crawl-html, multi-page-crawl, web-crawl');
};

/**
 * Unified `dsphere crawl` router — dispatches to `list` or `html` subcommand.
 * Called directly for `dsphere crawl [sub] ...` and also used by legacy alias
 * handlers in tools.js that inject the subcommand.
 */
export const cmdCrawl = async ({ positional = [], flags = {} } = {}) => {
    const sub = String(positional?.[0] || '').trim().toLowerCase();

    if (sub === 'list') {
        return cmdCrawlList({ positional: positional.slice(1), flags });
    }
    if (sub === 'html') {
        return cmdCrawlHtml({ positional: positional.slice(1), flags });
    }

    if (sub && !CRAWL_SUBCOMMANDS.has(sub)) {
        printError(`Unknown crawl subcommand: "${sub}"`);
        printInfo('');
    }
    printCrawlUsage();
    process.exitCode = sub ? 1 : 0;
};
