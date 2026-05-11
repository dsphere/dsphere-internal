import { randomUUID } from 'crypto';
import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';
import fetch from 'node-fetch';
import * as webCliRelayService from '../dsphere_cli/webcli/webCliRelay.service.js';
import * as browserWorkflowRecordingService from '../dsphere_cli/extension/browserWorkflowRecording.service.js';
import { requireTenantId } from '../../utils/tenantScope.js';

// Cron: scheduleCron('0 2 * * *', ...) - 每天 2:00 QA 清理任务
// Workday check: isWorkday() - 不区分工作日

const logger = {
  info: (...args) => console.log('[qa:service]', ...args),
  debug: (...args) => console.debug('[qa:service]', ...args),
  warn: (...args) => console.warn('[qa:service]', ...args),
};
logger.error = (...args) => console.error('[qa:service]', ...args);
import {
    QA_INVENTORY_EXECUTED_CASE_REQUIRED_STATUSES,
    QA_INVENTORY_LINKED_CASE_REQUIRED_STATUSES,
    QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES,
    QA_INVENTORY_VALIDATION_ERRORS,
    countExecutedLinkedCases,
    isInventoryTransitionAllowed,
    normalizeInventoryStatus
} from '../../shared/qaLifecycle.js';

const parseJsonArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const normalizeWorkflowFilterOverrideValue = (value, { forStorage = false } = {}) => {
    if (value == null) return null;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const str = String(value).trim();
    if (!str) return null;
    return forStorage ? str.slice(0, 500) : str;
};

const normalizeWorkflowFilterParamOverrides = (value, { forStorage = false } = {}) => {
    const rows = parseJsonArray(value);
    const limit = forStorage ? 200 : 500;
    return rows
        .map((entry) => {
            const recordingId = String(entry?.recordingId || '').trim().slice(0, 64);
            const paramId = String(entry?.paramId || '').trim().slice(0, 128);
            if (!recordingId || !paramId) return null;
            const normalizedValue = normalizeWorkflowFilterOverrideValue(entry?.value, { forStorage });
            if (normalizedValue == null) return null;
            const updatedAt = String(entry?.updatedAt || '').trim().slice(0, 64);
            return {
                recordingId,
                paramId,
                value: normalizedValue,
                ...(updatedAt ? { updatedAt } : {})
            };
        })
        .filter(Boolean)
        .slice(0, limit);
};

const normalizeReplayRouteStepOverrides = (value, { forStorage = false } = {}) => {
    const rows = parseJsonArray(value);
    const limit = forStorage ? 200 : 500;
    return rows
        .map((entry) => {
            const recordingId = String(entry?.recordingId || '').trim().slice(0, 64);
            const stepId = String(entry?.stepId || '').trim().slice(0, 128);
            const stepOrder = Number.isFinite(Number(entry?.stepOrder))
                ? Math.max(1, Math.floor(Number(entry.stepOrder)))
                : undefined;
            const description = String(entry?.description || '').trim().slice(0, 500);
            const deleted = entry?.deleted === true;
            if (!recordingId) return null;
            if (!stepId && stepOrder == null) return null;
            if (!description && !deleted) return null;
            return {
                recordingId,
                ...(stepId ? { stepId } : {}),
                ...(stepOrder != null ? { stepOrder } : {}),
                ...(description ? { description } : {}),
                ...(deleted ? { deleted: true } : {}),
                ...(String(entry?.updatedAt || '').trim()
                    ? { updatedAt: String(entry.updatedAt).trim().slice(0, 64) }
                    : {})
            };
        })
        .filter(Boolean)
        .slice(0, limit);
};

const ASSERTION_RULE_LIMIT = 80;
const ASSERTION_EXPECTED_MAX_LEN = 500;
const ASSERTION_MARKER = 'DSPHERE_ASSERTION_REPORT_JSON=';
let qaInventoryEnvironmentColumnExists = null;
let qaTestCasesCaseNotesColumnExists = null;
let qaArchiveItemsCaseNotesColumnExists = null;
let qaArchiveModulesTableExists = null;

const requireQaTenantId = (tenantId, operation) => requireTenantId(tenantId, `qa.service.${operation}`);

const checkQaInventoryEnvironmentColumn = async () => {
    if (qaInventoryEnvironmentColumnExists != null) {
        return qaInventoryEnvironmentColumnExists;
    }
    try {
        const [rows] = await pool.query(
            `
            SELECT 1
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'qa_test_inventories'
              AND COLUMN_NAME = 'environment_id'
            LIMIT 1
            `
        );
        qaInventoryEnvironmentColumnExists = rows.length > 0;
    } catch {
        qaInventoryEnvironmentColumnExists = false;
    }
    return qaInventoryEnvironmentColumnExists;
};

const checkQaTestCasesCaseNotesColumn = async () => {
    if (qaTestCasesCaseNotesColumnExists != null) {
        return qaTestCasesCaseNotesColumnExists;
    }
    try {
        const [rows] = await pool.query(
            `
            SELECT 1
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'qa_test_cases'
              AND COLUMN_NAME = 'case_notes'
            LIMIT 1
            `
        );
        qaTestCasesCaseNotesColumnExists = rows.length > 0;
    } catch {
        qaTestCasesCaseNotesColumnExists = false;
    }
    return qaTestCasesCaseNotesColumnExists;
};

const checkQaArchiveItemsCaseNotesColumn = async () => {
    if (qaArchiveItemsCaseNotesColumnExists != null) {
        return qaArchiveItemsCaseNotesColumnExists;
    }
    try {
        const [rows] = await pool.query(
            `
            SELECT 1
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'qa_test_case_archive_items'
              AND COLUMN_NAME = 'case_notes'
            LIMIT 1
            `
        );
        qaArchiveItemsCaseNotesColumnExists = rows.length > 0;
    } catch {
        qaArchiveItemsCaseNotesColumnExists = false;
    }
    return qaArchiveItemsCaseNotesColumnExists;
};

const checkQaArchiveModulesTable = async () => {
    if (qaArchiveModulesTableExists != null) {
        return qaArchiveModulesTableExists;
    }
    try {
        const [rows] = await pool.query(
            `
            SELECT 1
            FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'qa_test_case_archive_modules'
            LIMIT 1
            `
        );
        qaArchiveModulesTableExists = rows.length > 0;
    } catch {
        qaArchiveModulesTableExists = false;
    }
    return qaArchiveModulesTableExists;
};

const normalizeReplayAssertionRule = (raw = {}) => {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id || '').trim().slice(0, 80);
    const typeRaw = String(raw.type || '').trim();
    if (!id || !['url', 'title', 'networkFingerprint', 'domText', 'database'].includes(typeRaw)) return null;
    const operatorRaw = String(raw.operator || '').trim();
    const operator = ['equals', 'includes', 'regex', 'gte'].includes(operatorRaw)
        ? operatorRaw
        : undefined;
    const required = typeof raw.required === 'boolean' ? raw.required : undefined;
    const timeoutMs = Number.isFinite(Number(raw.timeoutMs))
        ? Math.max(0, Math.min(120000, Math.floor(Number(raw.timeoutMs))))
        : undefined;
    const selector = String(raw.selector || '').trim().slice(0, 240) || undefined;
    const method = String(raw.method || '').trim().toUpperCase().slice(0, 12) || undefined;
    const urlPattern = String(raw.urlPattern || '').trim().slice(0, 240) || undefined;
    const statusClassRaw = String(raw.statusClass || '').trim().toLowerCase();
    const statusClass = ['1xx', '2xx', '3xx', '4xx', '5xx'].includes(statusClassRaw)
        ? statusClassRaw
        : undefined;
    const minCount = Number.isFinite(Number(raw.minCount))
        ? Math.max(1, Math.min(10, Math.floor(Number(raw.minCount))))
        : undefined;
    const dbTypeRaw = String(raw.dbType || '').trim().toLowerCase();
    const dbType = ['mysql', 'postgres', 'mssql', 'sqlite'].includes(dbTypeRaw)
        ? dbTypeRaw
        : undefined;
    const databaseLink = String(raw.databaseLink || '').trim().slice(0, 1024) || undefined;
    const dbCredentialRef = String(raw.dbCredentialRef || '').trim().slice(0, 200) || undefined;
    const query = String(raw.query || '').trim().slice(0, 4000) || undefined;
    const resultModeRaw = String(raw.resultMode || '').trim();
    const resultMode = ['rowCount', 'scalar', 'exists'].includes(resultModeRaw)
        ? resultModeRaw
        : undefined;
    const resultPath = String(raw.resultPath || '').trim().slice(0, 120) || undefined;
    const dbCredential = raw.dbCredential && typeof raw.dbCredential === 'object' && !Array.isArray(raw.dbCredential)
        ? {
            username: String(raw.dbCredential.username || '').trim().slice(0, 120) || undefined,
            password: String(raw.dbCredential.password || '').trim().slice(0, 240) || undefined
        }
        : undefined;
    let expected;
    if (typeof raw.expected === 'number' && Number.isFinite(raw.expected)) expected = raw.expected;
    else if (raw.expected != null) {
        const text = String(raw.expected).trim().slice(0, ASSERTION_EXPECTED_MAX_LEN);
        if (text) expected = text;
    }
    return {
        id,
        type: typeRaw,
        ...(operator ? { operator } : {}),
        ...(expected !== undefined ? { expected } : {}),
        ...(required !== undefined ? { required } : {}),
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
    };
};

const normalizeReplayAssertionOverrides = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const rawAssertions = Array.isArray(value.assertions) ? value.assertions : [];
    const assertions = rawAssertions
        .map((entry) => normalizeReplayAssertionRule(entry))
        .filter(Boolean)
        .slice(0, ASSERTION_RULE_LIMIT);
    if (assertions.length <= 0) return undefined;
    return {
        assertionsVersion: 1,
        assertions
    };
};

const mergeReplayAssertionBundles = (recordingDefaults, overrides) => {
    const merged = new Map();
    const defaults = normalizeReplayAssertionOverrides(recordingDefaults)?.assertions || [];
    const next = normalizeReplayAssertionOverrides(overrides)?.assertions || [];
    defaults.forEach((rule) => merged.set(rule.id, rule));
    next.forEach((rule) => merged.set(rule.id, rule));
    if (merged.size <= 0) return undefined;
    return {
        assertionsVersion: 1,
        assertions: Array.from(merged.values())
    };
};

const extractRecordingAssertionDefaults = (recording = {}) => {
    const byId = new Map();
    for (const step of (Array.isArray(recording.steps) ? recording.steps : [])) {
        const payload = step?.payload && typeof step.payload === 'object' ? step.payload : null;
        const replayRoute = payload?.navigatorReplay?.routeStep && typeof payload.navigatorReplay.routeStep === 'object'
            ? payload.navigatorReplay.routeStep
            : null;
        const rawAssertions = Array.isArray(replayRoute?.assertions) ? replayRoute.assertions : [];
        for (const raw of rawAssertions) {
            const normalized = normalizeReplayAssertionRule(raw);
            if (normalized) byId.set(normalized.id, normalized);
        }
    }
    if (byId.size <= 0) return undefined;
    return {
        assertionsVersion: 1,
        assertions: Array.from(byId.values()).slice(0, ASSERTION_RULE_LIMIT)
    };
};

const parseAssertionReportFromText = (text = '') => {
    const source = String(text || '');
    if (!source) return null;
    const markerIndex = source.lastIndexOf(ASSERTION_MARKER);
    if (markerIndex < 0) return null;
    const encoded = source.slice(markerIndex + ASSERTION_MARKER.length).split(/\r?\n/, 1)[0].trim();
    if (!encoded) return null;
    try {
        const decoded = Buffer.from(encoded, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded);
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed;
    } catch {
        return null;
    }
};


const parseApplicablePhase = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((x) => String(x)).filter(Boolean);
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
        } catch {}
        const trimmed = value.trim();
        return trimmed ? [trimmed] : [];
    }
    return [];
};

const serializeApplicablePhase = (value) => {
    const rows = parseApplicablePhase(value);
    return rows.length ? JSON.stringify(rows) : null;
};

const parseTestSteps = (value) => {
    const rows = parseJsonArray(value);
    return rows.map((row, index) => ({
        ...(() => {
            const workflowRecordings = parseJsonArray(row?.workflowRecordings).map((entry) => ({
                recordingId: String(entry?.recordingId || '').trim(),
                taskDescription: String(entry?.taskDescription || '').trim(),
                recordedAt: String(entry?.recordedAt || '').trim(),
                linkedAt: String(entry?.linkedAt || '').trim()
            })).filter((entry) => entry.recordingId);
            const workflowFilterParamOverrides = normalizeWorkflowFilterParamOverrides(
                row?.workflowFilterParamOverrides,
                { forStorage: false }
            );
            const workflowAssertionOverrides = normalizeReplayAssertionOverrides(
                row?.workflowAssertionOverrides
            );
            const workflowRouteStepOverrides = normalizeReplayRouteStepOverrides(
                row?.workflowRouteStepOverrides,
                { forStorage: false }
            );
            const activeWorkflowRecordingIdRaw = String(row?.activeWorkflowRecordingId || '').trim();
            const activeWorkflowRecordingId = activeWorkflowRecordingIdRaw
                && workflowRecordings.some((entry) => entry.recordingId === activeWorkflowRecordingIdRaw)
                ? activeWorkflowRecordingIdRaw
                : String(workflowRecordings[0]?.recordingId || '');
            return {
                workflowRecordings,
                activeWorkflowRecordingId,
                workflowFilterParamOverrides,
                ...(workflowAssertionOverrides ? { workflowAssertionOverrides } : {}),
                ...(workflowRouteStepOverrides.length > 0 ? { workflowRouteStepOverrides } : {})
            };
        })(),
        stepNumber: Number(row?.stepNumber || index + 1),
        stepDescription: String(row?.stepDescription || ''),
        expectedResult: String(row?.expectedResult || ''),
        notes: String(row?.notes || ''),
        targetPageUrl: String(row?.targetPageUrl || ''),
        targetHtmlFileName: String(row?.targetHtmlFileName || ''),
        targetHtmlFileUrl: String(row?.targetHtmlFileUrl || ''),
        targetHtmlFilePath: String(row?.targetHtmlFilePath || ''),
        targetHtmlContent: String(row?.targetHtmlContent || ''),
        automationScriptFileName: String(row?.automationScriptFileName || ''),
        automationScriptFileUrl: String(row?.automationScriptFileUrl || ''),
        automationScriptFilePath: String(row?.automationScriptFilePath || ''),
        automationScriptCode: String(row?.automationScriptCode || '')
    }));
};

const parseJsonObject = (value) => {
    if (!value) return {};
    if (typeof value === 'object' && !Array.isArray(value)) return value;
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

const INVENTORY_REPLAY_WORKFLOWS_META_KEY = '__inventoryReplayWorkflows__';

const normalizeInventoryReplayWorkflowEntry = (value = {}) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const id = String(value.id || '').trim().slice(0, 64);
    const title = String(value.title || '').trim().slice(0, 300);
    if (!id || !title) return null;
    const subtitle = String(value.subtitle || '').trim().slice(0, 120);
    const statusRaw = String(value.status || '').trim().toLowerCase();
    const status = ['running', 'failed', 'succeeded'].includes(statusRaw) ? statusRaw : 'running';
    const toCount = (raw) => (Number.isFinite(Number(raw)) ? Math.max(0, Math.floor(Number(raw))) : undefined);
    const completedCount = toCount(value.completedCount);
    const totalCount = toCount(value.totalCount);
    const queuedCount = toCount(value.queuedCount);
    const runningCount = toCount(value.runningCount);
    const failedCount = toCount(value.failedCount);
    const message = String(value.message || '').trim().slice(0, 2000);
    return {
        id,
        title,
        ...(subtitle ? { subtitle } : {}),
        status,
        ...(completedCount != null ? { completedCount } : {}),
        ...(totalCount != null ? { totalCount } : {}),
        ...(queuedCount != null ? { queuedCount } : {}),
        ...(runningCount != null ? { runningCount } : {}),
        ...(failedCount != null ? { failedCount } : {}),
        ...(message ? { message } : {})
    };
};

const normalizeInventoryReplayWorkflows = (value) => {
    const rows = parseJsonArray(value);
    return rows
        .map((workflow) => {
            if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) return null;
            const id = String(workflow.id || '').trim().slice(0, 64);
            const modeRaw = String(workflow.mode || '').trim();
            const mode = modeRaw === 'multiple' ? 'multiple' : 'single';
            const title = String(workflow.title || '').trim().slice(0, 300);
            const startedAt = String(workflow.startedAt || '').trim().slice(0, 64);
            if (!id || !title || !startedAt) return null;
            const endedAtRaw = String(workflow.endedAt || '').trim();
            const endedAt = endedAtRaw ? endedAtRaw.slice(0, 64) : null;
            const statusRaw = String(workflow.status || '').trim().toLowerCase();
            const status = ['running', 'finished', 'canceled'].includes(statusRaw) ? statusRaw : 'running';
            const toCount = (raw) => (Number.isFinite(Number(raw)) ? Math.max(0, Math.floor(Number(raw))) : 0);
            const caseCount = toCount(workflow.caseCount);
            const passedCount = toCount(workflow.passedCount);
            const failedCount = toCount(workflow.failedCount);
            const executedByName = String(workflow.executedByName || '').trim().slice(0, 120);
            const executedByAvatarUrl = String(workflow.executedByAvatarUrl || '').trim().slice(0, 1000);
            const relayClientRequestIds = parseJsonArray(workflow.relayClientRequestIds)
                .map((entry) => String(entry || '').trim().slice(0, 64))
                .filter(Boolean)
                .slice(0, 1000);
            const entries = parseJsonArray(workflow.entries)
                .map((entry) => normalizeInventoryReplayWorkflowEntry(entry))
                .filter(Boolean)
                .slice(0, 1000);
            return {
                id,
                mode,
                title,
                startedAt,
                endedAt,
                status,
                caseCount,
                passedCount,
                failedCount,
                ...(executedByName ? { executedByName } : {}),
                ...(executedByAvatarUrl ? { executedByAvatarUrl } : {}),
                relayClientRequestIds,
                entries
            };
        })
        .filter(Boolean)
        .slice(0, 1000);
};

const splitInventoryResultsAndReplayWorkflows = (value) => {
    const source = parseJsonObject(value);
    const replayWorkflows = normalizeInventoryReplayWorkflows(source[INVENTORY_REPLAY_WORKFLOWS_META_KEY]);
    const cleanResults = Object.fromEntries(
        Object.entries(source).filter(([key]) => key !== INVENTORY_REPLAY_WORKFLOWS_META_KEY)
    );
    return { cleanResults, replayWorkflows };
};

const mergeInventoryResultsWithReplayWorkflows = (inventoryResults, replayWorkflows) => {
    const normalizedResults = parseJsonObject(inventoryResults);
    const normalizedReplayWorkflows = normalizeInventoryReplayWorkflows(replayWorkflows);
    return {
        ...normalizedResults,
        [INVENTORY_REPLAY_WORKFLOWS_META_KEY]: normalizedReplayWorkflows
    };
};

const withExecutorIdentity = (inventoryResults, actorUserId) => {
    const normalizedActorId = actorUserId != null ? String(actorUserId).trim() : '';
    if (!normalizedActorId) return inventoryResults;
    const next = {};
    for (const [caseId, resultValue] of Object.entries(inventoryResults || {})) {
        if (!resultValue || typeof resultValue !== 'object' || Array.isArray(resultValue)) {
            next[caseId] = resultValue;
            continue;
        }
        const result = String(resultValue.result || '').toLowerCase();
        if (!result || result === 'ignore') {
            next[caseId] = resultValue;
            continue;
        }
        next[caseId] = {
            ...resultValue,
            executedBy: String(resultValue.executedBy || '').trim() || normalizedActorId
        };
    }
    return next;
};

const parseQaResourceMenuRefFromRow = (value) => {
    if (value == null || value === '') return null;
    let o = value;
    if (typeof value === 'string') {
        try {
            o = JSON.parse(value);
        } catch {
            return null;
        }
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (o.v !== 1) return null;
    return o;
};

const sanitizeQaResourceMenuRefForStorage = (value) => {
    if (value == null) return null;
    const raw = typeof value === 'string' ? (() => {
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    })() : value;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const resourceVersionId = String(raw.resourceVersionId || '').trim().slice(0, 64);
    if (!resourceVersionId) return null;
    const domain = raw.domain === 'menu' || raw.domain === 'strategy' ? raw.domain : null;
    if (!domain) return null;
    if (!Array.isArray(raw.segments)) return null;
    const segments = raw.segments.slice(0, 8).map((s) => ({
        uid: String(s?.uid || '').trim().slice(0, 200),
        name: String(s?.name || '').trim().slice(0, 200)
    })).filter((s) => s.uid);
    if (segments.length === 0) return null;
    const versionLabel = String(raw.versionLabel || '').trim().slice(0, 200);
    const out = { v: 1, resourceVersionId, domain, segments };
    if (versionLabel) out.versionLabel = versionLabel;
    return out;
};

const buildQaModulePathFromResourceRef = (ref) => {
    if (!ref || ref.v !== 1 || !Array.isArray(ref.segments)) return '';
    const segNames = ref.segments.map((s) => String(s?.name || '').trim()).filter(Boolean);
    // Display only business menu hierarchy (no version / menu-strategy prefix).
    return segNames.join(' / ');
};

const parseMenuRootsForArchive = (raw) => {
    if (raw == null) return [];
    let value = raw;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return [];
        try {
            value = JSON.parse(trimmed);
        } catch {
            return [];
        }
    }
    if (Array.isArray(value)) return value;
    if (typeof value !== 'object') return [];
    const obj = value;
    for (const key of ['menu', 'menus', 'menuMap', 'menu_json', 'data', 'payload']) {
        if (obj[key] != null) {
            const nested = parseMenuRootsForArchive(obj[key]);
            if (nested.length > 0) return nested;
        }
    }
    if (typeof obj.name === 'string' || typeof obj.uid === 'string' || Array.isArray(obj.children)) {
        return [obj];
    }
    return Object.values(obj).filter((node) => node && typeof node === 'object');
};

const getMenuNodeUidForArchive = (node) => String(node?.uid ?? node?.id ?? node?.code ?? '').trim();

const getMenuNodeNameForArchive = (node) => {
    const value = node?.name ?? node?.title ?? node?.label ?? node?.code ?? node?.uid;
    return String(value || '').trim();
};

const flattenArchiveModulesFromMenuJson = (menuJson) => {
    const roots = parseMenuRootsForArchive(menuJson);
    if (!Array.isArray(roots) || roots.length <= 0) return [];
    const rows = [];
    const walk = (node, parent, sortOrder) => {
        if (!node || typeof node !== 'object') return;
        const moduleName = getMenuNodeNameForArchive(node);
        if (!moduleName) return;
        const modulePath = parent ? `${parent.modulePath} / ${moduleName}` : moduleName;
        const moduleKey = `path:${modulePath}`;
        const moduleUid = getMenuNodeUidForArchive(node) || null;
        rows.push({
            moduleKey,
            moduleUid,
            moduleName,
            modulePath,
            parentModuleKey: parent ? parent.moduleKey : null,
            depth: parent ? parent.depth + 1 : 0,
            sortOrder
        });
        const children = Array.isArray(node.children) ? node.children : [];
        children.forEach((child, index) => walk(child, {
            moduleKey,
            modulePath,
            depth: parent ? parent.depth + 1 : 0
        }, index));
    };
    roots.forEach((root, index) => walk(root, null, index));
    return rows;
};

const flattenArchiveModulesFromQaModules = (rows) => {
    const list = Array.isArray(rows) ? rows : [];
    if (list.length <= 0) return [];
    const byParent = new Map();
    list.forEach((row) => {
        const parentId = row?.parent_id ? String(row.parent_id) : '__ROOT__';
        const group = byParent.get(parentId) || [];
        group.push(row);
        byParent.set(parentId, group);
    });
    const out = [];
    const walk = (parentId, parent, depth) => {
        const key = parentId ? String(parentId) : '__ROOT__';
        const group = byParent.get(key) || [];
        group.sort((a, b) => {
            const orderA = Number(a?.sort_order ?? 0);
            const orderB = Number(b?.sort_order ?? 0);
            if (orderA !== orderB) return orderA - orderB;
            return String(a?.name || '').localeCompare(String(b?.name || ''));
        });
        group.forEach((row, index) => {
            const moduleName = String(row?.name || '').trim();
            if (!moduleName) return;
            const modulePath = parent ? `${parent.modulePath} / ${moduleName}` : moduleName;
            const moduleKey = `path:${modulePath}`;
            out.push({
                moduleKey,
                moduleUid: row?.source_uid ? String(row.source_uid) : null,
                moduleName,
                modulePath,
                parentModuleKey: parent ? parent.moduleKey : null,
                depth,
                sortOrder: index
            });
            walk(row?.id ? String(row.id) : null, { moduleKey, modulePath }, depth + 1);
        });
    };
    walk(null, null, 0);
    return out;
};

const parseAutomationScript = (value) => {
    const data = parseJsonObject(value);
    return {
        fileName: String(data?.fileName || ''),
        fileUrl: String(data?.fileUrl || ''),
        filePath: String(data?.filePath || ''),
        script: String(data?.script || ''),
        modelProvider: String(data?.modelProvider || ''),
        modelName: String(data?.modelName || ''),
        generatedAt: data?.generatedAt ? String(data.generatedAt) : ''
    };
};

const sanitizeAutomationScriptForStorage = (value) => {
    const data = parseJsonObject(value);
    return {
        fileName: String(data?.fileName || ''),
        fileUrl: String(data?.fileUrl || ''),
        filePath: String(data?.filePath || ''),
        // Keep script content out of DB; path/url is source of truth.
        script: '',
        modelProvider: String(data?.modelProvider || ''),
        modelName: String(data?.modelName || ''),
        generatedAt: data?.generatedAt ? String(data.generatedAt) : ''
    };
};

const sanitizeTestStepsForStorage = (value) => {
    const rows = parseJsonArray(value);
    return rows.map((row, index) => ({
        ...(() => {
            const workflowRecordings = parseJsonArray(row?.workflowRecordings).map((entry) => ({
                recordingId: String(entry?.recordingId || '').trim(),
                taskDescription: String(entry?.taskDescription || '').trim().slice(0, 500),
                recordedAt: String(entry?.recordedAt || '').trim().slice(0, 64),
                linkedAt: String(entry?.linkedAt || '').trim().slice(0, 64)
            })).filter((entry) => entry.recordingId).slice(0, 20);
            const workflowFilterParamOverrides = normalizeWorkflowFilterParamOverrides(
                row?.workflowFilterParamOverrides,
                { forStorage: true }
            );
            const workflowAssertionOverrides = normalizeReplayAssertionOverrides(
                row?.workflowAssertionOverrides
            );
            const workflowRouteStepOverrides = normalizeReplayRouteStepOverrides(
                row?.workflowRouteStepOverrides,
                { forStorage: true }
            );
            const activeWorkflowRecordingIdRaw = String(row?.activeWorkflowRecordingId || '').trim().slice(0, 64);
            const activeWorkflowRecordingId = activeWorkflowRecordingIdRaw
                && workflowRecordings.some((entry) => entry.recordingId === activeWorkflowRecordingIdRaw)
                ? activeWorkflowRecordingIdRaw
                : String(workflowRecordings[0]?.recordingId || '');
            return {
                workflowRecordings,
                activeWorkflowRecordingId,
                workflowFilterParamOverrides,
                ...(workflowAssertionOverrides ? { workflowAssertionOverrides } : {}),
                ...(workflowRouteStepOverrides.length > 0 ? { workflowRouteStepOverrides } : {})
            };
        })(),
        stepNumber: Number(row?.stepNumber || index + 1),
        stepDescription: String(row?.stepDescription || ''),
        expectedResult: String(row?.expectedResult || ''),
        notes: String(row?.notes || ''),
        targetPageUrl: String(row?.targetPageUrl || ''),
        targetHtmlFileName: String(row?.targetHtmlFileName || ''),
        targetHtmlFileUrl: String(row?.targetHtmlFileUrl || ''),
        targetHtmlFilePath: String(row?.targetHtmlFilePath || ''),
        targetHtmlContent: String(row?.targetHtmlContent || ''),
        automationScriptFileName: String(row?.automationScriptFileName || ''),
        automationScriptFileUrl: String(row?.automationScriptFileUrl || ''),
        automationScriptFilePath: String(row?.automationScriptFilePath || ''),
        // Keep script content out of DB; path/url is source of truth.
        automationScriptCode: ''
    }));
};

const parseJsonSafe = (value) => {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
};

const _fetchPageHtmlBestEffort = async (url) => {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) return '';
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const response = await fetch(parsed.toString(), {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': 'dsphere-qa-bot/1.0',
                Accept: 'text/html,application/xhtml+xml,*/*;q=0.8'
            }
        });
        clearTimeout(timeout);
        if (!response.ok) return '';
        const body = await response.text();
        return String(body || '').trim();
    } catch {
        return '';
    }
};

const toDateOnly = (value) => {
    if (!value) return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        return value.toISOString().slice(0, 10);
    }
    const str = String(value).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const date = new Date(str);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
};

const SCHEDULE_REQUIRED_STATUSES = new Set(QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES);
const LINKED_CASE_REQUIRED_STATUSES = new Set(QA_INVENTORY_LINKED_CASE_REQUIRED_STATUSES);
const EXECUTED_CASE_REQUIRED_STATUSES = new Set(QA_INVENTORY_EXECUTED_CASE_REQUIRED_STATUSES);
const QA_ENVIRONMENT_TYPES = new Set(['dsphere workspace', 'database']);
const QA_ENVIRONMENT_STATUSES = new Set(['usable', 'abandon', 'frozen', 'invalid']);

const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const quoteCliArg = (value) => JSON.stringify(String(value || ''));

const normalizeRelayClientRequestId = (value, prefix = 'qa-step') => {
    const provided = String(value || '').trim();
    if (provided) return provided.slice(0, 64);
    return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 24)}`.slice(0, 64);
};

const normalizeEnvironmentType = (value) => String(value || '').trim().toLowerCase();
const normalizeEnvironmentStatus = (value) => String(value || '').trim().toLowerCase();

const normalizeStringArray = (value) => Array.from(
    new Set(parseJsonArray(value).map((x) => String(x).trim()).filter(Boolean))
);

const validateInventoryLifecycle = ({
    previousStatus = 'Draft',
    nextStatus = 'Draft',
    startDate = null,
    endDate = null,
    iteration = null,
    assignedTo = null,
    linkedTestCaseIds = [],
    inventoryTestCaseResults = {}
}) => {
    const fromStatus = normalizeInventoryStatus(previousStatus);
    const toStatus = normalizeInventoryStatus(nextStatus);
    if (!isInventoryTransitionAllowed(fromStatus, toStatus)) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.invalidTransition);
    }

    if (startDate && endDate && String(endDate) < String(startDate)) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.invalidDateRange);
    }

    if (toStatus !== 'Draft' && !assignedTo) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireOwner);
    }

    if (SCHEDULE_REQUIRED_STATUSES.has(toStatus) && (!startDate || !endDate || !String(iteration || '').trim())) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireSchedule);
    }

    if (LINKED_CASE_REQUIRED_STATUSES.has(toStatus) && linkedTestCaseIds.length <= 0) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireLinkedCases);
    }

    if (EXECUTED_CASE_REQUIRED_STATUSES.has(toStatus) && countExecutedLinkedCases(linkedTestCaseIds, inventoryTestCaseResults) <= 0) {
        throw new Error(QA_INVENTORY_VALIDATION_ERRORS.requireExecutedCases);
    }
};

const normalizeRow = (row) => ({
    id: row.id,
    caseNo: row.case_no ?? null,
    title: row.title,
    expections: row.expections ?? row.description ?? '',
    priority: row.priority || 'Level 3',
    caseStatus: row.case_status || 'PendingReview',
    productLineId: row.product_line_id || null,
    productPage: row.product_page || null,
    featureName: row.feature_name || null,
    qaModuleId: row.qa_module_id || null,
    qaModuleName: row.qa_module_name || null,
    qaResourceMenuRef: parseQaResourceMenuRefFromRow(row.qa_resource_menu_ref),
    testCaseType: row.test_case_type || 'Unit Testing',
    applicablePhase: parseApplicablePhase(row.applicable_phase),
    productRequirementId: row.product_requirement_id || null,
    preconditions: row.preconditions || '',
    caseNotes: row.case_notes || '',
    testSteps: parseTestSteps(row.test_steps),
    automationScript: parseAutomationScript(row.automation_script),
    tags: parseJsonArray(row.tags),
    linkedProductRequirementIds: parseJsonArray(row.linked_product_requirement_ids),
    linkedRdTaskIds: parseJsonArray(row.linked_rd_task_ids),
    linkedTicketIds: parseJsonArray(row.linked_ticket_ids),
    createdBy: row.created_by != null ? String(row.created_by) : null,
    createdByName: row.created_by_name || null,
    assignedTo: row.owner_id != null ? String(row.owner_id) : null,
    assignedToName: row.owner_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const enrichModulePaths = async (pool, normalizedRows, tenantId) => {
    for (const row of normalizedRows) {
        if (!row.qaModulePath && row.qaResourceMenuRef) {
            const p = buildQaModulePathFromResourceRef(row.qaResourceMenuRef);
            if (p) row.qaModulePath = p;
        }
    }
    const moduleIds = [...new Set(
        normalizedRows
            .filter((r) => r.qaModuleId && !r.qaModulePath)
            .map((r) => r.qaModuleId)
    )];
    if (moduleIds.length > 0) {
        const placeholders = moduleIds.map(() => '?').join(',');
        const [allModules] = await pool.query(
            `SELECT id, name, parent_id FROM qa_modules WHERE product_line_id IN (
                SELECT DISTINCT product_line_id FROM qa_modules WHERE id IN (${placeholders})
            ) AND tenant_id = ?`,
            [...moduleIds, tenantId]
        );
        const moduleMap = new Map(allModules.map(m => [m.id, m]));
        const buildPath = (moduleId) => {
            const parts = [];
            let cur = moduleMap.get(moduleId);
            while (cur) {
                parts.unshift(cur.name);
                cur = cur.parent_id ? moduleMap.get(cur.parent_id) : null;
            }
            return parts.join(' / ');
        };
        for (const row of normalizedRows) {
            if (row.qaModuleId && !row.qaModulePath) {
                row.qaModulePath = buildPath(row.qaModuleId);
            }
        }
    }
    return normalizedRows;
};

const normalizeRunRow = (row) => ({
    id: row.id,
    testCaseId: row.test_case_id,
    testCaseTitle: row.test_case_title || null,
    jobName: row.job_name || null,
    inventoryId: row.inventory_id || null,
    scriptSourceType: row.script_source_type || 'case',
    scriptStepNumber: row.script_step_number || null,
    scriptFilePath: row.script_file_path || null,
    status: row.status || 'queued',
    resultSummary: parseJsonSafe(row.result_summary) || row.result_summary || null,
    runnerAgentId: row.runner_agent_id || null,
    createdBy: row.created_by != null ? String(row.created_by) : null,
    startedAt: row.started_at || null,
    endedAt: row.ended_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const normalizeRunArtifactRow = (row) => ({
    id: row.id,
    runId: row.run_id,
    artifactType: row.artifact_type,
    fileName: row.file_name,
    filePath: row.file_path || null,
    fileUrl: row.file_url || null,
    sizeBytes: row.size_bytes != null ? Number(row.size_bytes) : null,
    createdAt: row.created_at || null
});

const normalizeInventoryRow = (row, memberNameMap = new Map()) => {
    const involvedMemberIds = parseJsonArray(row.involved_member_ids).map((x) => String(x));
    const involvedMemberNames = involvedMemberIds
        .map((memberId) => memberNameMap.get(String(memberId)))
        .filter(Boolean);
    const { cleanResults, replayWorkflows } = splitInventoryResultsAndReplayWorkflows(row.test_case_results);
    return {
        id: row.id,
        title: row.name,
        productLineId: row.product_line_id || null,
        productLineName: row.product_line_name || null,
        environmentId: row.environment_id || null,
        environmentName: row.environment_name || null,
        startDate: toDateOnly(row.start_date),
        endDate: toDateOnly(row.end_date),
        iteration: row.iteration || null,
        status: row.status || 'Draft',
        assignedTo: row.owner_id != null ? String(row.owner_id) : null,
        assignedToName: row.owner_name || null,
        involvedMemberIds,
        involvedMembers: involvedMemberNames,
        involvedMemberNames,
        linkedTestCaseIds: parseJsonArray(row.linked_test_case_ids).map((x) => String(x)),
        inventoryTestCaseExecutionTimes: parseJsonObject(row.test_case_execution_times),
        inventoryTestCaseResults: cleanResults,
        replayWorkflows,
        createdBy: row.created_by != null ? String(row.created_by) : null,
        createdByName: row.created_by_name || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

const getMemberNameMap = async (rows) => {
    const allMemberIds = Array.from(new Set(
        rows.flatMap((row) => parseJsonArray(row.involved_member_ids).map((x) => String(x)))
    ));
    if (allMemberIds.length === 0) return new Map();
    const memberIds = allMemberIds.map((x) => parseInt(x, 10)).filter((x) => !Number.isNaN(x));
    if (memberIds.length === 0) return new Map();
    const placeholders = memberIds.map(() => '?').join(', ');
    const [memberRows] = await pool.query(
        `SELECT id, name FROM users WHERE id IN (${placeholders})`,
        memberIds
    );
    return new Map(memberRows.map((member) => [String(member.id), member.name]));
};

export const getTestCases = async ({
    search,
    status,
    priority,
    productLineId,
    productPage,
    featureName,
    moduleDomain,
    moduleNodeUid,
    moduleNodePath,
    page,
    limit
}, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestCases');
    const conditions = [];
    const params = [];
    conditions.push('tc.tenant_id = ?');
    params.push(safeTenantId);

    if (search) {
        const trimmedSearch = String(search).trim();
        const fuzzy = `%${trimmedSearch}%`;
        const numSearch = parseInt(trimmedSearch, 10);
        const searchParts = [
            'tc.title LIKE ?',
            'tc.expections LIKE ?',
            `EXISTS (
                SELECT 1
                FROM users creator_search
                WHERE creator_search.id = tc.created_by
                  AND creator_search.name LIKE ?
            )`
        ];
        params.push(fuzzy, fuzzy, fuzzy);
        if (!isNaN(numSearch) && String(numSearch) === trimmedSearch) {
            searchParts.push('tc.case_no = ?');
            params.push(numSearch);
        }
        conditions.push(`(${searchParts.join(' OR ')})`);
    }
    if (status) {
        conditions.push('tc.case_status = ?');
        params.push(String(status).trim());
    }
    if (priority) {
        conditions.push('tc.priority = ?');
        params.push(String(priority).trim());
    }
    if (productLineId) {
        conditions.push('tc.product_line_id = ?');
        params.push(String(productLineId).trim());
    }
    if (productPage) {
        conditions.push('tc.product_page = ?');
        params.push(String(productPage).trim());
    }
    if (featureName) {
        conditions.push('tc.feature_name = ?');
        params.push(String(featureName).trim());
    }
    if (moduleDomain) {
        conditions.push(`JSON_UNQUOTE(JSON_EXTRACT(tc.qa_resource_menu_ref, '$.domain')) = ?`);
        params.push(String(moduleDomain).trim());
    }
    if (moduleNodeUid) {
        conditions.push(`JSON_CONTAINS(COALESCE(tc.qa_resource_menu_ref, JSON_OBJECT()), JSON_OBJECT('uid', ?), '$.segments')`);
        params.push(String(moduleNodeUid).trim());
    }
    if (moduleNodePath) {
        const pathSegments = String(moduleNodePath)
            .split('/')
            .map((seg) => seg.trim())
            .filter(Boolean);
        if (pathSegments.length > 0) {
            conditions.push(`JSON_LENGTH(JSON_EXTRACT(tc.qa_resource_menu_ref, '$.segments')) >= ?`);
            params.push(pathSegments.length);
            pathSegments.forEach((segmentName, index) => {
                conditions.push(`JSON_UNQUOTE(JSON_EXTRACT(tc.qa_resource_menu_ref, '$.segments[${index}].name')) = ?`);
                params.push(segmentName);
            });
        }
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const parsedPage = Number.parseInt(String(page), 10);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const usePagination = Number.isInteger(parsedPage) && parsedPage > 0
        && Number.isInteger(parsedLimit) && parsedLimit > 0;

    if (!usePagination) {
        const [rows] = await pool.query(
            `
            SELECT
                tc.*,
                creator.name AS created_by_name,
                owner_user.name AS owner_name,
                qm.name AS qa_module_name
            FROM qa_test_cases tc
            LEFT JOIN users creator ON creator.id = tc.created_by
            LEFT JOIN users owner_user ON owner_user.id = tc.owner_id
            LEFT JOIN qa_modules qm ON qm.id = tc.qa_module_id
            ${whereClause}
            ORDER BY tc.updated_at DESC, tc.created_at DESC
            `,
            params
        );
        return enrichModulePaths(pool, rows.map(normalizeRow), safeTenantId);
    }

    const safeLimit = Math.min(parsedLimit, 200);
    const safePage = parsedPage;

    const [countRows] = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM qa_test_cases tc
        ${whereClause}
        `,
        params
    );
    const total = Number(countRows?.[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const normalizedPage = Math.min(safePage, totalPages);
    const normalizedOffset = (normalizedPage - 1) * safeLimit;

    const [rows] = await pool.query(
        `
        SELECT
            tc.*,
            creator.name AS created_by_name,
            owner_user.name AS owner_name,
            qm.name AS qa_module_name
        FROM qa_test_cases tc
        LEFT JOIN users creator ON creator.id = tc.created_by
        LEFT JOIN users owner_user ON owner_user.id = tc.owner_id
        LEFT JOIN qa_modules qm ON qm.id = tc.qa_module_id
        ${whereClause}
        ORDER BY tc.updated_at DESC, tc.created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, normalizedOffset]
    );

    return {
        data: await enrichModulePaths(pool, rows.map(normalizeRow), safeTenantId),
        pagination: {
            page: normalizedPage,
            limit: safeLimit,
            total,
            totalPages
        }
    };
};

export const getTestCaseById = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestCaseById');
    const [rows] = await pool.query(
        `
        SELECT
            tc.*,
            creator.name AS created_by_name,
            owner_user.name AS owner_name,
            qm.name AS qa_module_name
        FROM qa_test_cases tc
        LEFT JOIN users creator ON creator.id = tc.created_by
        LEFT JOIN users owner_user ON owner_user.id = tc.owner_id
        LEFT JOIN qa_modules qm ON qm.id = tc.qa_module_id
        WHERE tc.id = ?
          AND tc.tenant_id = ?
        LIMIT 1
        `,
        [id, safeTenantId]
    );

    if (!rows.length) throw new Error('Test case not found');
    const normalized = normalizeRow(rows[0]);
    const enriched = await enrichModulePaths(pool, [normalized], safeTenantId);
    return enriched[0];
};

export const createTestCase = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createTestCase');
    const id = randomUUID();
    const {
        title,
        caseNo: rawCaseNo,
        expections = '',
        description = '',
        priority = 'Level 3',
        caseStatus = 'PendingReview',
        productLineId = null,
        productPage = null,
        featureName = null,
        qaModuleId = null,
        testCaseType = null,
        applicablePhase = null,
        productRequirementId = null,
        preconditions = '',
        caseNotes = '',
        testSteps = [],
        automationScript = {},
        tags = [],
        linkedProductRequirementIds = [],
        linkedRdTaskIds = [],
        linkedTicketIds = [],
        assignedTo = null,
        createdBy = null,
        qaResourceMenuRef: rawQaResourceMenuRef = null
    } = payload;

    if (!title || !String(title).trim()) {
        throw new Error('Title is required');
    }
    const safePriority = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'].includes(String(priority))
        ? String(priority)
        : 'Level 3';

    const validTypes = [
        'Unit Testing', 'Interface Testing', 'Functional Testing',
        'Performance Testing', 'Security Testing', 'Compatibility Testing',
        'Reliability Testing', 'Others'
    ];
    const safeTestCaseType = validTypes.includes(String(testCaseType || ''))
        ? String(testCaseType)
        : 'Others';

    const normalizedTestSteps = sanitizeTestStepsForStorage(testSteps || []);
    const normalizedAutomationScript = sanitizeAutomationScriptForStorage(automationScript || {});

    const validCaseStatuses = ['PendingReview', 'Normal', 'Blocked', 'Researching'];
    const safeCaseStatus = validCaseStatuses.includes(caseStatus) ? caseStatus : 'PendingReview';

    let finalCaseNo;
    const parsedInput = rawCaseNo != null ? Number(rawCaseNo) : NaN;
    if (Number.isFinite(parsedInput) && parsedInput > 0) {
        const [existing] = await pool.query(
            'SELECT id FROM qa_test_cases WHERE case_no = ? AND tenant_id = ?',
            [parsedInput, safeTenantId]
        );
        if (existing && existing.length > 0) {
            const [maxNoRows] = await pool.query(
                'SELECT COALESCE(MAX(case_no), 0) AS maxNo FROM qa_test_cases WHERE tenant_id = ?',
                [safeTenantId]
            );
            finalCaseNo = (Number(maxNoRows?.[0]?.maxNo) || 0) + 1;
        } else {
            finalCaseNo = parsedInput;
        }
    } else {
        const [maxNoRows] = await pool.query(
            'SELECT COALESCE(MAX(case_no), 0) AS maxNo FROM qa_test_cases WHERE tenant_id = ?',
            [safeTenantId]
        );
        finalCaseNo = (Number(maxNoRows?.[0]?.maxNo) || 0) + 1;
    }

    const sanitizedResourceRef = sanitizeQaResourceMenuRefForStorage(rawQaResourceMenuRef);
    const finalQaModuleId = sanitizedResourceRef ? null : (qaModuleId || null);

    const requestedCreatorId = createdBy ? parseInt(createdBy, 10) : null;
    const safeCreatorId = Number.isFinite(requestedCreatorId) ? requestedCreatorId : (userId ? parseInt(userId, 10) : null);

    await pool.query(
        `
        INSERT INTO qa_test_cases (
            id, case_no, title, expections,
            priority, case_status, product_line_id, product_page, feature_name, qa_module_id, test_case_type, applicable_phase, product_requirement_id, preconditions, case_notes, test_steps, automation_script, tags,
            linked_product_requirement_ids, linked_rd_task_ids, linked_ticket_ids,
            qa_resource_menu_ref,
            tenant_id, created_by, owner_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `,
        [
            id,
            finalCaseNo,
            String(title).trim(),
            expections || description || '',
            safePriority,
            safeCaseStatus,
            productLineId || null,
            productPage || null,
            featureName || null,
            finalQaModuleId,
            safeTestCaseType,
            serializeApplicablePhase(applicablePhase),
            productRequirementId || null,
            preconditions || '',
            caseNotes || '',
            JSON.stringify(normalizedTestSteps),
            JSON.stringify(normalizedAutomationScript),
            JSON.stringify(tags || []),
            JSON.stringify(linkedProductRequirementIds || []),
            JSON.stringify(linkedRdTaskIds || []),
            JSON.stringify(linkedTicketIds || []),
            sanitizedResourceRef ? JSON.stringify(sanitizedResourceRef) : null,
            safeTenantId,
            safeCreatorId,
            assignedTo ? parseInt(assignedTo, 10) : null
        ]
    );

    return getTestCaseById(id, safeTenantId);
};

export const updateTestCase = async (id, payload, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'updateTestCase');
    const existing = await getTestCaseById(id, safeTenantId);
    if (!existing) throw new Error('Test case not found');

    const {
        title = existing.title,
        expections = existing.expections ?? '',
        description = existing.expections ?? '',
        priority = existing.priority || 'Level 3',
        caseStatus = existing.caseStatus || 'PendingReview',
        productLineId = existing.productLineId,
        productPage = existing.productPage,
        featureName = existing.featureName,
        qaModuleId = existing.qaModuleId,
        testCaseType = existing.testCaseType,
        applicablePhase = existing.applicablePhase,
        productRequirementId = existing.productRequirementId,
        preconditions = existing.preconditions,
        caseNotes = existing.caseNotes,
        testSteps = existing.testSteps,
        automationScript = existing.automationScript,
        tags = existing.tags,
        linkedProductRequirementIds = existing.linkedProductRequirementIds,
        linkedRdTaskIds = existing.linkedRdTaskIds,
        linkedTicketIds = existing.linkedTicketIds,
        assignedTo = existing.assignedTo,
        qaResourceMenuRef: payloadQaResourceMenuRef
    } = payload;

    if (!title || !String(title).trim()) {
        throw new Error('Title is required');
    }
    if (!['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'].includes(String(priority))) {
        throw new Error('Priority is required and must be Level 1 to Level 5');
    }
    if (!String(testCaseType || '').trim()) {
        throw new Error('Test case type is required');
    }
    if (![
        'Unit Testing',
        'Interface Testing',
        'Functional Testing',
        'Performance Testing',
        'Security Testing',
        'Compatibility Testing',
        'Reliability Testing',
        'Others'
    ].includes(String(testCaseType))) {
        throw new Error('Invalid test case type');
    }

    const normalizedTestSteps = sanitizeTestStepsForStorage(testSteps || []);
    const normalizedAutomationScript = sanitizeAutomationScriptForStorage(automationScript || {});

    const validCaseStatuses = ['PendingReview', 'Normal', 'Blocked', 'Researching'];
    const safeCaseStatus = validCaseStatuses.includes(caseStatus) ? caseStatus : existing.caseStatus || 'PendingReview';

    const hasRefKey = Object.prototype.hasOwnProperty.call(payload, 'qaResourceMenuRef');
    const refForDb = hasRefKey
        ? sanitizeQaResourceMenuRefForStorage(payloadQaResourceMenuRef)
        : sanitizeQaResourceMenuRefForStorage(existing.qaResourceMenuRef);
    let nextQaModuleId = qaModuleId !== undefined ? (qaModuleId || null) : existing.qaModuleId;
    if (refForDb) {
        nextQaModuleId = null;
    }

    await pool.query(
        `
        UPDATE qa_test_cases
        SET
            title = ?,
            expections = ?,
            priority = ?,
            case_status = ?,
            product_line_id = ?,
            product_page = ?,
            feature_name = ?,
            qa_module_id = ?,
            test_case_type = ?,
            applicable_phase = ?,
            product_requirement_id = ?,
            preconditions = ?,
            case_notes = ?,
            test_steps = ?,
            automation_script = ?,
            tags = ?,
            linked_product_requirement_ids = ?,
            linked_rd_task_ids = ?,
            linked_ticket_ids = ?,
            qa_resource_menu_ref = ?,
            owner_id = ?,
            updated_at = NOW()
        WHERE id = ?
          AND tenant_id = ?
        `,
        [
            String(title).trim(),
            expections || description || '',
            String(priority),
            safeCaseStatus,
            productLineId || null,
            productPage || null,
            featureName || null,
            nextQaModuleId,
            testCaseType || null,
            serializeApplicablePhase(applicablePhase),
            productRequirementId || null,
            preconditions || '',
            caseNotes || '',
            JSON.stringify(normalizedTestSteps),
            JSON.stringify(normalizedAutomationScript),
            JSON.stringify(tags || []),
            JSON.stringify(linkedProductRequirementIds || []),
            JSON.stringify(linkedRdTaskIds || []),
            JSON.stringify(linkedTicketIds || []),
            refForDb ? JSON.stringify(refForDb) : null,
            assignedTo ? parseInt(assignedTo, 10) : null,
            id,
            safeTenantId
        ]
    );

    return getTestCaseById(id, safeTenantId);
};

export const deleteTestCase = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'deleteTestCase');
    const [result] = await pool.query('DELETE FROM qa_test_cases WHERE id = ? AND tenant_id = ?', [id, safeTenantId]);
    if (!result.affectedRows) throw new Error('Test case not found');
};

export const batchUpdateCaseStatus = async (ids, caseStatus, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'batchUpdateCaseStatus');
    if (!Array.isArray(ids) || ids.length === 0) throw new Error('ids is required');
    const validStatuses = ['PendingReview', 'Normal', 'Blocked', 'Researching'];
    if (!validStatuses.includes(caseStatus)) throw new Error('Invalid caseStatus');
    const placeholders = ids.map(() => '?').join(',');
    const [result] = await pool.query(
        `UPDATE qa_test_cases SET case_status = ?, updated_at = NOW() WHERE id IN (${placeholders}) AND tenant_id = ?`,
        [caseStatus, ...ids, safeTenantId]
    );
    return { updated: result.affectedRows || 0 };
};

export const batchDeleteTestCases = async (ids, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'batchDeleteTestCases');
    if (!Array.isArray(ids) || ids.length === 0) throw new Error('ids is required');
    const placeholders = ids.map(() => '?').join(',');
    const [result] = await pool.query(
        `DELETE FROM qa_test_cases WHERE id IN (${placeholders}) AND tenant_id = ?`,
        [...ids, safeTenantId]
    );
    return { deleted: result.affectedRows || 0 };
};

export const getDashboard = async (tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getDashboard');
    const statusRows = [];
    const priorityRows = [];
    const [totalRows] = await pool.query(
        'SELECT COUNT(*) AS count FROM qa_test_cases WHERE tenant_id = ?',
        [safeTenantId]
    );

    return {
        total: totalRows?.[0]?.count || 0,
        byStatus: statusRows || [],
        byPriority: priorityRows || []
    };
};

export const getInventories = async ({ search, page, limit }, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getInventories');
    const hasEnvironmentColumn = await checkQaInventoryEnvironmentColumn();
    const conditions = [];
    const params = [];
    conditions.push('inv.tenant_id = ?');
    params.push(safeTenantId);

    if (search) {
        conditions.push('inv.name LIKE ?');
        params.push(`%${search}%`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const fromSql = `
        FROM qa_test_inventories inv
        LEFT JOIN users creator ON creator.id = inv.created_by
        LEFT JOIN users owner_user ON owner_user.id = inv.owner_id
        LEFT JOIN product_lines pl ON pl.id = inv.product_line_id
        ${hasEnvironmentColumn ? 'LEFT JOIN qa_test_environments env ON env.id = inv.environment_id' : ''}
        ${whereClause}
    `;
    const environmentNameSelect = hasEnvironmentColumn
        ? 'env.name AS environment_name'
        : 'NULL AS environment_name';
    const parsedPage = Number.parseInt(String(page), 10);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const usePagination = Number.isInteger(parsedPage) && parsedPage > 0
        && Number.isInteger(parsedLimit) && parsedLimit > 0;

    if (!usePagination) {
        const [rows] = await pool.query(
            `
            SELECT
                inv.*,
                creator.name AS created_by_name,
                owner_user.name AS owner_name,
                pl.name AS product_line_name,
                ${environmentNameSelect}
            ${fromSql}
            ORDER BY inv.updated_at DESC, inv.created_at DESC
            `,
            params
        );
        const memberNameMap = await getMemberNameMap(rows);
        return rows.map((row) => normalizeInventoryRow(row, memberNameMap));
    }

    const safeLimit = Math.min(parsedLimit, 200);
    const safePage = parsedPage;

    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total ${fromSql}`,
        params
    );
    const total = Number(countRows?.[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const normalizedPage = Math.min(safePage, totalPages);
    const offset = (normalizedPage - 1) * safeLimit;

    const [rows] = await pool.query(
        `
        SELECT
            inv.*,
            creator.name AS created_by_name,
            owner_user.name AS owner_name,
            pl.name AS product_line_name,
            ${environmentNameSelect}
        ${fromSql}
        ORDER BY inv.updated_at DESC, inv.created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, offset]
    );
    const memberNameMap = await getMemberNameMap(rows);
    return {
        data: rows.map((row) => normalizeInventoryRow(row, memberNameMap)),
        pagination: {
            page: normalizedPage,
            limit: safeLimit,
            total,
            totalPages
        }
    };
};

export const getInventoryById = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getInventoryById');
    const hasEnvironmentColumn = await checkQaInventoryEnvironmentColumn();
    const environmentJoin = hasEnvironmentColumn
        ? 'LEFT JOIN qa_test_environments env ON env.id = inv.environment_id'
        : '';
    const environmentNameSelect = hasEnvironmentColumn
        ? 'env.name AS environment_name'
        : 'NULL AS environment_name';
    const [rows] = await pool.query(
        `
        SELECT
            inv.*,
            creator.name AS created_by_name,
            owner_user.name AS owner_name,
            pl.name AS product_line_name,
            ${environmentNameSelect}
        FROM qa_test_inventories inv
        LEFT JOIN users creator ON creator.id = inv.created_by
        LEFT JOIN users owner_user ON owner_user.id = inv.owner_id
        LEFT JOIN product_lines pl ON pl.id = inv.product_line_id
        ${environmentJoin}
        WHERE inv.id = ?
          AND inv.tenant_id = ?
        LIMIT 1
        `,
        [id, safeTenantId]
    );
    if (!rows.length) throw new Error('Inventory not found');
    const memberNameMap = await getMemberNameMap(rows);
    return normalizeInventoryRow(rows[0], memberNameMap);
};

export const createInventory = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createInventory');
    const hasEnvironmentColumn = await checkQaInventoryEnvironmentColumn();
    const id = randomUUID();
    const {
        title,
        productLineId = null,
        environmentId = null,
        startDate = null,
        endDate = null,
        iteration = null,
        status = 'Draft',
        assignedTo = null,
        involvedMemberIds = [],
        linkedTestCaseIds = [],
        inventoryTestCaseExecutionTimes = {},
        inventoryTestCaseResults = {},
        replayWorkflows = []
    } = payload;

    if (!title || !String(title).trim()) {
        throw new Error('Title is required');
    }

    const normalizedStartDate = toDateOnly(startDate);
    const normalizedEndDate = toDateOnly(endDate);
    const normalizedIteration = String(iteration || '').trim() || null;
    const normalizedStatus = normalizeInventoryStatus(status);
    const normalizedOwnerId = toNullableInt(assignedTo);
    const normalizedInvolvedMemberIds = normalizeStringArray(involvedMemberIds);
    const normalizedLinkedTestCaseIds = normalizeStringArray(linkedTestCaseIds);
    const normalizedExecutionTimes = parseJsonObject(inventoryTestCaseExecutionTimes);
    const normalizedResults = parseJsonObject(inventoryTestCaseResults);
    const normalizedReplayWorkflows = normalizeInventoryReplayWorkflows(replayWorkflows);
    const resultsForStorage = mergeInventoryResultsWithReplayWorkflows(normalizedResults, normalizedReplayWorkflows);

    validateInventoryLifecycle({
        previousStatus: 'Draft',
        nextStatus: normalizedStatus,
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        iteration: normalizedIteration,
        assignedTo: normalizedOwnerId,
        linkedTestCaseIds: normalizedLinkedTestCaseIds,
        inventoryTestCaseResults: normalizedResults
    });

    const insertColumns = [
        'id',
        'name',
        'product_line_id',
        'start_date',
        'end_date',
        'iteration',
        'status',
        'owner_id',
        'involved_member_ids',
        'linked_test_case_ids',
        'test_case_execution_times',
        'test_case_results',
        'tenant_id',
        'created_by',
        'created_at',
        'updated_at'
    ];
    const insertValues = [
        id,
        String(title).trim(),
        productLineId || null,
        normalizedStartDate,
        normalizedEndDate,
        normalizedIteration,
        normalizedStatus,
        normalizedOwnerId,
        JSON.stringify(normalizedInvolvedMemberIds),
        JSON.stringify(normalizedLinkedTestCaseIds),
        JSON.stringify(normalizedExecutionTimes),
        JSON.stringify(resultsForStorage),
        safeTenantId,
        toNullableInt(userId)
    ];
    if (hasEnvironmentColumn) {
        insertColumns.splice(3, 0, 'environment_id');
        insertValues.splice(3, 0, String(environmentId || '').trim() || null);
    }
    const valuePlaceholders = insertValues.map(() => '?').join(', ');
    await pool.query(
        `
        INSERT INTO qa_test_inventories (
            ${insertColumns.join(', ')}
        ) VALUES (${valuePlaceholders}, NOW(), NOW())
        `,
        insertValues
    );

    return getInventoryById(id, safeTenantId);
};

export const updateInventory = async (id, payload, actorUserId = null, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'updateInventory');
    const hasEnvironmentColumn = await checkQaInventoryEnvironmentColumn();
    const existing = await getInventoryById(id, safeTenantId);
    if (!existing) throw new Error('Inventory not found');

    const {
        title = existing.title,
        productLineId = existing.productLineId,
        environmentId = existing.environmentId,
        startDate = existing.startDate,
        endDate = existing.endDate,
        iteration = existing.iteration,
        status = existing.status,
        assignedTo = existing.assignedTo,
        involvedMemberIds = existing.involvedMemberIds || [],
        linkedTestCaseIds = existing.linkedTestCaseIds || [],
        inventoryTestCaseExecutionTimes = existing.inventoryTestCaseExecutionTimes || {},
        inventoryTestCaseResults = existing.inventoryTestCaseResults || {},
        replayWorkflows = existing.replayWorkflows || []
    } = payload;

    if (!title || !String(title).trim()) {
        throw new Error('Title is required');
    }

    const normalizedStartDate = toDateOnly(startDate);
    const normalizedEndDate = toDateOnly(endDate);
    const normalizedIteration = String(iteration || '').trim() || null;
    const normalizedStatus = normalizeInventoryStatus(status);
    const normalizedOwnerId = toNullableInt(assignedTo);
    const normalizedInvolvedMemberIds = normalizeStringArray(involvedMemberIds);
    const normalizedLinkedTestCaseIds = normalizeStringArray(linkedTestCaseIds);
    const normalizedExecutionTimes = parseJsonObject(inventoryTestCaseExecutionTimes);
    const normalizedResults = withExecutorIdentity(
        parseJsonObject(inventoryTestCaseResults),
        actorUserId
    );
    const normalizedReplayWorkflows = normalizeInventoryReplayWorkflows(replayWorkflows);
    const resultsForStorage = mergeInventoryResultsWithReplayWorkflows(normalizedResults, normalizedReplayWorkflows);

    validateInventoryLifecycle({
        previousStatus: existing.status || 'Draft',
        nextStatus: normalizedStatus,
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        iteration: normalizedIteration,
        assignedTo: normalizedOwnerId,
        linkedTestCaseIds: normalizedLinkedTestCaseIds,
        inventoryTestCaseResults: normalizedResults
    });

    const updateSets = [
        'name = ?',
        'product_line_id = ?',
        'start_date = ?',
        'end_date = ?',
        'iteration = ?',
        'status = ?',
        'owner_id = ?',
        'involved_member_ids = ?',
        'linked_test_case_ids = ?',
        'test_case_execution_times = ?',
        'test_case_results = ?',
        'updated_at = NOW()'
    ];
    const updateParams = [
        String(title).trim(),
        productLineId || null,
        normalizedStartDate,
        normalizedEndDate,
        normalizedIteration,
        normalizedStatus,
        normalizedOwnerId,
        JSON.stringify(normalizedInvolvedMemberIds),
        JSON.stringify(normalizedLinkedTestCaseIds),
        JSON.stringify(normalizedExecutionTimes),
        JSON.stringify(resultsForStorage)
    ];
    if (hasEnvironmentColumn) {
        updateSets.splice(2, 0, 'environment_id = ?');
        updateParams.splice(2, 0, String(environmentId || '').trim() || null);
    }
    updateParams.push(id);
    updateParams.push(safeTenantId);
    await pool.query(
        `
        UPDATE qa_test_inventories
        SET
            ${updateSets.join(',\n            ')}
        WHERE id = ?
          AND tenant_id = ?
        `,
        updateParams
    );

    return getInventoryById(id, safeTenantId);
};

export const deleteInventory = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'deleteInventory');
    const [result] = await pool.query(
        'DELETE FROM qa_test_inventories WHERE id = ? AND tenant_id = ?',
        [id, safeTenantId]
    );
    if (!result.affectedRows) throw new Error('Inventory not found');
};

const normalizeEnvironmentRow = (row) => ({
    id: row.id,
    name: row.name,
    type: row.type || 'dsphere workspace',
    address: row.address || '',
    status: row.status || 'usable',
    description: row.description || '',
    createdBy: row.created_by != null ? String(row.created_by) : null,
    createdByName: row.created_by_name || null,
    createdByAvatarUrl: row.created_by_avatar_url || null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    updatedByName: row.updated_by_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeEnvironmentAccountRow = async (row, tenantId) => ({
    id: row.id,
    environmentId: row.environment_id,
    environmentName: row.environment_name || '',
    accountName: await decrypt(row.account_name || '', tenantId),
    accountPassword: await decrypt(row.account_password || '', tenantId),
    description: row.description || '',
    createdBy: row.created_by != null ? String(row.created_by) : null,
    createdByName: row.created_by_name || null,
    createdByAvatarUrl: row.created_by_avatar_url || null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    updatedByName: row.updated_by_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const getEnvironments = async ({ search, page, limit }, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getEnvironments');
    const conditions = [];
    const params = [];
    conditions.push('env.tenant_id = ?');
    params.push(safeTenantId);
    if (search) {
        conditions.push('(env.name LIKE ? OR env.type LIKE ? OR env.address LIKE ? OR env.status LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const fromSql = `
        FROM qa_test_environments env
        LEFT JOIN users creator ON creator.id = env.created_by
        LEFT JOIN users updater ON updater.id = env.updated_by
        ${whereClause}
    `;
    const parsedPage = Number.parseInt(String(page), 10);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const usePagination = Number.isInteger(parsedPage) && parsedPage > 0
        && Number.isInteger(parsedLimit) && parsedLimit > 0;

    if (!usePagination) {
        const [rows] = await pool.query(
            `
            SELECT
                env.*,
                creator.name AS created_by_name,
                creator.avatar_url AS created_by_avatar_url,
                updater.name AS updated_by_name
            ${fromSql}
            ORDER BY env.updated_at DESC, env.created_at DESC
            `,
            params
        );
        return rows.map(normalizeEnvironmentRow);
    }

    const safeLimit = Math.min(parsedLimit, 200);
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total ${fromSql}`, params);
    const total = Number(countRows?.[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const normalizedPage = Math.min(parsedPage, totalPages);
    const offset = (normalizedPage - 1) * safeLimit;

    const [rows] = await pool.query(
        `
        SELECT
            env.*,
            creator.name AS created_by_name,
            creator.avatar_url AS created_by_avatar_url,
            updater.name AS updated_by_name
        ${fromSql}
        ORDER BY env.updated_at DESC, env.created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, offset]
    );
    return {
        data: rows.map(normalizeEnvironmentRow),
        pagination: { page: normalizedPage, limit: safeLimit, total, totalPages }
    };
};

export const getEnvironmentById = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getEnvironmentById');
    const [rows] = await pool.query(
        `
        SELECT
            env.*,
            creator.name AS created_by_name,
            creator.avatar_url AS created_by_avatar_url,
            updater.name AS updated_by_name
        FROM qa_test_environments env
        LEFT JOIN users creator ON creator.id = env.created_by
        LEFT JOIN users updater ON updater.id = env.updated_by
        WHERE env.id = ?
          AND env.tenant_id = ?
        LIMIT 1
        `,
        [id, safeTenantId]
    );
    if (!rows.length) throw new Error('Environment not found');
    return normalizeEnvironmentRow(rows[0]);
};

export const createEnvironment = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createEnvironment');
    const id = randomUUID();
    const name = String(payload?.name || '').trim();
    const type = normalizeEnvironmentType(payload?.type || 'dsphere workspace');
    const address = String(payload?.address || '').trim();
    const status = normalizeEnvironmentStatus(payload?.status || 'usable');
    const description = String(payload?.description || '');
    const actorId = toNullableInt(userId);

    if (!name) throw new Error('Environment name is required');
    if (!QA_ENVIRONMENT_TYPES.has(type)) throw new Error('Environment type is invalid');
    if (!QA_ENVIRONMENT_STATUSES.has(status)) throw new Error('Environment status is invalid');

    await pool.query(
        `
        INSERT INTO qa_test_environments (
            id, name, type, address, status, description, tenant_id, created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `,
        [id, name, type, address, status, description, safeTenantId, actorId, actorId]
    );
    return getEnvironmentById(id, safeTenantId);
};

export const updateEnvironment = async (id, payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'updateEnvironment');
    const existing = await getEnvironmentById(id, safeTenantId);
    if (!existing) throw new Error('Environment not found');
    const name = String((payload?.name ?? existing.name) || '').trim();
    const type = normalizeEnvironmentType(payload?.type ?? existing.type);
    const address = String((payload?.address ?? existing.address) || '').trim();
    const status = normalizeEnvironmentStatus(payload?.status ?? existing.status);
    const description = String((payload?.description ?? existing.description) || '');
    const actorId = toNullableInt(userId);

    if (!name) throw new Error('Environment name is required');
    if (!QA_ENVIRONMENT_TYPES.has(type)) throw new Error('Environment type is invalid');
    if (!QA_ENVIRONMENT_STATUSES.has(status)) throw new Error('Environment status is invalid');

    await pool.query(
        `
        UPDATE qa_test_environments
        SET
            name = ?,
            type = ?,
            address = ?,
            status = ?,
            description = ?,
            updated_by = ?,
            updated_at = NOW()
        WHERE id = ?
          AND tenant_id = ?
        `,
        [name, type, address, status, description, actorId, id, safeTenantId]
    );
    return getEnvironmentById(id, safeTenantId);
};

export const deleteEnvironment = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'deleteEnvironment');
    const [result] = await pool.query(
        'DELETE FROM qa_test_environments WHERE id = ? AND tenant_id = ?',
        [id, safeTenantId]
    );
    if (!result.affectedRows) throw new Error('Environment not found');
};

export const getEnvironmentAccounts = async ({ search, page, limit }, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getEnvironmentAccounts');
    const conditions = [];
    const params = [];
    conditions.push('acc.tenant_id = ?');
    params.push(safeTenantId);
    if (search) {
        conditions.push('(env.name LIKE ? OR acc.account_name LIKE ? OR acc.description LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const fromSql = `
        FROM qa_test_environment_accounts acc
        LEFT JOIN qa_test_environments env ON env.id = acc.environment_id
        LEFT JOIN users creator ON creator.id = acc.created_by
        LEFT JOIN users updater ON updater.id = acc.updated_by
        ${whereClause}
    `;
    const parsedPage = Number.parseInt(String(page), 10);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const usePagination = Number.isInteger(parsedPage) && parsedPage > 0
        && Number.isInteger(parsedLimit) && parsedLimit > 0;

    if (!usePagination) {
        const [rows] = await pool.query(
            `
            SELECT
                acc.*,
                env.name AS environment_name,
                creator.name AS created_by_name,
                creator.avatar_url AS created_by_avatar_url,
                updater.name AS updated_by_name
            ${fromSql}
            ORDER BY acc.updated_at DESC, acc.created_at DESC
            `,
            params
        );
        return Promise.all(rows.map((row) => normalizeEnvironmentAccountRow(row, safeTenantId)));
    }

    const safeLimit = Math.min(parsedLimit, 200);
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total ${fromSql}`, params);
    const total = Number(countRows?.[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const normalizedPage = Math.min(parsedPage, totalPages);
    const offset = (normalizedPage - 1) * safeLimit;

    const [rows] = await pool.query(
        `
        SELECT
            acc.*,
            env.name AS environment_name,
            creator.name AS created_by_name,
            creator.avatar_url AS created_by_avatar_url,
            updater.name AS updated_by_name
        ${fromSql}
        ORDER BY acc.updated_at DESC, acc.created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, offset]
    );
    return {
        data: await Promise.all(rows.map((row) => normalizeEnvironmentAccountRow(row, safeTenantId))),
        pagination: { page: normalizedPage, limit: safeLimit, total, totalPages }
    };
};

export const getEnvironmentAccountById = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getEnvironmentAccountById');
    const [rows] = await pool.query(
        `
        SELECT
            acc.*,
            env.name AS environment_name,
            creator.name AS created_by_name,
            creator.avatar_url AS created_by_avatar_url,
            updater.name AS updated_by_name
        FROM qa_test_environment_accounts acc
        LEFT JOIN qa_test_environments env ON env.id = acc.environment_id
        LEFT JOIN users creator ON creator.id = acc.created_by
        LEFT JOIN users updater ON updater.id = acc.updated_by
        WHERE acc.id = ?
          AND acc.tenant_id = ?
        LIMIT 1
        `,
        [id, safeTenantId]
    );
    if (!rows.length) throw new Error('Environment account not found');
    return normalizeEnvironmentAccountRow(rows[0], safeTenantId);
};

const ensureEnvironmentExists = async (environmentId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'ensureEnvironmentExists');
    const [rows] = await pool.query(
        'SELECT id FROM qa_test_environments WHERE id = ? AND tenant_id = ? LIMIT 1',
        [environmentId, safeTenantId]
    );
    if (!rows.length) throw new Error('Environment not found');
};

export const createEnvironmentAccount = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createEnvironmentAccount');
    const id = randomUUID();
    const environmentId = String(payload?.environmentId || '').trim();
    const accountName = String(payload?.accountName || '').trim();
    const accountPassword = String(payload?.accountPassword || '');
    const description = String(payload?.description || '');
    const actorId = toNullableInt(userId);

    if (!environmentId) throw new Error('Environment is required');
    if (!accountName) throw new Error('Account name is required');
    if (!accountPassword) throw new Error('Account password is required');
    await ensureEnvironmentExists(environmentId, safeTenantId);

    const encryptedAccountName = await encrypt(accountName, safeTenantId);
    const encryptedAccountPassword = await encrypt(accountPassword, safeTenantId);

    await pool.query(
        `
        INSERT INTO qa_test_environment_accounts (
            id, environment_id, account_name, account_password, description, tenant_id, created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `,
        [id, environmentId, encryptedAccountName, encryptedAccountPassword, description, safeTenantId, actorId, actorId]
    );
    return getEnvironmentAccountById(id, safeTenantId);
};

export const updateEnvironmentAccount = async (id, payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'updateEnvironmentAccount');
    const existing = await getEnvironmentAccountById(id, safeTenantId);
    if (!existing) throw new Error('Environment account not found');
    const environmentId = String((payload?.environmentId ?? existing.environmentId) || '').trim();
    const accountName = String((payload?.accountName ?? existing.accountName) || '').trim();
    const accountPassword = String((payload?.accountPassword ?? existing.accountPassword) || '');
    const description = String((payload?.description ?? existing.description) || '');
    const actorId = toNullableInt(userId);

    if (!environmentId) throw new Error('Environment is required');
    if (!accountName) throw new Error('Account name is required');
    if (!accountPassword) throw new Error('Account password is required');
    await ensureEnvironmentExists(environmentId, safeTenantId);

    const encryptedAccountName = await encrypt(accountName, safeTenantId);
    const encryptedAccountPassword = await encrypt(accountPassword, safeTenantId);

    await pool.query(
        `
        UPDATE qa_test_environment_accounts
        SET
            environment_id = ?,
            account_name = ?,
            account_password = ?,
            description = ?,
            updated_by = ?,
            updated_at = NOW()
        WHERE id = ?
          AND tenant_id = ?
        `,
        [environmentId, encryptedAccountName, encryptedAccountPassword, description, actorId, id, safeTenantId]
    );
    return getEnvironmentAccountById(id, safeTenantId);
};

export const deleteEnvironmentAccount = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'deleteEnvironmentAccount');
    const [result] = await pool.query(
        'DELETE FROM qa_test_environment_accounts WHERE id = ? AND tenant_id = ?',
        [id, safeTenantId]
    );
    if (!result.affectedRows) throw new Error('Environment account not found');
};

const toRelayJobPayload = (job) => ({
    ...(() => {
        const rawReport = parseAssertionReportFromText(
            `${String(job?.resultStdout || '')}\n${String(job?.resultStderr || '')}\n${String(job?.runningLog || '')}`
        );
        const hasReport = rawReport && typeof rawReport === 'object';
        const summary = hasReport
            ? {
                total: Number(rawReport.total || 0),
                passed: Number(rawReport.passed || 0),
                failed: Number(rawReport.failed || 0),
                skipped: Number(rawReport.skipped || 0),
                requiredFailures: Number(rawReport.requiredFailures || 0)
            }
            : null;
        return {
            assertionSummary: summary,
            assertionReport: hasReport ? rawReport : null
        };
    })(),
    id: String(job?.id || ''),
    clientRequestId: String(job?.clientRequestId || ''),
    status: String(job?.status || ''),
    exitCode: job?.exitCode != null ? Number(job.exitCode) : null,
    resultStdout: job?.resultStdout != null ? String(job.resultStdout) : null,
    resultStderr: job?.resultStderr != null ? String(job.resultStderr) : null,
    errorMessage: job?.errorMessage != null ? String(job.errorMessage) : null,
    runningLog: job?.runningLog != null ? String(job.runningLog) : null,
    updatedAt: job?.updatedAt || null
});

const normalizeReplayFilterParamOverrides = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out = {};
    for (const [rawKey, rawValue] of Object.entries(value)) {
        const key = String(rawKey || '').trim().slice(0, 128);
        if (!key) continue;
        if (typeof rawValue === 'boolean') {
            out[key] = rawValue;
            continue;
        }
        if (typeof rawValue === 'number') {
            if (Number.isFinite(rawValue)) out[key] = rawValue;
            continue;
        }
        const str = String(rawValue == null ? '' : rawValue).trim();
        if (!str) continue;
        out[key] = str.slice(0, 500);
    }
    return out;
};

export const dispatchTestStepWorkflowRecordStart = async ({
    userId,
    operationDescription,
    expectedResult,
    recordMode,
    startUrl,
    clientRequestId,
    sourceIdentity
} = {}) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const operation = String(operationDescription || '').trim();
    if (!operation) throw new Error('operationDescription is required');
    const normalizedRecordMode = String(recordMode || 'manual').trim().toLowerCase() === 'agentic'
        ? 'agentic'
        : 'manual';
    const normalizedExpectedResult = String(expectedResult || '').trim();
    if (normalizedRecordMode === 'agentic' && !normalizedExpectedResult) {
        throw new Error('expectedResult is required for agentic mode');
    }
    const goal = normalizedRecordMode === 'agentic'
        ? [
            `Operation: ${operation}`,
            `Expected Result: ${normalizedExpectedResult}`
        ].join('\n')
        : operation;
    const safeClientRequestId = normalizeRelayClientRequestId(clientRequestId, 'qa-step-record');
    const safeSourceIdentity = String(sourceIdentity || '').trim().slice(0, 64);
    const sourceFlags = safeSourceIdentity
        ? ` --source-type qa_test_step --source-identity ${quoteCliArg(safeSourceIdentity)}`
        : '';
    const normalizedStartUrl = String(startUrl || '').trim().slice(0, 2000);
    const command = normalizedRecordMode === 'agentic'
        ? `dsphere navigate ${quoteCliArg(normalizedStartUrl || 'http://localhost:5173')} --target ${quoteCliArg(goal)}${sourceFlags}`
        : `dsphere browser-extension record start --goal ${quoteCliArg(goal)} --relay-client-request-id ${quoteCliArg(safeClientRequestId)} --auto-open-sidepanel${sourceFlags}`;
    const job = await webCliRelayService.enqueueRunnerWebCliRelayJob({
        userId: String(actorId),
        message: command,
        clientRequestId: safeClientRequestId
    });
    return {
        ok: true,
        command,
        relayJob: toRelayJobPayload(job)
    };
};

export const dispatchTestStepWorkflowReplay = async ({
    userId,
    tenantId = null,
    recordingId,
    clientRequestId,
    environmentAddress,
    filterParamOverrides,
    assertionOverrides,
    replayStepOverrides
} = {}) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const resolvedRecordingId = String(recordingId || '').trim();
    if (!resolvedRecordingId) throw new Error('recordingId is required');
    const recording = await browserWorkflowRecordingService.getBrowserWorkflowRecordingById(
        String(actorId),
        resolvedRecordingId,
        tenantId
    );
    const startUrl = String(
        (Array.isArray(recording?.steps) ? recording.steps.find((step) => String(step?.pageUrl || '').trim())?.pageUrl : '') || ''
    ).trim();
    if (!startUrl) throw new Error('recording has no start page url');
    const goal = String(recording?.taskDescription || '').trim();
    if (!goal) throw new Error('recording has no task description');
    const safeClientRequestId = normalizeRelayClientRequestId(clientRequestId, 'qa-step-replay');
    const normalizedOverrides = normalizeReplayFilterParamOverrides(filterParamOverrides);
    const recordingAssertionDefaults = extractRecordingAssertionDefaults(recording);
    const effectiveAssertions = mergeReplayAssertionBundles(recordingAssertionDefaults, assertionOverrides);
    const normalizedReplayStepOverrides = normalizeReplayRouteStepOverrides(
        (Array.isArray(replayStepOverrides) ? replayStepOverrides : []).map((entry) => ({
            recordingId: resolvedRecordingId,
            ...entry
        })),
        { forStorage: false }
    ).map((entry) => ({
        ...(entry.stepId ? { stepId: entry.stepId } : {}),
        ...(entry.stepOrder != null ? { stepOrder: entry.stepOrder } : {}),
        ...(entry.description ? { description: entry.description } : {}),
        ...(entry.deleted ? { deleted: true } : {})
    }));
    let overridesFlag = '';
    if (Object.keys(normalizedOverrides).length > 0) {
        const encoded = Buffer.from(JSON.stringify(normalizedOverrides), 'utf8').toString('base64');
        overridesFlag = ` --filter-param-overrides-b64 ${quoteCliArg(encoded)}`;
    }
    let assertionsFlag = '';
    if (effectiveAssertions?.assertions?.length > 0) {
        const encoded = Buffer.from(JSON.stringify(effectiveAssertions), 'utf8').toString('base64');
        assertionsFlag = ` --assertions-b64 ${quoteCliArg(encoded)}`;
    }
    let replayStepOverridesFlag = '';
    if (normalizedReplayStepOverrides.length > 0) {
        const encoded = Buffer.from(JSON.stringify(normalizedReplayStepOverrides), 'utf8').toString('base64');
        replayStepOverridesFlag = ` --replay-step-overrides-b64 ${quoteCliArg(encoded)}`;
    }
    const normalizedEnvironmentAddress = String(environmentAddress || '').trim().slice(0, 500);
    const baseUrlOverrideFlag = normalizedEnvironmentAddress
        ? ` --base-url-override ${quoteCliArg(normalizedEnvironmentAddress)}`
        : '';
    const command = `dsphere navigate ${quoteCliArg(startUrl)} --target ${quoteCliArg(goal)} --replay-recording-id ${quoteCliArg(resolvedRecordingId)}${baseUrlOverrideFlag}${overridesFlag}${assertionsFlag}${replayStepOverridesFlag}`;
    const job = await webCliRelayService.enqueueRunnerWebCliRelayJob({
        userId: String(actorId),
        message: command,
        clientRequestId: safeClientRequestId
    });
    return {
        ok: true,
        command,
        recording: {
            id: String(recording.id || resolvedRecordingId),
            taskDescription: goal,
            startUrl
        },
        relayJob: toRelayJobPayload(job)
    };
};

export const getTestStepWorkflowRelayStatus = async ({ userId, clientRequestId } = {}) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const resolvedClientRequestId = String(clientRequestId || '').trim();
    if (!resolvedClientRequestId) throw new Error('clientRequestId is required');
    const job = await webCliRelayService.getRunnerWebCliRelayJobForUser({
        userId: String(actorId),
        clientRequestId: resolvedClientRequestId
    });
    return {
        ok: true,
        relayJob: job ? toRelayJobPayload(job) : null
    };
};

export const createTestRun = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createTestRun');
    const testCaseId = String(payload?.testCaseId || '').trim();
    if (!testCaseId) throw new Error('testCaseId is required');
    const scriptSourceType = String(payload?.source || payload?.scriptSourceType || 'case').trim().toLowerCase();
    if (!['case', 'step'].includes(scriptSourceType)) {
        throw new Error('script source type is invalid');
    }
    const inventoryId = payload?.inventoryId ? String(payload.inventoryId).trim() : null;
    const scriptStepNumber = payload?.stepNumber != null ? Number(payload.stepNumber) : null;
    if (scriptStepNumber != null && (!Number.isInteger(scriptStepNumber) || scriptStepNumber <= 0)) {
        throw new Error('stepNumber is invalid');
    }

    const testCase = await getTestCaseById(testCaseId, safeTenantId);
    let scriptFilePath = null;
    let scriptFileUrl = null;
    let scriptContent = '';
    if (scriptSourceType === 'case') {
        scriptFilePath = String(testCase?.automationScript?.filePath || '').trim() || null;
        scriptFileUrl = String(testCase?.automationScript?.fileUrl || '').trim() || null;
        scriptContent = String(testCase?.automationScript?.script || '').trim();
    } else {
        const steps = Array.isArray(testCase?.testSteps) ? testCase.testSteps : [];
        let step = null;
        if (scriptStepNumber != null) {
            step = steps.find((s) => Number(s?.stepNumber) === scriptStepNumber) || null;
        }
        if (!step) {
            step = steps.find((s) => (
                String(s?.automationScriptCode || '').trim()
                || String(s?.automationScriptFilePath || '').trim()
                || String(s?.automationScriptFileUrl || '').trim()
            )) || null;
        }
        scriptFilePath = String(step?.automationScriptFilePath || '').trim() || null;
        scriptFileUrl = String(step?.automationScriptFileUrl || '').trim() || null;
        scriptContent = String(step?.automationScriptCode || '').trim();
    }

    if (!scriptFilePath && !scriptFileUrl && !scriptContent) {
        throw new Error('No runnable automation script found');
    }

    const id = randomUUID();
    await pool.query(
        `
        INSERT INTO qa_test_runs (
            id, test_case_id, inventory_id, script_source_type, script_step_number, script_file_path, status, result_summary,
            runner_agent_id, tenant_id, created_by, started_at, ended_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, NULL, NULL, NOW(), NOW())
        `,
        [
            id,
            testCaseId,
            inventoryId || null,
            scriptSourceType,
            scriptStepNumber,
            scriptFilePath,
            safeTenantId,
            userId ? parseInt(userId, 10) : null
        ]
    );
    const run = await getTestRunById(id, safeTenantId);
    return {
        ...run,
        scriptFileUrl: scriptFileUrl || null,
        scriptContent: scriptContent || ''
    };
};

export const getTestRunById = async (id, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestRunById');
    const [rows] = await pool.query(
        `
        SELECT r.*,
               a.machine_name AS runner_machine_name,
               tc.title AS test_case_title
        FROM qa_test_runs r
        LEFT JOIN dsphere_cli_runtime a ON a.id = r.runner_agent_id
        LEFT JOIN qa_test_cases tc ON tc.id = r.test_case_id
        WHERE r.id = ?
          AND r.tenant_id = ?
        LIMIT 1
        `,
        [id, safeTenantId]
    );
    if (!rows.length) throw new Error('Run not found');
    const run = normalizeRunRow(rows[0]);
    const [artifactRows] = await pool.query(
        `
        SELECT *
        FROM qa_test_run_artifacts
        WHERE run_id = ?
          AND tenant_id = ?
        ORDER BY created_at ASC
        `,
        [id, safeTenantId]
    );
    return {
        ...run,
        runnerMachineName: rows[0].runner_machine_name || null,
        artifacts: artifactRows.map(normalizeRunArtifactRow)
    };
};

export const getTestRuns = async ({ page, limit, status, inventoryId, testCaseId } = {}, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestRuns');
    const parsedPage = Number.parseInt(String(page), 10);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const safePage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const safeLimit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 200) : 20;
    const _offset = (safePage - 1) * safeLimit;

    const conditions = [];
    const params = [];
    conditions.push('r.tenant_id = ?');
    params.push(safeTenantId);
    if (status) {
        conditions.push('r.status = ?');
        params.push(String(status).trim().toLowerCase());
    }
    if (inventoryId) {
        conditions.push('r.inventory_id = ?');
        params.push(String(inventoryId).trim());
    }
    if (testCaseId) {
        conditions.push('r.test_case_id = ?');
        params.push(String(testCaseId).trim());
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRows] = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM qa_test_runs r
        ${whereClause}
        `,
        params
    );
    const total = Number(countRows?.[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const normalizedPage = Math.min(safePage, totalPages);
    const normalizedOffset = (normalizedPage - 1) * safeLimit;

    const [rows] = await pool.query(
        `
        SELECT r.*,
               a.machine_name AS runner_machine_name,
               tc.title AS test_case_title
        FROM qa_test_runs r
        LEFT JOIN dsphere_cli_runtime a ON a.id = r.runner_agent_id
        LEFT JOIN qa_test_cases tc ON tc.id = r.test_case_id
        ${whereClause}
        ORDER BY r.created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, normalizedOffset]
    );

    const runIds = rows.map((row) => row.id).filter(Boolean);
    let artifactRows = [];
    if (runIds.length > 0) {
        const placeholders = runIds.map(() => '?').join(', ');
        const [rowsArtifacts] = await pool.query(
            `
            SELECT *
            FROM qa_test_run_artifacts
            WHERE run_id IN (${placeholders})
              AND tenant_id = ?
            ORDER BY created_at ASC
            `,
            [...runIds, safeTenantId]
        );
        artifactRows = Array.isArray(rowsArtifacts) ? rowsArtifacts : [];
    }
    const artifactsByRun = new Map();
    for (const artifact of artifactRows) {
        const runId = String(artifact.run_id || '');
        if (!artifactsByRun.has(runId)) artifactsByRun.set(runId, []);
        artifactsByRun.get(runId).push(normalizeRunArtifactRow(artifact));
    }

    return {
        data: rows.map((row) => ({
            ...normalizeRunRow(row),
            runnerMachineName: row.runner_machine_name || null,
            artifacts: artifactsByRun.get(String(row.id)) || []
        })),
        pagination: {
            page: normalizedPage,
            limit: safeLimit,
            total,
            totalPages
        }
    };
};

export const getTestRunsByTestCaseId = async (testCaseId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestRunsByTestCaseId');
    const [rows] = await pool.query(
        `
        SELECT r.*,
               a.machine_name AS runner_machine_name,
               tc.title AS test_case_title
        FROM qa_test_runs r
        LEFT JOIN dsphere_cli_runtime a ON a.id = r.runner_agent_id
        LEFT JOIN qa_test_cases tc ON tc.id = r.test_case_id
        WHERE r.test_case_id = ?
          AND r.tenant_id = ?
        ORDER BY r.created_at DESC
        `,
        [testCaseId, safeTenantId]
    );
    return rows.map((row) => ({
        ...normalizeRunRow(row),
        runnerMachineName: row.runner_machine_name || null
    }));
};

export const completeRunJob = async (runId, payload, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'completeRunJob');
    const status = String(payload?.status || '').trim().toLowerCase();
    if (!['passed', 'failed', 'cancelled', 'timeout'].includes(status)) {
        throw new Error('run status is invalid');
    }
    const summary = payload?.resultSummary && typeof payload.resultSummary === 'object'
        ? payload.resultSummary
        : { message: String(payload?.resultSummary || '') };
    const [result] = await pool.query(
        `
        UPDATE qa_test_runs
        SET status = ?,
            result_summary = ?,
            ended_at = NOW(),
            updated_at = NOW()
        WHERE id = ?
          AND tenant_id = ?
        `,
        [status, JSON.stringify(summary), runId, safeTenantId]
    );
    if (!result.affectedRows) throw new Error('Run not found');
    return getTestRunById(runId, safeTenantId);
};

export const addRunArtifact = async (runId, payload, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'addRunArtifact');
    const artifactType = String(payload?.artifactType || '').trim().toLowerCase();
    const fileName = String(payload?.fileName || '').trim();
    if (!artifactType || !fileName) {
        throw new Error('artifactType and fileName are required');
    }
    const [runRows] = await pool.query(
        'SELECT id FROM qa_test_runs WHERE id = ? AND tenant_id = ? LIMIT 1',
        [runId, safeTenantId]
    );
    if (!runRows.length) throw new Error('Run not found');

    const id = randomUUID();
    await pool.query(
        `
        INSERT INTO qa_test_run_artifacts (
            id, run_id, artifact_type, file_name, file_path, file_url, size_bytes, tenant_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
        `,
        [
            id,
            runId,
            artifactType,
            fileName,
            String(payload?.filePath || '').trim() || null,
            String(payload?.fileUrl || '').trim() || null,
            payload?.sizeBytes != null ? Number(payload.sizeBytes) : null,
            safeTenantId
        ]
    );
    const [rows] = await pool.query(
        'SELECT * FROM qa_test_run_artifacts WHERE id = ? AND tenant_id = ? LIMIT 1',
        [id, safeTenantId]
    );
    return normalizeRunArtifactRow(rows[0]);
};

export const deleteRunJob = async (runId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'deleteRunJob');
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [runRows] = await conn.query(
            'SELECT id FROM qa_test_runs WHERE id = ? AND tenant_id = ? LIMIT 1',
            [runId, safeTenantId]
        );
        if (!runRows.length) {
            throw new Error('Run not found');
        }
        await conn.query(
            'DELETE FROM qa_test_run_artifacts WHERE run_id = ? AND tenant_id = ?',
            [runId, safeTenantId]
        );
        await conn.query('DELETE FROM qa_test_runs WHERE id = ? AND tenant_id = ?', [runId, safeTenantId]);
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// --------------- Test Case Archive ---------------

export const createTestCaseArchive = async (payload, userId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'createTestCaseArchive');
    const {
        productLineId,
        iterationId = null,
        version = null,
        remark = ''
    } = payload;

    if (!productLineId) throw new Error('Product line is required');

    const archiveId = randomUUID();
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const hasCaseNotesInCases = await checkQaTestCasesCaseNotesColumn();
        const hasCaseNotesInArchiveItems = await checkQaArchiveItemsCaseNotesColumn();
        const hasArchiveModulesTable = await checkQaArchiveModulesTable();

        const [countRows] = await conn.query(
            'SELECT COUNT(*) AS cnt FROM qa_test_cases WHERE product_line_id = ? AND tenant_id = ?',
            [productLineId, safeTenantId]
        );
        const caseCount = Number(countRows?.[0]?.cnt || 0);

        const [resourceRows] = await conn.query(
            `
            SELECT id, version, menu_json
            FROM license_resource_versions
            WHERE product_line_id = ?
              AND tenant_id = ?
              AND menu_json IS NOT NULL
            ORDER BY is_active DESC, created_at DESC, id DESC
            LIMIT 1
            `,
            [productLineId, safeTenantId]
        );
        const resourceVersion = Array.isArray(resourceRows) && resourceRows.length > 0 ? resourceRows[0] : null;
        const archiveModules = flattenArchiveModulesFromMenuJson(resourceVersion?.menu_json);

        await conn.query(
            `INSERT INTO qa_test_case_archives
                (id, product_line_id, iteration_id, version, remark, archived_by, tenant_id, archived_at, case_count, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, NOW())`,
            [archiveId, productLineId, iterationId, version, remark || '', userId ? parseInt(userId, 10) : null, safeTenantId, caseCount]
        );

        const [allModules] = await conn.query(
            'SELECT id, name, parent_id, source_uid, sort_order FROM qa_modules WHERE product_line_id = ? AND tenant_id = ?',
            [productLineId, safeTenantId]
        );
        const moduleMap = new Map(allModules.map(m => [m.id, m]));
        const buildModulePath = (moduleId) => {
            const parts = [];
            let cur = moduleMap.get(moduleId);
            while (cur) { parts.unshift(cur.name); cur = cur.parent_id ? moduleMap.get(cur.parent_id) : null; }
            return parts.join(' / ');
        };

        await conn.query(
            `INSERT INTO qa_test_case_archive_items
                (id, archive_id, original_case_id, case_no, title, expections, priority, case_status,
                 product_line_id, qa_module_id, qa_module_name, qa_module_path,
                 test_case_type, applicable_phase, preconditions${hasCaseNotesInArchiveItems ? ', case_notes' : ''},
                 test_steps, automation_script, tags,
                 linked_product_requirement_ids, linked_rd_task_ids, linked_ticket_ids,
                 created_by, owner_id, tenant_id, created_at, updated_at)
             SELECT
                UUID(), ?, id, case_no, title, expections, priority, case_status,
                product_line_id, qa_module_id, NULL, NULL,
                test_case_type, applicable_phase, preconditions${hasCaseNotesInArchiveItems && hasCaseNotesInCases ? ', case_notes' : (hasCaseNotesInArchiveItems ? ", ''" : '')},
                test_steps, automation_script, tags,
                linked_product_requirement_ids, linked_rd_task_ids, linked_ticket_ids,
                created_by, owner_id, tenant_id, created_at, updated_at
             FROM qa_test_cases
             WHERE product_line_id = ?
               AND tenant_id = ?`,
            [archiveId, productLineId, safeTenantId]
        );

        const [insertedItems] = await conn.query(
            'SELECT id, original_case_id, qa_module_id FROM qa_test_case_archive_items WHERE archive_id = ? AND tenant_id = ?',
            [archiveId, safeTenantId]
        );
        const originalCaseIds = insertedItems
            .map((item) => String(item.original_case_id || '').trim())
            .filter(Boolean);
        const refPathByCaseId = new Map();
        if (originalCaseIds.length > 0) {
            const placeholders = originalCaseIds.map(() => '?').join(',');
            const [sourceCaseRows] = await conn.query(
                `SELECT id, qa_resource_menu_ref FROM qa_test_cases WHERE id IN (${placeholders}) AND tenant_id = ?`,
                [...originalCaseIds, safeTenantId]
            );
            for (const row of sourceCaseRows) {
                const ref = parseQaResourceMenuRefFromRow(row.qa_resource_menu_ref);
                const path = buildQaModulePathFromResourceRef(ref);
                if (path) {
                    refPathByCaseId.set(String(row.id), path);
                }
            }
        }
        for (const item of insertedItems) {
            const originalCaseId = String(item.original_case_id || '').trim();
            const refPath = originalCaseId ? refPathByCaseId.get(originalCaseId) : '';
            if (refPath) {
                const segments = refPath.split(' / ').filter(Boolean);
                const moduleName = segments.length > 0 ? segments[segments.length - 1] : null;
                await conn.query(
                    'UPDATE qa_test_case_archive_items SET qa_module_name = ?, qa_module_path = ? WHERE id = ?',
                    [moduleName, refPath, item.id]
                );
                continue;
            }
            if (item.qa_module_id) {
                const mod = moduleMap.get(item.qa_module_id);
                if (mod) {
                    await conn.query(
                        'UPDATE qa_test_case_archive_items SET qa_module_name = ?, qa_module_path = ? WHERE id = ?',
                        [mod.name, buildModulePath(item.qa_module_id), item.id]
                    );
                }
            }
        }

        const archiveModuleRows = archiveModules.length > 0
            ? archiveModules
            : flattenArchiveModulesFromQaModules(allModules);
        if (hasArchiveModulesTable && archiveModuleRows.length > 0) {
            for (const moduleRow of archiveModuleRows) {
                await conn.query(
                    `
                    INSERT INTO qa_test_case_archive_modules (
                        id, archive_id, module_key, module_uid, module_name, module_path,
                        parent_module_key, depth, sort_order, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                    `,
                    [
                        randomUUID(),
                        archiveId,
                        moduleRow.moduleKey,
                        moduleRow.moduleUid,
                        moduleRow.moduleName,
                        moduleRow.modulePath,
                        moduleRow.parentModuleKey,
                        moduleRow.depth,
                        moduleRow.sortOrder
                    ]
                );
            }
        }

        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    return getTestCaseArchiveById(archiveId, safeTenantId);
};

export const getTestCaseArchives = async (productLineId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestCaseArchives');
    const conditions = [];
    const params = [];
    conditions.push('a.tenant_id = ?');
    params.push(safeTenantId);
    if (productLineId) {
        conditions.push('a.product_line_id = ?');
        params.push(productLineId);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.query(
        `SELECT a.*,
                u.name AS archived_by_name,
                pi.name AS iteration_name,
                pi.version AS iteration_version,
                pl.name AS product_line_name
         FROM qa_test_case_archives a
         LEFT JOIN users u ON u.id = a.archived_by
         LEFT JOIN product_iterations pi ON pi.id = a.iteration_id
         LEFT JOIN product_lines pl ON pl.id = a.product_line_id
         ${whereClause}
         ORDER BY a.archived_at DESC`,
        params
    );

    return rows.map(r => ({
        id: r.id,
        productLineId: r.product_line_id,
        productLineName: r.product_line_name || null,
        iterationId: r.iteration_id,
        iterationName: r.iteration_name || null,
        iterationVersion: r.iteration_version || null,
        version: r.version,
        remark: r.remark || '',
        archivedBy: r.archived_by != null ? String(r.archived_by) : null,
        archivedByName: r.archived_by_name || null,
        archivedAt: r.archived_at,
        caseCount: r.case_count || 0,
        createdAt: r.created_at
    }));
};

const getTestCaseArchiveById = async (archiveId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestCaseArchiveById');
    const [rows] = await pool.query(
        `SELECT a.*,
                u.name AS archived_by_name,
                pi.name AS iteration_name,
                pi.version AS iteration_version,
                pl.name AS product_line_name
         FROM qa_test_case_archives a
         LEFT JOIN users u ON u.id = a.archived_by
         LEFT JOIN product_iterations pi ON pi.id = a.iteration_id
         LEFT JOIN product_lines pl ON pl.id = a.product_line_id
         WHERE a.id = ?
           AND a.tenant_id = ?
         LIMIT 1`,
        [archiveId, safeTenantId]
    );
    if (!rows.length) throw new Error('Archive not found');
    const r = rows[0];
    return {
        id: r.id,
        productLineId: r.product_line_id,
        productLineName: r.product_line_name || null,
        iterationId: r.iteration_id,
        iterationName: r.iteration_name || null,
        iterationVersion: r.iteration_version || null,
        version: r.version,
        remark: r.remark || '',
        archivedBy: r.archived_by != null ? String(r.archived_by) : null,
        archivedByName: r.archived_by_name || null,
        archivedAt: r.archived_at,
        caseCount: r.case_count || 0,
        createdAt: r.created_at
    };
};

export const getTestCaseArchiveDetail = async (archiveId, tenantId) => {
    const safeTenantId = requireQaTenantId(tenantId, 'getTestCaseArchiveDetail');
    const archive = await getTestCaseArchiveById(archiveId, safeTenantId);
    const hasArchiveModulesTable = await checkQaArchiveModulesTable();

    const [itemRows] = await pool.query(
        `SELECT ai.*,
                creator.name AS created_by_name,
                owner_user.name AS owner_name
         FROM qa_test_case_archive_items ai
         LEFT JOIN users creator ON creator.id = ai.created_by
         LEFT JOIN users owner_user ON owner_user.id = ai.owner_id
         WHERE ai.archive_id = ?
           AND ai.tenant_id = ?
         ORDER BY ai.case_no ASC`,
        [archiveId, safeTenantId]
    );

    const items = itemRows.map(row => ({
        id: row.id,
        archiveId: row.archive_id,
        originalCaseId: row.original_case_id,
        caseNo: row.case_no ?? null,
        title: row.title,
        expections: row.expections || '',
        priority: row.priority || 'Level 3',
        caseStatus: row.case_status || 'PendingReview',
        productLineId: row.product_line_id || null,
        qaModuleId: row.qa_module_id || null,
        qaModuleName: row.qa_module_name || null,
        qaModulePath: row.qa_module_path || null,
        testCaseType: row.test_case_type || 'Unit Testing',
        applicablePhase: parseApplicablePhase(row.applicable_phase),
        preconditions: row.preconditions || '',
        caseNotes: row.case_notes || '',
        testSteps: parseTestSteps(row.test_steps),
        automationScript: parseAutomationScript(row.automation_script),
        tags: parseJsonArray(row.tags),
        linkedProductRequirementIds: parseJsonArray(row.linked_product_requirement_ids),
        linkedRdTaskIds: parseJsonArray(row.linked_rd_task_ids),
        linkedTicketIds: parseJsonArray(row.linked_ticket_ids),
        createdBy: row.created_by != null ? String(row.created_by) : null,
        createdByName: row.created_by_name || null,
        assignedTo: row.owner_id != null ? String(row.owner_id) : null,
        assignedToName: row.owner_name || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    }));

    let modules = [];
    if (hasArchiveModulesTable) {
        const [moduleRows] = await pool.query(
            `
            SELECT module_key, module_uid, module_name, module_path, parent_module_key, depth, sort_order
            FROM qa_test_case_archive_modules
            WHERE archive_id = ?
            ORDER BY depth ASC, sort_order ASC, module_path ASC
            `,
            [archiveId]
        );
        modules = (Array.isArray(moduleRows) ? moduleRows : []).map((row) => ({
            moduleKey: row.module_key,
            moduleUid: row.module_uid || null,
            moduleName: row.module_name,
            modulePath: row.module_path,
            parentModuleKey: row.parent_module_key || null,
            depth: Number(row.depth || 0),
            sortOrder: Number(row.sort_order || 0)
        }));
    }

    return { ...archive, items, modules };
};
