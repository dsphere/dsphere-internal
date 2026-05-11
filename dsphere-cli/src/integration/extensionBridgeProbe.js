import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import {
    resolveSessionUserId,
    withBridgeUserIdQuery,
    buildBridgeUrl,
    buildAuthHeaders,
    bridgeActorBodyFields,
    normalizeServerUrl
} from '../commands/modules/browser/bridgeClientHelpers.js';
import { readSession, resolveSessionPath } from '../sessionStore.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const requestJson = async ({ url, method = 'GET', headers = {}, body }) => {
    const response = await fetch(url, {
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

export const extractFirstUrlFromGoal = (text) => {
    const source = String(text || '').trim();
    if (!source) return '';
    const matched = source.match(/https?:\/\/[^\s",]+/i);
    return String(matched?.[0] || '').trim();
};

/**
 * Creates a bridge.cli.probe task and waits for the extension to claim and complete it.
 * Used after computer browser bootstrap to see if the DSphere extension can take over.
 */
export const probeExtensionBridgeResponding = async ({
    serverUrl: serverUrlOpt,
    timeoutMs = 18_000,
    pollMs = 500
} = {}) => {
    const session = readSession();
    if (!resolveSessionUserId(session)) {
        return { ok: false, reason: 'not_signed_in' };
    }
    const serverUrl = normalizeServerUrl(serverUrlOpt || config.serverUrl);
    let created;
    try {
        created = await requestJson({
            url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
            method: 'POST',
            headers: buildAuthHeaders(session),
            body: {
                ...bridgeActorBodyFields(session),
                taskType: 'bridge.cli.probe',
                taskPayload: {},
                outputSpec: { format: 'json' },
                correlationId: `cli-probe-${Date.now()}`
            }
        });
    } catch (error) {
        return {
            ok: false,
            reason: 'create_failed',
            error: String(error?.message || error)
        };
    }
    const taskSessionId = String(created?.taskSessionId || '').trim();
    if (!taskSessionId) {
        return { ok: false, reason: 'missing_task_session_id' };
    }
    const headers = buildAuthHeaders(session);
    const startedAt = Date.now();
    while (Date.now() - startedAt <= timeoutMs) {
        let task;
        try {
            task = await requestJson({
                url: withBridgeUserIdQuery(
                    buildBridgeUrl(
                        serverUrl,
                        `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}`
                    ),
                    session
                ),
                method: 'GET',
                headers
            });
        } catch {
            await sleep(pollMs);
            continue;
        }
        const st = String(task?.status || '').toLowerCase();
        if (st === 'completed') {
            const probeOk = Boolean(task?.result?.output?.metadata?.probe);
            return probeOk
                ? { ok: true, reason: 'responded', taskSessionId }
                : { ok: false, reason: 'completed_without_probe_flag', taskSessionId };
        }
        if (st === 'failed' || st === 'expired') {
            return { ok: false, reason: st, taskSessionId };
        }
        await sleep(pollMs);
    }
    return { ok: false, reason: 'timeout', taskSessionId };
};

/**
 * Runs `dsphere browser-extension` as a child process (same pattern as computer→browser reroute).
 */
export const runBrowserExtensionHandoffCli = ({ goal, tabUrl, cliFlags = {} }) => {
    const cliEntryPath = fileURLToPath(new URL('./cli.js', import.meta.url));
    const childArgs = [cliEntryPath, 'browser-extension', '--goal', String(goal || '').trim()];
    const flags = cliFlags && typeof cliFlags === 'object' ? cliFlags : {};
    if (String(tabUrl || '').trim()) {
        childArgs.push('--tab-url', String(tabUrl).trim());
    }
    if (flags.json) childArgs.push('--json');
    if (flags['progress-json']) childArgs.push('--progress-json');
    if (flags['quiet-progress']) childArgs.push('--quiet-progress');
    return new Promise((resolve) => {
        const child = spawn(process.execPath, childArgs, {
            cwd: process.cwd(),
            env: {
                ...process.env,
                DSPHERE_SESSION_FILE: resolveSessionPath()
            },
            windowsHide: true,
            stdio: 'inherit'
        });
        child.once('exit', (code) => resolve(Number.isFinite(code) ? code : 1));
        child.once('error', () => resolve(1));
    });
};
