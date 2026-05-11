import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../../config.js';
import { readSession } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { TopAiPlanner } from '../../../automation/executor/topAiPlanner.js';
import {
    printInfo, printError, printWarn, printSuccess, printHint,
    printSection, printKv,
    c, S, BOLD, DIM, WHITE, GRAY, BR_CYAN, BR_GREEN, BR_YELLOW, BR_RED
} from '../../commandHandlers.js';
import {
    resolveSessionUserId,
    normalizeServerUrl,
    buildBridgeUrl,
    buildAuthHeaders,
    bridgeActorBodyFields,
    withBridgeUserIdQuery,
    requestJson,
    sleep,
    TERMINAL_BRIDGE_STATES
} from './bridgeClientHelpers.js';
import {
    findActiveCrawlHtmlSession,
    stopCrawlHtmlSession,
    runCrawlHtmlWorkflow
} from './crawlHtmlBridgeWorkflow.js';
import { relayExtractorScriptViaCodePlanner } from '../../../automation/orchestration/codingAgentInterrupt.js';
import { runModelExtractorScriptInNode } from '../../../agent/extractor/runModelExtractorScriptInNode.js';
import { executeUploadFileAction, executeComputerAction } from '../../../agent/navigator/navigatorOsActions.js';
import { normalizeModelExtractedTable } from '../../../agent/browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { rowsToCsv } from '../../../agent/browser-extension/src/task-runner/taskRunnerCsv.js';
import { validateExtractedTableQuality } from '../../../agent/extractor/extractionQualityGate.js';
import {
    readCodeAgentExtractorMemoryHint,
    writeCodeAgentExtractorMemoryHint
} from '../../../agent/extractor/codeAgentExtractorMemory.js';
import { resolveAutomationTaskDir } from '../../../automation/taskWorkspacePaths.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';

const DEFAULT_MAX_STEPS = 50;
const DEFAULT_STEP_TIMEOUT_MS = 60_000;
const PLAN_STEP_WS_TIMEOUT_MS = 180_000;
const DEFAULT_POLL_INTERVAL_MS = 800;
const TERMINAL_STATES = new Set(['completed', 'failed', 'expired']);
const MAX_HISTORY = 14;
const STUCK_REPEAT_THRESHOLD = 4;

/**
 * Adaptive settle for the browser loop. Uses a shorter initial wait when the
 * flag is enabled — actual stability detection is handled by crawl-html's
 * pending-page polling rather than creating bridge screenshot tasks.
 */
const settleAfterBridgeAction = async ({ serverUrl, session, bridgeClient, fixedMs = 2000 }) => {
    if (!config.navigatorAdaptiveSettleEnabled) return sleep(fixedMs);
    if (bridgeClient) {
        try {
            const minMs = Math.max(300, Math.floor(fixedMs * 0.3));
            await sleep(minMs);
            const result = await bridgeClient.executeAction(
                { type: 'probe-stability' },
                { tabUrl: null, timeoutMs: 3_000 }
            );
            const ar = result?.actionResult || {};
            if (ar.ready === true && (ar.pendingRequests || 0) === 0) return;
        } catch { /* fall through to time-based */ }
    }
    return sleep(Math.max(400, Math.floor(fixedMs * 0.4)));
};

const CRAWL_HTML_BRIDGE_TASK_TYPE = 'bridge.cli.crawlHtml';
const CRAWL_SESSION_INIT_TIMEOUT_MS = 30_000;
const CRAWL_SESSION_POLL_MS = 2_000;
const CRAWL_PENDING_POLL_MS = 2_000;
const CRAWL_PENDING_MAX_WAIT_MS = 15_000;
const PLANNER_DOM_MAX_BYTES = 400_000;

// ── Utility ──

const extractNavLinksFromDom = (domHtml) => {
    if (!domHtml) return [];
    const links = [];
    const hrefPattern = /<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*(?:title=["']([^"']*)["'])?[^>]*>/gi;
    let match;
    while ((match = hrefPattern.exec(domHtml)) !== null && links.length < 20) {
        const href = match[1];
        const title = match[2] || '';
        if (href.startsWith('/') || href.startsWith('http')) {
            links.push({ href, title });
        }
    }
    return links;
};

/**
 * Detect pagination from DOM or compiled markdown.
 * Returns null if no pagination found, or { currentPage, totalPages, hint } if detected.
 */
const detectPagination = (content) => {
    if (!content) return null;
    const patterns = [
        /(?:page|showing)\s+(\d+)\s+(?:of|\/)\s+(\d+)/i,
        /(\d+)\s*\/\s*(\d+)\s*pages?/i,
        /(\d+)\s+of\s+(\d+)\s+pages?/i,
        /(?:showing|page)\s+\d+\s*[-–]\s*\d+\s+of\s+(\d+)/i
    ];
    for (const pat of patterns) {
        const m = content.match(pat);
        if (m) {
            const a = parseInt(m[1], 10);
            const b = parseInt(m[2], 10);
            if (a > 0 && b > 1) {
                return { currentPage: a, totalPages: b };
            }
        }
    }
    const hasNextBtn = /(?:next\s*page|›|»|aria-label=["'](?:next|go to next))/i.test(content);
    const hasPageNumbers = /(?:class=["'][^"']*pagination|class=["'][^"']*page-item)/i.test(content);
    if (hasNextBtn || hasPageNumbers) {
        return { currentPage: null, totalPages: null };
    }
    return null;
};

const resolveMaxSteps = () => {
    const env = parseInt(String(process.env.DSPHERE_ADAPTIVE_BROWSER_MAX_STEPS || '').trim(), 10);
    return Number.isFinite(env) && env > 0 ? Math.min(env, 50) : DEFAULT_MAX_STEPS;
};

/** Truncate to at most `maxBytes` UTF-8 bytes (binary-search safe). */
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

// ── Bridge task helpers ──

const createBridgeTask = async ({ serverUrl, session, taskType, action, tabUrl }) => {
    const createBody = {
        ...bridgeActorBodyFields(session),
        taskType,
        taskPayload: { action },
        tabUrl: tabUrl || null,
        outputSpec: { format: 'json', encoding: 'utf8_base64' },
        correlationId: `adaptive-${Date.now()}`
    };
    return requestJson({
        url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
        method: 'POST',
        headers: buildAuthHeaders(session),
        body: createBody
    });
};

const waitBridgeTask = async ({ serverUrl, session, taskSessionId, timeoutMs = DEFAULT_STEP_TIMEOUT_MS }) => {
    const startedAt = Date.now();
    while (true) {
        const task = await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}`),
                session
            ),
            method: 'GET',
            headers: buildAuthHeaders(session)
        });
        if (TERMINAL_STATES.has(String(task?.status || '').toLowerCase())) return task;
        if ((Date.now() - startedAt) > timeoutMs) {
            throw new Error(`Bridge task timed out (${taskSessionId})`);
        }
        await sleep(DEFAULT_POLL_INTERVAL_MS);
    }
};

const executeBridgeAction = async ({ serverUrl, session, action, tabUrl, timeoutMs }) => {
    const created = await createBridgeTask({
        serverUrl, session,
        taskType: 'bridge.generic.web_task',
        action, tabUrl
    });
    if (!created?.taskSessionId) {
        throw new Error('Bridge task creation failed — no taskSessionId returned. Is the browser extension connected?');
    }
    return waitBridgeTask({ serverUrl, session, taskSessionId: created.taskSessionId, timeoutMs });
};

const extractActionResult = (task) => {
    const meta = task?.result?.output?.metadata;
    return meta?.actionResult || meta || {};
};

const captureScreenshotViaBridge = async ({ serverUrl, session, timeoutMs = 15_000 }) => {
    try {
        const task = await executeBridgeAction({
            serverUrl, session,
            action: { type: 'screenshot' },
            tabUrl: null,
            timeoutMs
        });
        const result = extractActionResult(task);
        if (result.ok && result.screenshot?.dataBase64) {
            return {
                dataBase64: result.screenshot.dataBase64,
                mimeType: result.screenshot.mimeType || 'image/png',
                width: result.screenshot.width || 0,
                height: result.screenshot.height || 0
            };
        }
        return null;
    } catch {
        return null;
    }
};

// ── Step artifact archiving ──

const resolveStepDir = (crawlSessionId, stepNum) => {
    const taskDir = resolveAutomationTaskDir({ workspaceDir: config.workspaceDir, taskSessionId: crawlSessionId });
    const dir = path.join(taskDir.absPath, 'page-crawl', 'artifacts', 'steps', `step-${String(stepNum).padStart(3, '0')}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};

const archiveStepArtifacts = ({ crawlSessionId, stepNum, screenshot, planPayload, plannerResponse, rawHtml }) => {
    try {
        const dir = resolveStepDir(crawlSessionId, stepNum);

        if (screenshot?.dataBase64) {
            const buf = Buffer.from(screenshot.dataBase64, 'base64');
            fs.writeFileSync(path.join(dir, 'screenshot.png'), buf);
        }

        if (rawHtml) {
            fs.writeFileSync(path.join(dir, 'page-dom.html'), rawHtml, 'utf8');
        }

        const safePayload = { ...planPayload };
        if (safePayload.imageInput) {
            safePayload.imageInput = {
                mimeType: safePayload.imageInput.mimeType,
                width: safePayload.imageInput.width,
                height: safePayload.imageInput.height,
                dataBase64Length: safePayload.imageInput.dataBase64?.length || 0
            };
        }
        if (safePayload.pageContext?.domHtml) {
            safePayload.pageContext = {
                ...safePayload.pageContext,
                domHtmlLength: safePayload.pageContext.domHtml.length,
                domHtml: undefined
            };
        }
        fs.writeFileSync(path.join(dir, 'ai-request.json'), JSON.stringify(safePayload, null, 2), 'utf8');

        if (plannerResponse) {
            fs.writeFileSync(path.join(dir, 'ai-response.json'), JSON.stringify(plannerResponse, null, 2), 'utf8');
        }

        fs.writeFileSync(path.join(dir, 'step-meta.json'), JSON.stringify({
            stepNum,
            archivedAt: new Date().toISOString(),
            pageUrl: planPayload?.pageContext?.url || null,
            pageTitle: planPayload?.pageContext?.title || null,
            hasScreenshot: Boolean(screenshot?.dataBase64),
            screenshotDimensions: screenshot ? { width: screenshot.width, height: screenshot.height } : null,
            rawHtmlBytes: rawHtml?.length || 0,
            plannerAction: plannerResponse?.nextAction?.type || (plannerResponse?.done ? 'done' : null),
            plannerReason: plannerResponse?.reason || null,
            aiModel: plannerResponse?.aiWorker
                ? `${plannerResponse.aiWorker.provider || ''}/${plannerResponse.aiWorker.modelName || ''}`.replace(/^\/|\/$/g, '')
                : null
        }, null, 2), 'utf8');
    } catch {
        // archiving is best-effort, don't block the loop
    }
};

// ── Crawl-HTML session helpers ──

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
 * Init a crawl-html session: attach to existing or create via bridge task.
 * Returns sessionId. Throws if the session cannot be established.
 */
const initCrawlHtmlSession = async ({ serverUrl, session, flags }) => {
    const helpers = { session, serverUrl, requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields };
    const headers = buildAuthHeaders(session);

    const existing = await findActiveCrawlHtmlSession(helpers).catch(() => null);
    if (existing?.sessionId) {
        if (!flags?.json) printInfo(`Attached to crawl-html session: ${c(GRAY, existing.sessionId)}`);
        return { sessionId: existing.sessionId, bridgeTaskId: null };
    }

    if (!flags?.json) printInfo('Starting crawl-html capture session…');
    const correlationId = `adaptive-crawl-${Date.now()}`;
    const created = await requestJson({
        url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
        method: 'POST',
        headers,
        body: {
            ...bridgeActorBodyFields(session),
            taskType: CRAWL_HTML_BRIDGE_TASK_TYPE,
            taskPayload: { workspaceId: `adaptive-crawl-${crypto.randomUUID().slice(0, 8)}` },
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
            if (!flags?.json) printInfo(`Crawl-html session ready: ${c(GRAY, popup.sessionId)}`);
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
                if (TERMINAL_BRIDGE_STATES.has(String(task?.status || '').toLowerCase())) {
                    bridgeTaskTerminal = true;
                }
                const sid = extractSessionIdFromProgressEvents(task);
                if (sid) {
                    if (!flags?.json) printInfo(`Crawl-html session ready: ${c(GRAY, sid)}`);
                    return { sessionId: sid, bridgeTaskId };
                }
            } catch { /* poll error, retry */ }
        }
        const elapsed = ((Date.now() - started) / 1000).toFixed(0);
        if (!flags?.json) printInfo(`Waiting for extension to claim crawl-html task… (${elapsed}s)`);
    }
    throw new Error(
        'Crawl-html session did not start in time.\n' +
        '  1. Is the browser extension installed, signed in, and reloaded?\n' +
        '  2. Open chrome://extensions → service worker console for [DSphere bridge] logs.\n' +
        '  3. Extension polls ~30s for dev builds — wait and retry.'
    );
};

/**
 * Poll crawl-html pages/pending for the target URL.
 *
 * SPAs often load data asynchronously after the initial page load event.
 * The crawl-html extension captures on page load (initial) and later when
 * it detects DOM changes (incremental). To avoid feeding a loading-state
 * capture to the planner, this function:
 *   1. Grabs the first available page
 *   2. If it's an initial capture, keeps polling for a richer incremental
 *      capture up to `extraWaitForIncrementalMs` additional milliseconds
 *   3. Always prefers incremental captures over initial ones
 *
 * @param {object} opts
 * @param {number} [opts.extraWaitForIncrementalMs] - After finding an initial capture,
 *   how much longer to wait for an incremental one (default 15s)
 */
const pollCrawlHtmlPage = async ({
    serverUrl, session, crawlSessionId, targetUrl,
    maxWaitMs = CRAWL_PENDING_MAX_WAIT_MS,
    extraWaitForIncrementalMs = 15_000
}) => {
    const headers = buildAuthHeaders(session);
    const started = Date.now();
    let bestResult = null;
    let initialFoundAt = 0;

    const normalizeUrl = (u) => String(u || '').trim().toLowerCase().replace(/\/+$/, '').replace(/[?#].*$/, '');
    const targetNorm = normalizeUrl(targetUrl);

    const effectiveDeadline = () => {
        if (initialFoundAt && extraWaitForIncrementalMs > 0) {
            return Math.max(started + maxWaitMs, initialFoundAt + extraWaitForIncrementalMs);
        }
        return started + maxWaitMs;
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
                const forTarget = targetNorm
                    ? pending.filter(p => normalizeUrl(p.url) === targetNorm)
                    : pending;

                if (forTarget.length > 0) {
                    const incrementals = forTarget.filter(p => p.capturePhase === 'incremental');
                    const pick = incrementals[incrementals.length - 1]
                        || forTarget[forTarget.length - 1];

                    const result = {
                        html: String(pick.html || ''),
                        url: String(pick.url || '').trim(),
                        pageTitle: String(pick.pageTitle || '').trim(),
                        pageId: String(pick.pageId || '').trim(),
                        capturePhase: String(pick.capturePhase || 'initial')
                    };

                    if (!bestResult || result.html.length > bestResult.html.length) {
                        bestResult = result;
                    }

                    if (result.capturePhase === 'incremental') {
                        return result;
                    }

                    if (!initialFoundAt) initialFoundAt = Date.now();

                    if ((Date.now() - initialFoundAt) >= extraWaitForIncrementalMs) {
                        return bestResult;
                    }
                }
            }
        } catch { /* retry */ }
        await sleep(CRAWL_PENDING_POLL_MS);
    }
    return bestResult;
};

const markPageArchived = async ({ serverUrl, session, crawlSessionId, pageId }) => {
    if (!crawlSessionId || !pageId) return;
    await requestJson({
        url: withBridgeUserIdQuery(
            buildBridgeUrl(serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(crawlSessionId)}/pages/${encodeURIComponent(pageId)}/archived`),
            session
        ),
        method: 'POST',
        headers: buildAuthHeaders(session),
        body: { ...bridgeActorBodyFields(session) }
    }).catch(() => {});
};

// ── Planner action mapping ──

const mapPlannerActionToBridge = (nextAction) => {
    const type = String(nextAction?.type || '').trim().toLowerCase();
    switch (type) {
        case 'click':
            return { type: 'click', selector: nextAction.selector || '' };
        case 'click_xy':
            return { type: 'click_xy', x: nextAction.x, y: nextAction.y };
        case 'type':
            return { type: 'type', selector: nextAction.selector || '', text: nextAction.text || '' };
        case 'press':
            return { type: 'press', key: nextAction.key || 'Enter' };
        case 'scroll':
            return {
                type: 'scroll',
                direction: nextAction.direction || 'down',
                amount: nextAction.amount || 600
            };
        case 'wait':
            return { type: 'wait', seconds: nextAction.seconds || 2 };
        case 'extract_table':
            return {
                type: 'extract_table',
                tableSelector: nextAction.tableSelector || 'table',
                rowSelector: nextAction.rowSelector || 'tbody tr',
                columns: Array.isArray(nextAction.columns) ? nextAction.columns : []
            };
        case 'goto':
        case 'navigate':
            return { type: 'goto', url: nextAction.url || nextAction.selector || '' };
        default:
            return { type: 'wait', seconds: 1 };
    }
};

// ── UI printing helpers ──

const printAdaptiveHeader = ({ goal, url, flags }) => {
    if (flags?.json) return;
    console.log('');
    console.log(`  ${c(BR_CYAN + BOLD, S.diamond)}  ${c(BOLD + WHITE, 'Adaptive Browser Automation')}`);
    console.log(`  ${c(GRAY, S.boxH.repeat(54))}`);
    printKv('Goal', c(WHITE, goal));
    printKv('URL', c(BR_CYAN, url));
    printKv('Mode', c(GRAY, 'AI planner → navigate → observe → plan next action'));
    console.log(`  ${c(GRAY, S.boxH.repeat(54))}`);
    console.log('');
};

const printAdaptiveStep = ({ stepNum, actionType, detail, flags }) => {
    if (flags?.json) return;
    const num = c(BR_YELLOW, `Step ${String(stepNum).padStart(2)}`);
    const typeLabel = c(BR_CYAN, actionType);
    const detailText = detail ? c(WHITE, ` ${detail}`) : '';
    console.log(`    ${num}  ${c(DIM, S.arrow)}  ${typeLabel}${detailText}`);
};

const printAdaptivePlannerStep = ({ stepNum, actionType, detail, reason, model, latencyMs, flags }) => {
    if (flags?.json) return;
    const num = c(BR_YELLOW, `Step ${String(stepNum).padStart(2)}`);
    const modelTag = model ? c(DIM, ` [${model}]`) : '';
    const latencyTag = latencyMs > 0 ? c(DIM, ` ${(latencyMs / 1000).toFixed(1)}s`) : '';
    const prefix = c(GRAY, '[AI]');
    const typeLabel = c(BR_CYAN, actionType);
    const detailText = detail ? c(WHITE, ` ${detail}`) : '';
    console.log(`    ${num}  ${c(DIM, S.arrow)}  ${prefix}${modelTag}${latencyTag} ${typeLabel}${detailText}`);
    if (reason) {
        console.log(`            ${c(GRAY, reason)}`);
    }
};

// ──────────────────────────────────────────────────────────────
//  Main adaptive loop
// ──────────────────────────────────────────────────────────────

/**
 * Run an adaptive plan-execute-observe loop for browser automation.
 *
 * Flow:
 *   1. Navigate to initialUrl
 *   2. Capture page HTML via crawl-html session (all frames, iframe merged)
 *   3. AI planner sees full page and decides next action
 *   4. Execute action (click, goto, scroll, wait, extract_table, …)
 *   5. Re-capture page HTML
 *   6. Repeat from 3 until planner says done or max steps reached
 *
 * The AI planner decides whether the current page is the target,
 * or whether to navigate elsewhere to find target content.
 */
export const runAdaptiveBrowserLoop = async ({ goal, initialUrl, flags = {} }) => {
    const session = readSession();
    if (!resolveSessionUserId(session)) {
        throw new Error('Not signed in. Run `dsphere signin` first.');
    }
    const serverUrl = normalizeServerUrl(config.serverUrl);
    const maxSteps = resolveMaxSteps();
    const helpers = { session, serverUrl, requestJson, buildBridgeUrl, buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields };
    const history = [];
    let stepCount = 0;
    let lastPageUrl = initialUrl;
    let lastPageTitle = '';
    let lastHtml = '';
    let csvData = null;
    let extractedRows = 0;
    let done = false;

    printAdaptiveHeader({ goal, url: initialUrl, flags });

    // ── 1. Start crawl-html session (required — sole HTML capture source) ──
    const { sessionId: crawlSessionId, bridgeTaskId: crawlBridgeTaskId } =
        await initCrawlHtmlSession({ serverUrl, session, flags });

    const guard = createShutdownGuard({ label: 'Stopping crawl session', silent: flags?.json });

    /**
     * Capture the current page HTML via crawl-html session.
     * Polls pages/pending, preferring incremental captures (SPA data loaded).
     * @param {string} targetUrl
     * @param {{ waitMs?: number, waitForIncremental?: boolean }} [opts]
     */
    const capturePageHtml = async (targetUrl, { waitMs, waitForIncremental } = {}) => {
        const page = await pollCrawlHtmlPage({
            serverUrl, session, crawlSessionId, targetUrl,
            maxWaitMs: waitMs || CRAWL_PENDING_MAX_WAIT_MS,
            extraWaitForIncrementalMs: waitForIncremental ? 15_000 : 0
        });
        if (!page?.html) return null;
        if (page.pageId) {
            await markPageArchived({ serverUrl, session, crawlSessionId, pageId: page.pageId });
        }
        return { html: page.html, url: page.url, pageTitle: page.pageTitle, source: 'crawl-html' };
    };

    const ws = new WsClient();
    const planner = new TopAiPlanner({ ws, session: { user: session } });

    guard.register(async () => {
        if (crawlSessionId) {
            try {
                await stopCrawlHtmlSession({ sessionId: crawlSessionId, ...helpers, reason: 'sigint-cleanup' });
            } catch { /* best-effort */ }
        }
        if (crawlBridgeTaskId) {
            try {
                await requestJson({
                    url: buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(crawlBridgeTaskId)}/cancel`),
                    method: 'POST',
                    headers: buildAuthHeaders(session),
                    body: { ...bridgeActorBodyFields(session), reason: 'sigint-cleanup', source: 'adaptive_loop_sigint' }
                });
            } catch { /* best-effort */ }
        }
    });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });

    try {
        // ── 2. Navigate to the initial URL ──
        stepCount++;
        printAdaptiveStep({ stepNum: stepCount, actionType: 'navigate', detail: initialUrl, flags });
        const navTask = await executeBridgeAction({
            serverUrl, session,
            action: { type: 'goto', url: initialUrl },
            tabUrl: initialUrl,
            timeoutMs: 120_000
        });
        const navResult = extractActionResult(navTask);
        lastPageUrl = navResult.pageUrl || initialUrl;
        lastPageTitle = navResult.pageTitle || '';

        // ── 3. Capture initial page via crawl-html (sole HTML source) ──
        await settleAfterBridgeAction({ serverUrl, session, fixedMs: 5000 });
        const initialPage = await capturePageHtml(lastPageUrl, { waitMs: 25_000, waitForIncremental: true });
        if (initialPage?.html) {
            lastHtml = initialPage.html;
            lastPageUrl = initialPage.url || lastPageUrl;
            lastPageTitle = initialPage.pageTitle || lastPageTitle;
        }

        if (!flags?.json) {
            printInfo(`Page loaded: ${c(WHITE, lastPageTitle || lastPageUrl)} (${lastHtml.length.toLocaleString()} chars)`);
        }

        let consecutiveSameAction = 0;
        let lastPlannerActionType = '';
        let consecutiveWaits = 0;
        let lastWaitPageReady = false;

        let visitedPageNumbers = new Set();

        const buildEnrichedGoal = (baseGoal, dom, pageUrl) => {
            let enriched = baseGoal;

            const navLinks = extractNavLinksFromDom(dom);
            if (navLinks.length) {
                const origin = new URL(pageUrl).origin;
                enriched += `\n\nNavigation links available in the current page:\n${navLinks.map((l) => `- ${origin}${l.href}${l.title ? ` (${l.title})` : ''}`).join('\n')}\nUse action type "goto" with a full URL to navigate directly to any of these.`;
            }

            const pagination = detectPagination(dom);
            if (pagination) {
                const { currentPage, totalPages } = pagination;
                if (currentPage) visitedPageNumbers.add(currentPage);
                const pagesVisited = visitedPageNumbers.size;

                enriched += '\n\n## PAGINATION INSTRUCTIONS (CRITICAL)\n' +
                    'Your ONLY job is to NAVIGATE through pages. Data capture and CSV generation are handled automatically.\n' +
                    'NEVER use extract_table or emit_extracted_data. Use only: click, wait, scroll, goto, finish.\n\n';
                if (totalPages && totalPages > 1) {
                    enriched += `This data is paginated across ${totalPages} pages. ` +
                        `You have visited ${pagesVisited} page(s) so far` +
                        (currentPage ? ` (currently on page ${currentPage})` : '') + '.\n';
                    if (pagesVisited < totalPages) {
                        enriched += 'Click the "next page" button or next pagination link to advance to the next page.\n' +
                            'After clicking, wait briefly for data to load, then click next page again.\n' +
                            'Repeat until ALL pages have been visited. Do NOT use "finish" until the last page.';
                    } else {
                        enriched += 'All pages have been visited. Use "finish" now to complete the task.';
                    }
                } else {
                    enriched += 'This page has pagination controls. ' +
                        'Click through ALL pages, then use "finish".';
                }
            }

            return enriched;
        };

        // ── 4. Adaptive plan-execute-observe loop ──
        // Planner receives raw HTML + a page screenshot for faster visual reasoning about navigation.
        // crawl-html handles data capture; code agent handles post-loop extraction to CSV.
        while (stepCount < maxSteps && !done) {
            const plannerContent = truncateUtf8(lastHtml, PLANNER_DOM_MAX_BYTES);

            const screenshot = await captureScreenshotViaBridge({ serverUrl, session });
            if (screenshot && !flags?.json) {
                printInfo(`Screenshot captured (${screenshot.width}x${screenshot.height})`);
            }

            const planPayload = {
                goal: buildEnrichedGoal(goal, lastHtml, lastPageUrl),
                pageContext: {
                    url: lastPageUrl,
                    title: lastPageTitle,
                    domHtml: plannerContent
                },
                history: history.slice(-MAX_HISTORY),
                taskType: 'bridge.generic.web_task',
                userId: resolveSessionUserId(session),
                plannerDomSupply: 'full',
                ...(screenshot ? { imageInput: screenshot, useVision: true } : {})
            };

            let plannerResponse;
            try {
                plannerResponse = await planner.extensionPlanStepRpc({
                    planPayload,
                    planStepWsTimeoutMs: PLAN_STEP_WS_TIMEOUT_MS,
                    step: history.length + 1,
                    domAttempt: 1,
                    planStepProgressTickMs: 0
                });
            } catch (err) {
                printError(`Planner failed: ${err.message}`);
                break;
            }

            if (!plannerResponse) {
                printWarn('Planner returned empty response, stopping.');
                break;
            }

            archiveStepArtifacts({
                crawlSessionId, stepNum: stepCount + 1,
                screenshot, planPayload, plannerResponse,
                rawHtml: lastHtml
            });

            if (plannerResponse.done) {
                done = true;
                const doneModel = [plannerResponse.aiWorker?.provider, plannerResponse.aiWorker?.modelName].filter(Boolean).join('/');
                if (!flags?.json) {
                    printSuccess(`AI${doneModel ? ` [${doneModel}]` : ''}: ${c(WHITE, plannerResponse.reason || 'Goal achieved')}`);
                }
                break;
            }

            const nextAction = plannerResponse.nextAction;
            if (!nextAction || !nextAction.type) {
                printWarn('Planner returned no action, stopping.');
                break;
            }

            const actionType = String(nextAction.type).trim().toLowerCase();

            // ── Intercept extract_table / emit_extracted_data ──
            // The planner should NOT extract data — crawl-html captures every page
            // and the code agent produces the final CSV after the loop.
            if (actionType === 'extract_table' || actionType === 'emit_extracted_data') {
                if (!flags?.json) {
                    printInfo(`  ${c(DIM, 'Skipping extract action — crawl-html captures data; code agent will compile CSV post-loop.')}`);
                }
                const pagination = detectPagination(lastHtml);
                const hasMorePages = pagination && pagination.totalPages && pagination.currentPage
                    && pagination.currentPage < pagination.totalPages;
                if (hasMorePages) {
                    history.push({
                        action: { type: actionType },
                        result: { ok: true },
                        observation: `Data extraction is handled automatically. ` +
                            `You are on page ${pagination.currentPage} of ${pagination.totalPages}. ` +
                            `Click the "next page" pagination button to go to the next page. ` +
                            `Do NOT call extract_table again.`
                    });
                } else {
                    done = true;
                    if (!flags?.json) printSuccess('All pages visited — data will be compiled into CSV.');
                }
                continue;
            }

            // ── Stuck detection ──
            if (actionType === lastPlannerActionType) {
                consecutiveSameAction++;
            } else {
                consecutiveSameAction = 1;
                lastPlannerActionType = actionType;
            }

            if (actionType === 'wait') {
                consecutiveWaits++;
            } else {
                consecutiveWaits = 0;
            }

            if (consecutiveSameAction >= STUCK_REPEAT_THRESHOLD && (actionType === 'wait' || actionType === 'scroll')) {
                printWarn(`Planner stuck: repeated "${actionType}" ${consecutiveSameAction} times. Stopping loop.`);
                break;
            }

            if (actionType === 'finish' || actionType === 'emit_extracted_data') {
                done = true;
                if (!flags?.json) printSuccess(`Planner: ${c(WHITE, plannerResponse.reason || 'Task complete')}`);
                break;
            }

            // ── OS-level actions (bypass bridge, use pyautogui) ──
            if (actionType === 'upload_file' || actionType === 'computer_action') {
                stepCount++;
                const osLog = (line) => { if (!flags?.json) printInfo(line); };
                const actionDetail = buildActionDetail(nextAction);
                const aiModel = [plannerResponse.aiWorker?.provider, plannerResponse.aiWorker?.modelName].filter(Boolean).join('/') || null;
                printAdaptivePlannerStep({
                    stepNum: stepCount, actionType, detail: actionDetail,
                    reason: plannerResponse.reason || '', model: aiModel,
                    latencyMs: plannerResponse.llmLatencyMs || 0, flags
                });

                let osResult;
                if (actionType === 'upload_file') {
                    const bridgeClientAdapter = {
                        executeAction: (action, opts) => executeBridgeAction({
                            serverUrl, session, action, tabUrl: opts?.tabUrl ?? null, timeoutMs: opts?.timeoutMs
                        })
                    };
                    osResult = await executeUploadFileAction({
                        selector: nextAction.selector || '',
                        filePath: nextAction.filePath || '',
                        bridgeClient: bridgeClientAdapter,
                        onLog: osLog
                    });
                } else {
                    osResult = await executeComputerAction({
                        goal: nextAction.goal || '',
                        onLog: osLog
                    });
                }

                const observation = osResult.ok
                    ? `${actionType} completed successfully`
                    : `${actionType} failed: ${osResult.error || 'unknown'}`;

                if (!osResult.ok) {
                    if (!flags?.json) printWarn(observation);
                } else {
                    if (!flags?.json) printSuccess(observation);
                }

                history.push({
                    action: { type: actionType, ...nextAction },
                    result: { ok: osResult.ok, observation },
                    observation
                });

                await settleAfterBridgeAction({ serverUrl, session, fixedMs: 2000 });
                const captured = await capturePageHtml(lastPageUrl, { waitMs: CRAWL_PENDING_MAX_WAIT_MS });
                if (captured?.html) {
                    lastHtml = captured.html;
                    lastPageUrl = captured.url || lastPageUrl;
                    lastPageTitle = captured.pageTitle || lastPageTitle;
                }
                continue;
            }

            const bridgeAction = mapPlannerActionToBridge(nextAction);
            const actionDetail = buildActionDetail(nextAction);
            const aiModel = [
                plannerResponse.aiWorker?.provider,
                plannerResponse.aiWorker?.modelName
            ].filter(Boolean).join('/') || null;

            stepCount++;
            printAdaptivePlannerStep({
                stepNum: stepCount,
                actionType: bridgeAction.type,
                detail: actionDetail,
                reason: plannerResponse.reason || '',
                model: aiModel,
                latencyMs: plannerResponse.llmLatencyMs || 0,
                flags
            });

            // ── Execute the bridge action ──
            let actionTask;
            try {
                actionTask = await executeBridgeAction({
                    serverUrl, session,
                    action: bridgeAction,
                    tabUrl: null
                });
            } catch (err) {
                printError(`Action failed: ${err.message}`);
                history.push({
                    action: bridgeAction,
                    result: { ok: false, error: err.message },
                    observation: `Action ${bridgeAction.type} failed: ${err.message}`
                });
                continue;
            }

            const actionResult = extractActionResult(actionTask);
            const taskOk = String(actionTask?.status || '').toLowerCase() === 'completed';

            // ── Build observation for planner history ──
            let observation = actionResult.observation || `${bridgeAction.type} completed`;

            if (actionType === 'wait') {
                lastWaitPageReady = Boolean(actionResult.contentReady || actionResult.domStable);
                if (lastWaitPageReady && consecutiveWaits >= 2) {
                    observation += ' — IMPORTANT: The page has finished loading. ' +
                        'Do NOT wait again. Proceed to extract data or navigate to the target page.';
                }
            } else {
                lastWaitPageReady = false;
            }

            if (actionType === 'wait' && actionResult.bodyTextLength) {
                if (!flags?.json) {
                    const parts = [];
                    if (actionResult.contentReady) parts.push('content ready');
                    if (actionResult.domStable) parts.push('DOM stable');
                    parts.push(`${actionResult.bodyTextLength} chars`);
                    printInfo(`  ${c(DIM, `Page status: ${parts.join(', ')}`)}`);
                }
            }

            history.push({
                action: bridgeAction,
                result: { ok: taskOk, observation },
                observation
            });

            // ── Re-capture page via crawl-html (sole HTML source) ──
            const isNavAction = actionType === 'goto' || actionType === 'navigate';
            if (isNavAction) {
                lastPageUrl = actionResult.pageUrl || lastPageUrl;
                lastPageTitle = actionResult.pageTitle || lastPageTitle;
                lastHtml = '';
            }

            const postActionSleepMs = isNavAction ? 5000 : 2000;
            const captureWaitMs = isNavAction ? 25_000 : CRAWL_PENDING_MAX_WAIT_MS;
            await settleAfterBridgeAction({ serverUrl, session, fixedMs: postActionSleepMs });
            const captured = await capturePageHtml(lastPageUrl, { waitMs: captureWaitMs, waitForIncremental: isNavAction });
            if (captured?.html) {
                lastHtml = captured.html;
                lastPageUrl = captured.url || lastPageUrl;
                lastPageTitle = captured.pageTitle || lastPageTitle;
                if (!flags?.json) {
                    printInfo(`  ${c(DIM, `Captured: ${lastHtml.length.toLocaleString()} chars`)}`);
                }
            }

        }

        if (!done && stepCount >= maxSteps) {
            printWarn(`Reached max steps (${maxSteps}). Increase via DSPHERE_ADAPTIVE_BROWSER_MAX_STEPS.`);
        }

    } finally {
        // ── 5. Cleanup ──
        guard.dispose();
        try { ws.socket?.terminate?.(); } catch { /* ignore */ }
        try { ws.socket?.close(1000, 'adaptive-loop-done'); } catch { /* ignore */ }

        // Finalize crawl-html session: stop + drain remaining pages
        if (crawlSessionId) {
            try {
                await stopCrawlHtmlSession({ sessionId: crawlSessionId, ...helpers, reason: 'adaptive-loop-done' });
            } catch { /* best-effort */ }

            try {
                const workflowResult = await runCrawlHtmlWorkflow({
                    ...helpers,
                    workspaceDir: config.workspaceDir,
                    taskSessionId: crawlSessionId,
                    existingSessionId: crawlSessionId,
                    onLog: (line) => { if (!flags?.json) printInfo(line); },
                    onPageArchived: ({ url, capturePhase }) => {
                        if (!flags?.json) {
                            const phase = capturePhase === 'incremental' ? 'incremental' : 'archived';
                            printInfo(`  ${c(DIM, `[crawl-html:${phase}] ${url}`)}`);
                        }
                    },
                    shouldAbort: () => false,
                    enableArtifactArchive: true
                });
                if (!flags?.json && workflowResult?.workspacePath) {
                    printKv('Archive', c(DIM, workflowResult.workspacePath));
                }
            } catch (err) {
                if (!flags?.json) printWarn(`Crawl-html finalize: ${err.message}`);
            }
        }
    }

    // ── 6. Post-loop CSV generation from archived compiled markdown ──
    const goalLower = goal.toLowerCase();
    const wantsCsv = /csv|export|extract.*(?:data|table|task|record|row)/i.test(goalLower);
    if (wantsCsv && crawlSessionId) {
        try {
            const csvResult = await generateCsvFromArchivedMarkdown({
                crawlSessionId,
                goal,
                session,
                flags
            });
            if (csvResult?.csvPath) {
                csvData = csvResult.csv;
                extractedRows = countCsvRows(csvData);
                done = true;
            }
        } catch (err) {
            if (!flags?.json) printWarn(`CSV generation failed: ${err.message}`);
        }
    }

    if (!flags?.json) {
        console.log(`  ${c(GRAY, S.boxH.repeat(54))}`);
        printKv('Steps', c(WHITE, String(stepCount)));
        printKv('Result', done ? c(BR_GREEN, 'completed') : c(BR_YELLOW, 'incomplete'));
        if (extractedRows > 0) {
            printKv('Rows', c(BR_GREEN, String(extractedRows)));
        }
        if (csvData) {
            printKv('CSV', c(BR_GREEN, 'generated'));
        }
        console.log('');
    }

    return { ok: done, steps: stepCount, history, csvData, extractedRows };
};

/**
 * Read all compiled markdown files from the crawl-html archive, relay an
 * extraction script via Code Planner, execute it in Node VM, validate quality,
 * serialize to CSV via rowsToCsv, and persist memory hints.
 *
 * Reuses the same extractor infrastructure as processHtmlPage / deferredBridgeExtractor:
 *   relayExtractorScriptViaCodePlanner → runModelExtractorScriptInNode →
 *   normalizeModelExtractedTable → validateExtractedTableQuality → rowsToCsv →
 *   writeCodeAgentExtractorMemoryHint
 *
 * Self-heal loop mirrors processHtmlPage.runPlannerSelfHeal: relay → execute →
 * quality-validate → feed errors back to planner for repair.
 */
async function generateCsvFromArchivedMarkdown({ crawlSessionId, goal, session, flags }) {
    const taskDir = resolveAutomationTaskDir({ workspaceDir: config.workspaceDir, taskSessionId: crawlSessionId });
    const pagesDir = path.join(taskDir.absPath, 'page-crawl', 'artifacts', 'pages');

    if (!fs.existsSync(pagesDir)) return null;

    const markdownChunks = [];
    const pageDirs = fs.readdirSync(pagesDir, { withFileTypes: true }).filter(d => d.isDirectory());
    for (const dir of pageDirs) {
        const mdPath = path.join(pagesDir, dir.name, 'compiled.md');
        if (fs.existsSync(mdPath)) {
            const md = fs.readFileSync(mdPath, 'utf8');
            if (md.trim()) {
                const metaPath = path.join(pagesDir, dir.name, 'page-meta.json');
                let pageUrl = dir.name;
                try {
                    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
                    pageUrl = meta.url || dir.name;
                } catch { /* ignore */ }
                markdownChunks.push({ url: pageUrl, markdown: md });
            }
        }
    }

    if (markdownChunks.length === 0) return null;
    if (!flags?.json) {
        printInfo(`Generating CSV from ${markdownChunks.length} archived page(s)…`);
    }

    const combinedMarkdown = markdownChunks
        .map((ch, i) => `--- Page ${i + 1} (${ch.url}) ---\n${ch.markdown}`)
        .join('\n\n');

    const mdFilePath = path.join(taskDir.absPath, 'page-crawl', 'combined-pages.md');
    fs.writeFileSync(mdFilePath, combinedMarkdown, 'utf8');

    const pageUrl = markdownChunks[0]?.url || '';
    const extractionGoal = [
        goal,
        '',
        'Extract ALL tabular data from the combined markdown pages into a structured table.',
        'Merge rows from multiple pages with the same columns and deduplicate.',
        'Return { columns: [...], rows: [[...], ...] }.'
    ].join('\n');

    const MAX_SCRIPT_ROUNDS = 3;
    const SCRIPT_TIMEOUT_MS = 150_000;
    const EXEC_TIMEOUT_MS = 60_000;

    const ws2 = new WsClient();
    let columns = [];
    let rows = [];
    let acceptedScript = '';
    try {
        await ws2.connect();
        const wsRequest = (action, payload, timeoutMs) => ws2.request(action, payload, timeoutMs);
        const userId = resolveSessionUserId(session);
        const forceLog = !flags?.json;

        const memoryHint = readCodeAgentExtractorMemoryHint({
            workspaceDir: config.workspaceDir,
            pageUrl,
            goal
        });

        let seedScript = '';
        let repairFeedback = '';
        let success = false;

        for (let round = 1; round <= MAX_SCRIPT_ROUNDS; round++) {
            let relayGoal = extractionGoal;
            if (repairFeedback) {
                relayGoal = [extractionGoal, '', `[Self-heal round ${round - 1}]`, repairFeedback].join('\n');
            }

            if (forceLog) {
                printInfo(`  Code Planner → extraction script (round ${round}/${MAX_SCRIPT_ROUNDS})…`);
            }

            const relay = await relayExtractorScriptViaCodePlanner({
                wsRequest,
                userId,
                goal: relayGoal,
                step: round,
                pageUrl,
                pageTitle: '',
                domLlmMarkdownFilePath: mdFilePath,
                domLlmMarkdownText: combinedMarkdown,
                memoryHint,
                seedExtractorScript: seedScript,
                timeoutMs: SCRIPT_TIMEOUT_MS,
                workspaceDir: config.workspaceDir,
                taskSessionId: crawlSessionId,
                forceInteractionLog: forceLog,
                persistCodePlannerRoundTrip: (info) => {
                    const artifactDir = path.join(taskDir.absPath, 'page-crawl', 'csv-extraction');
                    fs.mkdirSync(artifactDir, { recursive: true });
                    try {
                        fs.writeFileSync(path.join(artifactDir, `round-${round}-request.txt`), String(info?.commandText || ''), 'utf8');
                        fs.writeFileSync(path.join(artifactDir, `round-${round}-result.json`), JSON.stringify(info?.plannerResult ?? null, null, 2), 'utf8');
                    } catch { /* non-fatal */ }
                }
            });

            if (!relay?.ok || !String(relay.script || '').trim()) {
                const err = String(relay?.error || 'no_script');
                if (forceLog) printWarn(`  Script relay failed (round ${round}): ${err}`);
                repairFeedback = `Previous response did not include a valid extractor script (${err}). Return only executable JavaScript extractor function body.`;
                continue;
            }

            const script = String(relay.script);
            if (forceLog) {
                printInfo(`  Executing extraction script (${script.length} chars)…`);
            }

            const artifactDir = path.join(taskDir.absPath, 'page-crawl', 'csv-extraction');
            fs.mkdirSync(artifactDir, { recursive: true });
            fs.writeFileSync(path.join(artifactDir, `round-${round}-script.js`), script, 'utf8');

            const exec = await runModelExtractorScriptInNode({
                extractorScript: script,
                contextPayload: {
                    goal: extractionGoal,
                    url: pageUrl,
                    title: '',
                    domLlmMarkdownText: combinedMarkdown,
                    requiredFields: []
                },
                domLlmMarkdownFilePath: mdFilePath,
                timeoutMs: EXEC_TIMEOUT_MS
            });

            if (!exec.ok) {
                const err = String(exec.error || 'exec_failed');
                if (forceLog) printWarn(`  Script execution failed (round ${round}): ${err}`);
                seedScript = script;
                repairFeedback = `Previous extractor script failed at runtime: ${err}. Revise the script and return a full replacement function body.`;
                continue;
            }

            const table = normalizeModelExtractedTable(exec.output || {});
            if (!Array.isArray(table.columns) || table.columns.length === 0
                || !Array.isArray(table.rows) || table.rows.length === 0) {
                if (forceLog) printWarn(`  Script returned no tabular data (round ${round}).`);
                seedScript = script;
                repairFeedback = 'Previous extractor returned empty/invalid tabular output. Return { columns: [...], rows: [[...], ...] } with actual data.';
                continue;
            }

            const quality = validateExtractedTableQuality({
                columns: table.columns,
                rows: table.rows,
                minRows: 1,
                minFieldCoverage: 0.3
            });
            if (!quality.valid) {
                const errs = quality.errors.join('; ');
                if (forceLog) printWarn(`  Extraction quality check failed (round ${round}): ${errs}`);
                seedScript = script;
                repairFeedback = `Previous extractor output failed quality checks: ${errs}. Revise extraction logic to return non-empty tabular rows with required fields populated.`;
                if (round >= MAX_SCRIPT_ROUNDS) {
                    columns = table.columns;
                    rows = table.rows;
                }
                continue;
            }

            columns = table.columns;
            rows = table.rows;
            acceptedScript = script;
            success = true;
            if (forceLog) {
                printSuccess(`  Extraction script ok: ${columns.length} columns, ${rows.length} rows`);
            }
            break;
        }

        if (!success && rows.length === 0) {
            if (forceLog) printWarn('Failed to generate extraction data after all rounds.');
            return null;
        }

        const csv = rowsToCsv({ columns, rows });

        const csvPath = path.join(taskDir.absPath, 'page-crawl', 'extracted-data.csv');
        fs.writeFileSync(csvPath, csv, 'utf8');
        if (forceLog) {
            printSuccess(`CSV saved: ${csvPath}`);
            printKv('CSV Rows', c(BR_GREEN, String(rows.length)));
        }

        try {
            writeCodeAgentExtractorMemoryHint({
                workspaceDir: config.workspaceDir,
                pageUrl,
                goal,
                columns,
                rowCount: rows.length,
                script: acceptedScript
            });
        } catch { /* non-fatal */ }

        return { csv, csvPath };
    } finally {
        try { ws2.socket?.terminate?.(); } catch { /* ignore */ }
        try { ws2.socket?.close?.(1000, 'csv-gen-done'); } catch { /* ignore */ }
    }
}

function buildActionDetail(nextAction) {
    const type = String(nextAction?.type || '').trim().toLowerCase();
    switch (type) {
        case 'click':
        case 'click_xy':
            return nextAction.selector ? `"${nextAction.selector}"` : `(${nextAction.x}, ${nextAction.y})`;
        case 'type':
            return `"${nextAction.selector || ''}" → "${String(nextAction.text || '').slice(0, 40)}"`;
        case 'scroll':
            return `${nextAction.direction || 'down'} ${nextAction.amount || 600}px`;
        case 'wait':
            return `wait for ready (max ${nextAction.seconds || 2}s)`;
        case 'press':
            return nextAction.key || 'Enter';
        case 'extract_table':
            return `"${nextAction.tableSelector || 'table'}"`;
        case 'goto':
        case 'navigate':
            return nextAction.url || nextAction.selector || '';
        case 'upload_file':
            return `"${nextAction.selector || ''}" ← ${nextAction.filePath || ''}`;
        case 'computer_action':
            return nextAction.goal || '';
        default:
            return '';
    }
}

function extractCsvFromTask(task) {
    const meta = task?.result?.output?.metadata;
    const actionResult = meta?.actionResult || meta || {};
    if (actionResult.csv) return actionResult.csv;
    if (actionResult.data && typeof actionResult.data === 'string') return actionResult.data;
    const output = task?.result?.output;
    if (output?.data && typeof output.data === 'string') {
        if (output.encoding === 'utf8_base64') {
            try { return Buffer.from(output.data, 'base64').toString('utf8'); } catch { /* ignore */ }
        }
        return output.data;
    }
    return null;
}

function countCsvRows(csv) {
    if (!csv || typeof csv !== 'string') return 0;
    const lines = csv.split('\n').filter((l) => l.trim());
    return Math.max(0, lines.length - 1);
}
