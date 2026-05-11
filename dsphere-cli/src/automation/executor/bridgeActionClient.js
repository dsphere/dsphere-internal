/**
 * CLI client: create single-action bridge tasks and wait for extension completion (no planner relay).
 */

import { withSpan } from '../../telemetry/cliTracer.js';
import { config } from '../../config.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

const DEFAULT_TIMEOUT_MS = 600_000;
const DEFAULT_POLL_MS = 1000;
const DEFAULT_POLL_REQUEST_TIMEOUT_MS = 15_000;

const parsePositiveInt = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const runWithTimeout = async (label, timeoutMs, fn) => {
    const ms = parsePositiveInt(timeoutMs, 0);
    if (ms <= 0) return await fn();
    let timer = null;
    try {
        return await Promise.race([
            Promise.resolve().then(() => fn()),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    reject(new Error(`${String(label || 'bridge_action_timeout')}:${ms}ms`));
                }, ms);
            })
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};

const waitForTaskResultLocal = async ({
    taskSessionId,
    timeoutMs,
    pollMs,
    session,
    serverUrl,
    requestJson,
    withBridgeUserIdQuery,
    buildBridgeUrl,
    buildAuthHeaders,
    TERMINAL_STATES,
    pollRequestTimeoutMs
}) => {
    const startedAt = Date.now();
    const headers = buildAuthHeaders(session);
    while (true) {
        const task = await runWithTimeout(
            'bridge_task_poll_request_timeout',
            pollRequestTimeoutMs,
            async () => await requestJson({
                url: withBridgeUserIdQuery(
                    buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}`),
                    session
                ),
                method: 'GET',
                headers
            })
        );
        if (TERMINAL_STATES.has(String(task?.status || '').toLowerCase())) return task;
        if ((Date.now() - startedAt) > timeoutMs) {
            throw new Error(`Timed out waiting for task ${taskSessionId}`);
        }
        await sleep(pollMs);
    }
};

/**
 * @param {{
 *   session: object,
 *   serverUrl: string,
 *   flags?: Record<string, unknown>,
 *   taskType?: string,
 *   requestJson: function,
 *   buildBridgeUrl: function,
 *   buildAuthHeaders: function,
 *   withBridgeUserIdQuery: function,
 *   bridgeActorBodyFields: function,
 *   TERMINAL_STATES: Set<string>
 * }} opts
 */
export const createBridgeActionClient = ({
    session,
    serverUrl,
    flags = {},
    taskType = 'bridge.generic.web_task',
    ws = null,
    requestJson,
    buildBridgeUrl,
    buildAuthHeaders,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    TERMINAL_STATES
}) => {
    const timeoutMs = parsePositiveInt(flags?.['timeout-ms'], DEFAULT_TIMEOUT_MS);
    const pollMs = parsePositiveInt(flags?.['poll-ms'], DEFAULT_POLL_MS);
    const pollRequestTimeoutMs = parsePositiveInt(flags?.['poll-request-timeout-ms'], DEFAULT_POLL_REQUEST_TIMEOUT_MS);

    /**
     * @param {Record<string, unknown>} action
     * @param {{ tabUrl?: string, taskType?: string, taskPayload?: Record<string, unknown>, taskPayloadExtra?: Record<string, unknown>, timeoutMs?: number, pollMs?: number, pollRequestTimeoutMs?: number }} [execOpts]
     */
    const executeAction = async (action, execOpts = {}) => withSpan('cli.bridge_action', {
        'bridge.action.type': String(action?.type || action?.action || 'unknown'),
        'bridge.task_type': String((execOpts.taskType && String(execOpts.taskType).trim()) || taskType || '')
    }, async () => {
        if (config.navigatorPersistentBridgeEnabled && ws && typeof ws.request === 'function') {
            try {
                const wsTimeout = parsePositiveInt(execOpts.timeoutMs, timeoutMs);
                const wsResult = await executeActionViaWs(ws, action, {
                    timeoutMs: wsTimeout,
                    userId: session?.userId || session?.user?.id,
                    tabUrl: execOpts.tabUrl || undefined
                });
                const meta = wsResult?.result?.output?.metadata || {};
                const ar = meta.actionResult && typeof meta.actionResult === 'object' ? meta.actionResult : {};
                return {
                    task: wsResult,
                    taskSessionId: wsResult?.taskSessionId || '',
                    actionResult: ar,
                    html: String(ar.html || ''),
                    pageUrl: String(ar.pageUrl || ''),
                    pageTitle: String(ar.pageTitle || '')
                };
            } catch {
                /* WS path failed — fall through to HTTP */
            }
        }

        const tabUrl = String(execOpts.tabUrl || action.url || '').trim() || null;
        const actionTimeoutMs = parsePositiveInt(execOpts.timeoutMs, timeoutMs);
        const actionPollMs = parsePositiveInt(execOpts.pollMs, pollMs);
        const actionPollRequestTimeoutMs = parsePositiveInt(execOpts.pollRequestTimeoutMs, pollRequestTimeoutMs);
        const correlationId = `cli-act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const traceId = correlationId;
        const resolvedTaskType = String(execOpts.taskType || '').trim() || taskType;
        const taskPayload = {
            action,
            tabUrl: tabUrl || undefined,
            outputSpec: { format: 'json', fileName: 'action-result.json' },
            ...(execOpts.taskPayloadExtra && typeof execOpts.taskPayloadExtra === 'object'
                ? execOpts.taskPayloadExtra
                : {}),
            ...(execOpts.taskPayload && typeof execOpts.taskPayload === 'object'
                ? execOpts.taskPayload
                : {})
        };

        const createBody = {
            ...bridgeActorBodyFields(session),
            taskType: resolvedTaskType,
            taskPayload,
            tabUrl,
            outputSpec: {
                format: 'json',
                encoding: 'utf8_base64'
            },
            correlationId,
            traceId
        };

        const created = await runWithTimeout(
            'bridge_task_create_timeout',
            Math.min(30_000, actionTimeoutMs),
            async () => await requestJson({
                url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
                method: 'POST',
                headers: buildAuthHeaders(session),
                body: createBody
            })
        );

        const taskSessionId = String(created?.taskSessionId || '').trim();
        if (!taskSessionId) throw new Error('bridge_action_client: missing taskSessionId from create');

        let task;
        try {
            task = await waitForTaskResultLocal({
                taskSessionId,
                timeoutMs: actionTimeoutMs,
                pollMs: actionPollMs,
                session,
                serverUrl,
                requestJson,
                withBridgeUserIdQuery,
                buildBridgeUrl,
                buildAuthHeaders,
                TERMINAL_STATES,
                pollRequestTimeoutMs: actionPollRequestTimeoutMs
            });
        } catch (error) {
            const msg = String(error?.message || error || '');
            if (/timed out waiting for task|bridge_task_poll_request_timeout|bridge_task_create_timeout/i.test(msg)) {
                try {
                    await runWithTimeout('bridge_task_cancel_timeout', 5000, async () => await requestJson({
                        url: buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}/cancel`),
                        method: 'POST',
                        headers: buildAuthHeaders(session),
                        body: {
                            ...bridgeActorBodyFields(session),
                            reason: `Bridge action timeout: ${msg.slice(0, 160)}`,
                            source: 'bridge_action_client_timeout'
                        }
                    }));
                } catch {
                    /* best effort cancellation */
                }
            }
            throw error;
        }

        const st = String(task?.status || '').toLowerCase();
        if (st !== 'completed') {
            const msg = String(task?.error?.message || task?.error || task?.status || 'bridge_task_failed');
            const err = new Error(msg);
            err.task = task;
            throw err;
        }

        const meta = task?.result?.output?.metadata;
        const ar = meta?.actionResult && typeof meta.actionResult === 'object' ? meta.actionResult : {};
        return {
            task,
            taskSessionId,
            actionResult: ar,
            html: String(ar.html || ''),
            pageUrl: String(ar.pageUrl || ''),
            pageTitle: String(ar.pageTitle || '')
        };
    });

    /**
     * Capture HTML for many URLs in one bridge task when the extension supports
     * `batch-goto-capture`; otherwise falls back to per-URL goto + close-tab.
     *
     * @param {string[]} urls
     * @param {{
     *   tabUrl?: string,
     *   taskPayloadExtra?: Record<string, unknown>,
     *   parallelTabs?: number,
     *   onProgress?: (info: { completed: number, total: number, url: string, ok: boolean }) => void
     * }} [execOpts]
     * @returns {Promise<Array<{ url: string, pageUrl?: string, pageTitle?: string, html?: string, ok: boolean, error?: string }>>}
     */
    const batchCaptureHtml = async (urls, execOpts = {}) => {
        const list = Array.isArray(urls)
            ? [...new Set(urls.map((u) => String(u || '').trim()).filter(Boolean))]
            : [];
        if (list.length < 1) return [];
        const onProgress = typeof execOpts.onProgress === 'function' ? execOpts.onProgress : null;
        const parallelTabs = parsePositiveInt(execOpts.parallelTabs, 3);
        const actionTimeoutMs = parsePositiveInt(execOpts.timeoutMs, timeoutMs);
        const actionPollRequestTimeoutMs = parsePositiveInt(execOpts.pollRequestTimeoutMs, pollRequestTimeoutMs);
        try {
            const r = await executeAction({
                type: 'batch-goto-capture',
                urls: list,
                captureHtml: true,
                waitForContent: true,
                maxBatch: 32,
                parallelTabs
            }, { ...execOpts, timeoutMs: actionTimeoutMs, pollRequestTimeoutMs: actionPollRequestTimeoutMs });
            const rows = Array.isArray(r.actionResult?.results) ? r.actionResult.results : [];
            if (rows.length > 0) {
                if (onProgress) {
                    for (let i = 0; i < rows.length; i++) {
                        onProgress({ completed: i + 1, total: list.length, url: rows[i].url, ok: Boolean(rows[i].ok) });
                    }
                }
                return rows;
            }
        } catch {
            // Older extension or unsupported action — fall through
        }
        /** @type {Array<{ url: string, pageUrl?: string, pageTitle?: string, html?: string, ok: boolean, error?: string }>} */
        const out = [];
        for (let i = 0; i < list.length; i++) {
            const u = list[i];
            try {
                const single = await executeAction({
                    type: 'goto',
                    url: u,
                    captureHtml: true,
                    waitForContent: true
                }, { ...execOpts, tabUrl: u, timeoutMs: actionTimeoutMs, pollRequestTimeoutMs: actionPollRequestTimeoutMs });
                const row = {
                    url: u,
                    pageUrl: single.pageUrl,
                    pageTitle: single.pageTitle,
                    html: single.html,
                    ok: true
                };
                out.push(row);
                if (onProgress) onProgress({ completed: i + 1, total: list.length, url: u, ok: true });
                try {
                    await executeAction({ type: 'close-tab', tabUrl: u }, {});
                } catch {
                    /* ignore */
                }
            } catch (e) {
                out.push({
                    url: u,
                    ok: false,
                    error: String(e?.message || e || 'capture_failed').slice(0, 500)
                });
                if (onProgress) onProgress({ completed: i + 1, total: list.length, url: u, ok: false });
            }
        }
        return out;
    };

    return {
        executeAction,
        batchCaptureHtml,
        close: () => {}
    };
};

/**
 * @param {{ request: function }} ws
 * @param {Record<string, unknown>} action
 * @param {{ timeoutMs?: number, userId?: string, tabUrl?: string }} [opts]
 */
export const executeActionViaWs = async (ws, action, opts = {}) => {
    const timeoutMs = opts.timeoutMs || 60_000;
    const payload = { action, userId: opts.userId };
    if (opts.tabUrl) payload.tabUrl = opts.tabUrl;
    const result = await ws.request('runner.cli.bridge.executeAction', payload, timeoutMs);
    return result;
};

/**
 * @param {{ request: function }} ws
 * @param {Record<string, unknown>[]} actions
 * @param {{ timeoutMs?: number, userId?: string, tabUrl?: string }} [opts]
 */
export const executeBatchViaWs = async (ws, actions, opts = {}) => {
    const timeoutMs = opts.timeoutMs || 120_000;
    const batchPayload = { actions, userId: opts.userId };
    if (opts.tabUrl) batchPayload.tabUrl = opts.tabUrl;
    const result = await ws.request('runner.cli.bridge.executeBatch', batchPayload, timeoutMs);
    return result;
};

/**
 * @param {{ executeAction: function }} bridgeClient
 * @param {Record<string, unknown>[]} actions
 * @param {{ timeoutMs?: number }} [opts]
 */
export const executeMicroPlan = async (bridgeClient, actions, opts = {}) => {
    const timeoutMs = opts.timeoutMs || 120_000;
    return bridgeClient.executeAction(
        { type: 'bridge.cli.microPlan', actions },
        { tabUrl: null, timeoutMs, taskType: 'bridge.cli.microPlan', taskPayload: { actions } }
    );
};
