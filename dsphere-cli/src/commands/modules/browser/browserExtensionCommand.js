import fs from 'fs';
import path from 'path';
import { config, getCliMemoryWorkspaceId } from '../../../config.js';
import { readSession } from '../../../sessionStore.js';
import { buildAutomationProfile } from '../../../automation/taskClassifier.js';
import { resolveAutomationSessionIdForRecording } from '../../../memory/automationSessionId.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import { syncLocalMemoryAllPending } from '../../../memory/memorySyncClient.js';
import {
    writeBrowserExtensionTaskArchive,
    syncArchivedBrowserExtensionTask,
    normalizeBridgeOutcome
} from '../../../memory/browserExtensionTaskArchive.js';
import { runComputerAutomationGoal } from '../../../agent/computer/computerRuntime.js';
import {
    printJson,
    printError,
    printHint,
    printWarn,
    printSuccess,
    printInfo,
    printSection,
    printKv,
    printRole,
    printBody,
    printMeta,
    printDivider,
    c,
    S,
    DIM,
    WHITE,
    RED,
    BR_CYAN,
    BR_GREEN,
    BR_BLUE,
    BR_YELLOW,
    GRAY
} from '../../commandHandlers.js';
import { WsClient } from '../../../wsClient.js';
import { JobExecutor, TASK_KIND, TASK_SOURCE } from '../../../automation/executor/index.js';
import { createCodeAgentRelayConversationLogger } from './browserExtensionExtractorReviewFlow.js';
import {
    waitForTaskResult,
    createTaskAndWait,
    runBridgeTaskLifecycleLoop
} from './browserExtensionBridgeWorkflow.js';
import {
    STEP_BLOCK_WIDTH,
    PLANNER_AI_RESPONSE_CLIP_VERBOSE,
    buildPlannerClientPromptDisplayLines,
    wrapTextLines,
    printStepBlock,
    formatAiModelLabelFromPlannerRow
} from './browserExtensionAiBlockUi.js';
import {
    printCliExtractorResultPretty,
    printCliExtractorReviewSection,
    promptCliExtractorReviewLine
} from './browserExtensionCliExtractorReview.js';
import { printNormalizedConsoleLines } from '../../../core/cliLogger.js';
import {
    resolveSessionUserId,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    buildAuthHeaders,
    normalizeServerUrl,
    buildBridgeUrl
} from './bridgeClientHelpers.js';

/** Align with bridge task TTL; override with `--timeout-ms`. Large multi-step web extractions need more than 2m. */
const DEFAULT_TASK_TIMEOUT_MS = 10 * 60 * 1000;
/** Interactive bridge wait loop default; override with `--poll-ms`. */
const DEFAULT_POLL_INTERVAL_MS = 1_000;
const TERMINAL_STATES = new Set(['completed', 'failed', 'expired']);
const ACTION_SUBCOMMANDS = new Set([
    'navigate',
    'open-tab',
    'switch-tab',
    'search',
    'close-tab',
    'screenshot',
    'scroll',
    'replace-text',
    'click',
    'type',
    'press',
    'wait',
    'extract-table'
]);
const RECORD_SUBCOMMAND = 'record';
const RECORD_TASK_TYPE = 'bridge.cli.record';
const RECORD_VERBS = new Set(['start', 'stop', 'status']);
const DEFAULT_RECORD_TIMEOUT_MS = 60_000;
/** `recordSubInteraction` defers sync; drain the journal before exit so Technical Center sees the run. */
const flushBrowserExtensionCliMemory = async () => {
    const workspaceId = getCliMemoryWorkspaceId();
    if (!workspaceId) return;
    await syncLocalMemoryAllPending({
        workspaceId,
        workspaceDir: config.workspaceDir
    }).catch(() => null);
};

const shouldSkipAutomationTaskArchive = (flags) => {
    if (parseBool(flags?.['no-automation-archive'], false)) return true;
    const env = String(process.env.DSPHERE_BROWSER_EXT_SKIP_AUTOMATION_ARCHIVE || '').trim().toLowerCase();
    return env === '1' || env === 'true' || env === 'yes';
};

const clipText = (value, limit = 2800) => {
    const raw = String(value || '');
    if (raw.length <= limit) return raw;
    const omitted = raw.length - limit;
    return `${raw.slice(0, limit)}\n    ${c(DIM, `… ${omitted.toLocaleString()} chars truncated`)}`;
};

/** Resolve recorded steps from bridge task result (metadata, top-level, or progress heartbeat). */
const pickRecordedWorkflowSteps = (task) => {
    const meta = task?.result?.output?.metadata;
    if (Array.isArray(meta?.workflowSteps)) return meta.workflowSteps;
    if (Array.isArray(task?.result?.workflowSteps)) return task.result.workflowSteps;
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    for (let i = events.length - 1; i >= 0; i -= 1) {
        const ev = events[i];
        if (String(ev?.type || '').trim() === 'workflow_record_complete') {
            const steps = ev?.payload?.workflowSteps;
            if (Array.isArray(steps)) return steps;
        }
    }
    return [];
};

const ensureSignedInSession = () => {
    const session = readSession();
    if (!resolveSessionUserId(session)) {
        throw new Error('Not signed in. Run `dsphere signin` first.');
    }
    return session;
};

const parsePositiveInt = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
};

const parseMaybeInt = (value, fallback = null) => {
    if (value === undefined || value === null || String(value).trim() === '') return fallback;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.floor(parsed);
};

const ensureEnum = (value, allowed, fallback) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (allowed.has(normalized)) return normalized;
    return fallback;
};

const pickFirst = (...values) => {
    for (const value of values) {
        const normalized = String(value || '').trim();
        if (normalized) return normalized;
    }
    return '';
};

const extractFirstUrl = (text) => {
    const source = String(text || '').trim();
    if (!source) return '';
    const matched = source.match(/https?:\/\/[^\s",]+/i);
    return String(matched?.[0] || '').trim();
};

const parseBool = (value, fallback = false) => {
    if (value === undefined || value === null) return fallback;
    const raw = String(value).trim().toLowerCase();
    if (!raw) return fallback;
    if (raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on') return true;
    if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
    return fallback;
};

const decodeBase64Buffer = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return Buffer.alloc(0);
    return Buffer.from(raw, 'base64');
};

const inferOutputExtension = (artifact = {}, task = {}) => {
    const fileName = String(artifact?.fileName || '').trim();
    const extFromName = path.extname(fileName);
    if (extFromName) return extFromName;
    const kind = String(artifact?.kind || '').trim().toLowerCase();
    const mimeType = String(artifact?.mimeType || '').trim().toLowerCase();
    const requestedFormat = String(task?.result?.output?.format || '').trim().toLowerCase();
    if (kind === 'png' || mimeType.includes('image/png') || requestedFormat === 'png') return '.png';
    if (kind === 'jpeg' || kind === 'jpg' || mimeType.includes('image/jpeg') || mimeType.includes('image/jpg')) return '.jpg';
    if (kind === 'json' || mimeType.includes('application/json') || requestedFormat === 'json') return '.json';
    if (kind === 'txt' || mimeType.includes('text/plain') || requestedFormat === 'txt') return '.txt';
    return '.csv';
};

const buildActionRequest = ({ subCommand, flags, positionalTail }) => {
    const action = String(subCommand || '').trim().toLowerCase();
    if (!ACTION_SUBCOMMANDS.has(action)) return null;
    switch (action) {
        case 'navigate':
        case 'open-tab': {
            const url = pickFirst(flags?.url, flags?.['tab-url'], positionalTail?.[0]);
            if (!url) throw new Error('Missing URL. Use --url "<target-url>"');
            return {
                type: action,
                url
            };
        }
        case 'switch-tab': {
            return {
                type: 'switch-tab',
                tabIndex: parseMaybeInt(flags?.['tab-index']),
                tabUrl: pickFirst(flags?.['tab-url'], flags?.url),
                titleContains: pickFirst(flags?.['title-contains'])
            };
        }
        case 'search': {
            const query = pickFirst(flags?.query, positionalTail?.join(' '));
            if (!query) throw new Error('Missing query. Use --query "<text>"');
            return {
                type: 'search',
                query
            };
        }
        case 'close-tab': {
            return {
                type: 'close-tab',
                tabIndex: parseMaybeInt(flags?.['tab-index']),
                tabUrl: pickFirst(flags?.['tab-url'], flags?.url),
                titleContains: pickFirst(flags?.['title-contains'])
            };
        }
        case 'screenshot': {
            return {
                type: 'screenshot',
                fullPage: parseBool(flags?.['full-page'], false)
            };
        }
        case 'scroll': {
            return {
                type: 'scroll',
                direction: ensureEnum(flags?.direction, new Set(['up', 'down']), 'down'),
                amount: parseMaybeInt(flags?.amount, 800)
            };
        }
        case 'replace-text': {
            const findText = pickFirst(flags?.find);
            const replaceText = pickFirst(flags?.replace);
            if (!findText) throw new Error('Missing --find text for replace-text action.');
            return {
                type: 'replace-text',
                selector: pickFirst(flags?.selector),
                find: findText,
                replace: replaceText
            };
        }
        case 'click': {
            const selector = pickFirst(flags?.selector, positionalTail?.[0]);
            if (!selector) throw new Error('Missing selector. Use --selector "<css-selector>"');
            return {
                type: 'click',
                selector
            };
        }
        case 'type': {
            const selector = pickFirst(flags?.selector);
            const text = pickFirst(flags?.text, positionalTail?.join(' '));
            if (!selector) throw new Error('Missing selector. Use --selector "<css-selector>"');
            if (!text) throw new Error('Missing text. Use --text "<value>"');
            return {
                type: 'type',
                selector,
                text
            };
        }
        case 'press': {
            return {
                type: 'press',
                key: pickFirst(flags?.key, positionalTail?.[0], 'Enter')
            };
        }
        case 'wait': {
            return {
                type: 'wait',
                seconds: parseMaybeInt(flags?.seconds, 1)
            };
        }
        case 'extract-table': {
            return {
                type: 'extract-table',
                tableSelector: pickFirst(flags?.['table-selector'], 'table'),
                rowSelector: pickFirst(flags?.['row-selector'], 'tbody tr')
            };
        }
        default:
            return null;
    }
};

const buildGoalFromActionRequest = (actionRequest) => {
    if (!actionRequest || typeof actionRequest !== 'object') return '';
    const type = String(actionRequest.type || '').trim().toLowerCase();
    switch (type) {
        case 'navigate':
        case 'open-tab':
            return `Navigate browser to ${String(actionRequest.url || '').trim()}`;
        case 'switch-tab':
            return `Switch to a tab by index/url/title using ${JSON.stringify(actionRequest)}`;
        case 'search':
            return `Search for "${String(actionRequest.query || '').trim()}" on the current web page.`;
        case 'close-tab':
            return `Close a browser tab using ${JSON.stringify(actionRequest)}`;
        case 'screenshot':
            return `Take a browser page screenshot${actionRequest.fullPage ? ' (full page)' : ''}.`;
        case 'scroll':
            return `Scroll page ${String(actionRequest.direction || 'down')} by ${String(actionRequest.amount || 800)} pixels.`;
        case 'replace-text':
            return `Replace text "${String(actionRequest.find || '')}" with "${String(actionRequest.replace || '')}"${actionRequest.selector ? ` in selector ${String(actionRequest.selector)}` : ' on active page'}.`;
        case 'click':
            return `Click element ${String(actionRequest.selector || '')}`;
        case 'type':
            return `Type text into ${String(actionRequest.selector || '')}: ${String(actionRequest.text || '')}`;
        case 'press':
            return `Press key ${String(actionRequest.key || 'Enter')}`;
        case 'wait':
            return `Wait for ${String(actionRequest.seconds || 1)} seconds`;
        case 'extract-table':
            return `Extract table data from selector ${String(actionRequest.tableSelector || 'table')} and export to CSV.`;
        default:
            return '';
    }
};

/**
 * Map CLI action subcommand to extension `taskPayload.action` (deterministic executor).
 * @param {Record<string, unknown>} actionRequest
 * @param {Record<string, unknown>} flags
 */
const actionRequestToBridgeAction = (actionRequest, flags) => {
    if (!actionRequest || typeof actionRequest !== 'object') return null;
    const t = String(actionRequest.type || '').trim().toLowerCase();
    const captureHtml = parseBool(flags?.['capture-html'], false);
    if (t === 'navigate' || t === 'open-tab') {
        return {
            type: 'goto',
            url: String(actionRequest.url || '').trim(),
            captureHtml,
            waitForContent: true
        };
    }
    if (t === 'screenshot') return { type: 'screenshot' };
    if (t === 'scroll') {
        return {
            type: 'scroll',
            direction: String(actionRequest.direction || 'down'),
            amount: actionRequest.amount
        };
    }
    if (t === 'click') {
        return {
            type: 'click',
            selector: String(actionRequest.selector || ''),
            text: String(actionRequest.text || '')
        };
    }
    if (t === 'type') {
        return {
            type: 'type',
            selector: String(actionRequest.selector || ''),
            text: String(actionRequest.text || '')
        };
    }
    if (t === 'press') return { type: 'press', key: String(actionRequest.key || 'Enter') };
    if (t === 'wait') return { type: 'wait', seconds: actionRequest.seconds };
    if (t === 'switch-tab') {
        return {
            type: 'switch-tab',
            tabIndex: actionRequest.tabIndex,
            tabUrl: actionRequest.tabUrl,
            titleContains: actionRequest.titleContains
        };
    }
    if (t === 'close-tab') {
        return {
            type: 'close-tab',
            tabIndex: actionRequest.tabIndex,
            tabUrl: actionRequest.tabUrl,
            titleContains: actionRequest.titleContains
        };
    }
    if (t === 'search') return { type: 'search', query: String(actionRequest.query || '').trim() };
    if (t === 'replace-text') {
        return {
            type: 'replace-text',
            selector: String(actionRequest.selector || ''),
            find: String(actionRequest.find || ''),
            replace: String(actionRequest.replace || '')
        };
    }
    if (t === 'extract-table') {
        return {
            type: 'extract-table',
            tableSelector: String(actionRequest.tableSelector || 'table'),
            rowSelector: String(actionRequest.rowSelector || 'tbody tr')
        };
    }
    return null;
};

const localhostToIPv4Url = (urlString) => {
    try {
        const u = new URL(urlString);
        const h = String(u.hostname || '').toLowerCase();
        if (h === 'localhost' || h === '::1') {
            u.hostname = '127.0.0.1';
            return u.toString();
        }
    } catch {
        // ignore
    }
    return urlString;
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
            try {
                return await doFetch(alt);
            } catch (err2) {
                err = err2;
            }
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

const normalizeOutputPath = ({ outputPath }) => {
    const explicit = String(outputPath || '').trim();
    if (explicit) {
        if (path.isAbsolute(explicit)) return path.normalize(explicit);
        const normalizedRel = explicit
            .replace(/^\.runner-workspace[\\/]+/i, '')
            .replace(/^runner-workspace[\\/]+/i, '');
        // Bare file name (e.g. exhibitors.csv): keep exports/ tidy — avoid cluttering workspace root.
        if (normalizedRel && !/^\.?[\\/]/.test(normalizedRel) && !normalizedRel.includes('/') && !normalizedRel.includes('\\')) {
            return path.join(config.workspaceDir, 'exports', normalizedRel);
        }
        return path.join(config.workspaceDir, normalizedRel);
    }
    const fileName = `extension-task-${Date.now()}.bin`;
    return path.join(config.workspaceDir, 'exports', fileName);
};

/**
 * Fail fast before creating a bridge task: verify API reachability and optional output path writability.
 *
 * Uses `GET /api/auth/me` (mounted before the broad `/api` + HR leave gate) so the probe does not hit
 * `requireApiPermission('HR')` — unlike `GET /api/dspherecli/extension-bridge/tasks/:id`, which returns
 * 403 MISSING_PAGE_ACCESS when the server strips `x-user-id` without a session cookie even if `?userId=` is present.
 */
const runExtractionPreflight = async ({ session, serverUrl, flags }) => {
    const baseUrl = normalizeServerUrl(serverUrl || config.serverUrl);
    try {
        await requestJson({
            url: buildBridgeUrl(baseUrl, '/api/auth/me'),
            method: 'GET',
            headers: buildAuthHeaders(session)
        });
    } catch (err) {
        const status = Number(err?.status);
        // Server responded: not signed in via cookie / cleared headers — still reachable; bridge may use `?userId=`.
        if (status === 401) {
            return;
        }
        throw new Error(
            `Bridge preflight failed: ${String(err?.message || err)}. `
            + 'Check the server is running, RUNNER_SERVER_URL / --server-url, and `dsphere signin`.'
        );
    }
    const outPath = String(flags?.output || '').trim();
    if (!outPath) return;
    const target = normalizeOutputPath({ outputPath: outPath });
    const dir = path.dirname(target);
    fs.mkdirSync(dir, { recursive: true });
    try {
        fs.accessSync(dir, fs.constants.W_OK);
    } catch {
        throw new Error(`Output directory is not writable: ${dir}`);
    }
};

const writeArtifactIfPresent = ({ task, outputPath }) => {
    const artifacts = task?.result?.output?.artifacts;
    if (!Array.isArray(artifacts) || artifacts.length <= 0) return '';
    const firstArtifact = artifacts[0];
    const contentBase64 = String(firstArtifact?.contentBase64 || '').trim();
    if (!contentBase64) return '';
    const fallbackPath = normalizeOutputPath({ outputPath });
    const explicit = String(outputPath || '').trim();
    const targetPath = explicit
        ? fallbackPath
        : fallbackPath.replace(/\.bin$/i, inferOutputExtension(firstArtifact, task));
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, decodeBase64Buffer(contentBase64));
    return targetPath;
};

const buildTaskPayload = ({ flags, goalText, requestedTaskType, actionRequest, outputFormat }) => {
    const payloadFromJson = String(flags?.['payload-json'] || '').trim();
    const payloadFromFile = String(flags?.['payload-file'] || '').trim();
    if (payloadFromJson) {
        return JSON.parse(payloadFromJson);
    }
    if (payloadFromFile) {
        const raw = fs.readFileSync(path.resolve(payloadFromFile), 'utf8');
        return JSON.parse(raw);
    }
    const inferredTabUrl = extractFirstUrl(goalText);
    const payload = {
        goal: String(goalText || '').trim(),
        requestedTaskType: String(requestedTaskType || '').trim(),
        tabUrl: String(flags?.['tab-url'] || flags?.url || inferredTabUrl).trim(),
        actionRequest: actionRequest && typeof actionRequest === 'object' ? actionRequest : null,
        outputSpec: {
            format: String(flags?.format || outputFormat || 'csv').trim() || 'csv',
            fileName: String(flags?.['file-name'] || '').trim() || (String(outputFormat || 'csv').trim().toLowerCase() === 'png' ? 'screenshot.png' : 'export.csv')
        }
    };
    // DOM sanitizer profile for `captureHtml` / goto capture in the MV3 action executor only.
    const domCleanProf = String(flags?.['planner-dom-clean-profile'] || '').trim().toLowerCase();
    if (['minimal', 'balanced', 'aggressive'].includes(domCleanProf)) {
        payload.plannerDomCleanProfile = domCleanProf;
    }
    return payload;
};

const doorkeeperEnabled = (flags) => {
    const env = String(process.env.DSPHERE_DOORKEEPER || '').trim().toLowerCase();
    if (env === '1' || env === 'true' || env === 'yes') return true;
    return parseBool(flags?.doorkeeper, false);
};

const processDoorkeeperDirectives = async ({ ws, userId, sessionId }) => {
    if (!ws || !userId || !sessionId) return;
    const poll = await ws.request(
        'agent.doorkeeper.directive.poll',
        { userId, sessionId },
        20_000
    );
    if (!poll || poll.type === 'NONE' || !poll.directiveId) return;
    if (poll.type === 'RUN_COMPUTER') {
        const hint = String(poll.hint || '').trim() || 'the target UI control';
        const cg = `Task: Use the active window screenshot. Left-click the on-screen control that best matches: "${hint}". Output click(x,y) at the visual center of that control in screen coordinates. Then finish.`;
        const cav = await runComputerAutomationGoal({
            goal: cg,
            computerMaxSteps: 8,
            automationProfile: buildAutomationProfile({ goal: cg, commandName: 'computer' }),
            onProgress: () => {}
        });
        await ws.request(
            'agent.doorkeeper.directive.ack',
            {
                userId,
                sessionId,
                directiveId: poll.directiveId,
                ok: Boolean(cav?.ok),
                outcome: {
                    ok: Boolean(cav?.ok),
                    finalError: cav?.result?.finalError || null
                }
            },
            30_000
        );
    }
};

const pickLastComputerFallbackHint = (task) => {
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    let last = '';
    for (const e of events) {
        if (String(e?.type || '').trim() !== 'web_task_computer_fallback') continue;
        const h = String(e?.payload?.hint || '').trim();
        if (h) last = h;
    }
    return last;
};

const pickLastBridgeProgressEvent = (task) => {
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    return events.length > 0 ? events[events.length - 1] : null;
};

const summarizeBridgeTaskForMemory = (task) => {
    const status = String(task?.status || '').trim() || 'unknown';
    const last = pickLastBridgeProgressEvent(task);
    const seq = last?.seq != null ? Number(last.seq) : null;
    const type = String(last?.type || '').trim();
    const msg = String(last?.message || last?.payload?.message || '').trim().slice(0, 240);
    const parts = [`bridge ${status}`];
    if (Number.isFinite(seq)) parts.push(`#${seq}`);
    if (type) parts.push(type);
    if (msg) parts.push(msg);
    return parts.join(' · ');
};

const releaseExtensionBridgePlannerDomCacheRequest = async ({ session, flags, taskSessionId }) => {
    const sid = String(taskSessionId || '').trim();
    if (!sid || !session) return;
    const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
    await requestJson({
        url: withBridgeUserIdQuery(
            buildBridgeUrl(
                serverUrl,
                `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(sid)}/planner-dom-cache/release`
            ),
            session
        ),
        method: 'POST',
        headers: buildAuthHeaders(session),
        body: {}
    }).catch(() => null);
};

const toTaskType = (subCommand, flags) => {
    const byFlag = String(flags?.['task-type'] || '').trim();
    if (byFlag) {
        if (byFlag.includes('.')) return byFlag;
        return 'bridge.generic.web_task';
    }
    if (subCommand && subCommand !== 'run') return 'bridge.generic.web_task';
    return 'bridge.generic.web_task';
};

/** Prefer `result.planner.aiWorker`; else last conversation row with model metadata. */
const resolveTaskPlannerAiModelLabel = (task = {}) => {
    const w = task?.result?.planner?.aiWorker;
    if (w && typeof w === 'object') {
        const p = String(w.provider || '').trim();
        const m = String(w.modelName || '').trim();
        if (p && m) return `${p}/${m}`;
        if (m) return m;
        if (p) return p;
    }
    const rows = task?.result?.planner?.conversation;
    if (!Array.isArray(rows)) return '';
    for (let i = rows.length - 1; i >= 0; i -= 1) {
        const label = formatAiModelLabelFromPlannerRow(rows[i]);
        if (label) return label;
    }
    return '';
};

const printPlannerConversationRow = (
    row,
    {
        live = false,
        verbose = false,
        includeRequest = true,
        includeResponse = true
    } = {}
) => {
    const step = Number(row?.step || 0) || 0;
    const stepLabel = `Step ${String(step).padStart(2, '0')}`;
    const request = row?.request && typeof row.request === 'object' ? row.request : {};
    const response = row?.response && typeof row.response === 'object' ? row.response : {};
    const actionType = String(response?.nextAction?.type || '').trim() || '(none)';
    const modelLabel = formatAiModelLabelFromPlannerRow(row) || '';
    const promptText = String(request?.clientPrompt || '').trim() || '(empty)';
    const aiResponseText = String(response?.aiResponse || '').trim() || '(empty)';
    const aiClip = verbose ? PLANNER_AI_RESPONSE_CLIP_VERBOSE : 2800;

    if (includeRequest) {
        const modelMeta = modelLabel ? `${modelLabel}  ` : '';
        printRole('user', `${modelMeta}${stepLabel}`);
        const metaPairs = [
            ['url', String(request?.pageUrl || '').trim()],
            ['title', String(request?.pageTitle || '').trim()],
            ['history', String(request?.historyCount ?? 0)],
            ['screenshot', request?.hasScreenshot ? 'yes' : ''],
            ['dom', request?.hasDomHtml ? 'yes' : '']
        ];
        if (verbose) {
            metaPairs.push(
                ['dom-extract', request?.modelDomExtraction ? 'yes' : 'no'],
                ['minimal-ctx', request?.plannerMinimalContext ? 'yes' : 'no'],
                ['screenshot-policy', String(request?.screenshotReason || '').trim()]
            );
        }
        printMeta(metaPairs);
        printBody(buildPlannerClientPromptDisplayLines(promptText, verbose).join('\n'), { dimmed: !verbose });
    }
    if (includeResponse) {
        const done = response?.done;
        const doneMeta = done ? c(BR_GREEN, 'done') : '';
        printRole('ai', `${stepLabel}  ${c(DIM, actionType)}  ${doneMeta}`);
        const respMeta = [
            ['mode', String(response?.planningMode || '').trim()],
            ['reason', String(response?.reason || '').trim()],
            ['expected', String(response?.expectedResult || '').trim()]
        ];
        printMeta(respMeta);
        printBody(clipText(aiResponseText, aiClip));
    }
};

const printPlannerConversation = (task = {}, { verbose = false } = {}) => {
    const planner = task?.result?.planner;
    const rows = Array.isArray(planner?.conversation) ? planner.conversation : [];
    if (rows.length <= 0) return;
    printSection('Planner Conversation');
    for (const row of rows) {
        printPlannerConversationRow(row, {
            live: false,
            verbose,
            includeRequest: true,
            includeResponse: true
        });
        printDivider();
    }
};

/** One timestamp only: `cli.js` patches `console.log` with `cliLogTimestampConsolePrefix` — do not prepend `cliLogTimestampLinePrefix` here. */
const printBridgeLiveLine = (message) => {
    printNormalizedConsoleLines(message, {
        preserveEmpty: false,
        transformLine: (line) => `    ${c(GRAY, S.bar)}  ${line}`
    });
};

const summarizeProgressPayload = (payload, verbose) => {
    if (payload == null) return '';
    if (typeof payload !== 'object') return String(payload).slice(0, 200);
    try {
        if (verbose) return clipText(JSON.stringify(payload, null, 2), 6000);
        return clipText(JSON.stringify(payload), 220);
    } catch {
        return '(payload)';
    }
};

/**
 * Real-time bridge task log: status changes, every progress event, optional live planner rows.
 * @param {object} task
 * @param {object} state
 * @param {{ livePlannerRows?: boolean, verbose?: boolean }} [options]
 */
const printRealtimeBridgeTaskProgress = (task = {}, state = {}, options = {}) => {
    const { livePlannerRows = true, verbose = false } = options;
    const taskSessionId = String(task?.taskSessionId || '').trim();
    if (taskSessionId && !state.liveHeaderPrinted) {
        state.liveHeaderPrinted = true;
        state.plannerAiModelLogged = false;
        state.requestLoggedSteps = new Set();
        printSection('Browser Extension Task');
        printMeta([
            ['session', taskSessionId],
            ['type', String(task?.taskType || '-').trim()]
        ]);
        const tab = String(task?.tabUrl || '').trim();
        if (tab) printMeta([['url', tab]]);
        printInfo(
            verbose
                ? 'Streaming all events and payloads.'
                : 'Streaming events (use --verbose for full payloads).'
        );
    }

    const status = String(task?.status || '').trim().toLowerCase() || '-';
    if (status !== state.lastStatus) {
        state.lastStatus = status;
        const statusColor = status === 'completed' ? BR_GREEN
            : status === 'failed' || status === 'expired' ? RED
                : status === 'claimed' ? BR_CYAN
                    : WHITE;
        const worker = String(task?.claimedByWorkerId || '').trim();
        const parts = [`${c(statusColor, S.dot)}  ${c(statusColor, status)}`];
        if (worker) {
            const w = verbose || worker.length <= 14 ? worker : `${worker.slice(0, 12)}…`;
            parts.push(c(GRAY, `worker ${w}`));
        }
        printBridgeLiveLine(parts.join('  '));
    }

    if (status === 'pending') {
        if (state.pendingSinceMs == null) state.pendingSinceMs = Date.now();
        const dwell = Date.now() - state.pendingSinceMs;
        if (dwell > 30_000 && !state.pendingHint30s) {
            state.pendingHint30s = true;
            printWarn(
                'Task still pending after 30s — open the DS Browser Extension popup, sign in, and ensure permissions so a worker can claim this task.'
            );
        }
        if (dwell > 90_000 && !state.pendingHint90s) {
            state.pendingHint90s = true;
            printWarn(
                'Task still pending after 90s — reload the unpacked extension after updates, and confirm the bridge base URL in extension options matches this CLI session.'
            );
        }
    } else {
        state.pendingSinceMs = null;
        state.pendingHint30s = false;
        state.pendingHint90s = false;
    }

    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    const lastSeq = Number(state.lastEventSeq || 0);
    const fresh = events
        .filter((event) => Number(event?.seq || 0) > lastSeq)
        .sort((a, b) => Number(a?.seq || 0) - Number(b?.seq || 0));
    if (fresh.length <= 0) return;
    state.lastEventSeq = Number(fresh[fresh.length - 1]?.seq || lastSeq);

    for (const event of fresh) {
        const type = String(event?.type || '').trim() || 'progress';
        if (type === 'planner_conversation_request') {
            if (!livePlannerRows) continue;
            const row = event?.payload?.row && typeof event.payload.row === 'object' ? event.payload.row : null;
            if (!row) continue;
            const stepNo = Number(row?.step || event?.step || 0) || 0;
            if (!state.sectionPrinted) {
                printSection('CLI Planner Conversation');
                state.sectionPrinted = true;
            }
            printPlannerConversationRow(row, {
                live: true,
                verbose,
                includeRequest: true,
                includeResponse: false
            });
            if (state.requestLoggedSteps && typeof state.requestLoggedSteps.add === 'function') {
                state.requestLoggedSteps.add(stepNo);
            }
            continue;
        }
        if (
            type === 'planner_plan_step_started'
            || type === 'planner_plan_step_waiting'
            || type === 'planner_plan_step_finished'
        ) {
            const p = event?.payload && typeof event.payload === 'object' ? event.payload : {};
            const stepLabel = event.step != null && Number.isFinite(Number(event.step))
                ? ` step ${Math.floor(Number(event.step))}`
                : '';
            if (type === 'planner_plan_step_started') {
                const bits = [];
                if (p.plannerDomSupply) bits.push(p.plannerDomSupply);
                if (p.hasScreenshot) bits.push('screenshot');
                if (p.doorkeeper) bits.push('doorkeeper');
                printBridgeLiveLine(
                    `${c(BR_BLUE, '▶ Planner')}${stepLabel} ${c(GRAY, 'started')}${bits.length > 0 ? `  ${c(DIM, bits.join(', '))}` : ''}`
                );
            } else if (type === 'planner_plan_step_waiting') {
                const ms = Number(p.elapsedMs);
                const human = Number.isFinite(ms) ? `${Math.round(ms / 1000)}s` : '?';
                printBridgeLiveLine(
                    `${c(BR_YELLOW, '◦ Planner')}${stepLabel} ${c(GRAY, `waiting… ${human}`)}`
                );
            } else {
                const ms = Number(p.durationMs);
                const ok = p.ok !== false;
                const human = Number.isFinite(ms) ? `${Math.round(ms / 1000)}s` : '?';
                const errSnippet = !ok && p.errorMessage
                    ? `  ${c(RED, clipText(String(p.errorMessage), 160))}`
                    : '';
                printBridgeLiveLine(
                    `${ok ? c(BR_GREEN, '✓ Planner') : c(RED, '✕ Planner')}${stepLabel} ${c(GRAY, human)}${errSnippet}`
                );
            }
            continue;
        }
        if (type === 'planner_conversation_row') {
            if (!livePlannerRows) continue;
            const row = event?.payload?.row && typeof event.payload.row === 'object' ? event.payload.row : null;
            if (!row) continue;
            const stepNo = Number(row?.step || event?.step || 0) || 0;
            if (!state.plannerAiModelLogged) {
                const modelLine = formatAiModelLabelFromPlannerRow(row);
                if (modelLine) {
                    state.plannerAiModelLogged = true;
                    printBridgeLiveLine(`${c(GRAY, 'model')}  ${c(BR_CYAN, modelLine)}`);
                }
            }
            if (!state.sectionPrinted) {
                printSection('Planner Conversation');
                state.sectionPrinted = true;
            }
            const requestAlreadyLogged = Boolean(
                state.requestLoggedSteps
                && typeof state.requestLoggedSteps.has === 'function'
                && state.requestLoggedSteps.has(stepNo)
            );
            printPlannerConversationRow(row, {
                live: true,
                verbose,
                includeRequest: !requestAlreadyLogged,
                includeResponse: true
            });
            state.printedRows = Number(state?.printedRows || 0) + 1;
            continue;
        }
        if (type === 'planner_next_action') {
            const p = event?.payload && typeof event.payload === 'object' ? event.payload : {};
            const stepLabel = event.step != null && Number.isFinite(Number(event.step))
                ? ` step ${Math.floor(Number(event.step))}`
                : '';
            const actionType = String(p.actionType || 'wait').trim() || 'wait';
            const detailBits = [];
            if (p.selector) detailBits.push(`selector=${clipText(String(p.selector), 120)}`);
            if (p.text) detailBits.push(`text=${clipText(String(p.text), 120)}`);
            if (p.key) detailBits.push(`key=${clipText(String(p.key), 30)}`);
            if (Number.isFinite(Number(p.seconds))) detailBits.push(`seconds=${Math.max(0, Number(p.seconds))}`);
            if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
                detailBits.push(`xy=(${Math.round(Number(p.x))}, ${Math.round(Number(p.y))})`);
            }
            printBridgeLiveLine(
                `${c(BR_CYAN, '→')}${stepLabel} ${c(WHITE, actionType)}${detailBits.length > 0 ? `  ${c(GRAY, detailBits.join('  '))}` : ''}`
            );
            continue;
        }
        if (type === 'terminal_agent_script_start' || type === 'terminal_agent_script_success') {
            const p = event?.payload && typeof event.payload === 'object' ? event.payload : {};
            const stepLabel = event.step != null && Number.isFinite(Number(event.step))
                ? ` step ${Math.floor(Number(event.step))}`
                : '';
            if (type === 'terminal_agent_script_start') {
                const chars = Number.isFinite(Number(p.scriptChars)) ? Number(Math.floor(Number(p.scriptChars))).toLocaleString() : '?';
                const domSegs = Number.isFinite(Number(p.domSegments)) ? String(Math.floor(Number(p.domSegments))) : '0';
                printBridgeLiveLine(
                    `${c(BR_BLUE, '▶ Script')}${stepLabel}  ${c(GRAY, `${chars} chars  ${domSegs} segments`)}`
                );
            } else {
                const cols = Number.isFinite(Number(p.columnCount)) ? String(Math.floor(Number(p.columnCount))) : '?';
                const rows = Number.isFinite(Number(p.rowCount)) ? String(Math.floor(Number(p.rowCount))) : '?';
                printBridgeLiveLine(
                    `${c(BR_GREEN, '✓ Script')}${stepLabel}  ${c(WHITE, `${cols} cols  ${rows} rows`)}`
                );
            }
            continue;
        }
        if (type === 'cli_extractor_deferred') {
            const p = event?.payload && typeof event.payload === 'object' ? event.payload : {};
            const stepLabel = event.step != null && Number.isFinite(Number(event.step))
                ? ` step ${Math.floor(Number(event.step))}`
                : '';
            const chars = Number.isFinite(Number(p.scriptChars)) ? String(Math.floor(Number(p.scriptChars))) : '?';
            const domSegs = Number.isFinite(Number(p.domSegments)) ? String(Math.floor(Number(p.domSegments))) : '0';
            const hasDom = p.hasDomHtml ? 'dom=yes' : 'dom=no';
            printBridgeLiveLine(
                `${c(BR_CYAN, '⚙ Extractor')}${stepLabel}  ${c(GRAY, `deferred  ${chars} chars  ${domSegs} segs  ${hasDom}`)}`
            );
            continue;
        }
        const stepPart = event.step != null && Number.isFinite(Number(event.step)) ? ` step=${Math.floor(Number(event.step))}` : '';
        const msg = String(event?.message || '').trim();
        const at = String(event?.at || '').trim();
        const payloadSummary = summarizeProgressPayload(event.payload, verbose);
        let line = `${c(GRAY, `#${event.seq}`)} ${type}${stepPart}`;
        if (msg) line += `  ${msg}`;
        if (at) line += `  ${c(DIM, at)}`;
        if (payloadSummary) {
            if (verbose) {
                printBridgeLiveLine(line);
                for (const segment of wrapTextLines(payloadSummary, STEP_BLOCK_WIDTH)) {
                    printBridgeLiveLine(`      ${segment}`);
                }
            } else {
                printBridgeLiveLine(`${line}  ${c(DIM, payloadSummary)}`);
            }
        } else {
            printBridgeLiveLine(line);
        }
    }
};

export const cmdBrowserExtension = async ({ flags, positional }) => {
    if (parseBool(flags?.verbose, false)) {
        config.verbose = true;
    }
    if (parseBool(flags?.['print-ai'], false)) {
        config.printAiConversation = true;
    }
    if (parseBool(flags?.['no-print-ai'], false)) {
        config.printAiConversation = false;
    }
    let automationSessionId = '';
    let automationProfileForMemory = null;
    let memoryGoalKey = '';
    let automationArchiveManifestPath = null;
    let bridgeExecutor = null;
    try {
        const firstPositional = String(positional?.[0] || '').trim().toLowerCase();

        if (firstPositional === RECORD_SUBCOMMAND) {
            const session = ensureSignedInSession();
            const recordAction = String(positional?.[1] || flags?.action || '').trim().toLowerCase();
            if (!RECORD_VERBS.has(recordAction)) {
                throw new Error(
                    'Invalid workflow record action. Use: dsphere browser-extension record start|stop|status'
                );
            }
            const taskDescription = pickFirst(
                flags?.goal,
                flags?.['task-description'],
                positional?.slice(2).join(' ')
            );
            if (recordAction === 'start' && !String(taskDescription || '').trim()) {
                throw new Error(
                    'record start requires --goal, --task-description, or a description after `record start`.'
                );
            }
            const workspaceId = pickFirst(flags?.['workspace-id']);
            const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
            const correlationId = String(flags?.['correlation-id'] || '').trim() || `cli-record-${Date.now()}`;
            const taskPayload = { action: recordAction };
            if (recordAction === 'start') {
                taskPayload.taskDescription = String(taskDescription).trim();
                if (workspaceId) taskPayload.workspaceId = workspaceId;
                const relayClientRequestId = String(flags?.['relay-client-request-id'] || '').trim();
                if (relayClientRequestId) taskPayload.relayClientRequestId = relayClientRequestId;
                const sourceType = String(flags?.['source-type'] || '').trim();
                if (sourceType) taskPayload.sourceType = sourceType;
                const sourceIdentity = String(flags?.['source-identity'] || '').trim();
                if (sourceIdentity) taskPayload.sourceIdentity = sourceIdentity;
                if (parseBool(flags?.['auto-open-sidepanel'], false)) {
                    taskPayload.autoOpenSidePanel = true;
                }
            }
            const created = await requestJson({
                url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
                method: 'POST',
                headers: buildAuthHeaders(session),
                body: {
                    ...bridgeActorBodyFields(session),
                    taskType: RECORD_TASK_TYPE,
                    taskPayload,
                    outputSpec: { format: 'json' },
                    correlationId
                }
            });
            const timeoutMs = parsePositiveInt(flags?.['timeout-ms'], DEFAULT_RECORD_TIMEOUT_MS);
            const pollMs = parsePositiveInt(flags?.['poll-ms'], DEFAULT_POLL_INTERVAL_MS);
            const recordRealtimeState = {
                lastEventSeq: 0,
                lastStatus: '',
                sectionPrinted: false,
                printedRows: 0,
                liveHeaderPrinted: false
            };
            const task = await waitForTaskResult({
                taskSessionId: created.taskSessionId,
                timeoutMs,
                pollMs,
                session,
                serverUrl,
                onUpdate: flags?.json
                    ? undefined
                    : (latestTask) => {
                        printRealtimeBridgeTaskProgress(latestTask, recordRealtimeState, {
                            livePlannerRows: false,
                            verbose: parseBool(flags?.verbose, false)
                        });
                    },
                deps: {
                    requestJson,
                    withBridgeUserIdQuery,
                    buildBridgeUrl,
                    buildAuthHeaders,
                    TERMINAL_STATES
                }
            });
            const ok = String(task?.status || '').toLowerCase() === 'completed';
            const meta = task?.result?.output?.metadata && typeof task.result.output.metadata === 'object'
                ? task.result.output.metadata
                : {};
            const workflowStepsForCli = recordAction === 'stop' ? pickRecordedWorkflowSteps(task) : [];

            if (flags?.json) {
                printJson({
                    ok,
                    taskSessionId: task.taskSessionId,
                    taskType: task.taskType,
                    status: task.status,
                    correlationId: task.correlationId,
                    record: meta,
                    workflowSteps: recordAction === 'stop' ? workflowStepsForCli : undefined,
                    error: task.error || null
                });
                if (!ok) process.exitCode = 1;
                return;
            }

            printSection(recordRealtimeState.liveHeaderPrinted ? 'Browser Extension Workflow Record (summary)' : 'Browser Extension Workflow Record');
            printKv('Bridge Action', c(WHITE, recordAction));
            printKv('Task Session', c(BR_CYAN, task.taskSessionId || '-'));
            printKv('Status', ok ? c(BR_GREEN, 'completed') : c(WHITE, String(task.status || '-')));
            if (meta.record) printKv('Record Result', c(WHITE, String(meta.record)));
            if (meta.active !== undefined && meta.active !== null) {
                printKv('Recording Active', c(WHITE, meta.active ? 'yes' : 'no'));
            }
            if (meta.sessionId) printKv('Session Id', c(GRAY, String(meta.sessionId)));
            if (meta.taskDescription) printKv('Task Description', c(WHITE, String(meta.taskDescription)));
            if (meta.workspaceId) printKv('Workspace Id', c(GRAY, String(meta.workspaceId)));
            if (recordAction === 'stop') {
                printKv('Recorded Steps', c(WHITE, String(workflowStepsForCli.length)));
            }
            if (ok && recordAction === 'stop') {
                printSection('Recorded Workflow (full log)');
                if (workflowStepsForCli.length <= 0) {
                    printInfo(
                        'No workflow events were captured (recording was not active, or reload the extension so `record stop` returns the session log).'
                    );
                } else {
                    for (let i = 0; i < workflowStepsForCli.length; i += 1) {
                        const step = workflowStepsForCli[i] || {};
                        const payloadStr = clipText(JSON.stringify(step.payload ?? {}, null, 2), 12_000);
                        const title = `Step ${String(i + 1).padStart(2, '0')} — ${String(step.commandName || 'event').slice(0, 52)}`;
                        const lines = [
                            `At: ${String(step.recordedAt || '-')}`,
                            `Intent: ${step.intentKey != null ? String(step.intentKey) : '-'}  |  Host: ${step.host != null ? String(step.host) : '-'}`,
                            `Interaction: ${String(step.interactionId || '-')}`,
                            'Payload:',
                            ...wrapTextLines(payloadStr, STEP_BLOCK_WIDTH)
                        ];
                        printStepBlock({ title, lines, tone: 'info' });
                    }
                }
            }
            if (!ok) {
                printWarn(`Record bridge task failed: ${String(task?.error?.message || 'unknown error')}`);
                printHint('Ensure the extension is signed in, reloaded after updates, and has optional webNavigation permission for recording.');
                process.exitCode = 1;
            } else {
                printSuccess(
                    recordAction === 'start'
                        ? 'Workflow recording started in the extension.'
                        : (recordAction === 'stop'
                            ? 'Workflow recording stopped; remaining events were flushed to memory ingest.'
                            : 'Workflow recording status retrieved.')
                );
            }
            return;
        }

        const hasKnownSubCommand = firstPositional === 'run' || ACTION_SUBCOMMANDS.has(firstPositional);
        const subCommand = hasKnownSubCommand ? firstPositional : 'run';
        const positionalTail = hasKnownSubCommand ? positional?.slice(1) : positional;
        const actionRequest = buildActionRequest({ subCommand, flags, positionalTail });
        const goalFromAction = buildGoalFromActionRequest(actionRequest);
        let goalText = String(flags?.goal || goalFromAction || positionalTail?.join(' ') || '').trim();
        const requestedTaskType = String(flags?.['task-type'] || (actionRequest?.type || subCommand || 'run')).trim();
        const outputFormat = actionRequest?.type === 'screenshot' ? 'png' : 'json';
        // Opt out with --no-live-conversation; absent flag => stream planner rows (default on).
        const liveConversationEnabled = !parseBool(flags?.['no-live-conversation'], false);
        const taskLogVerbose = parseBool(flags?.verbose, false);
        const session = ensureSignedInSession();
        const taskType = toTaskType(subCommand, flags);
        const isActionSubcommand = ACTION_SUBCOMMANDS.has(subCommand) && Boolean(actionRequest);
        const payloadProbe = buildTaskPayload({
            flags,
            goalText,
            requestedTaskType,
            actionRequest: null,
            outputFormat
        });
        const payloadHasBridgeAction = Boolean(
            payloadProbe?.action && typeof payloadProbe.action === 'object' && payloadProbe.action.type
        );
        const bridgeExecutorUsesActionOnly = isActionSubcommand || payloadHasBridgeAction;
        if (taskType === 'bridge.generic.web_task' && !bridgeExecutorUsesActionOnly) {
            throw new Error(
                'Natural-language bridge goals are no longer run in the extension. '
                + 'Use an action subcommand (e.g. navigate, click, scroll, wait), '
                + '`--payload-json` with a top-level "action" object, '
                + 'or wrap actions with `dsphere crawl html --init` / `--finalize` for automated capture.'
            );
        }
        memoryGoalKey = goalText || String(requestedTaskType || taskType);
        automationProfileForMemory = buildAutomationProfile({
            goal: memoryGoalKey,
            commandName: 'browser-extension'
        });
        automationSessionId = resolveAutomationSessionIdForRecording();

        const realtimeState = {
            lastEventSeq: 0,
            lastStatus: '',
            sectionPrinted: false,
            printedRows: 0,
            liveHeaderPrinted: false
        };
        let doorkeeperWs = null;
        let orchestrationSessionId = null;
        let doorkeeperSupervisor = null;
        if (doorkeeperEnabled(flags) && taskType === 'bridge.generic.web_task' && goalText && !bridgeExecutorUsesActionOnly) {
            try {
                doorkeeperWs = new WsClient();
                await doorkeeperWs.connect();
                const uid = resolveSessionUserId(session);
                const opened = await doorkeeperWs.request(
                    'agent.doorkeeper.session.open',
                    { userId: uid, goal: goalText },
                    60_000
                );
                orchestrationSessionId = String(opened?.sessionId || '').trim() || null;
                if (orchestrationSessionId) {
                    doorkeeperSupervisor = { ws: doorkeeperWs, userId: uid, sessionId: orchestrationSessionId };
                    if (!flags?.json) {
                        printSection('Agent DoorKeeper');
                        printKv('Orchestration Session', c(BR_CYAN, orchestrationSessionId));
                    }
                }
            } catch (dkErr) {
                if (!flags?.json) {
                    printWarn(
                        `AgentDoorKeeper unavailable (${String(dkErr?.message || dkErr)}); continuing without orchestration.`
                    );
                }
                doorkeeperWs = null;
                orchestrationSessionId = null;
                doorkeeperSupervisor = null;
            }
        }

        void recordSubInteraction({
            sessionId: automationSessionId,
            commandName: 'browser-extension',
            category: 'automation_execution',
            status: 'running',
            goalKey: memoryGoalKey,
            automationProfile: automationProfileForMemory,
            payload: {
                summary: 'Browser extension bridge task started',
                taskType,
                requestedTaskType,
                orchestrationSessionId: orchestrationSessionId || null
            }
        }).catch(() => null);

        if (
            taskType === 'bridge.generic.web_task'
            && goalText
            && !bridgeExecutorUsesActionOnly
            && !parseBool(flags?.['skip-extraction-preflight'], false)
        ) {
            const serverUrlForPreflight = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
            await runExtractionPreflight({ session, serverUrl: serverUrlForPreflight, flags });
        }

        let task;
        /** Last deferred extractor outcome from `JobExecutor.executeBridgeTask`. */
        let bridgeCliExtractor = null;
        let goalTextForBridge = goalText;
        const bridgeTaskSpec = {
            taskId: `bridge-${Date.now()}`,
            source: TASK_SOURCE.CLI_USER,
            kind: TASK_KIND.BROWSER_EXTENSION,
            payload: {
                taskType,
                goalText,
                requestedTaskType
            }
        };
        const { handleRelayLogLine: printCodeAgentRelayConversationBlock } = createCodeAgentRelayConversationLogger({
            taskLogVerbose,
            printSection,
            printInfo,
            printStepBlock,
            buildPlannerClientPromptDisplayLines,
            wrapTextLines,
            clipText,
            STEP_BLOCK_WIDTH,
            PLANNER_AI_RESPONSE_CLIP_VERBOSE
        });
        bridgeExecutor = new JobExecutor({
            runCommand: async () => ({
                source: '',
                commandName: '',
                args: [],
                code: 0,
                signal: null,
                elapsedMs: 0,
                stdout: '',
                stderr: ''
            }),
            logger: (line) => {
                if (flags?.json) return;
                if (printCodeAgentRelayConversationBlock(line)) return;
                printInfo(`[JobExecutor] ${line}`);
            },
            workspaceDir: config.workspaceDir
        });
        bridgeExecutor.enableLogArchive({ taskId: bridgeTaskSpec.taskId });
        let serverPlannerDomMayBeRetained = false;
        let explicitTaskPayload = undefined;
        if (isActionSubcommand && actionRequest) {
            const act = actionRequestToBridgeAction(actionRequest, flags);
            if (!act) throw new Error('Unsupported action for the bridge action executor.');
            const base = buildTaskPayload({
                flags,
                goalText: '',
                requestedTaskType,
                actionRequest: null,
                outputFormat: 'json'
            });
            const tabUrlPick = String(
                pickFirst(flags?.url, flags?.['tab-url'], actionRequest.url, act.url) || ''
            ).trim();
            explicitTaskPayload = { ...base, action: act, tabUrl: tabUrlPick || base.tabUrl };
            delete explicitTaskPayload.goal;
        }
        try {
            const lifecycleResult = await runBridgeTaskLifecycleLoop({
                bridgeExecutor,
                bridgeTaskSpec,
                initialGoalText: goalTextForBridge,
                runInitialBridgeTask: async (goalTextForLoop) => await createTaskAndWait({
                    taskType,
                    flags,
                    session,
                    goalText: goalTextForLoop,
                    requestedTaskType,
                    actionRequest,
                    outputFormat,
                    explicitTaskPayload,
                    onUpdate: (latestTask) => {
                        if (!flags?.json) {
                            printRealtimeBridgeTaskProgress(latestTask, realtimeState, {
                                livePlannerRows: liveConversationEnabled,
                                verbose: taskLogVerbose
                            });
                        }
                        void recordSubInteraction({
                            sessionId: automationSessionId,
                            commandName: 'browser-extension',
                            category: 'automation_execution',
                            status: 'running',
                            goalKey: memoryGoalKey,
                            automationProfile: automationProfileForMemory,
                            payload: {
                                summary: summarizeBridgeTaskForMemory(latestTask),
                                taskSessionId: latestTask?.taskSessionId,
                                bridgeStatus: latestTask?.status,
                                lastProgress: pickLastBridgeProgressEvent(latestTask)
                            }
                        }).catch(() => null);
                    },
                    orchestrationSessionId: orchestrationSessionId || undefined,
                    doorkeeperSupervisor: doorkeeperSupervisor || undefined,
                    onPollHook: doorkeeperSupervisor
                        ? async () => {
                            await processDoorkeeperDirectives(doorkeeperSupervisor);
                        }
                        : undefined,
                    deps: {
                        config,
                        normalizeServerUrl,
                        buildTaskPayload,
                        bridgeActorBodyFields,
                        buildBridgeUrl,
                        buildAuthHeaders,
                        requestJson,
                        parsePositiveInt,
                        DEFAULT_TASK_TIMEOUT_MS,
                        DEFAULT_POLL_INTERVAL_MS,
                        withBridgeUserIdQuery,
                        TERMINAL_STATES
                    }
                })
            });
            task = lifecycleResult.task;
            bridgeCliExtractor = lifecycleResult.bridgeCliExtractor;
            goalTextForBridge = lifecycleResult.goalTextForBridge;
            serverPlannerDomMayBeRetained = lifecycleResult.serverPlannerDomMayBeRetained;
            if (task?.taskSessionId) {
                bridgeExecutor.relocateLogArchive({ taskId: task.taskSessionId });
            }
        } finally {
            if (serverPlannerDomMayBeRetained && task?.taskSessionId) {
                void releaseExtensionBridgePlannerDomCacheRequest({
                    session,
                    flags,
                    taskSessionId: task.taskSessionId
                });
            }
            try {
                if (doorkeeperWs?.socket && doorkeeperWs.socket.readyState === 1) {
                    doorkeeperWs.socket.close(1000, 'doorkeeper-done');
                }
            } catch {
                // ignore
            }
            if (doorkeeperWs?.closeTimer) clearTimeout(doorkeeperWs.closeTimer);
        }

        if (bridgeCliExtractor && !bridgeCliExtractor.ok && !bridgeCliExtractor.skipped) {
            if (!flags?.json) {
                printWarn(`Deferred model extractor (CLI) failed: ${String(bridgeCliExtractor.error || 'unknown error')}`);
            }
        } else if (bridgeCliExtractor?.applied && !flags?.json) {
            printCliExtractorResultPretty(bridgeCliExtractor);
        }

        const outputPath = writeArtifactIfPresent({
            task,
            outputPath: String(flags?.output || '').trim()
        });
        const ok = String(task?.status || '').toLowerCase() === 'completed';
        const { outcome: bridgeOutcome } = normalizeBridgeOutcome(task);
        const memoryStatus = bridgeOutcome === 'succeeded' ? 'succeeded'
            : (bridgeOutcome === 'canceled' ? 'canceled' : 'failed');

        if (!shouldSkipAutomationTaskArchive(flags) && task?.taskSessionId) {
            try {
                const archive = await writeBrowserExtensionTaskArchive({
                    task,
                    goalText: goalTextForBridge,
                    memoryGoalKey,
                    outputPath,
                    automationSessionId,
                    orchestrationSessionId,
                    workspaceDir: config.workspaceDir
                });
                automationArchiveManifestPath = archive.manifestPath;
                if (!flags?.json) {
                    printKv('Automation Archive', c(GRAY, archive.relativeTaskDir));
                }
            } catch (archErr) {
                if (!flags?.json) {
                    printWarn(`Could not write automation task archive: ${String(archErr?.message || archErr)}`);
                }
            }
        }

        const archiveRel = automationArchiveManifestPath
            ? path.relative(config.workspaceDir, automationArchiveManifestPath).replace(/\\/g, '/')
            : null;
        await recordSubInteraction({
            sessionId: automationSessionId,
            commandName: 'browser-extension',
            category: 'automation_execution',
            status: memoryStatus,
            goalKey: memoryGoalKey,
            automationProfile: automationProfileForMemory,
            payload: {
                summary: bridgeOutcome === 'succeeded'
                    ? 'Browser extension bridge task completed'
                    : (bridgeOutcome === 'canceled'
                        ? `Browser extension bridge task canceled: ${String(task?.error?.message || task?.status || '')}`
                        : `Browser extension bridge task failed: ${String(task?.error?.message || task?.status || 'unknown error')}`),
                taskSessionId: task?.taskSessionId,
                taskType: task?.taskType,
                bridgeStatus: task?.status,
                bridgeOutcome,
                outputPath: outputPath || null,
                automationArchiveManifest: archiveRel,
                orchestrationSessionId: orchestrationSessionId || null,
                error: task?.error || null
            }
        }).catch(() => null);

        const osClickFallback = parseBool(flags?.['os-click-fallback'], false);
        if (osClickFallback && taskType === 'bridge.generic.web_task' && !flags?.json) {
            const fbHint = pickLastComputerFallbackHint(task);
            if (fbHint) {
                printSection('Computer Automation (OS Click Fallback)');
                printInfo(
                    'The extension reported a failed vision coordinate click. Focus the browser window, then OS automation will use the desktop screenshot to click.'
                );
                const cg = `Task: Use the active window screenshot. Left-click the on-screen control that best matches: "${fbHint}". Output click(x,y) at the visual center of that control in screen coordinates. Then finish.`;
                const cav = await runComputerAutomationGoal({
                    goal: cg,
                    computerMaxSteps: 8,
                    automationProfile: buildAutomationProfile({ goal: cg, commandName: 'computer' }),
                    onProgress: () => {}
                });
                if (!cav?.ok) {
                    printWarn(`OS click fallback did not complete cleanly: ${String(cav?.result?.finalError || 'see automation run dir')}.`);
                } else {
                    printSuccess('OS click fallback automation finished.');
                }
            }
        }

        const payload = {
            ok,
            taskSessionId: task.taskSessionId,
            taskType: task.taskType,
            status: task.status,
            correlationId: task.correlationId,
            orchestrationSessionId: orchestrationSessionId || null,
            outputPath: outputPath || null,
            result: task.result || null,
            error: task.error || null
        };

        if (flags?.json) {
            printJson(payload);
            if (!ok) process.exitCode = 1;
            return;
        }

        printSection(realtimeState.liveHeaderPrinted ? 'Browser Extension Task (summary)' : 'Browser Extension Task');
        printKv('Task Type', c(WHITE, task.taskType || '-'));
        printKv('Task Session', c(BR_CYAN, task.taskSessionId || '-'));
        printKv('Status', ok ? c(BR_GREEN, 'completed') : c(WHITE, String(task.status || '-')));
        const aiModelLabel = resolveTaskPlannerAiModelLabel(task);
        printKv('AI Model', aiModelLabel ? c(BR_CYAN, aiModelLabel) : c(GRAY, '-'));
        if (outputPath) {
            printKv('Artifact Output', c(BR_GREEN, outputPath));
            console.log(outputPath);
        }
        if (Number(realtimeState?.printedRows || 0) <= 0) {
            printPlannerConversation(task, { verbose: taskLogVerbose });
        }
        if (!ok) {
            printWarn(`Bridge task failed: ${String(task?.error?.message || 'unknown error')}`);
            process.exitCode = 1;
        } else {
            printSuccess('Bridge task completed.');
            printHint('Keep browser extension signed in and enabled for continuous polling.');
        }
    } catch (error) {
        if (automationSessionId) {
            await recordSubInteraction({
                sessionId: automationSessionId,
                commandName: 'browser-extension',
                category: 'automation_execution',
                status: 'failed',
                goalKey: memoryGoalKey || 'browser-extension',
                automationProfile: automationProfileForMemory,
                payload: {
                    summary: `Browser extension bridge task failed: ${String(error?.message || error)}`,
                    error: String(error?.message || error)
                }
            }).catch(() => null);
        }
        if (flags?.json) {
            printJson({
                ok: false,
                error: String(error?.message || error),
                code: String(error?.code || '')
            });
            process.exitCode = 1;
            return;
        }
        printError(`Browser extension task failed: ${String(error?.message || error)}`);
        const errText = String(error?.message || error);
        if (/failed|econnrefused|fetch failed|network/i.test(errText)) {
            printHint(
                `Ensure the DSphere server is running and reachable (default ${normalizeServerUrl(config.serverUrl)}). Example: cd server && npm run dev`
            );
            printHint('Override the API base URL with env RUNNER_SERVER_URL or flag --server-url <url>.');
        }
        printHint('Try: dsphere browser-extension navigate --url "http://localhost:5173/customers?page=1"');
        printHint('Or: dsphere browser-extension --goal "export the visible customer table to csv" --output ".runner-workspace/exports/customers.csv"');
        if (String(error?.message || '').includes('userId is required')) {
            printHint('If you are signed in, set DSPHERE_SESSION_FILE to your .dsphere-session.json path so subprocesses use the same session.');
        }
        process.exitCode = 1;
    } finally {
        bridgeExecutor?.closeLogArchive();
        await flushBrowserExtensionCliMemory();
        if (automationArchiveManifestPath && !shouldSkipAutomationTaskArchive(flags)) {
            try {
                await syncArchivedBrowserExtensionTask({
                    manifestPath: automationArchiveManifestPath,
                    workspaceDir: config.workspaceDir,
                    silent: Boolean(flags?.json)
                });
            } catch (upErr) {
                if (!flags?.json) {
                    printWarn(
                        `Automation task archive will retry upload later (dsphere automation-tasks:sync): ${String(upErr?.message || upErr)}`
                    );
                }
            }
        }
    }
};

export { createTaskAndWait, ensureSignedInSession, printRealtimeBridgeTaskProgress };
