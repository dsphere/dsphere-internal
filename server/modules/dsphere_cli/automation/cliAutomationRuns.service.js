import pool from '../../../db.js';

const normalizeString = (value) => String(value || '').trim();

const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
};

const parsePayloadJson = (raw) => {
    if (raw == null) return {};
    if (typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }
    return {};
};

const formatModelLabel = (provider, model) => {
    const p = normalizeString(provider);
    const m = normalizeString(model);
    if (p && m) return `${p}/${m}`;
    return m || p || null;
};

/**
 * Build a normalized timeline step from one cli_memory_items row (automation progress).
 * @param {object} row
 * @returns {object|null}
 */
export const buildStepFromMemoryRow = (row) => {
    const payload = parsePayloadJson(row.payload_json);
    const ev = payload?.event && typeof payload.event === 'object' ? payload.event : null;
    const summary = normalizeString(payload.summary || payload.message || row.command_name);
    const createdAt = row.created_at ? new Date(row.created_at).toISOString() : null;
    const interactionId = normalizeString(row.interaction_id);

    if (!ev) {
        return {
            interactionId,
            createdAt,
            eventType: 'summary',
            summary,
            modelProvider: null,
            modelName: null,
            modelLabel: null,
            screenshotPath: null,
            screenshotFilePath: null,
            screenshotFileUrl: null
        };
    }

    const type = normalizeString(ev.type);
    let modelProvider = null;
    let modelName = null;

    if (type === 'ai_interaction') {
        modelProvider = normalizeString(ev.provider || ev.aiModel?.provider) || null;
        modelName = normalizeString(ev.model || ev.aiModel?.modelName) || null;
    } else if (type === 'filesystem_ai_interaction' || type === 'terminal_ai_interaction') {
        modelProvider = normalizeString(ev.provider || ev.aiModel?.provider) || null;
        modelName = normalizeString(ev.model || ev.modelName || ev.usedModelName || ev.aiModel?.modelName) || null;
    }

    return {
        interactionId,
        createdAt,
        eventType: type || 'event',
        summary,
        step: ev.step != null ? ev.step : null,
        stage: ev.stage != null ? String(ev.stage) : null,
        modelProvider,
        modelName,
        modelLabel: formatModelLabel(modelProvider, modelName),
        screenshotPath: normalizeString(ev.screenshotPath) || null,
        screenshotFilePath: normalizeString(ev.screenshotFilePath) || null,
        screenshotFileUrl: normalizeString(ev.screenshotFileUrl) || null
    };
};

const deriveRunStatus = (rows) => {
    let status = 'running';
    for (const row of rows) {
        const s = normalizeString(row.status).toLowerCase();
        if (s === 'failed') status = 'failed';
        else if (s === 'succeeded' && status !== 'failed') status = 'succeeded';
        else if (s === 'partial' && status === 'running') status = 'partial';
    }
    return status;
};

/** Workflow recorder noise uses capability browser_workflow_record (still excluded below). */
const automationRunWhereClause = `
    m.user_id = ?
    AND m.category = 'automation_execution'
    AND m.session_id IS NOT NULL
    AND TRIM(m.session_id) <> ''
    AND (m.capability IS NULL OR m.capability <> 'browser_workflow_record')
`;

/**
 * @param {{ userId: number|string, limit?: number, offset?: number }} opts
 */
export const listAutomationRuns = async ({ userId, limit = 30, offset = 0 } = {}) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw new Error('userId is required');

    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const [rows] = await pool.query(
        `
        SELECT
            m.session_id AS sessionId,
            MIN(m.created_at) AS startedAt,
            MAX(m.created_at) AS lastEventAt,
            ANY_VALUE(m.command_name) AS commandName,
            ANY_VALUE(m.goal_key) AS goalKey,
            ANY_VALUE(m.workspace_id) AS workspaceId,
            ANY_VALUE(m.user_id) AS userId,
            ANY_VALUE(u.name) AS userName,
            COUNT(*) AS eventCount,
            MAX(CASE WHEN LOWER(m.status) = 'failed' THEN 1 ELSE 0 END) AS hasFailed,
            MAX(CASE WHEN LOWER(m.status) = 'succeeded' THEN 1 ELSE 0 END) AS hasSucceeded,
            MAX(CASE WHEN LOWER(m.status) = 'partial' THEN 1 ELSE 0 END) AS hasPartial
        FROM cli_memory_items m
        LEFT JOIN users u ON u.id = m.user_id
        WHERE ${automationRunWhereClause}
        GROUP BY m.session_id
        ORDER BY lastEventAt DESC
        LIMIT ? OFFSET ?
        `,
        [uid, safeLimit, safeOffset]
    );

    const deriveListStatus = (r) => {
        if (Number(r.hasFailed) > 0) return 'failed';
        if (Number(r.hasSucceeded) > 0) return 'succeeded';
        if (Number(r.hasPartial) > 0) return 'partial';
        return 'running';
    };

    return (Array.isArray(rows) ? rows : []).map((r) => ({
        sessionId: normalizeString(r.sessionId),
        startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : null,
        lastEventAt: r.lastEventAt ? new Date(r.lastEventAt).toISOString() : null,
        commandName: normalizeString(r.commandName) || null,
        goalKey: r.goalKey != null ? String(r.goalKey) : null,
        workspaceId: normalizeString(r.workspaceId) || null,
        userId: r.userId != null ? Number(r.userId) : null,
        userName: r.userName ? String(r.userName) : null,
        eventCount: Number(r.eventCount) || 0,
        status: deriveListStatus(r)
    }));
};

/**
 * Paged variant for Technical Center list views.
 * @param {{ userId: number|string, page?: number, pageSize?: number }} opts
 */
export const listAutomationRunsPaged = async ({ userId, page = 1, pageSize = 20 } = {}) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw new Error('userId is required');
    const safePageSize = Math.max(1, Math.min(100, Number(pageSize) || 20));
    const safePage = Math.max(1, Number(page) || 1);
    const safeOffset = (safePage - 1) * safePageSize;

    const [countRows] = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM (
            SELECT m.session_id
            FROM cli_memory_items m
            WHERE ${automationRunWhereClause}
            GROUP BY m.session_id
        ) sessions
        `,
        [uid]
    );
    const total = Number(countRows?.[0]?.total || 0);
    const data = await listAutomationRuns({
        userId: uid,
        limit: safePageSize,
        offset: safeOffset
    });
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

/**
 * @param {{ userId: number|string, sessionId: string }} opts
 */
export const getAutomationRunDetail = async ({ userId, sessionId } = {}) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw new Error('userId is required');
    const sid = normalizeString(sessionId);
    if (!sid) throw new Error('sessionId is required');

    const [rows] = await pool.query(
        `
        SELECT m.*
        FROM cli_memory_items m
        WHERE ${automationRunWhereClause}
          AND m.session_id = ?
        ORDER BY m.created_at ASC, m.id ASC
        `,
        [uid, sid]
    );

    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) {
        const err = new Error('Automation run not found');
        err.code = 'automation_run_not_found';
        throw err;
    }

    const steps = list.map((row) => buildStepFromMemoryRow(row)).filter(Boolean);

    return {
        sessionId: sid,
        commandName: normalizeString(list[0]?.command_name) || null,
        goalKey: list[0]?.goal_key != null ? String(list[0].goal_key) : null,
        workspaceId: normalizeString(list[0]?.workspace_id) || null,
        startedAt: list[0]?.created_at ? new Date(list[0].created_at).toISOString() : null,
        lastEventAt: list[list.length - 1]?.created_at
            ? new Date(list[list.length - 1].created_at).toISOString()
            : null,
        status: deriveRunStatus(list),
        eventCount: list.length,
        steps
    };
};
