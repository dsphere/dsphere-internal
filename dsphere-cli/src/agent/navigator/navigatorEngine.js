/**
 * Browser Navigator Engine — Plan-Execute-Verify loop.
 *
 * Navigates from a start URL to a target page using:
 *   - Planner ("Thinker"): high-reasoning LLM analyzes DOM + screenshot + goal → decides next action
 *   - Executor ("Hands"): browser extension carries out click/goto/scroll via bridge
 *   - Verifier ("Eyes"): vision LLM compares before/after screenshots to confirm success
 *
 * On success, returns the final page content and the recorded navigation route for replay.
 */
import crypto from 'node:crypto';
import { config } from '../../config.js';
import {
    findActiveCrawlHtmlSession,
    stopCrawlHtmlSession,
    runCrawlHtmlWorkflow
} from '../../commands/modules/browser/crawlHtmlBridgeWorkflow.js';
import {
    requestNavigatorPlan,
    requestNavigatorPlanStreaming,
    requestNavigatorVerify,
    requestNavigatorPlanAndVerify,
    buildPlanPayload,
    buildVerifyPayload,
    buildPlanAndVerifyPayload
} from './navigatorPlanner.js';
import { computeDomFingerprint, computeDomDiff } from './navigatorDomDiff.js';
import { lookupCachedPlan, storePlanResponse, invalidateCachedPlan } from './navigatorPlanCache.js';
import { pruneForNavigator } from './navigatorDomPruner.js';
import {
    lookupCachedRoute,
    writeCachedRoute,
    recordRouteOutcome,
    classifyStepCategory
} from './navigationRouteCache.js';
import { recordSubInteraction } from '../../memory/interactionRecorder.js';
import { enrichAutomationProgressEventForMemory } from '../../memory/automationScreenshotSync.js';
import { executeUploadFileAction, executeComputerAction } from './navigatorOsActions.js';
import { executeMicroPlan } from '../../automation/executor/bridgeActionClient.js';
import { settleAfterAction } from './navigatorSettle.js';
import { tryDeterministicVerify } from './navigatorDeterministicVerify.js';
import { mapPlannerActionToBridge } from './navigatorActionMapper.js';
import { archiveStepArtifacts } from './navigatorArtifacts.js';
import { capturePageState } from './navigatorPageCapture.js';
import {
    evaluateReplayAssertions,
    hasRequiredAssertionFailures,
    normalizeAssertionBundle
} from './replayAssertionWorkflow.js';

const DEFAULT_MAX_STEPS = 30;
const MAX_RETRIES_PER_ACTION = 2;
const MAX_CONSECUTIVE_REPLANS = 3;
const MAX_ARRIVAL_VERIFY_FAILURES = 4;
const MAX_HISTORY = 20;
const PLANNER_DOM_MAX_BYTES = 400_000;
const ENTER_OS_FALLBACK_AFTER_DOM_FAILURES = 2;
const REPLAY_FINAL_VERIFY_RETRY_TIMEOUT_MS = 120_000;
const CACHE_REPLAY_FINAL_VERIFY_TIMEOUT_MS = 20_000;
const CACHE_REPLAY_FINAL_VERIFY_RETRY_TIMEOUT_MS = 45_000;
const REPLAY_FILTER_BEFORE_STATE_FRESH_MS = 12_000;
const REPLAY_INITIAL_CAPTURE_MAX_POLL_MS = 2500;
const REPLAY_FILTER_REFRESH_CAPTURE_MAX_POLL_MS = 3000;
const CRAWL_HTML_BRIDGE_TASK_TYPE = 'bridge.cli.crawlHtml';
const CRAWL_SESSION_INIT_TIMEOUT_MS = 30_000;
const CRAWL_SESSION_POLL_MS = 2_000;
const CRAWL_PENDING_POLL_MS = 2_000;
const CRAWL_PENDING_MAX_WAIT_MS = 20_000;

// ── Progress upload helper ───────────────────────────────────

const emitNavigatorProgress = async ({
    taskSessionId, target, stepNum, eventType, status, summary,
    action, model, screenshotPath, apiClient
}) => {
    const event = {
        type: 'ai_interaction',
        step: stepNum,
        stage: eventType,
        provider: model?.split('/')?.[0] || null,
        model: model || null,
        action: action || null,
        ...(screenshotPath ? { screenshotPath } : {})
    };
    const enriched = await enrichAutomationProgressEventForMemory(event, { apiClient }).catch(() => event);
    void recordSubInteraction({
        sessionId: taskSessionId,
        commandName: 'navigate',
        category: 'automation_execution',
        status: status || 'running',
        goalKey: target,
        payload: { summary: summary || '', event: enriched }
    }).catch(() => null);
};

// ── Log helpers ──────────────────────────────────────────────

const resolveAiModelLabel = (response) => {
    const w = response?.aiWorker;
    if (!w) return null;
    return [w.provider, w.modelName].filter(Boolean).join('/') || null;
};

const fmtLatency = (ms) => (ms > 0 ? `${(ms / 1000).toFixed(1)}s` : '');

const clipText = (text, maxLen = 600) => {
    const s = String(text || '').trim();
    return s.length > maxLen ? `${s.slice(0, maxLen)}…(${s.length} chars)` : s;
};

const summarizeActionExecutionDiagnostics = (actionResult) => {
    const diagnostics = actionResult?.diagnostics && typeof actionResult.diagnostics === 'object'
        ? actionResult.diagnostics
        : null;
    if (!diagnostics) return '';
    const parts = [
        diagnostics.resolution ? `resolution=${diagnostics.resolution}` : '',
        diagnostics.resolvedCandidateId ? `candidateId=${diagnostics.resolvedCandidateId}` : '',
        diagnostics.selfHealUsed ? 'selfHeal=yes' : '',
        diagnostics.targetLabel ? `target="${clipText(diagnostics.targetLabel, 80)}"` : '',
        diagnostics.selectorUsed ? `selector=${clipText(diagnostics.selectorUsed, 80)}` : '',
        diagnostics.resolvedSelectorHint ? `hint=${clipText(diagnostics.resolvedSelectorHint, 80)}` : ''
    ].filter(Boolean);
    return parts.join(' | ');
};

const extractBridgeActionResult = (rawResult) => {
    const direct = rawResult?.actionResult;
    if (direct && typeof direct === 'object') return direct;
    const nested = rawResult?.result?.output?.metadata?.actionResult;
    if (nested && typeof nested === 'object') return nested;
    return rawResult && typeof rawResult === 'object' ? rawResult : {};
};

const NETWORK_VERIFY_ACTION_TYPES = new Set(['click', 'type', 'press', 'goto', 'navigate']);
const EXTENSION_READINESS_GATE_ACTION_TYPES = new Set(['click', 'type', 'fill', 'press']);

const normalizeExpectedNetworkFingerprints = (rawFingerprints = []) => {
    const out = [];
    const list = Array.isArray(rawFingerprints) ? rawFingerprints : [];
    for (let i = 0; i < list.length; i++) {
        const raw = list[i];
        if (!raw || typeof raw !== 'object') continue;
        const method = String(raw.method || '').trim().toUpperCase().slice(0, 12);
        const urlPattern = String(raw.urlPattern || raw.urlContains || raw.pathPattern || '').trim().slice(0, 240);
        const statusClassRaw = String(raw.statusClass || raw.expectedStatusClass || '').trim().toLowerCase();
        const statusClass = /^[1-5]xx$/.test(statusClassRaw) || statusClassRaw === 'error'
            ? statusClassRaw
            : '';
        const requestTypeRaw = String(raw.requestType || raw.type || '').trim().toLowerCase();
        const requestType = requestTypeRaw === 'fetch' || requestTypeRaw === 'xmlhttprequest'
            ? requestTypeRaw
            : '';
        const minCount = Number.isFinite(Number(raw.minCount)) && Number(raw.minCount) > 0
            ? Math.min(10, Math.floor(Number(raw.minCount)))
            : 1;
        if (!method && !urlPattern && !statusClass && !requestType) continue;
        out.push({
            id: String(raw.id || `fp_${out.length + 1}`).trim().slice(0, 40),
            ...(method ? { method } : {}),
            ...(urlPattern ? { urlPattern } : {}),
            ...(statusClass ? { statusClass } : {}),
            ...(requestType ? { requestType } : {}),
            minCount,
            required: raw.required !== false
        });
        if (out.length >= 8) break;
    }
    return out;
};

const buildActionForExecutionWithNetwork = (
    bridgeAction = {},
    { step = null, enableExtensionReadinessGate = false } = {}
) => {
    const type = String(bridgeAction?.type || '').trim().toLowerCase();
    let actionForExecution = bridgeAction;
    if (enableExtensionReadinessGate
        && config.navigatorExtensionReadinessGateEnabled
        && EXTENSION_READINESS_GATE_ACTION_TYPES.has(type)) {
        actionForExecution = {
            ...actionForExecution,
            extensionReadinessGate: {
                enabled: true,
                timeoutMs: Math.max(1200, Number(config.navigatorExtensionReadinessGateTimeoutMs) || 8000)
            }
        };
    }

    if (!config.navigatorNetworkVerificationEnabled) return actionForExecution;
    if (!NETWORK_VERIFY_ACTION_TYPES.has(type)) return actionForExecution;
    const expectedFingerprints = normalizeExpectedNetworkFingerprints(
        step?.networkFingerprints
        || actionForExecution?.networkFingerprints
        || actionForExecution?.expectedNetworkFingerprints
        || actionForExecution?.networkVerification?.expectedFingerprints
    );
    return {
        ...actionForExecution,
        networkVerification: {
            enabled: true,
            postActionWaitMs: Math.max(0, Number(config.navigatorNetworkVerificationWindowMs) || 0),
            maxEvents: Math.max(1, Number(config.navigatorNetworkVerificationMaxEvents) || 40),
            ...(expectedFingerprints.length > 0 ? { expectedFingerprints } : {})
        }
    };
};

const extractExtensionReadinessGate = (actionResult = {}) => {
    const gate = actionResult?.readinessGate;
    if (!gate || typeof gate !== 'object' || gate.enabled !== true) return null;
    return {
        stable: gate.stable === true,
        elapsedMs: Math.max(0, Number(gate.elapsedMs) || 0),
        contentReady: gate.contentReady === true,
        domStable: gate.domStable === true
    };
};

const canSkipReplaySettleWithReadinessGate = (readinessGate) =>
    config.navigatorExtensionReadinessGateEnabled && readinessGate?.stable === true;

const resolveReplayCaptureWindow = (readinessGate, defaultMaxPollMs = 5000) => {
    const baseMaxPollMs = Math.max(1000, Number(defaultMaxPollMs) || 5000);
    if (canSkipReplaySettleWithReadinessGate(readinessGate)) {
        return {
            afterActionSettleMs: 0,
            maxPollMs: Math.min(1200, Math.max(800, baseMaxPollMs)),
            screenshotMaxRetries: 0
        };
    }
    return {
        afterActionSettleMs: 1500,
        maxPollMs: baseMaxPollMs,
        screenshotMaxRetries: 2
    };
};

const hasReplayStateEvidence = (state) => Boolean(
    state && (
        String(state.url || '').trim()
        || String(state.html || '').trim()
        || state.screenshot
    )
);

const logReplayReadinessGate = (onLog, prefix, readinessGate) => {
    if (!readinessGate || typeof onLog !== 'function') return;
    const detail = [
        readinessGate.contentReady ? 'content_ready' : '',
        readinessGate.domStable ? 'dom_stable' : ''
    ].filter(Boolean).join(',');
    onLog(`${prefix} readiness gate: ${readinessGate.stable ? 'stable' : 'timeout'} (${Math.round(readinessGate.elapsedMs)}ms${detail ? `, ${detail}` : ''})`);
};

const extractNetworkSummaryFromActionResult = (actionResult = {}) => {
    const summary = actionResult?.networkSummary;
    return summary && typeof summary === 'object' ? summary : null;
};

const buildNetworkSummaryForVerifyPayload = (networkSummary) => {
    if (!networkSummary || typeof networkSummary !== 'object') return undefined;
    const metricsRaw = networkSummary.metrics && typeof networkSummary.metrics === 'object'
        ? networkSummary.metrics
        : {};
    const metrics = {
        total: Number(metricsRaw.total) || 0,
        successCount: Number(metricsRaw.successCount) || 0,
        errorCount: Number(metricsRaw.errorCount) || 0,
        mutatingCount: Number(metricsRaw.mutatingCount) || 0,
        highSignalCount: Number(metricsRaw.highSignalCount) || 0
    };
    const eventsRaw = Array.isArray(networkSummary.events) ? networkSummary.events : [];
    const events = eventsRaw.slice(-6).map((evt) => ({
        method: String(evt?.method || '').slice(0, 12),
        urlPattern: String(evt?.urlPattern || '').slice(0, 240),
        statusClass: String(evt?.statusClass || '').slice(0, 12),
        contentType: String(evt?.contentType || '').slice(0, 60),
        durationBucket: String(evt?.durationBucket || '').slice(0, 20),
        ...(evt?.error ? { error: String(evt.error).slice(0, 120) } : {})
    }));
    const fingerprintMatchesRaw = networkSummary.fingerprintMatches && typeof networkSummary.fingerprintMatches === 'object'
        ? networkSummary.fingerprintMatches
        : null;
    const fingerprintMatches = fingerprintMatchesRaw
        ? {
            required: Number(fingerprintMatchesRaw.required) || 0,
            matched: Number(fingerprintMatchesRaw.matched) || 0,
            allMatched: Boolean(fingerprintMatchesRaw.allMatched)
        }
        : undefined;
    return {
        actionType: String(networkSummary.actionType || '').trim() || undefined,
        metrics,
        events,
        ...(fingerprintMatches ? { fingerprintMatches } : {})
    };
};

const summarizeNetworkForLog = (networkSummary) => {
    if (!networkSummary || typeof networkSummary !== 'object') return '';
    const metrics = networkSummary.metrics && typeof networkSummary.metrics === 'object'
        ? networkSummary.metrics
        : {};
    const total = Number(metrics.total) || 0;
    const ok = Number(metrics.successCount) || 0;
    const err = Number(metrics.errorCount) || 0;
    const high = Number(metrics.highSignalCount) || 0;
    return `network(total=${total}, ok=${ok}, err=${err}, highSignal=${high})`;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

const truncateUtf8 = (str, maxBytes) => {
    const s = String(str || '');
    const enc = new TextEncoder();
    if (enc.encode(s).length <= maxBytes) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2);
        if (enc.encode(s.slice(0, mid)).length <= maxBytes) lo = mid;
        else hi = mid - 1;
    }
    return s.slice(0, lo);
};


// ── Crawl-HTML session helpers ────────────────────────────────

const extractSessionIdFromProgressEvents = (task) => {
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    for (const evt of events) {
        const sid = evt?.payload?.sessionId;
        if (sid && (evt.type === 'crawl_html_active' || evt.type === 'crawl_html_progress')) {
            return String(sid);
        }
    }
    return null;
};

/**
 * @returns {{ sessionId: string, bridgeTaskId: string|null }}
 */
const initCrawlHtmlSession = async ({ serverUrl, session, bridgeHelpers, onLog }) => {
    const { requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields } = bridgeHelpers;
    const headers = buildAuthHeaders(session);
    const helpers = { session, serverUrl, requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields };

    const existing = await findActiveCrawlHtmlSession(helpers).catch(() => null);
    if (existing?.sessionId) {
        onLog(`[crawl-html] session attached: ${existing.sessionId}`);
        return { sessionId: existing.sessionId, bridgeTaskId: null };
    }

    onLog('[crawl-html] starting capture session…');
    const correlationId = `nav-crawl-${Date.now()}`;
    const created = await requestJson({
        url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
        method: 'POST',
        headers,
        body: {
            ...bridgeActorBodyFields(session),
            taskType: CRAWL_HTML_BRIDGE_TASK_TYPE,
            taskPayload: { workspaceId: `nav-crawl-${crypto.randomUUID().slice(0, 8)}` },
            correlationId, traceId: correlationId
        }
    });
    const bridgeTaskId = created.taskSessionId;

    const started = Date.now();
    let bridgeTaskTerminal = false;
    while ((Date.now() - started) < CRAWL_SESSION_INIT_TIMEOUT_MS) {
        await sleep(CRAWL_SESSION_POLL_MS);
        const popup = await findActiveCrawlHtmlSession(helpers).catch(() => null);
        if (popup?.sessionId) {
            onLog(`[crawl-html] session ready: ${popup.sessionId}`);
            return { sessionId: popup.sessionId, bridgeTaskId };
        }
        if (!bridgeTaskTerminal) {
            try {
                const task = await requestJson({
                    url: withBridgeUserIdQuery(
                        buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(bridgeTaskId)}`),
                        session
                    ),
                    method: 'GET', headers
                });
                if (['completed', 'failed', 'expired'].includes(String(task?.status || '').toLowerCase())) {
                    bridgeTaskTerminal = true;
                }
                const sid = extractSessionIdFromProgressEvents(task);
                if (sid) {
                    onLog(`[crawl-html] session ready: ${sid}`);
                    return { sessionId: sid, bridgeTaskId };
                }
            } catch { /* poll error, retry */ }
        }
    }
    throw new Error('[crawl-html] session init timed out');
};

const normalizePageUrl = (u) => String(u || '').trim().toLowerCase().replace(/\/+$/, '').replace(/[?#].*$/, '');
const normalizeReplayStartUrl = (u) => String(u || '').trim().toLowerCase().replace(/\/+$/, '').replace(/#.*$/, '');

const normalizeBaseUrlOverride = (value = '') => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
        const parsed = new URL(candidate);
        const protocol = String(parsed.protocol || '').toLowerCase();
        if (protocol !== 'http:' && protocol !== 'https:') return '';
        if (parsed.username || parsed.password) return '';
        if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) return '';
        return `${parsed.protocol}//${parsed.host}`;
    } catch {
        return '';
    }
};

const applyBaseUrlOverrideToUrl = (targetUrl = '', baseUrlOverride = '') => {
    const rawUrl = String(targetUrl || '').trim();
    const normalizedBase = normalizeBaseUrlOverride(baseUrlOverride);
    if (!rawUrl || !normalizedBase) return rawUrl;
    try {
        const parsedBase = new URL(normalizedBase);
        const parsedTarget = new URL(rawUrl, parsedBase);
        parsedTarget.protocol = parsedBase.protocol;
        parsedTarget.host = parsedBase.host;
        parsedTarget.username = '';
        parsedTarget.password = '';
        return parsedTarget.toString();
    } catch {
        return rawUrl;
    }
};

const applyBaseUrlOverrideToRoute = (route = [], baseUrlOverride = '') => {
    const normalizedBase = normalizeBaseUrlOverride(baseUrlOverride);
    if (!Array.isArray(route) || route.length <= 0 || !normalizedBase) return route;
    return route.map((step) => {
        const actionType = String(step?.action?.type || '').trim().toLowerCase();
        if ((actionType !== 'goto' && actionType !== 'navigate') || !step?.action?.url) {
            return step;
        }
        const rewrittenUrl = applyBaseUrlOverrideToUrl(step.action.url, normalizedBase);
        if (!rewrittenUrl || rewrittenUrl === step.action.url) return step;
        return {
            ...step,
            action: {
                ...step.action,
                url: rewrittenUrl
            },
            ...(step.resultUrl ? { resultUrl: applyBaseUrlOverrideToUrl(step.resultUrl, normalizedBase) } : {})
        };
    });
};

const applyBaseUrlOverrideToAction = (action = null, baseUrlOverride = '') => {
    if (!action || typeof action !== 'object') return action;
    const actionType = String(action.type || '').trim().toLowerCase();
    if ((actionType !== 'goto' && actionType !== 'navigate') || !action.url) return action;
    const rewrittenUrl = applyBaseUrlOverrideToUrl(action.url, baseUrlOverride);
    if (!rewrittenUrl || rewrittenUrl === action.url) return action;
    return {
        ...action,
        url: rewrittenUrl
    };
};

const stripRedundantLeadingStartGoto = (route = [], startUrl = '') => {
    if (!Array.isArray(route) || route.length < 1) return [];
    const first = route[0];
    const type = String(first?.action?.type || '').trim().toLowerCase();
    if (type !== 'goto' && type !== 'navigate') return route;
    const firstUrl = String(first?.action?.url || '').trim();
    const expectedStart = String(startUrl || '').trim();
    if (!firstUrl || !expectedStart) return route;
    if (normalizeReplayStartUrl(firstUrl) !== normalizeReplayStartUrl(expectedStart)) return route;
    return route.slice(1);
};

const extractHostname = (url) => {
    try { return new URL(url.startsWith('http') ? url : `https://${url}`).hostname; } catch { return ''; }
};

/**
 * Select pending pages that match the target URL.
 * Priority: exact URL > same hostname > any pending (redirect fallback).
 * Sites commonly redirect (e.g. / → /explore, /login → /dashboard),
 * so we always fall back to same-origin and then any-pending rather than
 * returning nothing.
 */
const selectPendingForTarget = (pending, targetNorm) => {
    if (!targetNorm) return pending;

    const exact = pending.filter(p => normalizePageUrl(p.url) === targetNorm);
    if (exact.length > 0) return exact;

    const targetHost = extractHostname(targetNorm);
    if (targetHost) {
        const sameHost = pending.filter(p => extractHostname(p.url) === targetHost);
        if (sameHost.length > 0) return sameHost;
    }

    return pending;
};

const pollCrawlHtmlPage = async ({ serverUrl, session, crawlSessionId, targetUrl, bridgeHelpers, maxWaitMs }) => {
    const { requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields } = bridgeHelpers;
    const headers = buildAuthHeaders(session);
    const started = Date.now();
    const targetNorm = normalizePageUrl(targetUrl);
    let bestResult = null;
    let initialFoundAt = 0;
    const baseMaxWaitMs = (Number.isFinite(maxWaitMs) && maxWaitMs > 0) ? maxWaitMs : CRAWL_PENDING_MAX_WAIT_MS;
    const extraWaitForIncrementalMs = baseMaxWaitMs >= CRAWL_PENDING_MAX_WAIT_MS ? 15_000 : 0;

    const effectiveDeadline = () => {
        if (initialFoundAt && extraWaitForIncrementalMs > 0) {
            return Math.max(started + baseMaxWaitMs, initialFoundAt + extraWaitForIncrementalMs);
        }
        return started + baseMaxWaitMs;
    };

    while (Date.now() < effectiveDeadline()) {
        try {
            const data = await requestJson({
                url: withBridgeUserIdQuery(
                    buildBridgeUrl(serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(crawlSessionId)}/pages/pending`),
                    session
                ),
                method: 'GET', headers
            });
            const pending = Array.isArray(data?.pending) ? data.pending : [];
            if (pending.length > 0) {
                const forTarget = selectPendingForTarget(pending, targetNorm);

                if (forTarget.length > 0) {
                    const incrementals = forTarget.filter(p => p.capturePhase === 'incremental');
                    const pick = incrementals[incrementals.length - 1] || forTarget[forTarget.length - 1];

                    const result = {
                        html: String(pick.html || ''),
                        navHtml: String(pick.navHtml || ''),
                        url: String(pick.url || '').trim(),
                        pageTitle: String(pick.pageTitle || '').trim(),
                        pageId: String(pick.pageId || '').trim(),
                        capturePhase: String(pick.capturePhase || 'initial')
                    };

                    if (!bestResult || result.html.length > bestResult.html.length) {
                        bestResult = result;
                    }

                    if (result.capturePhase === 'incremental') {
                        await markPageArchived({ serverUrl, session, crawlSessionId, pageId: result.pageId, bridgeHelpers });
                        return result;
                    }

                    if (!initialFoundAt) initialFoundAt = Date.now();

                    if ((Date.now() - initialFoundAt) >= extraWaitForIncrementalMs) {
                        await markPageArchived({ serverUrl, session, crawlSessionId, pageId: bestResult.pageId, bridgeHelpers });
                        return bestResult;
                    }
                }
            }
        } catch { /* retry */ }
        await sleep(CRAWL_PENDING_POLL_MS);
    }

    if (bestResult?.pageId) {
        await markPageArchived({ serverUrl, session, crawlSessionId, pageId: bestResult.pageId, bridgeHelpers }).catch(() => {});
    }
    return bestResult;
};

/**
 * Push-based alternative to pollCrawlHtmlPage. Sends a single WS request
 * that blocks server-side until a page is ingested, eliminating polling latency.
 *
 * @returns {{ page: object|null, fallback: boolean }}
 *   page — captured page data, or null if nothing was captured.
 *   fallback — true when the WS call itself failed (unsupported, disconnected)
 *              and the caller should fall back to polling.  When false the
 *              server responded normally (page just wasn't available) so polling
 *              won't help either.
 */
const awaitCrawlHtmlPage = async ({ ws, crawlSessionId, targetUrl, maxWaitMs, session }) => {
    if (!ws || !crawlSessionId) return { page: null, fallback: true };
    const serverTimeout = (Number.isFinite(maxWaitMs) && maxWaitMs > 0) ? maxWaitMs : CRAWL_PENDING_MAX_WAIT_MS;
    const clientTimeout = serverTimeout + 5000;
    const userId = String(session?.userId ?? session?.id ?? '').trim();
    try {
        const data = await ws.request('runner.cli.crawl-html.awaitPage', {
            sessionId: crawlSessionId,
            targetUrl: targetUrl || null,
            timeoutMs: serverTimeout,
            userId: userId || undefined
        }, clientTimeout);
        const page = data?.page;
        if (!page?.html) return { page: null, fallback: false };
        return {
            page: {
                html: String(page.html || ''),
                navHtml: String(page.navHtml || ''),
                url: String(page.url || '').trim(),
                pageTitle: String(page.pageTitle || '').trim(),
                pageId: String(page.pageId || '').trim(),
                capturePhase: String(page.capturePhase || 'initial')
            },
            fallback: false
        };
    } catch {
        return { page: null, fallback: true };
    }
};

const markPageArchived = async ({ serverUrl, session, crawlSessionId, pageId, bridgeHelpers }) => {
    if (!crawlSessionId || !pageId) return;
    const { requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields } = bridgeHelpers;
    await requestJson({
        url: withBridgeUserIdQuery(
            buildBridgeUrl(serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(crawlSessionId)}/pages/${encodeURIComponent(pageId)}/archived`),
            session
        ),
        method: 'POST',
        headers: buildAuthHeaders(session),
        body: { ...bridgeActorBodyFields(session) }
    });
};

/**
 * Drain all currently-pending crawl-html pages so the next poll only sees
 * pages captured AFTER this point.  Prevents stale pages from wrong URLs
 * leaking into after-action captures.
 */
const flushPendingPagesCore = async ({ crawlSessionId, serverUrl, session, bridgeHelpers }) => {
    if (!crawlSessionId || !serverUrl || !session || !bridgeHelpers) return;
    const { requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery } = bridgeHelpers;
    const headers = buildAuthHeaders(session);
    try {
        const data = await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(crawlSessionId)}/pages/pending`),
                session
            ),
            method: 'GET', headers
        });
        const pending = Array.isArray(data?.pending) ? data.pending : [];
        await Promise.all(
            pending
                .filter(p => p.pageId)
                .map(p => markPageArchived({ serverUrl, session, crawlSessionId, pageId: p.pageId, bridgeHelpers }))
        );
    } catch { /* best-effort */ }
};

let _pendingFlush = null;

/**
 * Fire-and-forget background flush.  Callers no longer block on archiving --
 * the flush runs concurrently with subsequent work.  Only one flush is in
 * flight at a time; concurrent calls coalesce on the same promise.
 */
const flushPendingPages = (opts) => {
    if (_pendingFlush) return _pendingFlush;
    _pendingFlush = flushPendingPagesCore(opts).finally(() => { _pendingFlush = null; });
    return _pendingFlush;
};

/**
 * Await the in-flight flush (if any).  Must be called in cleanup / finally to
 * guarantee all archive writes complete before the session is torn down.
 */
const drainFlushQueue = async () => {
    if (_pendingFlush) {
        try { await _pendingFlush; } catch { /* best-effort */ }
    }
};

// ── Route replay (hybrid: raw steps replayed, filter steps re-planned) ──

// Text-input action types whose cached selector is structural (element-finding),
// not content-dependent.  Safe to reuse across targets.
const TEXT_INPUT_ACTION_TYPES = new Set(['type', 'fill', 'input', 'setvalue', 'paste']);

const normalizeFilterParamOverrides = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out = {};
    for (const [rawKey, rawValue] of Object.entries(value)) {
        const key = String(rawKey || '').trim().slice(0, 128);
        if (!key) continue;
        if (typeof rawValue === 'boolean') {
            out[key] = rawValue;
            continue;
        }
        if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
            out[key] = rawValue;
            continue;
        }
        const str = String(rawValue == null ? '' : rawValue).trim();
        if (!str) continue;
        out[key] = str.slice(0, 500);
    }
    return out;
};

const normalizeStepFilterParams = (rawParams = []) => {
    if (!Array.isArray(rawParams)) return [];
    return rawParams
        .map((raw, index) => {
            if (!raw || typeof raw !== 'object') return null;
            const id = String(raw.id || '').trim().slice(0, 128);
            if (!id) return null;
            const kindRaw = String(raw.kind || '').trim().toLowerCase();
            const kind = kindRaw === 'text_input' || kindRaw === 'select_option' || kindRaw === 'toggle'
                ? kindRaw
                : 'text_input';
            const name = String(raw.name || '').trim().slice(0, 160);
            const defaultValue = String(raw.defaultValue || '').trim().slice(0, 500);
            const defaultBool = typeof raw.defaultBool === 'boolean' ? raw.defaultBool : null;
            const paramIndex = Number.isFinite(Number(raw.paramIndex))
                ? Math.max(0, Math.floor(Number(raw.paramIndex)))
                : index;
            return {
                id,
                kind,
                name,
                defaultValue,
                defaultBool,
                paramIndex,
                replaceable: raw.replaceable !== false
            };
        })
        .filter(Boolean)
        .slice(0, 80);
};

const resolveFilterValueContext = (step, target, filterIndex = 0, filterParamOverrides = {}) => {
    const normalizedOverrides = normalizeFilterParamOverrides(filterParamOverrides);
    const params = normalizeStepFilterParams(step?.filterParams).filter((item) => item.kind === 'text_input');
    const preferredParam = params.find((item) => item.paramIndex === filterIndex) || params[0] || null;
    const overrideByParam = preferredParam?.id
        ? normalizedOverrides[String(preferredParam.id || '').trim()]
        : undefined;
    if (overrideByParam != null) {
        const overrideText = String(overrideByParam).trim();
        if (overrideText) {
            return {
                text: overrideText,
                source: 'override',
                paramId: preferredParam?.id || null
            };
        }
    }
    const values = extractFilterValues(target);
    const targetText = values[Math.min(filterIndex, Math.max(0, values.length - 1))];
    if (targetText) {
        return {
            text: String(targetText).trim(),
            source: 'target_extract',
            paramId: preferredParam?.id || null
        };
    }
    if (preferredParam?.defaultValue) {
        return {
            text: String(preferredParam.defaultValue).trim(),
            source: 'recorded_default',
            paramId: preferredParam.id
        };
    }
    return {
        text: '',
        source: 'none',
        paramId: preferredParam?.id || null
    };
};

/**
 * Extract quoted strings from text (double quotes, Chinese quotes, single quotes).
 * Returns an array of extracted values in order of appearance.
 */
const extractQuotedStrings = (text) => {
    const s = String(text || '');
    const out = [];
    const rx = /[\u201C\u201D\u201E\u201F""']([^"\u201C\u201D\u201E\u201F']+?)[\u201C\u201D\u201E\u201F""']/g;
    let m;
    while ((m = rx.exec(s)) !== null) {
        const v = String(m[1] || '').trim();
        if (v) out.push(v);
    }
    return out;
};

/**
 * Extract filter values from natural-language target text.
 * Tries quoted strings first, then falls back to common patterns like
 * "name is X", "name: X", "called X", or trailing bare words after URL cleanup.
 */
const extractFilterValues = (text) => {
    const quoted = extractQuotedStrings(text);
    if (quoted.length > 0) return quoted;

    const s = String(text || '')
        .replace(/https?:\/\/[^\s,]+/g, '')
        .replace(/,/g, ' ')
        .trim();

    const patterns = [
        /\bname\s+is\s+(\S+)/i,
        /\bname:\s*(\S+)/i,
        /\bcalled\s+(\S+)/i,
        /\bnamed\s+(\S+)/i,
    ];
    for (const rx of patterns) {
        const m = s.match(rx);
        if (m?.[1]) return [m[1].trim()];
    }
    return [];
};

/**
 * Zero-LLM fast path: for text-input filter steps with a cached selector,
 * extract the text directly from the target description (quoted strings)
 * and build the bridge action without any planner call.
 *
 * @param {object} step          Cached route step
 * @param {string} target        Current target description
 * @param {number} filterIndex   0-based index among filter steps in the route
 * @returns {object|null}        Bridge action, or null to fall back
 */
const tryDirectFilterAction = (step, target, filterIndex = 0, filterParamOverrides = {}) => {
    const actionType = String(step.action?.type || '').toLowerCase();
    const cachedSelector = step.action?.selector;
    if (!cachedSelector || !TEXT_INPUT_ACTION_TYPES.has(actionType)) return null;
    const context = resolveFilterValueContext(step, target, filterIndex, filterParamOverrides);
    const text = context.text;
    if (!text) return null;

    return {
        action: { type: actionType, selector: cachedSelector, text },
        source: context.source,
        paramId: context.paramId
    };
};

/**
 * Attempt a no-vision planner call for text-input filter steps.
 * Reuses the cached selector and asks the planner only for the text value,
 * skipping the expensive screenshot + DOM payload.
 *
 * @returns {object|null} bridge action on success, null to signal fallback
 */
const tryNoVisionFilterPlan = async ({
    step, target, targetPattern, ws, userId, beforeState, onLog, filterIndex = 0, filterParamOverrides = {}
}) => {
    const actionType = String(step.action?.type || '').toLowerCase();
    const cachedSelector = step.action?.selector;
    if (!cachedSelector || !TEXT_INPUT_ACTION_TYPES.has(actionType)) return null;

    const context = resolveFilterValueContext(step, target, filterIndex, filterParamOverrides);
    const valueHint = context.text
        ? `Preferred value source: ${context.source}. Preferred value: "${context.text}".`
        : 'No explicit preferred value was resolved.';
    const hint = [
        `CACHE REPLAY — reuse selector "${cachedSelector}" for "${actionType}" action.`,
        'Only determine the correct text to enter for the new target.',
        valueHint,
        step.expectedOutcome ? `Original intent: ${step.expectedOutcome}` : ''
    ].filter(Boolean).join(' ');

    const planPayload = buildPlanPayload({
        target,
        targetPattern,
        pageContext: {
            url: beforeState?.url || '',
            title: beforeState?.title || '',
            domHtml: '',
            compiledMarkdown: '',
            actionCandidates: beforeState?.actionCandidates || []
        },
        history: [{ type: 'replay_filter_hint', hint }],
        screenshot: null,
        userId
    });

    let planResponse;
    try {
        planResponse = await requestNavigatorPlan(ws, planPayload);
    } catch (err) {
        onLog(`no-vision filter plan failed: ${err.message}`);
        return null;
    }

    if (!planResponse || planResponse.arrived || !planResponse.nextAction?.type) return null;

    const noVisionType = String(planResponse.nextAction.type || '').toLowerCase();
    if (noVisionType === 'goto' || noVisionType === 'navigate') return null;

    const bridgeAction = mapPlannerActionToBridge(planResponse.nextAction);

    // Force the proven cached selector for text-input actions
    if (TEXT_INPUT_ACTION_TYPES.has(bridgeAction.type)) {
        bridgeAction.selector = cachedSelector;
    }

    if (!bridgeAction.text && !bridgeAction.value) return null;

    return bridgeAction;
};

/**
 * Execute a single filter step by invoking the navigator planner on the current
 * page state and executing whatever action the planner decides.
 *
 * For text-input steps (type/fill) with a cached selector, a lightweight
 * no-vision plan is attempted first — reusing the selector and only asking
 * the LLM for the text value.  Falls back to full vision-based replan on failure.
 *
 * @returns {{ ok: boolean, afterState: object|null, plannerAction: object|null }}
 */
const isErrorPageState = (state) => {
    if (!state || !state.url) return false;
    const url = String(state.url).toLowerCase();
    if (url.startsWith('chrome-error:') || url.includes('chromewebdata')) return true;
    return false;
};

const ERROR_PAGE_RE = /error page|showing error|cannot access|not available/i;
const NAVIGATOR_VERIFY_TIMEOUT_RE = /request timeout for action:\s*runner\.cli\.navigator\.verify/i;

const isNavigatorVerifyTimeoutError = (error) =>
    NAVIGATOR_VERIFY_TIMEOUT_RE.test(String(error?.message || '').trim());

const replanFilterStep = async ({
    step, target, targetPattern, ws, bridgeClient, userId,
    beforeState, captureOpts, onLog, filterIndex = 0, filterParamOverrides = {}
}) => {
    // ── Fastest path: direct text extraction, zero LLM calls ──
    const direct = tryDirectFilterAction(step, target, filterIndex, filterParamOverrides);
    const directAction = direct?.action || null;
    if (directAction && !isErrorPageState(beforeState)) {
        onLog(`filter replay (direct/${direct?.source || 'target_extract'}): ${directAction.type} "${directAction.text}" → ${directAction.selector}`);
        const directActionForExecution = buildActionForExecutionWithNetwork(
            directAction,
            { step, enableExtensionReadinessGate: true }
        );

        const tryExec = async () => {
            const rawResult = await bridgeClient.executeAction(
                directActionForExecution,
                { tabUrl: beforeState?.url || '', timeoutMs: 30_000 }
            );
            const actionResult = extractBridgeActionResult(rawResult);
            const actionResultHtml = String(actionResult?.html || actionResult?.rawHtml || '').trim();
            const readinessGate = extractExtensionReadinessGate(actionResult);
            logReplayReadinessGate(onLog, 'filter replay', readinessGate);
            if (!canSkipReplaySettleWithReadinessGate(readinessGate)) {
                await settleAfterAction(bridgeClient, 2500);
            }
            flushPendingPages(captureOpts);
            let afterState;
            const replayCaptureWindow = resolveReplayCaptureWindow(readinessGate, 5000);
            try {
                afterState = await capturePageState({
                    ...captureOpts,
                    afterActionSettleMs: replayCaptureWindow.afterActionSettleMs,
                    maxPollMs: replayCaptureWindow.maxPollMs,
                    screenshotMaxRetries: replayCaptureWindow.screenshotMaxRetries,
                    refScreenshotBase64: beforeState?.screenshot?.dataBase64 || undefined,
                    fallbackHtml: actionResultHtml
                });
            } catch {
                afterState = { html: '', navHtml: '', url: '', title: '', compiledMarkdown: '', navCompiledMarkdown: '', screenshot: null };
            }
            return afterState;
        };

        try {
            const afterState = await tryExec();
            return { ok: true, afterState, plannerAction: directAction };
        } catch (err) {
            if (ERROR_PAGE_RE.test(err.message)) {
                onLog(`direct action hit error page, retrying after wait…`);
                await settleAfterAction(bridgeClient, 4000);
                try {
                    const afterState = await tryExec();
                    return { ok: true, afterState, plannerAction: directAction };
                } catch (retryErr) {
                    onLog(`direct action retry failed (${retryErr.message}), falling back to LLM replan`);
                }
            } else {
                onLog(`direct filter action failed (${err.message}), falling back to LLM replan`);
            }
        }
    }

    // ── Fast path: no-vision LLM plan for text-input filter steps ──
    const lightAction = await tryNoVisionFilterPlan({
        step, target, targetPattern, ws, userId, beforeState, onLog, filterIndex, filterParamOverrides
    });
    if (lightAction) {
        onLog(`filter re-plan (no-vision): ${lightAction.type} → ${lightAction.selector || '?'}`);
        const lightActionForExecution = buildActionForExecutionWithNetwork(
            lightAction,
            { step, enableExtensionReadinessGate: true }
        );
        try {
            const rawResult = await bridgeClient.executeAction(
                lightActionForExecution,
                { tabUrl: beforeState?.url || '', timeoutMs: 30_000 }
            );
            const actionResult = extractBridgeActionResult(rawResult);
            const actionResultHtml = String(actionResult?.html || actionResult?.rawHtml || '').trim();
            const readinessGate = extractExtensionReadinessGate(actionResult);
            logReplayReadinessGate(onLog, 'filter re-plan', readinessGate);
            if (!canSkipReplaySettleWithReadinessGate(readinessGate)) {
                await settleAfterAction(bridgeClient, 2500);
            }

            flushPendingPages(captureOpts);
            let afterState;
            const replayCaptureWindow = resolveReplayCaptureWindow(readinessGate, 5000);
            try {
                afterState = await capturePageState({
                    ...captureOpts,
                    afterActionSettleMs: replayCaptureWindow.afterActionSettleMs,
                    maxPollMs: replayCaptureWindow.maxPollMs,
                    screenshotMaxRetries: replayCaptureWindow.screenshotMaxRetries,
                    refScreenshotBase64: beforeState?.screenshot?.dataBase64 || undefined,
                    fallbackHtml: actionResultHtml
                });
            } catch {
                afterState = { html: '', navHtml: '', url: '', title: '', compiledMarkdown: '', navCompiledMarkdown: '', screenshot: null };
            }
            return { ok: true, afterState, plannerAction: lightAction };
        } catch (err) {
            onLog(`no-vision action failed (${err.message}), falling back to full replan`);
        }
    }

    // ── Full path: vision-based replan ──
    const navDom = beforeState?.navHtml || beforeState?.html || '';
    const navMd = beforeState?.navCompiledMarkdown || beforeState?.compiledMarkdown || '';
    const plannerContent = truncateUtf8(navDom, PLANNER_DOM_MAX_BYTES);
    const hint = step.expectedOutcome
        ? `Original cached intent: ${step.expectedOutcome}`
        : '';
    const planPayload = buildPlanPayload({
        target,
        targetPattern,
        pageContext: {
            url: beforeState?.url || '',
            title: beforeState?.title || '',
            domHtml: plannerContent,
            compiledMarkdown: navMd,
            actionCandidates: beforeState?.actionCandidates || []
        },
        history: hint ? [{ type: 'replay_filter_hint', hint }] : [],
        screenshot: beforeState?.screenshot || null,
        userId
    });

    let planResponse;
    try {
        planResponse = await requestNavigatorPlan(ws, planPayload);
    } catch (err) {
        onLog(`filter re-plan failed: ${err.message}`);
        return { ok: false, afterState: null, plannerAction: null };
    }

    if (!planResponse || planResponse.arrived) {
        return { ok: true, afterState: beforeState, plannerAction: null, arrived: true };
    }

    const nextAction = planResponse.nextAction;
    if (!nextAction || !nextAction.type) {
        onLog('filter re-plan returned no action, skipping step');
        return { ok: true, afterState: beforeState, plannerAction: null };
    }

    const replanType = String(nextAction.type || '').toLowerCase();
    if (replanType === 'goto' || replanType === 'navigate') {
        onLog(`filter re-plan returned "${replanType}" — rejecting (filter steps must be in-page actions)`);
        return { ok: false, afterState: null, plannerAction: null };
    }

    const bridgeAction = mapPlannerActionToBridge(nextAction);
    const bridgeActionForExecution = buildActionForExecutionWithNetwork(
        bridgeAction,
        { step, enableExtensionReadinessGate: true }
    );
    onLog(`filter re-plan: ${bridgeAction.type}${bridgeAction.selector ? ` → ${bridgeAction.selector}` : ''}`);

    let replayReadinessGate = null;
    let replanActionResult = {};
    try {
        const rawResult = await bridgeClient.executeAction(bridgeActionForExecution, { tabUrl: beforeState?.url || '', timeoutMs: 60_000 });
        const actionResult = extractBridgeActionResult(rawResult);
        replanActionResult = actionResult;
        replayReadinessGate = extractExtensionReadinessGate(actionResult);
        logReplayReadinessGate(onLog, 'filter re-plan', replayReadinessGate);
        const diagSummary = summarizeActionExecutionDiagnostics(actionResult);
        if (actionResult?.ok === false) {
            const errMsg = String(actionResult.error || 'action_failed').trim() || 'action_failed';
            onLog(`filter re-plan action failed: ${errMsg}${diagSummary ? ` (${diagSummary})` : ''}`);
            return { ok: false, afterState: null, plannerAction: bridgeAction };
        }
        if (diagSummary && (bridgeAction.type === 'click' || bridgeAction.type === 'type' || bridgeAction.type === 'press')) {
            onLog(`filter re-plan action executor: ${diagSummary}`);
        }
    } catch (err) {
        onLog(`filter re-plan action failed: ${err.message}`);
        return { ok: false, afterState: null, plannerAction: bridgeAction };
    }
    if (!canSkipReplaySettleWithReadinessGate(replayReadinessGate)) {
        await settleAfterAction(bridgeClient, 2500);
    }

    flushPendingPages(captureOpts);
    let afterState;
    const replayCaptureWindow = resolveReplayCaptureWindow(replayReadinessGate, 5000);
    try {
        afterState = await capturePageState({
            ...captureOpts,
            afterActionSettleMs: replayCaptureWindow.afterActionSettleMs,
            maxPollMs: replayCaptureWindow.maxPollMs,
            screenshotMaxRetries: replayCaptureWindow.screenshotMaxRetries,
            refScreenshotBase64: beforeState?.screenshot?.dataBase64 || undefined,
            fallbackHtml: String(replanActionResult?.html || replanActionResult?.rawHtml || '').trim()
        });
    } catch {
        afterState = { html: '', navHtml: '', url: '', title: '', compiledMarkdown: '', navCompiledMarkdown: '', screenshot: null };
    }

    return { ok: true, afterState, plannerAction: bridgeAction };
};

const replayRoute = async ({
    route, target, targetPattern, ws, bridgeClient, userId, workspaceDir, taskSessionId, onLog,
    captureOpts = {}, startUrl = '', baseUrlOverride = '', filterParamOverrides = {}, isCacheReplay = false
}) => {
    let beforeState = null;
    let filterIndex = 0;
    let beforeStateCapturedAtMs = 0;
    let rawStepCount = 0;
    let deterministicVerifiedRawSteps = 0;
    let filterStepCount = 0;

    for (let i = 0; i < route.length; i++) {
        const step = route[i];
        const cat = classifyStepCategory(step);
        const bridgeAction = (() => {
            const actionType = String(step?.action?.type || '').trim().toLowerCase();
            if ((actionType !== 'goto' && actionType !== 'navigate') || !step?.action?.url) return step.action;
            return {
                ...step.action,
                url: applyBaseUrlOverrideToUrl(step.action.url, baseUrlOverride)
            };
        })();

        flushPendingPages(captureOpts);

        const refScreenshot = beforeState?.screenshot?.dataBase64 || null;
        const beforeStateAgeMs = beforeStateCapturedAtMs > 0 ? (Date.now() - beforeStateCapturedAtMs) : Number.POSITIVE_INFINITY;
        const shouldRefreshBeforeState = i === 0
            || !hasReplayStateEvidence(beforeState)
            || (cat === 'filter' && beforeStateAgeMs > REPLAY_FILTER_BEFORE_STATE_FRESH_MS);
        if (shouldRefreshBeforeState) {
            const maxPollMs = i === 0 ? REPLAY_INITIAL_CAPTURE_MAX_POLL_MS : REPLAY_FILTER_REFRESH_CAPTURE_MAX_POLL_MS;
            try {
                beforeState = await capturePageState({
                    ...captureOpts,
                    maxPollMs,
                    screenshotMaxRetries: 0
                });
                beforeStateCapturedAtMs = Date.now();
            } catch { beforeState = null; }
        }

        if (cat === 'filter') {
            filterStepCount++;
            // ── Hybrid: re-plan this step instead of blindly replaying ──
            onLog(`replay step ${i + 1}/${route.length}: [filter] re-planning (was ${bridgeAction?.type || '?'})`);

            const replanResult = await replanFilterStep({
                step, target, targetPattern: targetPattern || '', ws, bridgeClient, userId,
                beforeState, captureOpts, onLog, filterIndex, filterParamOverrides
            });
            filterIndex++;

            if (!replanResult.ok) {
                onLog(`replay step ${i + 1} filter re-plan failed`);
                return { ok: false, failedStep: i };
            }

            if (replanResult.arrived) {
                onLog('filter re-plan says already arrived, finishing replay early');
            }

            const afterState = replanResult.afterState || beforeState;

            if (workspaceDir && taskSessionId) {
                archiveStepArtifacts({
                    taskSessionId,
                    stepNum: i + 1,
                    workspaceDir,
                    beforeScreenshot: beforeState?.screenshot || null,
                    afterScreenshot: afterState?.screenshot || null,
                    beforeHtml: beforeState?.html || null,
                    afterHtml: afterState?.html || null,
                    beforeCompiledMarkdown: beforeState?.compiledMarkdown || null,
                    afterCompiledMarkdown: afterState?.compiledMarkdown || null,
                    beforeNavHtml: beforeState?.navHtml || null,
                    afterNavHtml: afterState?.navHtml || null,
                    beforeNavCompiledMarkdown: beforeState?.navCompiledMarkdown || null,
                    afterNavCompiledMarkdown: afterState?.navCompiledMarkdown || null,
                    stepMeta: {
                        type: 'replay_filter_replan',
                        stepIndex: i,
                        originalAction: bridgeAction,
                        replanAction: replanResult.plannerAction || null,
                        cachedResultUrl: step.resultUrl || null,
                        capturedUrl: afterState?.url || null
                    }
                });
            }

            beforeState = afterState;
            beforeStateCapturedAtMs = Date.now();
            continue;
        }

        // ── Raw step: replay directly ──
        rawStepCount++;
        onLog(`replay step ${i + 1}/${route.length}: [raw] ${bridgeAction?.type || '?'}`);
        const bridgeActionForExecution = buildActionForExecutionWithNetwork(
            bridgeAction,
            { step, enableExtensionReadinessGate: true }
        );
        let replayActionResult = {};
        let replayReadinessGate = null;

        try {
            const rawResult = await bridgeClient.executeAction(bridgeActionForExecution, { tabUrl: beforeState?.url || startUrl, timeoutMs: 60_000 });
            replayActionResult = extractBridgeActionResult(rawResult);
            replayReadinessGate = extractExtensionReadinessGate(replayActionResult);
            logReplayReadinessGate(onLog, `replay step ${i + 1}`, replayReadinessGate);
            const diagSummary = summarizeActionExecutionDiagnostics(replayActionResult);
            if (replayActionResult?.ok === false) {
                const errMsg = String(replayActionResult.error || 'action_failed').trim() || 'action_failed';
                onLog(`replay step ${i + 1} action failed: ${errMsg}${diagSummary ? ` (${diagSummary})` : ''}`);
                return { ok: false, failedStep: i };
            }
            if (diagSummary && (bridgeAction.type === 'click' || bridgeAction.type === 'type' || bridgeAction.type === 'press')) {
                onLog(`replay step ${i + 1} action executor: ${diagSummary}`);
            }
        } catch (err) {
            if (ERROR_PAGE_RE.test(err.message)) {
                onLog(`replay step ${i + 1} hit error page, retrying after wait…`);
                await settleAfterAction(bridgeClient, 4000);
                try {
                    const retryRawResult = await bridgeClient.executeAction(bridgeActionForExecution, { tabUrl: beforeState?.url || startUrl, timeoutMs: 60_000 });
                    const retryActionResult = extractBridgeActionResult(retryRawResult);
                    replayActionResult = retryActionResult;
                    replayReadinessGate = extractExtensionReadinessGate(retryActionResult);
                    logReplayReadinessGate(onLog, `replay step ${i + 1} retry`, replayReadinessGate);
                    const retryDiagSummary = summarizeActionExecutionDiagnostics(retryActionResult);
                    if (retryActionResult?.ok === false) {
                        const retryErrMsg = String(retryActionResult.error || 'action_failed').trim() || 'action_failed';
                        onLog(`replay step ${i + 1} retry action failed: ${retryErrMsg}${retryDiagSummary ? ` (${retryDiagSummary})` : ''}`);
                        return { ok: false, failedStep: i };
                    }
                    if (retryDiagSummary && (bridgeAction.type === 'click' || bridgeAction.type === 'type' || bridgeAction.type === 'press')) {
                        onLog(`replay step ${i + 1} retry action executor: ${retryDiagSummary}`);
                    }
                } catch (retryErr) {
                    onLog(`replay step ${i + 1} retry failed: ${retryErr.message}`);
                    return { ok: false, failedStep: i };
                }
            } else {
                onLog(`replay step ${i + 1} failed: ${err.message}`);
                return { ok: false, failedStep: i };
            }
        }
        if (!canSkipReplaySettleWithReadinessGate(replayReadinessGate)) {
            await settleAfterAction(bridgeClient, 2500);
        }

        flushPendingPages(captureOpts);
        let afterState;
        const replayCaptureWindow = resolveReplayCaptureWindow(replayReadinessGate, 5000);
        try {
            afterState = await capturePageState({
                ...captureOpts,
                afterActionSettleMs: replayCaptureWindow.afterActionSettleMs,
                maxPollMs: replayCaptureWindow.maxPollMs,
                screenshotMaxRetries: replayCaptureWindow.screenshotMaxRetries,
                refScreenshotBase64: refScreenshot,
                fallbackHtml: String(replayActionResult?.html || replayActionResult?.rawHtml || '').trim()
            });
        } catch { afterState = { html: '', navHtml: '', url: '', title: '', compiledMarkdown: '', navCompiledMarkdown: '', screenshot: null }; }

        const replayDeterministicResult = tryDeterministicVerify(bridgeAction, beforeState, afterState, replayActionResult);
        if (replayDeterministicResult && !replayDeterministicResult.verified) {
            onLog(`replay step ${i + 1} deterministic verify failed: ${replayDeterministicResult.observation || replayDeterministicResult.failureReason || 'unknown'}`);
            return { ok: false, failedStep: i };
        }
        if (replayDeterministicResult?.verified) {
            deterministicVerifiedRawSteps++;
            onLog(`replay step ${i + 1} deterministic verify: ${replayDeterministicResult.skipReason || 'ok'}`);
        }

        if (workspaceDir && taskSessionId) {
            archiveStepArtifacts({
                taskSessionId,
                stepNum: i + 1,
                workspaceDir,
                beforeScreenshot: beforeState?.screenshot || null,
                afterScreenshot: afterState.screenshot || null,
                beforeHtml: beforeState?.html || null,
                afterHtml: afterState.html || null,
                beforeCompiledMarkdown: beforeState?.compiledMarkdown || null,
                afterCompiledMarkdown: afterState.compiledMarkdown || null,
                beforeNavHtml: beforeState?.navHtml || null,
                afterNavHtml: afterState.navHtml || null,
                beforeNavCompiledMarkdown: beforeState?.navCompiledMarkdown || null,
                afterNavCompiledMarkdown: afterState.navCompiledMarkdown || null,
                stepMeta: {
                    type: 'replay',
                    stepIndex: i,
                    action: bridgeAction,
                    cachedResultUrl: step.resultUrl || null,
                    cachedResultTitle: step.resultTitle || null,
                    capturedUrl: afterState.url || null,
                    replayDeterministicVerify: replayDeterministicResult || null,
                    replayNetworkSummary: buildNetworkSummaryForVerifyPayload(extractNetworkSummaryFromActionResult(replayActionResult))
                }
            });
        }

        beforeState = afterState;
        beforeStateCapturedAtMs = Date.now();
    }

    flushPendingPages(captureOpts);
    const finalState = await capturePageState({
        ...captureOpts,
        afterActionSettleMs: isCacheReplay ? 1000 : 2000,
        maxPollMs: isCacheReplay ? 1500 : 5000,
        screenshotMaxRetries: isCacheReplay ? 0 : 2
    });
    if (!finalState.url && route.length > 0) {
        finalState.url = route[route.length - 1].resultUrl || '';
        finalState.title = finalState.title || route[route.length - 1].resultTitle || '';
    }
    const verifyPayload = buildVerifyPayload({
        action: { type: 'replay_complete' },
        expectedOutcome: `The page should be the target: ${target}`,
        afterScreenshot: finalState.screenshot,
        afterPageContext: { url: finalState.url, title: finalState.title },
        userId
    });

    const deterministicReplayComplete = rawStepCount > 0
        && filterStepCount === 0
        && deterministicVerifiedRawSteps === rawStepCount
        && Boolean(finalState?.url);
    if (isCacheReplay && config.navigatorExtensionReadinessGateEnabled && deterministicReplayComplete) {
        onLog('replay verification skipped: deterministic-complete cache replay');
        return { ok: true, state: finalState };
    }

    const initialVerifyTimeoutMs = isCacheReplay
        ? CACHE_REPLAY_FINAL_VERIFY_TIMEOUT_MS
        : undefined;
    const retryVerifyTimeoutMs = isCacheReplay
        ? CACHE_REPLAY_FINAL_VERIFY_RETRY_TIMEOUT_MS
        : REPLAY_FINAL_VERIFY_RETRY_TIMEOUT_MS;

    let verifyResult = null;
    try {
        verifyResult = await requestNavigatorVerify(
            ws,
            verifyPayload,
            initialVerifyTimeoutMs ? { timeoutMs: initialVerifyTimeoutMs } : undefined
        );
        if (verifyResult.verified) {
            if (workspaceDir && taskSessionId) {
                archiveStepArtifacts({
                    taskSessionId,
                    stepNum: route.length + 1,
                    workspaceDir,
                    beforeScreenshot: beforeState?.screenshot || null,
                    afterScreenshot: finalState.screenshot || null,
                    beforeHtml: beforeState?.html || null,
                    afterHtml: finalState.html || null,
                    beforeCompiledMarkdown: beforeState?.compiledMarkdown || null,
                    afterCompiledMarkdown: finalState.compiledMarkdown || null,
                    beforeNavHtml: beforeState?.navHtml || null,
                    afterNavHtml: finalState.navHtml || null,
                    beforeNavCompiledMarkdown: beforeState?.navCompiledMarkdown || null,
                    afterNavCompiledMarkdown: finalState.navCompiledMarkdown || null,
                    verifyPayload,
                    verifyResponse: verifyResult,
                    stepMeta: { type: 'replay_verify', verified: true }
                });
            }
            return { ok: true, state: finalState };
        }
        onLog(`replay verification failed: ${verifyResult.observation || verifyResult.failureReason || 'target not reached'}`);
        return { ok: false, failedStep: route.length };
    } catch (err) {
        if (isNavigatorVerifyTimeoutError(err)) {
            onLog(`replay verification timed out; retrying once with ${Math.round(retryVerifyTimeoutMs / 1000)}s timeout...`);
            try {
                verifyResult = await requestNavigatorVerify(
                    ws,
                    verifyPayload,
                    { timeoutMs: retryVerifyTimeoutMs }
                );
                if (verifyResult.verified) {
                    onLog('replay verification succeeded on retry');
                    return { ok: true, state: finalState };
                }
                onLog(`replay verification failed after retry: ${verifyResult.observation || verifyResult.failureReason || 'target not reached'}`);
                return { ok: false, failedStep: route.length };
            } catch (retryErr) {
                if (isNavigatorVerifyTimeoutError(retryErr) && finalState?.url) {
                    onLog('replay verification timed out again; accepting replay using captured page context and deterministic checks');
                    return { ok: true, state: finalState };
                }
                onLog(`replay verification error: ${retryErr.message}`);
                return { ok: false, failedStep: route.length };
            }
        }
        onLog(`replay verification error: ${err.message}`);
        return { ok: false, failedStep: route.length };
    }
};

const normalizeReplayStepOverrides = (value = []) => {
    if (!Array.isArray(value)) return [];
    return value
        .map((entry) => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
            const stepId = String(entry.stepId || '').trim().slice(0, 128);
            const stepOrder = Number.isFinite(Number(entry.stepOrder))
                ? Math.max(1, Math.floor(Number(entry.stepOrder)))
                : undefined;
            const description = String(entry.description || '').trim().slice(0, 500);
            const deleted = entry.deleted === true;
            if (!stepId && stepOrder == null) return null;
            if (!description && !deleted) return null;
            return {
                ...(stepId ? { stepId } : {}),
                ...(stepOrder != null ? { stepOrder } : {}),
                ...(description ? { description } : {}),
                ...(deleted ? { deleted: true } : {})
            };
        })
        .filter(Boolean)
        .slice(0, 200);
};

const applyReplayStepOverridesToRoute = (route = [], replayStepOverrides = []) => {
    const overrides = normalizeReplayStepOverrides(replayStepOverrides);
    if (!Array.isArray(route) || route.length <= 0 || overrides.length <= 0) return route;
    return route
        .map((step, index) => {
            const stepOrder = Number.isFinite(Number(step?.stepOrder))
                ? Number(step.stepOrder)
                : (index + 1);
            const match = overrides.find((entry) => entry.stepOrder != null && Number(entry.stepOrder) === Number(stepOrder));
            if (!match) return step;
            if (match.deleted) return null;
            if (match.description) {
                return {
                    ...step,
                    expectedOutcome: match.description
                };
            }
            return step;
        })
        .filter(Boolean);
};

// ── Main PEV engine ───────────────────────────────────────────

/**
 * @param {{
 *   startUrl: string,
 *   target: string,
 *   targetPattern?: string,
 *   bridgeClient: object,
 *   ws: import('../../wsClient.js').WsClient,
 *   serverUrl?: string,
 *   session?: object,
 *   bridgeHelpers?: object,
 *   workspaceDir?: string,
 *   maxSteps?: number,
 *   noCache?: boolean,
 *   noCacheWrite?: boolean,
 *   baseUrlOverride?: string,
 *   replayStepOverrides?: Array<{ stepId?: string, stepOrder?: number, description?: string, deleted?: boolean }>,
 *   strictReplay?: boolean,
 *   filterParamOverrides?: Record<string, string|number|boolean>,
 *   userId?: number|string,
 *   onLog?: (line: string) => void,
 *   log?: import('./navigatorLogPrinter.js').NavigatorLogPrinter,
 *   onCleanupReady?: (cleanupFn: () => Promise<void>) => void
 * }} opts
 * @returns {Promise<{
 *   ok: boolean,
 *   url?: string,
 *   html?: string,
 *   compiledMarkdown?: string,
 *   route?: object[],
 *   cacheHit?: boolean,
 *   steps?: number,
 *   verificationCount?: number,
 *   error?: string
 * }>}
 */
export const runNavigatorEngine = async ({
    startUrl,
    target,
    targetPattern = '',
    bridgeClient,
    ws,
    serverUrl = '',
    session = null,
    bridgeHelpers = null,
    workspaceDir = '',
    maxSteps,
    noCache = false,
    noCacheWrite = false,
    baseUrlOverride = '',
    replayStepOverrides = [],
    strictReplay = false,
    filterParamOverrides = {},
    assertionBundle = undefined,
    userId = null,
    onLog = () => {},
    log = null,
    onCleanupReady = null,
    taskSessionId: externalTaskSessionId = ''
}) => {
    const L = log || { info: onLog, step: onLog, plan: () => {}, verify: () => {}, warn: onLog, success: onLog, error: onLog };
    const resolvedWorkspace = String(workspaceDir || config.workspaceDir || '').trim();
    const resolvedMaxSteps = (() => {
        if (Number.isFinite(maxSteps) && maxSteps > 0) return Math.min(maxSteps, 50);
        const env = parseInt(String(process.env.DSPHERE_NAVIGATOR_MAX_STEPS || '').trim(), 10);
        return Number.isFinite(env) && env > 0 ? Math.min(env, 50) : DEFAULT_MAX_STEPS;
    })();
    const resolvedFilterParamOverrides = normalizeFilterParamOverrides(filterParamOverrides);
    const resolvedBaseUrlOverride = normalizeBaseUrlOverride(baseUrlOverride);
    const replayStartUrl = applyBaseUrlOverrideToUrl(startUrl, resolvedBaseUrlOverride) || startUrl;
    const resolvedAssertionBundle = normalizeAssertionBundle(assertionBundle || {});
    const taskSessionId = String(externalTaskSessionId || '').trim() || `nav-${crypto.randomUUID().slice(0, 12)}`;
    let replaySource = 'planner';
    const evaluateFinalReplayAssertions = async (finalState) => {
        if (!Array.isArray(resolvedAssertionBundle.assertions) || resolvedAssertionBundle.assertions.length <= 0) {
            return {
                assertionReport: null,
                assertionStatus: 'skipped'
            };
        }
        const assertionReport = await evaluateReplayAssertions({
            assertions: resolvedAssertionBundle.assertions,
            replayContext: {
                finalUrl: finalState?.url || '',
                finalTitle: finalState?.title || '',
                finalCompiledMarkdown: finalState?.compiledMarkdown || ''
            },
            page: null,
            networkEvents: []
        });
        const assertionStatus = hasRequiredAssertionFailures(assertionReport) ? 'failed' : 'passed';
        return { assertionReport, assertionStatus };
    };

    // ── Init crawl-html session (required for DOM capture) ──
    let crawlSessionId = null;
    let crawlBridgeTaskId = null;
    if (serverUrl && session && bridgeHelpers) {
        try {
            const initResult = await initCrawlHtmlSession({
                serverUrl, session, bridgeHelpers,
                onLog: (line) => L.info(line)
            });
            crawlSessionId = initResult.sessionId;
            crawlBridgeTaskId = initResult.bridgeTaskId || null;
        } catch (err) {
            L.error(`crawl-html session init failed: ${err.message}`);
            return { ok: false, error: `crawl_html_init_failed: ${err.message}`, steps: 0, verificationCount: 0 };
        }
    }

    const captureOpts = {
        bridgeClient,
        crawlSessionId,
        serverUrl,
        session,
        bridgeHelpers,
        ws,
        awaitCrawlHtmlPage,
        pollCrawlHtmlPage,
        taskSessionId,
        workspaceDir: resolvedWorkspace
    };

    const cleanupCrawlSession = async () => {
        if (!serverUrl || !session || !bridgeHelpers) return;
        const { requestJson: rj, buildBridgeUrl: bbu, buildAuthHeaders: bah, withBridgeUserIdQuery: wbuq, bridgeActorBodyFields: babf } = bridgeHelpers;

        if (crawlSessionId) {
            try {
                await stopCrawlHtmlSession({
                    sessionId: crawlSessionId,
                    session, serverUrl,
                    ...bridgeHelpers,
                    reason: 'navigator-done'
                });
                L.info(`crawl-html session stopped: ${crawlSessionId}`);
            } catch (err) {
                L.warn(`crawl-html session stop failed: ${err.message}`);
            }

            // Drain any remaining captured pages into the task folder
            if (resolvedWorkspace) {
                try {
                    const drain = await runCrawlHtmlWorkflow({
                        session, serverUrl, ...bridgeHelpers,
                        workspaceDir: resolvedWorkspace,
                        taskSessionId,
                        existingSessionId: crawlSessionId,
                        onLog: (line) => L.info(line),
                        pollMs: 500
                    });
                    L.info(`crawl-html drain complete: ${drain.archivedCount} page(s) archived`);
                } catch (err) {
                    L.warn(`crawl-html drain failed: ${err.message}`);
                }
            }
        }

        if (crawlBridgeTaskId) {
            try {
                await rj({
                    url: bbu(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(crawlBridgeTaskId)}/cancel`),
                    method: 'POST',
                    headers: bah(session),
                    body: {
                        ...babf(session),
                        reason: 'navigator-done',
                        source: 'navigator_cleanup'
                    }
                });
                L.info(`crawl-html bridge task cancelled: ${crawlBridgeTaskId}`);
            } catch (err) {
                L.warn(`crawl-html bridge task cancel failed: ${err.message}`);
            }
        }
    };

    if (typeof onCleanupReady === 'function') onCleanupReady(cleanupCrawlSession);

    try {

    // ── Cache lookup ──
    let prefixBootstrapped = false;
    let prefixState = null;
    let prefixRecordedRoute = [];

    if (!noCache && resolvedWorkspace) {
        const cached = lookupCachedRoute({ startUrl: replayStartUrl, target, targetPattern }, resolvedWorkspace);
        if (cached && !cached.prefixOnly) {
            // Exact cache hit — full route replay
            const replayRouteWithBaseOverride = applyBaseUrlOverrideToRoute(cached.route, resolvedBaseUrlOverride);
            const replayRouteSteps = applyReplayStepOverridesToRoute(
                stripRedundantLeadingStartGoto(replayRouteWithBaseOverride, replayStartUrl),
                replayStepOverrides
            );
            const skippedLeadingSteps = replayRouteWithBaseOverride.length - replayRouteSteps.length;
            L.info(`cache HIT (key=${cached.cacheKey}), replaying ${replayRouteSteps.length} steps…`);
            if (skippedLeadingSteps > 0) {
                L.info('cache replay: skipping redundant leading goto to startUrl');
            }
            replaySource = 'route_cache_exact';

            await bridgeClient.executeAction(
                { type: 'goto', url: replayStartUrl },
                {
                    tabUrl: replayStartUrl,
                    timeoutMs: 60_000,
                    ...(strictReplay ? { taskPayloadExtra: { replayOpenInNewTab: true } } : {})
                }
            );
            await settleAfterAction(bridgeClient, 2000);

            const replayResult = await replayRoute({
                route: replayRouteSteps,
                target,
                targetPattern,
                ws,
                bridgeClient,
                userId,
                workspaceDir: resolvedWorkspace,
                taskSessionId,
                onLog: (line) => L.info(line),
                captureOpts,
                startUrl: replayStartUrl,
                baseUrlOverride: resolvedBaseUrlOverride,
                filterParamOverrides: resolvedFilterParamOverrides,
                isCacheReplay: true
            });

            if (replayResult.ok) {
                recordRouteOutcome(cached.cacheKey, true, resolvedWorkspace);
                const { assertionReport, assertionStatus } = await evaluateFinalReplayAssertions(replayResult.state);
                if (assertionStatus === 'failed') {
                    return {
                        ok: false,
                        error: 'assertion_failed',
                        url: replayResult.state.url,
                        html: replayResult.state.html,
                        compiledMarkdown: replayResult.state.compiledMarkdown,
                        route: replayRouteSteps,
                        cacheHit: true,
                        replaySource,
                        steps: replayRouteSteps.length,
                        verificationCount: 1,
                        assertionReport,
                        assertionStatus
                    };
                }
                return {
                    ok: true,
                    url: replayResult.state.url,
                    html: replayResult.state.html,
                    compiledMarkdown: replayResult.state.compiledMarkdown,
                    route: replayRouteSteps,
                    cacheHit: true,
                    replaySource,
                    steps: replayRouteSteps.length,
                    verificationCount: 1,
                    assertionReport,
                    assertionStatus
                };
            }

            recordRouteOutcome(cached.cacheKey, false, resolvedWorkspace);
            if (strictReplay) {
                replaySource = 'route_cache_exact_failed';
                const failedStep = Number(replayResult?.failedStep);
                return {
                    ok: false,
                    error: 'cache_replay_failed',
                    url: replayResult?.state?.url || replayStartUrl,
                    html: replayResult?.state?.html || '',
                    compiledMarkdown: replayResult?.state?.compiledMarkdown || '',
                    route: replayRouteSteps,
                    cacheHit: true,
                    replaySource,
                    steps: Number.isFinite(failedStep) ? Math.max(0, failedStep + 1) : replayRouteSteps.length,
                    verificationCount: 0
                };
            }
            L.warn('cache replay failed, falling back to fresh navigation.');
            replaySource = 'route_cache_exact_fallback_planner';
        } else if (cached && cached.prefixOnly) {
            // Prefix cache hit — replay shared prefix, then continue with PEV loop
            const prefixRouteWithBaseOverride = applyBaseUrlOverrideToRoute(cached.route, resolvedBaseUrlOverride);
            const prefixRouteSteps = applyReplayStepOverridesToRoute(
                stripRedundantLeadingStartGoto(prefixRouteWithBaseOverride, replayStartUrl),
                replayStepOverrides
            );
            const skippedLeadingSteps = prefixRouteWithBaseOverride.length - prefixRouteSteps.length;
            L.info(`cache PREFIX HIT (donor=${cached.cacheKey}, target="${cached.donorTarget}"), replaying ${prefixRouteSteps.length} shared steps…`);
            if (skippedLeadingSteps > 0) {
                L.info('cache prefix replay: skipping redundant leading goto to startUrl');
            }
            replaySource = 'route_cache_prefix';

            await bridgeClient.executeAction(
                { type: 'goto', url: replayStartUrl },
                {
                    tabUrl: replayStartUrl,
                    timeoutMs: 60_000,
                    ...(strictReplay ? { taskPayloadExtra: { replayOpenInNewTab: true } } : {})
                }
            );
            await settleAfterAction(bridgeClient, 2000);

            let prefixFailed = false;
            let prefixFilterIndex = 0;
            let prefixBeforeState;
            try {
                prefixBeforeState = await capturePageState({ ...captureOpts, targetUrl: replayStartUrl });
            } catch { prefixBeforeState = null; }
            if (!prefixBeforeState?.html && !prefixBeforeState?.url) {
                L.warn('prefix replay: initial page capture returned empty — falling back to fresh navigation.');
                prefixFailed = true;
            } else {
                L.info(`prefix replay: page ready (url=${prefixBeforeState.url || '?'}, html=${(prefixBeforeState.html || '').length} chars, title="${prefixBeforeState.title || ''}")`);
            }
            for (let i = 0; !prefixFailed && i < prefixRouteSteps.length; i++) {
                const step = prefixRouteSteps[i];
                const cat = classifyStepCategory(step);

                flushPendingPages(captureOpts);

                if (cat === 'filter') {
                    L.info(`prefix step ${i + 1}/${prefixRouteSteps.length}: [filter] re-planning (was ${step.action?.type || '?'})`);
                    let beforeState;
                    try {
                        beforeState = await capturePageState({ ...captureOpts, maxPollMs: 5000 });
                    } catch { beforeState = null; }
                    const replanResult = await replanFilterStep({
                        step, target, targetPattern, ws, bridgeClient, userId,
                        beforeState, captureOpts, onLog: (line) => L.info(line),
                        filterIndex: prefixFilterIndex,
                        filterParamOverrides: resolvedFilterParamOverrides
                    });
                    prefixFilterIndex++;
                    if (!replanResult.ok) {
                        L.warn(`prefix step ${i + 1} filter re-plan failed — starting PEV from here`);
                        prefixFailed = true;
                        break;
                    }
                    const afterUrl = replanResult.afterState?.url || step.resultUrl || '';
                    const afterTitle = replanResult.afterState?.title || step.resultTitle || '';
                    L.info(`prefix step ${i + 1} verified: ${afterUrl || '(no url)'}`);
                    prefixBeforeState = replanResult.afterState || beforeState;
                    prefixRecordedRoute.push({
                        action: replanResult.plannerAction || step.action,
                        category: 'filter',
                        expectedOutcome: step.expectedOutcome || '',
                        resultUrl: afterUrl,
                        resultTitle: afterTitle
                    });
                    continue;
                }

                L.info(`prefix step ${i + 1}/${prefixRouteSteps.length}: [raw] ${step.action?.type || '?'}`);
                const beforeUrl = prefixBeforeState?.url || '';
                let actionOk = true;
                let prefixReplayReadinessGate = null;
                let prefixReplayActionResult = {};
                const prefixActionForExecution = buildActionForExecutionWithNetwork(
                    step.action,
                    { step, enableExtensionReadinessGate: true }
                );
                try {
                    const rawResult = await bridgeClient.executeAction(
                        prefixActionForExecution,
                        { tabUrl: prefixBeforeState?.url || replayStartUrl, timeoutMs: 60_000 }
                    );
                    const actionResult = extractBridgeActionResult(rawResult);
                    prefixReplayActionResult = actionResult;
                    prefixReplayReadinessGate = extractExtensionReadinessGate(actionResult);
                    logReplayReadinessGate((line) => L.info(line), `prefix step ${i + 1}`, prefixReplayReadinessGate);
                    const diagSummary = summarizeActionExecutionDiagnostics(actionResult);
                    if (actionResult?.ok === false) {
                        L.warn(`prefix step ${i + 1} action failed: ${actionResult.error || 'unknown'}${diagSummary ? ` (${diagSummary})` : ''} — starting PEV from here`);
                        actionOk = false;
                    } else if (diagSummary && (step.action?.type === 'click' || step.action?.type === 'type' || step.action?.type === 'press')) {
                        L.info(`prefix step ${i + 1} action executor: ${diagSummary}`);
                    }
                } catch (err) {
                    if (ERROR_PAGE_RE.test(err.message)) {
                        L.warn(`prefix step ${i + 1} hit error page, retrying after wait…`);
                        await settleAfterAction(bridgeClient, 4000);
                        try {
                            const retryRawResult = await bridgeClient.executeAction(
                                prefixActionForExecution,
                                { tabUrl: prefixBeforeState?.url || replayStartUrl, timeoutMs: 60_000 }
                            );
                            const retryActionResult = extractBridgeActionResult(retryRawResult);
                            prefixReplayActionResult = retryActionResult;
                            prefixReplayReadinessGate = extractExtensionReadinessGate(retryActionResult);
                            logReplayReadinessGate((line) => L.info(line), `prefix step ${i + 1} retry`, prefixReplayReadinessGate);
                            const retryDiagSummary = summarizeActionExecutionDiagnostics(retryActionResult);
                            if (retryActionResult?.ok === false) {
                                L.warn(`prefix step ${i + 1} retry action failed: ${retryActionResult.error || 'unknown'}${retryDiagSummary ? ` (${retryDiagSummary})` : ''} — starting PEV from here`);
                                actionOk = false;
                            } else if (retryDiagSummary && (step.action?.type === 'click' || step.action?.type === 'type' || step.action?.type === 'press')) {
                                L.info(`prefix step ${i + 1} retry action executor: ${retryDiagSummary}`);
                            }
                        } catch (retryErr) {
                            L.warn(`prefix step ${i + 1} retry failed: ${retryErr.message} — starting PEV from here`);
                            prefixFailed = true;
                            break;
                        }
                    } else {
                        L.warn(`prefix step ${i + 1} failed: ${err.message} — starting PEV from here`);
                        prefixFailed = true;
                        break;
                    }
                }
                if (!actionOk) {
                    prefixFailed = true;
                    break;
                }
                if (!canSkipReplaySettleWithReadinessGate(prefixReplayReadinessGate)) {
                    await settleAfterAction(bridgeClient, 2500);
                }

                let afterState;
                const replayCaptureWindow = resolveReplayCaptureWindow(prefixReplayReadinessGate, 15_000);
                try {
                    afterState = await capturePageState({
                        ...captureOpts,
                        afterActionSettleMs: replayCaptureWindow.afterActionSettleMs,
                        maxPollMs: replayCaptureWindow.maxPollMs,
                        screenshotMaxRetries: replayCaptureWindow.screenshotMaxRetries,
                    refScreenshotBase64: prefixBeforeState?.screenshot?.dataBase64 || undefined,
                    fallbackHtml: String(prefixReplayActionResult?.html || prefixReplayActionResult?.rawHtml || '').trim()
                    });
                } catch {
                    afterState = { html: '', navHtml: '', url: '', title: '', compiledMarkdown: '', navCompiledMarkdown: '', screenshot: null };
                }

                const afterUrl = afterState.url || '';
                const urlChanged = afterUrl && afterUrl !== beforeUrl;
                const beforeHtmlLen = (prefixBeforeState?.html || '').length;
                const afterHtmlLen = (afterState.html || '').length;
                const htmlChanged = afterState.html && afterState.html !== (prefixBeforeState?.html || '');
                const titleChanged = afterState.title && afterState.title !== (prefixBeforeState?.title || '');
                const hasPageChange = urlChanged || htmlChanged || titleChanged;

                if (!hasPageChange) {
                    L.warn(`prefix step ${i + 1} had no effect (url: ${beforeUrl} → ${afterUrl}, html: ${beforeHtmlLen}→${afterHtmlLen} chars, title unchanged) — starting PEV from here`);
                    prefixFailed = true;
                    break;
                }

                L.info(`prefix step ${i + 1} verified: ${afterUrl || '(same url)'}${urlChanged ? ' (url changed)' : ''}${htmlChanged ? ' (dom changed)' : ''}${titleChanged ? ' (title changed)' : ''}`);
                prefixBeforeState = afterState;
                prefixRecordedRoute.push({
                    action: step.action,
                    category: 'raw',
                    expectedOutcome: step.expectedOutcome || '',
                    resultUrl: afterUrl || step.resultUrl || '',
                    resultTitle: afterState.title || step.resultTitle || ''
                });
            }

            if (!prefixFailed) {
                prefixState = prefixBeforeState || await capturePageState({ ...captureOpts, maxPollMs: 5000 });
                const fallbackRoute = prefixRouteSteps.length > 0 ? prefixRouteSteps : cached.route;
                if (!prefixState.url && fallbackRoute.length > 0) {
                    prefixState.url = fallbackRoute[fallbackRoute.length - 1].resultUrl || '';
                    prefixState.title = prefixState.title || fallbackRoute[fallbackRoute.length - 1].resultTitle || '';
                }

                // Detect stale prefix: only flag as stale when we have absolutely
                // no evidence the page responded — no HTML, no screenshot, and URL
                // unchanged.  SPAs often keep the same URL while content changes, and
                // crawl-html may not capture during quick replay steps, so a screenshot
                // alone is sufficient proof the page is live.
                const hasPageEvidence = prefixState.html
                    || prefixState.screenshot
                    || (prefixState.url && prefixState.url !== replayStartUrl);
                if (!hasPageEvidence) {
                    L.warn('prefix replay produced no page evidence (no HTML, no screenshot, URL unchanged) — cached route likely stale, falling back to fresh navigation.');
                    recordRouteOutcome(cached.cacheKey, false, resolvedWorkspace);
                    replaySource = 'route_cache_prefix_fallback_planner';
                } else {
                    prefixBootstrapped = true;
                    L.info(`prefix replay done → now at ${prefixState.url || '(unknown)'}, continuing with PEV…`);
                }
            } else if (prefixBeforeState?.html || prefixBeforeState?.url) {
                prefixState = prefixBeforeState;
                prefixBootstrapped = true;
                L.info(`prefix failed at step but reusing initial page state (url=${prefixState.url || '?'}, html=${(prefixState.html || '').length} chars) — continuing with PEV…`);
            } else {
                recordRouteOutcome(cached.cacheKey, false, resolvedWorkspace);
                replaySource = 'route_cache_prefix_fallback_planner';
                L.warn('prefix replay failed before capturing usable page state — falling back to fresh planner navigation.');
            }
        } else {
            L.info('cache MISS, starting fresh navigation.');
            replaySource = 'planner';
        }
    }

    // ── Initial navigation (skipped when prefix-bootstrapped) ──
    let gotoResultHtml = '';
    if (!prefixBootstrapped) {
        L.info(`navigating to ${replayStartUrl}`);
        const runInitialGoto = async () => {
            const gotoResult = await bridgeClient.executeAction(
                { type: 'goto', url: replayStartUrl },
                {
                    tabUrl: replayStartUrl,
                    timeoutMs: 120_000,
                    ...(strictReplay ? { taskPayloadExtra: { replayOpenInNewTab: true } } : {})
                }
            );
            const gr = gotoResult?.result?.output?.metadata?.actionResult || gotoResult || {};
            gotoResultHtml = String(gr.html || gr.rawHtml || '').trim();
        };
        try {
            await runInitialGoto();
        } catch (err) {
            if (ERROR_PAGE_RE.test(String(err?.message || err))) {
                L.warn('initial goto hit error page, retrying after wait…');
                await settleAfterAction(bridgeClient, 4000);
                await runInitialGoto();
            } else {
                throw err;
            }
        }
        await settleAfterAction(bridgeClient, 3000);
    }

    let state = prefixBootstrapped
        ? prefixState
        : await capturePageState({ ...captureOpts, targetUrl: replayStartUrl, maxPollMs: 35_000 });
    if (!state.html && gotoResultHtml) {
        state.html = gotoResultHtml;
        state.captureSource = 'bridge-goto-fallback';
        if (!state.url) state.url = replayStartUrl;
    }
    if (!state.html && !state.url) {
        state.url = replayStartUrl;
    }
    L.info(`page loaded: ${state.title || state.url} (${state.html.length.toLocaleString()} chars) [${state.captureSource || 'captureHtml'}]`);

    const history = [];
    const recordedRoute = [...prefixRecordedRoute];
    let stepCount = prefixRecordedRoute.length;
    let verificationCount = 0;
    let consecutiveReplans = 0;
    let lastReplanUrl = '';
    let previousDomHtml = '';
    let previousDomFingerprint = '';
    let pendingVerifyAction = null;
    let pendingVerifyExpectedOutcome = '';
    let pendingVerifyBeforeScreenshot = null;
    let consecutiveArrivalVerifyFailures = 0;
    const planCacheEnabledForLoop = config.navigatorPlanCacheEnabled
        && !String(replaySource || '').includes('fallback_planner');

    // ── PEV loop ──
    while (stepCount < resolvedMaxSteps) {
        // ── PLAN ──
        const navDom = state.navHtml || state.html;
        const navMd = state.navCompiledMarkdown || state.compiledMarkdown;

        // Smart DOM pruning: semantic pruning when enabled, else byte truncation
        let plannerContent;
        if (config.navigatorSmartDomPruningEnabled && navDom) {
            const { pruned, stats } = pruneForNavigator(navDom);
            plannerContent = pruned;
            L.info(`smart DOM pruning: ${stats.inputBytes.toLocaleString()}B → ${stats.outputBytes.toLocaleString()}B (kept ${stats.elementsKept}, stripped ${stats.elementsStripped})`);
        } else {
            plannerContent = truncateUtf8(navDom, PLANNER_DOM_MAX_BYTES);
        }

        // Incremental DOM diff: send diff instead of full DOM after step 0
        const domPrunedFlag = config.navigatorSmartDomPruningEnabled && navDom;
        let domPayload = { domHtml: plannerContent, ...(domPrunedFlag ? { domPruned: true } : {}) };
        if (config.navigatorIncrementalDomEnabled && previousDomHtml && stepCount > 0) {
            const diff = computeDomDiff(previousDomHtml, plannerContent);
            if (diff.patches && !diff.fullReplacement) {
                const diffJson = JSON.stringify(diff.patches);
                if (diffJson.length < plannerContent.length * 0.8) {
                    domPayload = { domDiff: diff.patches, domDiffBaseFingerprint: diff.baseFingerprint };
                    L.info(`incremental DOM: diff ${diffJson.length.toLocaleString()} chars (vs full ${plannerContent.length.toLocaleString()})`);
                }
            }
        }
        previousDomHtml = plannerContent;
        previousDomFingerprint = computeDomFingerprint(plannerContent);

        // Plan cache: check for a cached plan response
        let planResponse;
        let archivedPlanPayload = null;
        if (planCacheEnabledForLoop) {
            const cached = lookupCachedPlan(state.url, target, plannerContent, state.actionCandidates || []);
            if (cached) {
                planResponse = cached;
                L.info('plan cache HIT — skipping LLM call');
            }
        }

        if (!planResponse) {
            // Merged plan+verify: combine into a single LLM call when enabled and we have a pending verify
            if (config.navigatorMergedPlanVerifyEnabled && pendingVerifyAction) {
                const mergedPayload = buildPlanAndVerifyPayload({
                    target,
                    targetPattern,
                    pageContext: {
                        url: state.url,
                        title: state.title,
                        ...domPayload,
                        compiledMarkdown: navMd,
                        actionCandidates: state.actionCandidates || []
                    },
                    history: history.slice(-MAX_HISTORY),
                    screenshot: state.screenshot,
                    userId,
                    previousAction: pendingVerifyAction,
                    previousExpectedOutcome: pendingVerifyExpectedOutcome,
                    beforeScreenshot: pendingVerifyBeforeScreenshot
                });
                archivedPlanPayload = mergedPayload;

                try {
                    planResponse = await requestNavigatorPlanAndVerify(ws, mergedPayload);
                } catch (err) {
                    L.error(`merged plan+verify error: ${err.message}`);
                    return { ok: false, error: `planner_error: ${err.message}`, steps: stepCount, verificationCount };
                }

                // Handle the verification part of the merged response
                if (planResponse && planResponse.previousActionVerified === false) {
                    const failReason = String(planResponse.verifyFailureReason || '').trim().toLowerCase();
                    L.warn(`merged verify: previous action FAILED (${failReason || planResponse.verifyObservation || 'unknown'})`);
                    consecutiveReplans++;
                    history.push({
                        action: pendingVerifyAction,
                        verified: false,
                        observation: planResponse.verifyObservation || failReason || 'merged verify failed'
                    });
                    if (planCacheEnabledForLoop) {
                        invalidateCachedPlan(state.url, target, plannerContent, state.actionCandidates || []);
                    }
                } else if (planResponse && planResponse.previousActionVerified === true) {
                    L.info('merged verify: previous action confirmed');
                    consecutiveReplans = 0;
                }

                pendingVerifyAction = null;
                pendingVerifyExpectedOutcome = '';
                pendingVerifyBeforeScreenshot = null;
            } else {
                const planPayload = buildPlanPayload({
                    target,
                    targetPattern,
                    pageContext: {
                        url: state.url,
                        title: state.title,
                        ...domPayload,
                        compiledMarkdown: navMd,
                        actionCandidates: state.actionCandidates || []
                    },
                    history: history.slice(-MAX_HISTORY),
                    screenshot: state.screenshot,
                    userId
                });
                archivedPlanPayload = planPayload;

                try {
                    if (config.navigatorStreamingPlanEnabled) {
                        let earlyBridgeAction = null;
                        planResponse = await requestNavigatorPlanStreaming(ws, planPayload, {
                            onEarlyAction: (nextAction) => {
                                try { earlyBridgeAction = mapPlannerActionToBridge(nextAction); } catch { /* best-effort */ }
                            }
                        });
                        if (earlyBridgeAction) planResponse._earlyBridgeAction = earlyBridgeAction;
                    } else {
                        planResponse = await requestNavigatorPlan(ws, planPayload);
                    }
                } catch (err) {
                    L.error(`planner error: ${err.message}`);
                    return { ok: false, error: `planner_error: ${err.message}`, steps: stepCount, verificationCount };
                }
            }

            // Store in plan cache
            if (planCacheEnabledForLoop && planResponse) {
                storePlanResponse(state.url, target, plannerContent, planResponse, state.actionCandidates || []);
            }
        }

        if (!planResponse) {
            L.warn('planner returned empty response.');
            return { ok: false, error: 'planner_empty_response', steps: stepCount, verificationCount };
        }

        // Log planner AI conversation
        const planModel = resolveAiModelLabel(planResponse);
        const planLatency = fmtLatency(planResponse.llmLatencyMs);
        L.plan({
            phase: 'PLAN',
            stepNum: stepCount + 1,
            model: planModel,
            latency: planLatency,
            request: {
                target,
                targetPattern,
                url: state.url,
                title: state.title,
                domChars: plannerContent.length,
                historyLength: history.length,
                hasScreenshot: !!state.screenshot
            },
            response: {
                arrived: planResponse.arrived || false,
                confidence: planResponse.confidence,
                nextAction: planResponse.nextAction,
                actionSequence: planResponse.actionSequence,
                expectedOutcome: planResponse.expectedOutcome,
                reason: planResponse.reason
            }
        });

        // ── Arrival check ──
        if (planResponse.arrived) {
            L.success(`planner says ARRIVED (confidence=${planResponse.confidence || '?'}): ${planResponse.reason || ''}`);

            verificationCount++;
            const verifyPayload = buildVerifyPayload({
                action: { type: 'arrival_check' },
                expectedOutcome: `The current page should be the target: ${target}`,
                afterScreenshot: state.screenshot,
                afterPageContext: { url: state.url, title: state.title },
                userId
            });

            try {
                const verifyResult = await requestNavigatorVerify(ws, verifyPayload);

                const verifyModel = resolveAiModelLabel(verifyResult);
                const verifyLatency = fmtLatency(verifyResult.llmLatencyMs);
                L.verify({
                    phase: 'VERIFY-ARRIVAL',
                    stepNum: stepCount + 1,
                    model: verifyModel,
                    latency: verifyLatency,
                    request: { action: 'arrival_check', expectedOutcome: `Target: ${target}`, hasScreenshot: !!state.screenshot },
                    response: { verified: verifyResult.verified, observation: verifyResult.observation, failureReason: verifyResult.failureReason }
                });

                if (verifyResult.verified) {
                    consecutiveArrivalVerifyFailures = 0;
                    L.success(`arrival verified: ${verifyResult.observation || ''}`);
                    void emitNavigatorProgress({
                        taskSessionId, target, stepNum: stepCount + 1,
                        eventType: 'arrival_verified', status: 'succeeded',
                        summary: `Arrival verified: ${verifyResult.observation || target}`,
                        model: resolveAiModelLabel(verifyResult)
                    });

                    archiveStepArtifacts({
                        taskSessionId, stepNum: stepCount + 1, workspaceDir: resolvedWorkspace,
                        beforeScreenshot: state.screenshot,
                        beforeHtml: state.html,
                        beforeCompiledMarkdown: state.compiledMarkdown,
                        beforeNavHtml: state.navHtml,
                        beforeNavCompiledMarkdown: state.navCompiledMarkdown,
                        planPayload: archivedPlanPayload, planResponse,
                        verifyPayload, verifyResponse: verifyResult,
                        stepMeta: {
                            stepNum: stepCount + 1, phase: 'arrival_verified',
                            url: state.url, title: state.title,
                            captureSource: state.captureSource
                        }
                    });

                    if (!noCache && !noCacheWrite && resolvedWorkspace && recordedRoute.length > 0) {
                        writeCachedRoute({
                            startUrl: replayStartUrl, target, targetPattern,
                            route: recordedRoute,
                            finalUrl: state.url
                        }, resolvedWorkspace);
                        L.info(`route cached (${recordedRoute.length} steps).`);
                    }

                    const { assertionReport, assertionStatus } = await evaluateFinalReplayAssertions(state);
                    if (assertionStatus === 'failed') {
                        return {
                            ok: false,
                            error: 'assertion_failed',
                            url: state.url,
                            html: state.html,
                            compiledMarkdown: state.compiledMarkdown,
                            route: recordedRoute,
                            cacheHit: false,
                            replaySource,
                            steps: stepCount,
                            verificationCount,
                            assertionReport,
                            assertionStatus
                        };
                    }
                    return {
                        ok: true,
                        url: state.url,
                        html: state.html,
                        compiledMarkdown: state.compiledMarkdown,
                        route: recordedRoute,
                        cacheHit: false,
                        replaySource,
                        steps: stepCount,
                        verificationCount,
                        assertionReport,
                        assertionStatus
                    };
                }
                L.warn(`arrival rejected by verifier: ${verifyResult.observation || verifyResult.failureReason || ''}`);
                history.push({ type: 'arrival_rejected', observation: verifyResult.observation || '', url: state.url });
                consecutiveArrivalVerifyFailures++;
                if (consecutiveArrivalVerifyFailures >= MAX_ARRIVAL_VERIFY_FAILURES) {
                    L.error(`stuck: arrival verification rejected ${MAX_ARRIVAL_VERIFY_FAILURES} times consecutively.`);
                    void emitNavigatorProgress({
                        taskSessionId, target, stepNum: stepCount + 1,
                        eventType: 'arrival_verify_stuck', status: 'failed',
                        summary: `Arrival verification failed ${MAX_ARRIVAL_VERIFY_FAILURES} times consecutively`
                    });
                    return { ok: false, error: 'arrival_verify_stuck', steps: stepCount, verificationCount };
                }
            } catch (err) {
                L.error(`arrival verify error: ${err.message}`);
                history.push({ type: 'arrival_verify_error', error: err.message, url: state.url });
                consecutiveArrivalVerifyFailures++;
                if (consecutiveArrivalVerifyFailures >= MAX_ARRIVAL_VERIFY_FAILURES) {
                    L.error(`stuck: arrival verification errored ${MAX_ARRIVAL_VERIFY_FAILURES} times consecutively.`);
                    void emitNavigatorProgress({
                        taskSessionId, target, stepNum: stepCount + 1,
                        eventType: 'arrival_verify_stuck', status: 'failed',
                        summary: `Arrival verification errored ${MAX_ARRIVAL_VERIFY_FAILURES} times consecutively`
                    });
                    return { ok: false, error: 'arrival_verify_stuck', steps: stepCount, verificationCount };
                }
            }
            continue;
        }
        consecutiveArrivalVerifyFailures = 0;

        // ── No action returned ──
        const nextAction = planResponse.nextAction;
        const hasLookaheadBatch = config.navigatorActionLookaheadEnabled
            && Array.isArray(planResponse.actionSequence)
            && planResponse.actionSequence.length > 1;

        if ((!nextAction || !nextAction.type) && !hasLookaheadBatch) {
            if (planResponse.reason && consecutiveReplans < 2) {
                L.warn('planner returned reason but no action — retrying…');
                if (planCacheEnabledForLoop) {
                    invalidateCachedPlan(state.url, target, plannerContent, state.actionCandidates || []);
                }
                consecutiveReplans++;
                continue;
            }
            L.warn('planner returned no action.');
            return { ok: false, error: 'planner_no_action', steps: stepCount, verificationCount };
        }

        const actionType = nextAction?.type ? String(nextAction.type).trim().toLowerCase() : '';

        // ── OS-level actions (bypass bridge, use pyautogui) ──
        if (nextAction?.type && (actionType === 'upload_file' || actionType === 'computer_action')) {
            stepCount++;
            const expectedOutcome = String(planResponse.expectedOutcome || '').trim();
            const osLog = (line) => L.info(line);

            L.step({
                phase: 'EXECUTE',
                stepNum: stepCount,
                actionType,
                detail: actionType === 'upload_file'
                    ? `"${nextAction.selector || ''}" ← ${nextAction.filePath || ''}`
                    : nextAction.goal || '',
                expectedOutcome,
                reason: planResponse.reason || '',
                model: planModel,
                latencyMs: planResponse.llmLatencyMs || 0
            });

            let osResult;
            if (actionType === 'upload_file') {
                osResult = await executeUploadFileAction({
                    selector: nextAction.selector || '',
                    filePath: nextAction.filePath || '',
                    bridgeClient,
                    onLog: osLog
                });
            } else {
                osResult = await executeComputerAction({
                    goal: nextAction.goal || '',
                    onLog: osLog
                });
            }

            if (!osResult.ok) {
                L.warn(`${actionType} failed: ${osResult.error || 'unknown'}`);
                history.push({ action: { type: actionType, ...nextAction }, result: osResult });
            } else {
                L.success(`${actionType} completed`);
                history.push({
                    action: { type: actionType, ...nextAction },
                    verified: true,
                    observation: `${actionType} completed successfully`
                });
            }

            await settleAfterAction(bridgeClient, 2000);
            flushPendingPages(captureOpts);
            state = await capturePageState({ ...captureOpts, afterActionSettleMs: 2000, maxPollMs: 5000 });
            continue;
        }

        // Action lookahead: execute batch of actions when planner returns a sequence
        if (config.navigatorActionLookaheadEnabled && Array.isArray(planResponse.actionSequence) && planResponse.actionSequence.length > 1) {
            L.info(`action lookahead: executing ${planResponse.actionSequence.length} actions as batch`);
            const batchActions = planResponse.actionSequence.map((action) => (
                applyBaseUrlOverrideToAction(mapPlannerActionToBridge(action), resolvedBaseUrlOverride)
            ));
            let batchOk = true;

            if (config.navigatorExtensionQueueEnabled) {
                try {
                    stepCount += batchActions.length;
                    L.info(`extension queue: dispatching ${batchActions.length} actions via micro-plan`);
                    await executeMicroPlan(bridgeClient, batchActions, { timeoutMs: 120_000 });
                } catch (err) {
                    L.error(`micro-plan execution failed: ${err.message}`);
                    batchOk = false;
                }
            } else {
                for (let bi = 0; bi < batchActions.length; bi++) {
                    const ba = batchActions[bi];
                    stepCount++;
                    L.step({ phase: 'EXECUTE-BATCH', stepNum: stepCount, actionType: ba.type, detail: ba.selector || ba.url || '', expectedOutcome: planResponse.expectedOutcome || '', reason: planResponse.reason || '', model: planModel, latencyMs: 0 });
                    try {
                        await bridgeClient.executeAction(ba, { tabUrl: state.url || replayStartUrl, timeoutMs: 60_000 });
                        await settleAfterAction(bridgeClient, 1500);
                    } catch (err) {
                        L.error(`batch action ${bi + 1} failed: ${err.message}`);
                        batchOk = false;
                        break;
                    }
                }
            }

            flushPendingPages(captureOpts);
            const batchAfterState = await capturePageState({
                ...captureOpts, afterActionSettleMs: 2000, maxPollMs: 5000,
                refScreenshotBase64: state.screenshot?.dataBase64 || undefined
            });

            if (batchOk) {
                verificationCount++;
                const batchVerifyPayload = buildVerifyPayload({
                    action: { type: 'batch', actions: batchActions },
                    expectedOutcome: String(planResponse.expectedOutcome || '').trim(),
                    beforeScreenshot: state.screenshot,
                    afterScreenshot: batchAfterState.screenshot,
                    afterPageContext: { url: batchAfterState.url, title: batchAfterState.title },
                    userId
                });

                let batchVerifyResult;
                try {
                    batchVerifyResult = await requestNavigatorVerify(ws, batchVerifyPayload);
                } catch (err) {
                    batchVerifyResult = { verified: false, observation: `Verify failed: ${err.message}` };
                }

                if (batchVerifyResult?.verified) {
                    state = batchAfterState;
                    consecutiveReplans = 0;
                    for (const ba of batchActions) {
                        recordedRoute.push({ action: ba, category: planResponse.category || undefined, expectedOutcome: planResponse.expectedOutcome || '', resultUrl: batchAfterState.url, resultTitle: batchAfterState.title });
                    }
                    history.push({ action: { type: 'batch', count: batchActions.length }, verified: true, url: batchAfterState.url, observation: batchVerifyResult.observation || 'batch verified' });
                    L.success(`batch verified → ${batchAfterState.url || 'ok'}`);
                    continue;
                }
            }

            L.warn('action lookahead batch failed, falling back to single-step mode');
            state = batchAfterState;
            continue;
        }

        if (!nextAction || !nextAction.type) {
            L.warn('planner returned no action.');
            return { ok: false, error: 'planner_no_action', steps: stepCount, verificationCount };
        }

        const bridgeAction = applyBaseUrlOverrideToAction(
            planResponse._earlyBridgeAction || mapPlannerActionToBridge(nextAction),
            resolvedBaseUrlOverride
        );
        delete planResponse._earlyBridgeAction;
        const expectedOutcome = String(planResponse.expectedOutcome || '').trim();
        const beforeScreenshot = state.screenshot;
        const beforeHtml = state.html;
        const beforeNavHtml = state.navHtml;
        const beforeNavCompiledMd = state.navCompiledMarkdown;
        stepCount++;

        const actionDetail = bridgeAction.url
            ? `→ ${bridgeAction.url}`
            : bridgeAction.candidateId
                ? `candidateId=${bridgeAction.candidateId}${bridgeAction.selector ? ` | ${bridgeAction.selector}` : ''}`
                : bridgeAction.selector
                    ? `→ ${bridgeAction.selector}`
                    : bridgeAction.key
                        ? `key=${bridgeAction.key}`
                        : '';
        L.step({
            phase: 'EXECUTE',
            stepNum: stepCount,
            actionType: bridgeAction.type,
            detail: actionDetail,
            expectedOutcome,
            reason: planResponse.reason || '',
            model: planModel,
            latencyMs: planResponse.llmLatencyMs || 0
        });

        // ── EXECUTE + VERIFY (with retry) ──
        let verified = false;
        let retryCount = 0;
        let lastVerifyResult = null;
        let latestBridgeActionResult = null;
        const bridgeActionForExecution = buildActionForExecutionWithNetwork(bridgeAction);

        for (retryCount = 0; retryCount <= MAX_RETRIES_PER_ACTION; retryCount++) {
            if (retryCount > 0) {
                L.warn(`retry ${retryCount}/${MAX_RETRIES_PER_ACTION} for ${bridgeAction.type}`);
                await sleep(1000);
            }

            // Drain stale pending pages so the post-action poll only sees fresh captures
            flushPendingPages(captureOpts);

            // Execute
            let actionResultHtml = '';
            let bridgeActionResult = {};
            try {
                const actionResult = await bridgeClient.executeAction(bridgeActionForExecution, { tabUrl: state.url || replayStartUrl, timeoutMs: 60_000 });
                bridgeActionResult = extractBridgeActionResult(actionResult);
                latestBridgeActionResult = bridgeActionResult;
                actionResultHtml = String(bridgeActionResult.html || bridgeActionResult.rawHtml || '').trim();
                const diagSummary = summarizeActionExecutionDiagnostics(bridgeActionResult);
                if (bridgeActionResult?.ok === false) {
                    L.warn(`action executor reported failure: ${bridgeActionResult.error || 'unknown'}${diagSummary ? ` (${diagSummary})` : ''}`);
                } else if (diagSummary && (bridgeAction.type === 'click' || bridgeAction.type === 'type' || bridgeAction.type === 'press')) {
                    L.info(`action executor: ${diagSummary}`);
                }
            } catch (err) {
                L.error(`action failed: ${err.message}`);
                history.push({ action: bridgeAction, result: { ok: false, error: err.message } });
                continue;
            }

            // Speculative next-step planning: fire a plan request during settle using cached DOM prediction
            let speculativePlanPromise = null;
            if (config.navigatorSpeculativePlanEnabled && planResponse.expectedOutcome) {
                const cachedSpec = lookupCachedPlan(
                    bridgeAction.url || state.url,
                    target,
                    plannerContent,
                    state.actionCandidates || []
                );
                if (cachedSpec) {
                    L.info('speculative plan: using cached prediction during settle');
                    speculativePlanPromise = Promise.resolve(cachedSpec);
                } else {
                    speculativePlanPromise = requestNavigatorPlan(ws, buildPlanPayload({
                        target, targetPattern,
                        pageContext: {
                            url: bridgeAction.url || state.url,
                            title: state.title,
                            ...domPayload,
                            actionCandidates: state.actionCandidates || []
                        },
                        history, screenshot: state.screenshot, userId
                    })).catch(() => null);
                }
            }

            await settleAfterAction(bridgeClient, 2500);

            const afterState = await capturePageState({
                ...captureOpts,
                afterActionSettleMs: 2000,
                maxPollMs: 15_000,
                refScreenshotBase64: beforeScreenshot?.dataBase64 || undefined,
                fallbackHtml: actionResultHtml
            });
            if (!afterState.html && actionResultHtml) {
                afterState.html = actionResultHtml;
                afterState.captureSource = 'bridge-action-fallback';
            }
            if (afterState.screenshotRetries > 0) {
                L.info(`screenshot retry: ${afterState.screenshotRetries}× (stale-detection)`);
            }
            const afterScreenshot = afterState.screenshot;

            // Verify (tiered: skip vision for deterministic actions)
            verificationCount++;
            let vPayload = null;
            const deterministicResult = tryDeterministicVerify(bridgeAction, state, afterState, bridgeActionResult);
            if (deterministicResult) {
                lastVerifyResult = deterministicResult;
                L.info(`tiered verify: skipped vision (${deterministicResult.skipReason})`);
            } else if (config.navigatorMergedPlanVerifyEnabled && retryCount === 0) {
                lastVerifyResult = { verified: true, observation: 'deferred to merged plan+verify', skipReason: 'merged_deferred' };
                pendingVerifyAction = bridgeAction;
                pendingVerifyExpectedOutcome = expectedOutcome;
                pendingVerifyBeforeScreenshot = beforeScreenshot;
                L.info('merged mode: deferring verify to next plan call');
            } else {
                const networkSummary = buildNetworkSummaryForVerifyPayload(extractNetworkSummaryFromActionResult(bridgeActionResult));
                vPayload = buildVerifyPayload({
                    action: bridgeAction,
                    expectedOutcome,
                    beforeScreenshot,
                    afterScreenshot,
                    afterPageContext: { url: afterState.url, title: afterState.title },
                    networkSummary,
                    userId,
                    cacheInvalidation: {
                        url: state?.url || '',
                        target,
                        domHtml: state?.html || '',
                        actionCandidates: state?.actionCandidates || []
                    }
                });

                try {
                    lastVerifyResult = await requestNavigatorVerify(ws, vPayload);
                } catch (err) {
                    L.error(`verify error: ${err.message}`);
                    lastVerifyResult = { verified: false, observation: `Verify call failed: ${err.message}`, failureReason: 'verify_rpc_error' };
                }
            }

            // Log verify AI conversation
            const vModel = resolveAiModelLabel(lastVerifyResult);
            const vLatency = fmtLatency(lastVerifyResult?.llmLatencyMs);
            L.verify({
                phase: 'VERIFY',
                stepNum: stepCount,
                retry: retryCount,
                model: vModel,
                latency: vLatency,
                request: {
                    action: bridgeAction.type,
                    expectedOutcome: clipText(expectedOutcome, 200),
                    beforeUrl: state.url,
                    afterUrl: afterState.url,
                    hasBeforeScreenshot: !!beforeScreenshot,
                    hasAfterScreenshot: !!afterScreenshot,
                    networkEvidence: summarizeNetworkForLog(vPayload?.networkSummary)
                },
                response: {
                    verified: lastVerifyResult?.verified || false,
                    observation: lastVerifyResult?.observation,
                    failureReason: lastVerifyResult?.failureReason
                }
            });

            // Archive step (raw HTML + compiled markdown + screenshots + AI payloads)
            archiveStepArtifacts({
                taskSessionId, stepNum: stepCount, workspaceDir: resolvedWorkspace,
                beforeScreenshot, afterScreenshot,
                beforeHtml, afterHtml: afterState.html,
                beforeCompiledMarkdown: state.compiledMarkdown,
                afterCompiledMarkdown: afterState.compiledMarkdown,
                beforeNavHtml, afterNavHtml: afterState.navHtml,
                beforeNavCompiledMarkdown: beforeNavCompiledMd,
                afterNavCompiledMarkdown: afterState.navCompiledMarkdown,
                planPayload: archivedPlanPayload, planResponse,
                verifyPayload: vPayload, verifyResponse: lastVerifyResult,
                stepMeta: {
                    stepNum: stepCount, retry: retryCount, phase: 'execute_verify',
                    action: bridgeAction, expectedOutcome,
                    beforeUrl: state.url, afterUrl: afterState.url,
                    verified: lastVerifyResult?.verified || false,
                    captureSource: afterState.captureSource || 'captureHtml',
                    networkSummary: buildNetworkSummaryForVerifyPayload(
                        extractNetworkSummaryFromActionResult(latestBridgeActionResult)
                    ),
                    ...(bridgeAction.type === 'press' && String(bridgeAction.key || '').toLowerCase() === 'enter'
                        ? { submitStrategy: 'dom_press_enter' }
                        : {}),
                    archivedAt: new Date().toISOString()
                }
            });

            if (lastVerifyResult?.verified) {
                verified = true;
                state = afterState;
                consecutiveReplans = 0;
                recordedRoute.push({
                    action: bridgeAction,
                    category: planResponse.category || undefined,
                    expectedOutcome,
                    resultUrl: afterState.url,
                    resultTitle: afterState.title
                });
                history.push({
                    action: bridgeAction,
                    verified: true,
                    url: afterState.url,
                    observation: lastVerifyResult.observation || '',
                    actionResult: latestBridgeActionResult,
                    networkSummary: buildNetworkSummaryForVerifyPayload(
                        extractNetworkSummaryFromActionResult(latestBridgeActionResult)
                    ),
                    executionDiagnostics: latestBridgeActionResult?.diagnostics || undefined
                });
                L.success(`verified → ${afterState.url || 'page changed as expected'}`);
                if (speculativePlanPromise && config.navigatorSpeculativePlanEnabled) {
                    try {
                        const specResult = await speculativePlanPromise;
                        if (specResult && !specResult.arrived) {
                            storePlanResponse(
                                afterState.url,
                                target,
                                afterState.navHtml || afterState.html || '',
                                specResult,
                                afterState.actionCandidates || []
                            );
                            L.info('speculative plan: stored for next iteration');
                        }
                    } catch { /* discard */ }
                }
                void emitNavigatorProgress({
                    taskSessionId, target, stepNum: stepCount + 1,
                    eventType: 'step_verified', status: 'running',
                    summary: `Step ${stepCount + 1} verified: ${bridgeAction?.type || '?'} → ${afterState.url || 'ok'}`,
                    action: bridgeAction, model: resolveAiModelLabel(planResponse)
                });
                break;
            }

            const failReason = String(lastVerifyResult?.failureReason || '').trim().toLowerCase();
            L.warn(`verify failed: ${lastVerifyResult?.observation || failReason || 'unknown'}`);

            // Invalidate plan cache on verify failure
            if (planCacheEnabledForLoop) {
                invalidateCachedPlan(state.url, target, previousDomHtml, state.actionCandidates || []);
            }

            if (failReason && failReason !== 'page_unchanged') {
                L.warn(`page changed unexpectedly (${failReason}), skipping retry — will re-plan`);
                state = afterState;
                break;
            }
        }

        // ── Enter OS fallback: when DOM press-Enter retries are exhausted ──
        const isEnterAction = !verified
            && bridgeAction.type === 'press'
            && String(bridgeAction.key || '').toLowerCase() === 'enter';
        const enterFailureUnchanged = isEnterAction
            && String(lastVerifyResult?.failureReason || '').trim().toLowerCase() === 'page_unchanged';
        const shouldAttemptEnterOsFallback = enterFailureUnchanged
            && retryCount >= ENTER_OS_FALLBACK_AFTER_DOM_FAILURES;

        if (shouldAttemptEnterOsFallback) {
            L.warn(`DOM press-Enter failed ${retryCount + 1}× (page_unchanged) — attempting OS-level Enter fallback`);
            void emitNavigatorProgress({
                taskSessionId, target, stepNum: stepCount,
                eventType: 'enter_os_fallback', status: 'running',
                summary: `DOM Enter failed ${retryCount + 1}× — OS fallback`,
                action: bridgeAction, model: resolveAiModelLabel(planResponse)
            });

            try {
                const osResult = await executeComputerAction({
                    goal: 'Press Enter key on the currently focused search input to submit the search',
                    onLog: (line) => L.info(line)
                });

                if (osResult.ok) {
                    L.info('OS Enter fallback executed — verifying result');
                    await settleAfterAction(bridgeClient, 3000);
                    flushPendingPages(captureOpts);
                    const fallbackAfterState = await capturePageState({
                        ...captureOpts,
                        afterActionSettleMs: 2000,
                        maxPollMs: 8000,
                        refScreenshotBase64: beforeScreenshot?.dataBase64 || undefined
                    });

                    verificationCount++;
                    const fbVerifyPayload = buildVerifyPayload({
                        action: { type: 'computer_action', goal: 'OS-level Enter key fallback' },
                        expectedOutcome,
                        beforeScreenshot,
                        afterScreenshot: fallbackAfterState.screenshot,
                        afterPageContext: { url: fallbackAfterState.url, title: fallbackAfterState.title },
                        userId
                    });

                    let fbVerifyResult;
                    try {
                        fbVerifyResult = await requestNavigatorVerify(ws, fbVerifyPayload);
                    } catch (err) {
                        fbVerifyResult = { verified: false, observation: `Verify call failed: ${err.message}`, failureReason: 'verify_rpc_error' };
                    }

                    L.verify({
                        phase: 'VERIFY-OS-FALLBACK',
                        stepNum: stepCount,
                        model: resolveAiModelLabel(fbVerifyResult),
                        latency: fmtLatency(fbVerifyResult?.llmLatencyMs),
                        request: { action: 'computer_action_enter', expectedOutcome: clipText(expectedOutcome, 200) },
                        response: { verified: fbVerifyResult?.verified, observation: fbVerifyResult?.observation, failureReason: fbVerifyResult?.failureReason }
                    });

                    archiveStepArtifacts({
                        taskSessionId, stepNum: stepCount, workspaceDir: resolvedWorkspace,
                        beforeScreenshot, afterScreenshot: fallbackAfterState.screenshot,
                        beforeHtml, afterHtml: fallbackAfterState.html,
                        beforeCompiledMarkdown: state.compiledMarkdown,
                        afterCompiledMarkdown: fallbackAfterState.compiledMarkdown,
                        beforeNavHtml, afterNavHtml: fallbackAfterState.navHtml,
                        beforeNavCompiledMarkdown: beforeNavCompiledMd,
                        afterNavCompiledMarkdown: fallbackAfterState.navCompiledMarkdown,
                        planPayload: archivedPlanPayload, planResponse,
                        verifyPayload: fbVerifyPayload, verifyResponse: fbVerifyResult,
                        stepMeta: {
                            stepNum: stepCount, phase: 'os_fallback_enter_verify',
                            action: bridgeAction, expectedOutcome,
                            submitStrategy: 'os_fallback_enter',
                            domFailureCount: retryCount + 1,
                            verified: fbVerifyResult?.verified || false,
                            captureSource: fallbackAfterState.captureSource || 'captureHtml'
                        }
                    });

                    if (fbVerifyResult?.verified) {
                        verified = true;
                        state = fallbackAfterState;
                        consecutiveReplans = 0;
                        recordedRoute.push({
                            action: bridgeAction,
                            category: planResponse.category || undefined,
                            expectedOutcome,
                            resultUrl: fallbackAfterState.url,
                            resultTitle: fallbackAfterState.title,
                            submitStrategy: 'os_fallback_enter'
                        });
                        history.push({
                            action: bridgeAction,
                            verified: true,
                            url: fallbackAfterState.url,
                            observation: fbVerifyResult.observation || '',
                            submitStrategy: 'os_fallback_enter'
                        });
                        L.success(`OS Enter fallback verified → ${fallbackAfterState.url || 'page changed as expected'}`);
                    } else {
                        L.warn(`OS Enter fallback also failed: ${fbVerifyResult?.observation || fbVerifyResult?.failureReason || 'unknown'}`);
                        state = fallbackAfterState;
                    }
                } else {
                    L.warn(`OS Enter fallback execution failed: ${osResult.error || 'unknown'}`);
                }
            } catch (err) {
                L.error(`OS Enter fallback error: ${err.message}`);
            }
        }

        if (!verified) {
            history.push({
                action: bridgeAction,
                verified: false,
                retriesExhausted: true,
                failureReason: lastVerifyResult?.failureReason || 'verify_failed',
                observation: lastVerifyResult?.observation || '',
                actionResult: latestBridgeActionResult,
                executionDiagnostics: latestBridgeActionResult?.diagnostics || undefined,
                ...(shouldAttemptEnterOsFallback ? { osFallbackAttempted: true } : {})
            });

            if (state.url === lastReplanUrl) {
                consecutiveReplans++;
            } else {
                consecutiveReplans = 1;
                lastReplanUrl = state.url;
            }

            if (consecutiveReplans >= MAX_CONSECUTIVE_REPLANS) {
                L.error(`stuck: ${MAX_CONSECUTIVE_REPLANS} consecutive re-plans without URL change.`);
                void emitNavigatorProgress({
                    taskSessionId, target, stepNum: stepCount,
                    eventType: 'navigator_stuck', status: 'failed',
                    summary: `Navigator stuck after ${stepCount} steps — ${MAX_CONSECUTIVE_REPLANS} consecutive re-plans without progress`
                });
                return { ok: false, error: 'navigator_stuck', steps: stepCount, verificationCount };
            }

            L.warn(`re-planning after failed action (${consecutiveReplans}/${MAX_CONSECUTIVE_REPLANS} consecutive re-plans)`);
            flushPendingPages(captureOpts);
            state = await capturePageState({ ...captureOpts, afterActionSettleMs: 1500, maxPollMs: 15_000 });
        }
    }

    L.warn(`max steps (${resolvedMaxSteps}) reached without finding target.`);
    void emitNavigatorProgress({
        taskSessionId, target, stepNum: stepCount,
        eventType: 'max_steps_exceeded', status: 'failed',
        summary: `Max steps (${resolvedMaxSteps}) reached without finding target`
    });
    return { ok: false, error: 'max_steps_exceeded', steps: stepCount, verificationCount };

    } finally {
        await drainFlushQueue();
        await cleanupCrawlSession();
    }
};

// Exported for testing only
export { extractQuotedStrings, tryDirectFilterAction };
