import { randomUUID } from 'crypto';
import pool from '../../../db.js';
import { tenantWhere, withTenantId } from '../../../utils/tenantScope.js';
import { uploadToOSS } from '../../../utils/ossClient.js';
import { STORAGE_QUOTA_EXCEEDED, throwIfStorageQuotaExceeded } from '../../tenants/storageQuota.service.js';
import { buildMemoryHintsForGoal } from '../memory/memory.service.js';

const MAX_STEPS = 400;
const MAX_TASK_DESC = 2000;
const MAX_URL_LEN = 4000;
const MAX_STEP_DESC = 2000;
const REPLAY_CANDIDATE_LIMIT = 60;
const REPLAY_ROUTE_EVAL_LIMIT = 16;
const REPLAY_CANDIDATE_MIN_TOKEN_HITS = 2;
const REPLAY_CANDIDATE_MIN_OVERLAP = 0.28;
const LOCATOR_TEXT_LIMIT = 240;
const LOCATOR_HINT_LIMIT = 8;
const NETWORK_FINGERPRINT_LIMIT = 8;

const stripDataUrlBase64 = (raw) => {
    const t = String(raw || '').trim();
    if (!t) return null;
    const m = /^data:image\/png;base64,(.+)$/i.exec(t);
    if (m) return m[1];
    return t;
};

const parsePayloadJson = (row) => {
    if (row == null) return null;
    if (typeof row === 'object') return row;
    try {
        return JSON.parse(String(row));
    } catch {
        return null;
    }
};

const tokenizeGoal = (goal) => String(goal || '')
    .toLowerCase()
    .split(/[\s,.;:，。；：]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2)
    .slice(0, 18);

const buildTokenSet = (text) => new Set(tokenizeGoal(text));

const computeTokenOverlap = (aText, bText) => {
    const a = buildTokenSet(aText);
    const b = buildTokenSet(bText);
    if (a.size <= 0 || b.size <= 0) return 0;
    let intersection = 0;
    for (const token of a) {
        if (b.has(token)) intersection += 1;
    }
    return intersection / Math.min(a.size, b.size);
};

const detectGoalEntities = (text) => {
    const lower = String(text || '').toLowerCase();
    return {
        project: /\bproject\b|项目|rdproject/.test(lower),
        customer: /\bcustomer\b|客户|client\b/.test(lower),
        ticket: /\bticket\b|工单/.test(lower),
        requirement: /\brequirement\b|需求/.test(lower),
    };
};

const hasEntityConflict = (goalText, candidateTaskText) => {
    const goal = detectGoalEntities(goalText);
    const candidate = detectGoalEntities(candidateTaskText);
    if (goal.project && candidate.customer) return true;
    if (goal.customer && candidate.project) return true;
    if (goal.ticket && candidate.requirement) return true;
    if (goal.requirement && candidate.ticket) return true;
    return false;
};

const normalizeLocatorText = (value, max = LOCATOR_TEXT_LIMIT) => String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const normalizeLocatorHints = (rawHints = []) => {
    const out = [];
    for (const raw of (Array.isArray(rawHints) ? rawHints : [])) {
        const hint = normalizeLocatorText(raw, LOCATOR_TEXT_LIMIT);
        if (!hint) continue;
        if (out.includes(hint)) continue;
        out.push(hint);
        if (out.length >= LOCATOR_HINT_LIMIT) break;
    }
    return out;
};

const normalizeReplayNetworkFingerprints = (rawFingerprints = []) => {
    const out = [];
    for (const raw of (Array.isArray(rawFingerprints) ? rawFingerprints : [])) {
        if (!raw || typeof raw !== 'object') continue;
        const method = String(raw.method || '').trim().toUpperCase().slice(0, 12);
        const urlPattern = normalizeLocatorText(raw.urlPattern || raw.urlContains || raw.pathPattern, LOCATOR_TEXT_LIMIT);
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
            id: normalizeLocatorText(raw.id || `fp_${out.length + 1}`, 40),
            method: method || undefined,
            urlPattern: urlPattern || undefined,
            statusClass: statusClass || undefined,
            requestType: requestType || undefined,
            minCount,
            required: raw.required !== false
        });
        if (out.length >= NETWORK_FINGERPRINT_LIMIT) break;
    }
    return out;
};

const normalizeReplayAssertions = (rawAssertions = []) => {
    const out = [];
    for (const raw of (Array.isArray(rawAssertions) ? rawAssertions : [])) {
        if (!raw || typeof raw !== 'object') continue;
        const id = normalizeLocatorText(raw.id, 80);
        const type = String(raw.type || '').trim();
        if (!id || !['url', 'title', 'networkFingerprint', 'domText', 'database'].includes(type)) continue;
        const operatorRaw = String(raw.operator || '').trim();
        const operator = ['equals', 'includes', 'regex', 'gte'].includes(operatorRaw) ? operatorRaw : undefined;
        let expected;
        if (typeof raw.expected === 'number' && Number.isFinite(raw.expected)) expected = raw.expected;
        else {
            const expectedText = normalizeLocatorText(raw.expected, 500);
            if (expectedText) expected = expectedText;
        }
        const timeoutMs = Number.isFinite(Number(raw.timeoutMs))
            ? Math.max(0, Math.min(120000, Math.floor(Number(raw.timeoutMs))))
            : undefined;
        const selector = normalizeLocatorText(raw.selector, LOCATOR_TEXT_LIMIT) || undefined;
        const method = String(raw.method || '').trim().toUpperCase().slice(0, 12) || undefined;
        const urlPattern = normalizeLocatorText(raw.urlPattern, LOCATOR_TEXT_LIMIT) || undefined;
        const statusClassRaw = String(raw.statusClass || '').trim().toLowerCase();
        const statusClass = ['1xx', '2xx', '3xx', '4xx', '5xx'].includes(statusClassRaw) ? statusClassRaw : undefined;
        const minCount = Number.isFinite(Number(raw.minCount))
            ? Math.max(1, Math.min(10, Math.floor(Number(raw.minCount))))
            : undefined;
        const dbTypeRaw = String(raw.dbType || '').trim().toLowerCase();
        const dbType = ['mysql', 'postgres', 'mssql', 'sqlite'].includes(dbTypeRaw)
            ? dbTypeRaw
            : undefined;
        const databaseLink = normalizeLocatorText(raw.databaseLink, 1024) || undefined;
        const dbCredentialRef = normalizeLocatorText(raw.dbCredentialRef, 200) || undefined;
        const query = normalizeLocatorText(raw.query, 4000) || undefined;
        const resultModeRaw = String(raw.resultMode || '').trim();
        const resultMode = ['rowCount', 'scalar', 'exists'].includes(resultModeRaw)
            ? resultModeRaw
            : undefined;
        const resultPath = normalizeLocatorText(raw.resultPath, 120) || undefined;
        const dbCredential = raw.dbCredential && typeof raw.dbCredential === 'object' && !Array.isArray(raw.dbCredential)
            ? {
                username: normalizeLocatorText(raw.dbCredential.username, 120) || undefined,
                password: normalizeLocatorText(raw.dbCredential.password, 240) || undefined
            }
            : undefined;
        out.push({
            id,
            type,
            ...(operator ? { operator } : {}),
            ...(expected !== undefined ? { expected } : {}),
            ...(typeof raw.required === 'boolean' ? { required: raw.required } : {}),
            ...(timeoutMs !== undefined ? { timeoutMs } : {}),
            ...(selector ? { selector } : {}),
            ...(method ? { method } : {}),
            ...(urlPattern ? { urlPattern } : {}),
            ...(statusClass ? { statusClass } : {}),
            ...(minCount !== undefined ? { minCount } : {}),
            ...(dbType ? { dbType } : {}),
            ...(databaseLink ? { databaseLink } : {}),
            ...(dbCredentialRef ? { dbCredentialRef } : {}),
            ...(query ? { query } : {}),
            ...(resultMode ? { resultMode } : {}),
            ...(resultPath ? { resultPath } : {}),
            ...(dbCredential && (dbCredential.username || dbCredential.password) ? { dbCredential } : {})
        });
        if (out.length >= 80) break;
    }
    return out;
};

const normalizeReplayFilterParams = (rawParams = []) => {
    const out = [];
    for (let i = 0; i < (Array.isArray(rawParams) ? rawParams : []).length; i += 1) {
        const raw = rawParams[i];
        if (!raw || typeof raw !== 'object') continue;
        const id = normalizeLocatorText(raw.id || `param_${i + 1}`, 128);
        if (!id) continue;
        const kindRaw = String(raw.kind || '').trim().toLowerCase();
        const kind = kindRaw === 'text_input' || kindRaw === 'select_option' || kindRaw === 'toggle'
            ? kindRaw
            : 'text_input';
        const name = normalizeLocatorText(raw.name, 160);
        const defaultValue = normalizeLocatorText(raw.defaultValue, 500);
        const defaultBool = typeof raw.defaultBool === 'boolean'
            ? raw.defaultBool
            : undefined;
        const paramIndex = Number.isFinite(Number(raw.paramIndex))
            ? Math.max(0, Math.floor(Number(raw.paramIndex)))
            : i;
        out.push({
            id,
            kind,
            ...(name ? { name } : {}),
            ...(defaultValue ? { defaultValue } : {}),
            ...(defaultBool !== undefined ? { defaultBool } : {}),
            paramIndex,
            replaceable: raw.replaceable !== false
        });
        if (out.length >= 80) break;
    }
    return out;
};

const buildReplayLocator = ({ payload = {}, action = {} } = {}) => {
    const payloadLocator = payload?.locator && typeof payload.locator === 'object' ? payload.locator : {};
    const actionLocator = action?.locator && typeof action.locator === 'object' ? action.locator : {};
    const primarySelector = normalizeLocatorText(
        actionLocator.primarySelector
        || payloadLocator.primarySelector
        || action.selector
        || payload.selector,
        LOCATOR_TEXT_LIMIT
    );
    const selectorHints = normalizeLocatorHints([
        ...(Array.isArray(actionLocator.selectorHints) ? actionLocator.selectorHints : []),
        ...(Array.isArray(payloadLocator.selectorHints) ? payloadLocator.selectorHints : []),
        ...(Array.isArray(payloadLocator.selectorFragments) ? payloadLocator.selectorFragments : []),
        primarySelector
    ]);
    const locator = {
        version: 1,
        primarySelector,
        selectorHints,
        tag: normalizeLocatorText(actionLocator.tag || payloadLocator.tag || payload.tag, 60),
        role: normalizeLocatorText(actionLocator.role || payloadLocator.role || payload.role, 80),
        name: normalizeLocatorText(actionLocator.name || payloadLocator.name || payload.name, 120),
        textSnippet: normalizeLocatorText(actionLocator.textSnippet || payloadLocator.textSnippet || payload.textSnippet, 160),
        href: normalizeLocatorText(actionLocator.href || payloadLocator.href || payload.href, LOCATOR_TEXT_LIMIT),
        testId: normalizeLocatorText(actionLocator.testId || payloadLocator.testId || payload.testId, 120),
        ariaLabel: normalizeLocatorText(actionLocator.ariaLabel || payloadLocator.ariaLabel || payload.ariaLabel, 120),
        title: normalizeLocatorText(actionLocator.title || payloadLocator.title || payload.title, 120),
        placeholder: normalizeLocatorText(actionLocator.placeholder || payloadLocator.placeholder || payload.placeholder, 120)
    };
    const hasLocator = Boolean(
        locator.primarySelector
        || locator.selectorHints.length > 0
        || locator.name
        || locator.textSnippet
        || locator.ariaLabel
        || locator.testId
        || locator.href
    );
    return hasLocator ? locator : null;
};

const normalizeRecordedCommandName = (payload = {}) => {
    const direct = String(payload.commandName || '').trim();
    if (direct) return direct;
    const rawType = String(payload.type || '').trim().toLowerCase();
    if (!rawType) return '';
    switch (rawType) {
        case 'navigate':
        case 'spa_navigation':
            return `browser.workflow.${rawType}`;
        case 'click':
        case 'input':
        case 'change':
        case 'submit':
            return `browser.workflow.${rawType}`;
        default:
            return rawType;
    }
};

const buildReplayRouteStepFromRow = (row = {}) => {
    const payload = parsePayloadJson(row.payload_json) || {};
    const stepOrder = Number.isFinite(Number(row.step_order)) ? Number(row.step_order) : undefined;
    const commandName = normalizeRecordedCommandName(payload);
    const navigatorReplay = payload?.navigatorReplay?.routeStep && typeof payload.navigatorReplay.routeStep === 'object'
        ? payload.navigatorReplay.routeStep
        : null;
    const networkFingerprints = normalizeReplayNetworkFingerprints(
        navigatorReplay?.networkFingerprints
        || payload?.networkFingerprints
        || payload?.networkVerification?.expectedFingerprints
    );
    const filterParams = normalizeReplayFilterParams(
        navigatorReplay?.filterParams
        || payload?.filterParams
    );
    const assertions = normalizeReplayAssertions(
        navigatorReplay?.assertions
        || payload?.assertions
    );
    if (navigatorReplay && navigatorReplay.action && typeof navigatorReplay.action === 'object') {
        const replayAction = { ...navigatorReplay.action };
        const replayLocator = buildReplayLocator({ payload, action: replayAction });
        if (replayLocator) replayAction.locator = replayLocator;
        const payloadSelector = String(payload.selector || '').trim();
        if (String(replayAction.type || '').toLowerCase() === 'press' && !replayAction.selector && payloadSelector) {
            replayAction.selector = payloadSelector;
        }
        return {
            action: replayAction,
            ...(stepOrder != null ? { stepOrder } : {}),
            category: String(navigatorReplay.category || '').trim() || undefined,
            expectedOutcome: String(navigatorReplay.expectedOutcome || row.step_description || '').trim(),
            resultUrl: String(navigatorReplay.resultUrl || row.page_url || '').trim(),
            resultTitle: String(navigatorReplay.resultTitle || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(filterParams.length > 0 ? { filterParams } : {}),
            ...(assertions.length > 0 ? { assertions } : {})
        };
    }

    const selector = String(payload.selector || '').trim();
    const pageUrl = String(row.page_url || payload.url || '').trim();
    const expectedOutcome = String(row.step_description || commandName || 'recorded_step').trim();
    const replayLocator = buildReplayLocator({ payload, action: { selector } });
    if (commandName === 'browser.workflow.navigate' || commandName === 'browser.workflow.spa_navigation') {
        if (!pageUrl) return null;
        return {
            action: { type: 'goto', url: pageUrl },
            ...(stepOrder != null ? { stepOrder } : {}),
            category: 'raw',
            expectedOutcome,
            resultUrl: pageUrl,
            resultTitle: String(payload.title || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(assertions.length > 0 ? { assertions } : {})
        };
    }
    if (commandName === 'browser.workflow.click') {
        if (!selector) return null;
        const action = { type: 'click', selector };
        if (replayLocator) action.locator = replayLocator;
        return {
            action,
            ...(stepOrder != null ? { stepOrder } : {}),
            category: 'raw',
            expectedOutcome,
            resultUrl: pageUrl,
            resultTitle: String(payload.title || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(assertions.length > 0 ? { assertions } : {})
        };
    }
    if (commandName === 'browser.workflow.input') {
        const inputKind = String(payload.inputKind || '').toLowerCase();
        if (!selector || inputKind === 'password') return null;
        const text = String(payload.value || payload.valueSnapshot || payload.valuePreview || '').trim();
        if (!text) return null;
        const action = { type: 'type', selector, text };
        if (replayLocator) action.locator = replayLocator;
        const fallbackFilterParams = normalizeReplayFilterParams([{
            id: `input_${String(row.id || row.step_order || '0')}`.slice(0, 128),
            kind: 'text_input',
            name: payload?.locator?.name || payload?.name || payload?.locator?.placeholder || payload?.placeholder || '',
            defaultValue: text,
            paramIndex: Number.isFinite(Number(row.step_order)) ? Number(row.step_order) : 0,
            replaceable: true
        }]);
        return {
            action,
            ...(stepOrder != null ? { stepOrder } : {}),
            category: 'filter',
            expectedOutcome,
            resultUrl: pageUrl,
            resultTitle: String(payload.title || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(assertions.length > 0 ? { assertions } : {}),
            ...((filterParams.length > 0 ? filterParams : fallbackFilterParams).length > 0
                ? { filterParams: (filterParams.length > 0 ? filterParams : fallbackFilterParams) }
                : {})
        };
    }
    if (commandName === 'browser.workflow.change') {
        if (!selector) return null;
        const action = { type: 'click', selector };
        if (replayLocator) action.locator = replayLocator;
        return {
            action,
            ...(stepOrder != null ? { stepOrder } : {}),
            category: 'raw',
            expectedOutcome,
            resultUrl: pageUrl,
            resultTitle: String(payload.title || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(assertions.length > 0 ? { assertions } : {})
        };
    }
    if (commandName === 'browser.workflow.submit') {
        const action = { type: 'press', key: 'Enter' };
        if (selector) action.selector = selector;
        if (replayLocator) action.locator = replayLocator;
        return {
            action,
            ...(stepOrder != null ? { stepOrder } : {}),
            category: 'raw',
            expectedOutcome,
            resultUrl: pageUrl,
            resultTitle: String(payload.title || '').trim(),
            ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
            ...(assertions.length > 0 ? { assertions } : {})
        };
    }
    return null;
};

const replayActionLooksIconPathTarget = (action = {}) => {
    const type = String(action?.type || '').trim().toLowerCase();
    if (type !== 'click' && type !== 'press') return false;
    const selector = String(action?.selector || '').trim().toLowerCase();
    const locator = action?.locator && typeof action.locator === 'object' ? action.locator : {};
    const tag = String(locator.tag || '').trim().toLowerCase();
    if (tag === 'path' || tag === 'svg' || tag === 'use') return true;
    if (/(^|[\s>+~])(path|svg|use)([.#:[\s>+~]|$)/.test(selector)) return true;
    if (/lucide|icon/.test(selector)) return true;
    const hints = Array.isArray(locator.selectorHints) ? locator.selectorHints : [];
    return hints.some((hint) => /(^|[\s>+~])(path|svg|use)([.#:[\s>+~]|$)/.test(String(hint || '').trim().toLowerCase()));
};

const computeReplayRoutePenalty = (route = []) => {
    let iconPathStepCount = 0;
    for (const step of (Array.isArray(route) ? route : [])) {
        if (replayActionLooksIconPathTarget(step?.action || {})) {
            iconPathStepCount += 1;
        }
    }
    return {
        iconPathStepCount,
        // Keep penalty bounded so strong textual/start-url matches still win when needed.
        penalty: Math.min(iconPathStepCount * 3, 12)
    };
};

/**
 * @param {string|null|undefined} base64OrDataUrl
 * @param {string} filename
 * @returns {Promise<string|null>} OSS object path (private) or null if skipped
 */
const uploadScreenshotIfPossible = async (base64OrDataUrl, filename, tenantId = null) => {
    const b64 = stripDataUrlBase64(base64OrDataUrl);
    if (!b64) return null;
    let buffer;
    try {
        buffer = Buffer.from(b64, 'base64');
    } catch {
        return null;
    }
    if (!buffer || buffer.length < 32) return null;
    try {
        await throwIfStorageQuotaExceeded(tenantId, buffer.length);
        const { path } = await uploadToOSS(buffer, filename, 'browser-workflow-screenshots', tenantId);
        return path || null;
    } catch (e) {
        if (e?.code === STORAGE_QUOTA_EXCEEDED) throw e;
        console.warn('[browserWorkflowRecording] Screenshot upload skipped:', e?.message || e);
        return null;
    }
};

const resolveUserId = (raw) => {
    const n = parseInt(String(raw || '').trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Unix seconds for MySQL FROM_UNIXTIME(?). Avoids TIMESTAMP string literals, which MySQL parses in
 * the **session** time_zone (so UTC-looking strings were shifted vs browser local/ISO instants).
 */
const toUnixSecondsOrNull = (raw) => {
    if (raw == null || raw === '') return null;
    const d = raw instanceof Date ? raw : new Date(String(raw).trim());
    if (Number.isNaN(d.getTime())) return null;
    return Math.floor(d.getTime() / 1000);
};

/** Stable ISO-8601 UTC for API (mysql2 may return Date; avoids ambiguous datetime strings). */
const toIsoUtcOrNull = (v) => {
    if (v == null) return null;
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const createBrowserWorkflowRecording = async (userIdRaw, body = {}, tenantId = null) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) {
        throw new Error('userId is required');
    }
    const taskDescription = String(body.taskDescription || '').trim();
    if (!taskDescription) {
        throw new Error('taskDescription is required');
    }
    if (taskDescription.length > MAX_TASK_DESC) {
        throw new Error('taskDescription is too long');
    }
    const workspaceId = body.workspaceId != null ? String(body.workspaceId).trim().slice(0, 255) : null;
    const extensionSessionId = body.sessionId != null ? String(body.sessionId).trim().slice(0, 64) : null;
    const sourceIdentity = body.sourceIdentity != null ? String(body.sourceIdentity).trim().slice(0, 64) : null;
    const storedExtensionSessionId = sourceIdentity || extensionSessionId;
    const stepsIn = Array.isArray(body.steps) ? body.steps : [];
    if (stepsIn.length === 0) {
        throw new Error('steps must be a non-empty array');
    }
    if (stepsIn.length > MAX_STEPS) {
        throw new Error(`steps cannot exceed ${MAX_STEPS} items`);
    }

    const recordingId = randomUUID();
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const recRow = withTenantId({
            id: recordingId,
            user_id: userId,
            workspace_id: workspaceId || null,
            extension_session_id: storedExtensionSessionId || null,
            task_description: taskDescription
        }, tenantId);
        const rcols = Object.keys(recRow);
        const rph = rcols.map(() => '?').join(', ');
        await conn.query(
            `INSERT INTO browser_workflow_recordings
        (${rcols.join(', ')}, created_at, updated_at)
        VALUES (${rph}, NOW(), NOW())`,
            rcols.map((k) => recRow[k])
        );

        for (let i = 0; i < stepsIn.length; i += 1) {
            const step = stepsIn[i] || {};
            const pageUrl = String(step.pageUrl || '').trim().slice(0, MAX_URL_LEN);
            const stepDescription = String(step.stepDescription || '').trim().slice(0, MAX_STEP_DESC);
            if (!pageUrl || !stepDescription) {
                throw new Error(`steps[${i}] requires pageUrl and stepDescription`);
            }
            const filename = `step-${recordingId.slice(0, 8)}-${i}.png`;
            const screenshotKey = await uploadScreenshotIfPossible(step.screenshotPngBase64, filename, tenantId);
            const payloadObj = step.payload && typeof step.payload === 'object' ? step.payload : null;
            // mysql2 mis-serializes plain objects in VALUES (?); bind JSON as a string for the JSON column.
            const payloadJson = payloadObj ? JSON.stringify(payloadObj) : null;
            const recordedAtUnix = toUnixSecondsOrNull(step.recordedAt);

            await conn.query(
                `INSERT INTO browser_workflow_steps
          (recording_id, step_order, page_url, step_description, screenshot_oss_key, payload_json, recorded_at)
          VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), FROM_UNIXTIME(?))`,
                [
                    recordingId,
                    i,
                    pageUrl,
                    stepDescription,
                    screenshotKey,
                    payloadJson,
                    recordedAtUnix
                ]
            );
        }

        await conn.commit();
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }

    return getBrowserWorkflowRecordingById(userId, recordingId, tenantId);
};

export const listBrowserWorkflowRecordings = async (
    userIdRaw,
    { limit = 50, offset = 0, search = '', sourceIdentity = '' } = {},
    tenantId = null
) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) {
        throw new Error('userId is required');
    }
    const lim = Math.min(Math.max(parseInt(String(limit || 50), 10) || 50, 1), 100);
    const off = Math.max(0, parseInt(String(offset || 0), 10) || 0);
    const term = String(search || '').trim();
    const source = String(sourceIdentity || '').trim().slice(0, 64);
    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId, 'r');
    const whereClauses = [`r.user_id = ?`, rTw];
    const params = [userId, ...rTenantParams];
    if (term) {
        whereClauses.push('r.task_description LIKE ?');
        params.push(`%${term}%`);
    }
    if (source) {
        whereClauses.push('r.extension_session_id = ?');
        params.push(source);
    }
    params.push(lim);
    params.push(off);
    const whereExtra = ` WHERE ${whereClauses.join(' AND ')}`;
    const [rows] = await pool.query(
        `SELECT r.id, r.task_description, r.created_at, r.workspace_id, u.name AS created_by_name,
            (SELECT s.page_url FROM browser_workflow_steps s
             WHERE s.recording_id = r.id
             ORDER BY s.step_order ASC
             LIMIT 1) AS first_page_url
     FROM browser_workflow_recordings r
     INNER JOIN users u ON u.id = r.user_id
     ${whereExtra}
     ORDER BY r.created_at DESC
     LIMIT ? OFFSET ?`,
        params
    );
    const list = Array.isArray(rows) ? rows : [];
    return list.map((r) => ({
        id: r.id,
        taskDescription: r.task_description,
        createdAt: r.created_at,
        workspaceId: r.workspace_id || null,
        createdByName: r.created_by_name || '',
        websiteUrl: r.first_page_url != null && String(r.first_page_url).trim() ? String(r.first_page_url).trim() : null
    }));
};

export const listBrowserWorkflowRecordingsPaged = async (
    userIdRaw,
    { page = 1, pageSize = 20, search = '', sourceIdentity = '' } = {},
    tenantId = null
) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) {
        throw new Error('userId is required');
    }
    const safePageSize = Math.min(Math.max(parseInt(String(pageSize || 20), 10) || 20, 1), 100);
    const safePage = Math.max(1, parseInt(String(page || 1), 10) || 1);
    const safeOffset = (safePage - 1) * safePageSize;
    const term = String(search || '').trim();
    const source = String(sourceIdentity || '').trim().slice(0, 64);

    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId, 'r');
    const whereClauses = [`r.user_id = ?`, rTw];
    const countParams = [userId, ...rTenantParams];
    if (term) {
        whereClauses.push('r.task_description LIKE ?');
        countParams.push(`%${term}%`);
    }
    if (source) {
        whereClauses.push('r.extension_session_id = ?');
        countParams.push(source);
    }
    const whereExtra = ` WHERE ${whereClauses.join(' AND ')}`;
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM browser_workflow_recordings r
         ${whereExtra}`,
        countParams
    );
    const total = Number(countRows?.[0]?.total || 0);
    const data = await listBrowserWorkflowRecordings(userId, {
        limit: safePageSize,
        offset: safeOffset,
        search: term,
        sourceIdentity: source
    }, tenantId);
    return {
        data,
        pagination: {
            page: safePage,
            pageSize: safePageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / safePageSize))
        }
    };
};

export const getBrowserWorkflowRecordingById = async (userIdRaw, recordingId, tenantId = null) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) {
        throw new Error('userId is required');
    }
    const id = String(recordingId || '').trim();
    if (!id) {
        throw new Error('recording id is required');
    }
    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId, 'r');
    const [recRows] = await pool.query(
        `SELECT r.id, r.task_description, r.created_at, r.workspace_id, r.extension_session_id, r.user_id, u.name AS created_by_name
           FROM browser_workflow_recordings r
           INNER JOIN users u ON u.id = r.user_id
           WHERE r.id = ? AND r.user_id = ? AND ${rTw} LIMIT 1`,
        [id, userId, ...rTenantParams]
    );
    const rec = Array.isArray(recRows) && recRows[0] ? recRows[0] : null;
    if (!rec) {
        throw new Error('Recording not found');
    }
    const [stepRows] = await pool.query(
        `SELECT id, step_order, page_url, step_description, screenshot_oss_key, payload_json, recorded_at
     FROM browser_workflow_steps
     WHERE recording_id = ?
     ORDER BY step_order ASC`,
        [id]
    );
    const steps = (Array.isArray(stepRows) ? stepRows : []).map((row) => ({
        id: String(row.id),
        stepOrder: Number(row.step_order),
        pageUrl: row.page_url,
        stepDescription: row.step_description,
        screenshotOssKey: row.screenshot_oss_key || null,
        payload: parsePayloadJson(row.payload_json),
        recordedAt: toIsoUtcOrNull(row.recorded_at)
    }));
    return {
        id: rec.id,
        taskDescription: rec.task_description,
        createdAt: rec.created_at,
        workspaceId: rec.workspace_id || null,
        extensionSessionId: rec.extension_session_id || null,
        createdByUserId: rec.user_id,
        createdByName: rec.created_by_name || '',
        steps
    };
};

export const deleteBrowserWorkflowRecordingById = async (userIdRaw, recordingId, tenantId = null) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) {
        throw new Error('userId is required');
    }
    const id = String(recordingId || '').trim();
    if (!id) {
        throw new Error('recording id is required');
    }
    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId);
    const [result] = await pool.query(
        `DELETE FROM browser_workflow_recordings
         WHERE id = ? AND user_id = ? AND (${rTw})`,
        [id, userId, ...rTenantParams]
    );
    const affectedRows = Number(result?.affectedRows || 0);
    if (affectedRows <= 0) {
        throw new Error('Recording not found');
    }
    return {
        ok: true,
        deleted: true,
        id
    };
};

export const getBrowserWorkflowReplayCandidate = async (
    userIdRaw,
    {
        workspaceId = '',
        goal = '',
        startUrl = '',
        targetPattern = '',
        recordingId = '',
        sourceIdentity = ''
    } = {},
    tenantId = null
) => {
    const userId = resolveUserId(userIdRaw);
    if (!userId) throw new Error('userId is required');
    const ws = String(workspaceId || '').trim();
    const goalText = String(goal || '').trim();
    const start = String(startUrl || '').trim();
    const forcedRecordingId = String(recordingId || '').trim();
    const source = String(sourceIdentity || '').trim().slice(0, 64);
    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId, 'r');
    if (forcedRecordingId) {
        const [recordingRows] = await pool.query(
            `SELECT r.id, r.task_description, r.created_at,
                (SELECT s.page_url FROM browser_workflow_steps s
                 WHERE s.recording_id = r.id ORDER BY s.step_order ASC LIMIT 1) AS first_url
             FROM browser_workflow_recordings r
             WHERE r.user_id = ? AND r.id = ?
               AND ${rTw}
             LIMIT 1`,
            [userId, forcedRecordingId, ...rTenantParams]
        );
        const recording = Array.isArray(recordingRows) && recordingRows[0] ? recordingRows[0] : null;
        if (!recording) return null;
        const [stepRows] = await pool.query(
            `SELECT step_order, page_url, step_description, payload_json, recorded_at
             FROM browser_workflow_steps
             WHERE recording_id = ?
             ORDER BY step_order ASC
             LIMIT 300`,
            [forcedRecordingId]
        );
        const route = [];
        for (const row of (Array.isArray(stepRows) ? stepRows : [])) {
            const mapped = buildReplayRouteStepFromRow(row);
            if (mapped) route.push(mapped);
        }
        if (route.length <= 0) return null;
        const finalUrl = String(route[route.length - 1]?.resultUrl || recording.first_url || '').trim();
        return {
            recordingId: String(recording.id),
            taskDescription: String(recording.task_description || '').trim(),
            matchScore: 999,
            startUrl: start || String(recording.first_url || '').trim(),
            target: goalText || String(recording.task_description || '').trim(),
            targetPattern: String(targetPattern || '').trim(),
            finalUrl,
            route
        };
    }
    if (!goalText || !start) return null;

    let startHost = '';
    try {
        startHost = new URL(start).host.toLowerCase();
    } catch {
        startHost = '';
    }
    const words = tokenizeGoal(goalText);
    const queryCandidateRows = async (workspaceId, scopedSourceIdentity = '') => {
        const sourceFilter = String(scopedSourceIdentity || '').trim();
        if (workspaceId) {
            const whereSource = sourceFilter ? ' AND r.extension_session_id = ?' : '';
            const params = sourceFilter
                ? [userId, workspaceId, ...rTenantParams, sourceFilter, REPLAY_CANDIDATE_LIMIT]
                : [userId, workspaceId, ...rTenantParams, REPLAY_CANDIDATE_LIMIT];
            const [rows] = await pool.query(
                `SELECT r.id, r.task_description, r.created_at, r.workspace_id, r.extension_session_id,
                    (SELECT s.page_url FROM browser_workflow_steps s
                     WHERE s.recording_id = r.id ORDER BY s.step_order ASC LIMIT 1) AS first_url
                 FROM browser_workflow_recordings r
                 WHERE r.user_id = ? AND r.workspace_id = ? AND ${rTw}${whereSource}
                 ORDER BY r.created_at DESC
                 LIMIT ?`,
                params
            );
            return Array.isArray(rows) ? rows : [];
        }
        const whereSource = sourceFilter ? ' AND r.extension_session_id = ?' : '';
        const params = sourceFilter
            ? [userId, ...rTenantParams, sourceFilter, REPLAY_CANDIDATE_LIMIT]
            : [userId, ...rTenantParams, REPLAY_CANDIDATE_LIMIT];
        const [rows] = await pool.query(
            `SELECT r.id, r.task_description, r.created_at, r.workspace_id, r.extension_session_id,
                (SELECT s.page_url FROM browser_workflow_steps s
                 WHERE s.recording_id = r.id ORDER BY s.step_order ASC LIMIT 1) AS first_url
             FROM browser_workflow_recordings r
             WHERE r.user_id = ? AND ${rTw}${whereSource}
             ORDER BY r.created_at DESC
             LIMIT ?`,
            params
        );
        return Array.isArray(rows) ? rows : [];
    };
    const primaryCandidates = await queryCandidateRows(ws, source);
    const fallbackCandidates = ws ? await queryCandidateRows('', source) : [];
    if (source && primaryCandidates.length <= 0 && fallbackCandidates.length <= 0) {
        return null;
    }
    const seenIds = new Set();
    const candidates = [...primaryCandidates, ...fallbackCandidates].filter((row) => {
        const id = String(row?.id || '').trim();
        if (!id || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
    });
    const scored = candidates.map((row) => {
        const task = String(row.task_description || '').toLowerCase();
        let tokenHits = 0;
        for (const w of words) {
            if (w && task.includes(w)) tokenHits += 1;
        }
        const overlapRatio = computeTokenOverlap(goalText, task);
        const sourceMatched = source && String(row.extension_session_id || '').trim() === source;
        const entityConflict = hasEntityConflict(goalText, task);
        let score = tokenHits + Math.round(overlapRatio * 10);
        let firstHost = '';
        try {
            if (row.first_url) firstHost = new URL(String(row.first_url)).host.toLowerCase();
        } catch {
            firstHost = '';
        }
        if (startHost && firstHost && startHost === firstHost) score += 8;
        if (sourceMatched) score += 12;
        return { row, score, tokenHits, overlapRatio, sourceMatched, entityConflict };
    });
    scored.sort(
        (a, b) =>
            b.score - a.score
            || new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime()
    );
    const ranked = scored.filter((item) => {
        if (item.entityConflict) return false;
        if (item.sourceMatched) {
            return Number(item.tokenHits || 0) >= 1 || Number(item.overlapRatio || 0) >= 0.12;
        }
        return Number(item.tokenHits || 0) >= REPLAY_CANDIDATE_MIN_TOKEN_HITS
            || Number(item.overlapRatio || 0) >= REPLAY_CANDIDATE_MIN_OVERLAP;
    }).slice(0, REPLAY_ROUTE_EVAL_LIMIT);
    if (ranked.length <= 0) return null;

    let best = null;
    for (const candidate of ranked) {
        const [stepRows] = await pool.query(
            `SELECT step_order, page_url, step_description, payload_json, recorded_at
             FROM browser_workflow_steps
             WHERE recording_id = ?
             ORDER BY step_order ASC
             LIMIT 300`,
            [candidate.row.id]
        );
        const route = [];
        for (const row of (Array.isArray(stepRows) ? stepRows : [])) {
            const mapped = buildReplayRouteStepFromRow(row);
            if (mapped) route.push(mapped);
        }
        if (route.length <= 0) continue;
        const penalty = computeReplayRoutePenalty(route);
        const adjustedScore = Number(candidate.score || 0) - Number(penalty.penalty || 0);
        const entry = {
            row: candidate.row,
            route,
            adjustedScore,
            penalty
        };
        if (!best) {
            best = entry;
            continue;
        }
        const isBetter = adjustedScore > best.adjustedScore
            || (
                adjustedScore === best.adjustedScore
                && new Date(candidate.row.created_at).getTime() > new Date(best.row.created_at).getTime()
            );
        if (isBetter) best = entry;
    }
    if (!best) return null;
    const finalUrl = String(best.route[best.route.length - 1]?.resultUrl || best.row.first_url || '').trim();
    return {
        recordingId: String(best.row.id),
        taskDescription: String(best.row.task_description || '').trim(),
        matchScore: Number(best.adjustedScore || 0),
        startUrl: start,
        target: goalText,
        targetPattern: String(targetPattern || '').trim(),
        finalUrl,
        route: best.route
    };
};

/**
 * Memory hints + best matching saved workflow (same user/workspace) for extension planner context.
 * @param {string|number|null|undefined} userIdRaw
 * @param {{ workspaceId?: string, goal?: string, pageUrl?: string, hintLimit?: number, recordingStepLimit?: number, memorySucceededOnly?: boolean }} [options]
 */
export const buildExtensionPlannerContext = async (userIdRaw, options = {}, tenantId = null) => {
    const userId = resolveUserId(userIdRaw);
    const workspaceId = String(options.workspaceId || '').trim();
    const goal = String(options.goal || '').trim();
    const pageUrl = String(options.pageUrl || '').trim();
    const hintLimit = Math.min(32, Math.max(1, Number(options.hintLimit) || 8));
    const recordingStepLimit = Math.min(40, Math.max(1, Number(options.recordingStepLimit) || 12));

    if (!userId || !workspaceId || !goal) {
        return {
            workspaceId: workspaceId || null,
            goal: goal || null,
            memoryHints: [],
            referenceRecording: null
        };
    }

    let hintsPayload;
    try {
        hintsPayload = await buildMemoryHintsForGoal({
            workspaceId,
            goal,
            callerType: 'browser_extension',
            userId,
            limit: hintLimit,
            succeededOnly: options.memorySucceededOnly !== false
        }, tenantId);
    } catch {
        hintsPayload = { hints: [] };
    }

    let host = '';
    try {
        if (pageUrl) host = new URL(pageUrl).host.toLowerCase();
    } catch {
        host = '';
    }

    const goalLower = goal.toLowerCase();
    const words = goalLower
        .split(/[\s,.;:，。；：]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 3)
        .slice(0, 12);

    const { whereClause: rTw, params: rTenantParams } = tenantWhere(tenantId, 'r');
    const [candidates] = await pool.query(
        `SELECT r.id, r.task_description, r.created_at,
            (SELECT s.page_url FROM browser_workflow_steps s
             WHERE s.recording_id = r.id ORDER BY s.step_order ASC LIMIT 1) AS first_url
         FROM browser_workflow_recordings r
         WHERE r.user_id = ? AND r.workspace_id = ?
           AND ${rTw}
         ORDER BY r.created_at DESC
         LIMIT 40`,
        [userId, workspaceId, ...rTenantParams]
    );
    const list = Array.isArray(candidates) ? candidates : [];
    const scored = list.map((row) => {
        const td = String(row.task_description || '').toLowerCase();
        let score = 0;
        for (const w of words) {
            if (w && td.includes(w)) score += 1;
        }
        let firstHost = '';
        try {
            if (row.first_url) firstHost = new URL(String(row.first_url)).host.toLowerCase();
        } catch {
            firstHost = '';
        }
        if (host && firstHost && host === firstHost) score += 5;
        return { row, score };
    });
    scored.sort(
        (a, b) =>
            b.score - a.score || new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime()
    );

    const top = scored[0];
    let referenceRecording = null;
    if (top && top.score > 0) {
        const [stepRows] = await pool.query(
            `SELECT step_order, page_url, step_description, recorded_at
         FROM browser_workflow_steps
         WHERE recording_id = ?
         ORDER BY step_order ASC
         LIMIT ?`,
            [top.row.id, recordingStepLimit]
        );
        referenceRecording = {
            id: top.row.id,
            taskDescription: top.row.task_description,
            matchScore: top.score,
            steps: (Array.isArray(stepRows) ? stepRows : []).map((s) => ({
                stepOrder: Number(s.step_order),
                pageUrl: s.page_url,
                stepDescription: s.step_description,
                recordedAt: toIsoUtcOrNull(s.recorded_at)
            }))
        };
    }

    return {
        workspaceId,
        goal,
        memoryHints: Array.isArray(hintsPayload?.hints) ? hintsPayload.hints : [],
        referenceRecording
    };
};
