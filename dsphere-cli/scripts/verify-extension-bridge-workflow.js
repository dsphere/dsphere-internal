#!/usr/bin/env node
import { config } from '../src/config.js';
import { readSession } from '../src/sessionStore.js';

const normalizeServerUrl = (value) => String(value || '').trim().replace(/\/+$/, '');
const buildUrl = (serverUrl, endpoint) => `${normalizeServerUrl(serverUrl)}${endpoint}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const session = readSession();
const sessionUserId = session && String(session.userId ?? session.id ?? '').trim();
if (!sessionUserId) {
    console.error('[verify-extension-bridge] Not signed in. Run `dsphere signin` first.');
    process.exit(1);
}

const serverUrl = normalizeServerUrl(process.env.DSPHERE_SERVER_URL || config.serverUrl);
const tabUrl = String(process.env.DSPHERE_VERIFY_TAB_URL || '').trim() || 'http://localhost:5173/customers';
const verifyTaskType = String(process.env.DSPHERE_VERIFY_TASK_TYPE || '').trim() || 'bridge.generic.web_task';
const timeoutMs = Number(process.env.DSPHERE_VERIFY_TIMEOUT_MS || 120000);
const pollMs = Number(process.env.DSPHERE_VERIFY_POLL_MS || 1500);

const headers = {
    'Content-Type': 'application/json',
    'x-user-id': sessionUserId,
    'x-user-email': String(session.email || '')
};
if (session.name) headers['x-user-name'] = encodeURIComponent(String(session.name));

const requestJson = async ({ url, method = 'GET', body }) => {
    const response = await fetch(url, {
        method,
        headers,
        body: body == null ? undefined : JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload?.error || `Request failed (${response.status})`);
    }
    return payload;
};

const run = async () => {
    console.log(`[verify-extension-bridge] taskType=${verifyTaskType} (set DSPHERE_VERIFY_TASK_TYPE to override, e.g. customers.export.csv)`);
    console.log('[verify-extension-bridge] Creating task session...');
    const created = await requestJson({
        url: buildUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
        method: 'POST',
        body: {
            userId: sessionUserId,
            taskType: verifyTaskType,
            tabUrl,
            taskPayload: {
                tabUrl,
                goalText: 'Extract visible tabular customer or list data from the page into a CSV export.',
                outputSpec: {
                    fileName: 'verify-customers-export.csv'
                }
            },
            outputSpec: {
                format: 'csv',
                encoding: 'utf8_base64'
            },
            correlationId: `verify-${Date.now()}`
        }
    });
    const taskId = String(created.taskSessionId || '').trim();
    if (!taskId) throw new Error('Bridge create returned no taskSessionId');
    console.log(`[verify-extension-bridge] Task created: ${taskId}`);
    console.log('[verify-extension-bridge] Waiting for extension worker...');

    const startedAt = Date.now();
    while (true) {
        const task = await requestJson({
            url: `${buildUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskId)}`)}?userId=${encodeURIComponent(sessionUserId)}`
        });
        const status = String(task?.status || '').toLowerCase();
        if (['completed', 'failed', 'expired'].includes(status)) {
            console.log(`[verify-extension-bridge] Final status: ${status}`);
            if (status !== 'completed') {
                console.error('[verify-extension-bridge] Error:', task?.error || null);
                process.exit(1);
            }
            const artifacts = task?.result?.output?.artifacts;
            const hasCsv = Array.isArray(artifacts) && artifacts.some((artifact) => String(artifact?.kind || '').toLowerCase() === 'csv');
            console.log(`[verify-extension-bridge] CSV artifact present: ${hasCsv ? 'yes' : 'no'}`);
            const selectedStrategy = String(task?.result?.output?.metadata?.selectedStrategy || '').trim();
            if (selectedStrategy) {
                console.log(`[verify-extension-bridge] selectedStrategy=${selectedStrategy} (informational)`);
            }
            if (!hasCsv) process.exit(1);
            process.exit(0);
        }
        if ((Date.now() - startedAt) > timeoutMs) {
            throw new Error(`Timed out after ${timeoutMs}ms waiting for extension completion`);
        }
        await sleep(pollMs);
    }
};

run().catch((error) => {
    console.error('[verify-extension-bridge] Failed:', error?.message || error);
    process.exit(1);
});
