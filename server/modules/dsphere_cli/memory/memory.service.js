import crypto from 'crypto';
import pool from '../../../db.js';
import { tenantWhere } from '../../../utils/tenantScope.js';
import { sendEmail } from '../../../emailService.js';
import { getActionVerificationTemplate } from '../../../templates/email.js';

const CATEGORY_SET = new Set([
    'conversational',
    'automation_execution',
    'task_orchestration',
    'configuration_management',
    'unknown_fallback',
    'system_transport',
    'feedback_quality'
]);

const CALLER_TYPE_SET = new Set([
    'human_cli',
    'runner_job',
    'api_trigger',
    'internal_agent',
    'scheduled_task',
    'browser_extension'
]);

const SOURCE_CHANNEL_SET = new Set(['terminal', 'http', 'ws', 'job_queue', 'browser_extension']);

const normalizeString = (value) => String(value || '').trim();

/** Align with `cli_memory_items.goal_key` / `intent_key` varchar(191). */
const truncateVarchar191 = (value) => {
    const s = normalizeString(value);
    if (!s) return null;
    const max = 191;
    if (s.length <= max) return s;
    return `${s.slice(0, max - 1)}…`;
};
const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
};
const toNullableNumber = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const stableHash = (value) => crypto.createHash('sha256').update(String(value || '')).digest('hex');

const normalizeCategory = (value) => {
    const normalized = normalizeString(value).toLowerCase();
    return CATEGORY_SET.has(normalized) ? normalized : 'system_transport';
};

const normalizeCallerType = (value) => {
    const normalized = normalizeString(value).toLowerCase();
    return CALLER_TYPE_SET.has(normalized) ? normalized : 'human_cli';
};

const normalizeSourceChannel = (value) => {
    const normalized = normalizeString(value).toLowerCase();
    return SOURCE_CHANNEL_SET.has(normalized) ? normalized : 'terminal';
};

const normalizeStatus = (value) => {
    const normalized = normalizeString(value).toLowerCase();
    if (normalized === 'canceled') return 'cancelled';
    if (['started', 'running', 'succeeded', 'failed', 'cancelled', 'partial'].includes(normalized)) {
        return normalized;
    }
    return 'started';
};

const expiryDaysByCategory = {
    conversational: 365,
    automation_execution: 365,
    task_orchestration: 400,
    configuration_management: 730,
    unknown_fallback: 180,
    system_transport: 30,
    feedback_quality: 1825
};

const computeExpiresAt = (category, explicitExpiresAt) => {
    const explicit = normalizeString(explicitExpiresAt);
    if (explicit) return explicit;
    const days = expiryDaysByCategory[category] || 180;
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
};

const normalizeItem = (item = {}, options = {}) => {
    const payload = item?.payload && typeof item.payload === 'object' ? item.payload : {};
    const interactionId = normalizeString(item.interactionId) || crypto.randomUUID();
    const workspaceId = normalizeString(item.workspaceId || options.workspaceId);
    if (!workspaceId) throw new Error('workspaceId is required');
    const commandName = normalizeString(item.commandName);
    if (!commandName) throw new Error('commandName is required');
    const category = normalizeCategory(item.category);
    const summary = normalizeString(item.summary || payload.summary || payload.message || '');
    const requestHash = normalizeString(item.requestHash) || (summary ? stableHash(summary) : null);
    const responseHash = normalizeString(item.responseHash) || (
        payload?.response ? stableHash(JSON.stringify(payload.response)) : null
    );
    const createdAt = normalizeString(item.timestamp) || new Date().toISOString();

    return {
        interactionId,
        workspaceId,
        userId: toNullableInt(item.userId ?? options.userId),
        callerType: normalizeCallerType(item.callerType),
        callerId: normalizeString(item.callerId || options.callerId) || null,
        sourceChannel: normalizeSourceChannel(item.sourceChannel),
        commandName,
        category,
        sessionId: normalizeString(item.sessionId) || null,
        taskId: normalizeString(item.taskId) || null,
        jobId: normalizeString(item.jobId) || null,
        goalKey: truncateVarchar191(item.goalKey),
        intentKey: truncateVarchar191(item.intentKey),
        host: normalizeString(item.host) || null,
        capability: normalizeString(item.capability) || null,
        status: normalizeStatus(item.status),
        latencyMs: toNullableInt(item.latencyMs),
        requestHash,
        responseHash,
        errorCode: normalizeString(item.errorCode) || null,
        privacyClass: ['public', 'internal', 'sensitive', 'restricted'].includes(normalizeString(item.privacyClass))
            ? normalizeString(item.privacyClass)
            : 'internal',
        redactionVersion: normalizeString(item.redactionVersion) || 'v1',
        qualityScore: toNullableNumber(item.qualityScore),
        importanceScore: toNullableNumber(item.importanceScore),
        tokenIn: toNullableInt(item.tokenIn),
        tokenOut: toNullableInt(item.tokenOut),
        schemaVersion: toNullableInt(item.schemaVersion) || 1,
        payloadJson: payload,
        createdAt: createdAt.slice(0, 19).replace('T', ' '),
        expiresAt: computeExpiresAt(category, item.expiresAt),
        summary
    };
};

export const ingestMemoryItems = async ({ items = [], workspaceId, userId, callerId } = {}, _tenantId = null) => {
    const list = Array.isArray(items) ? items : [];
    if (list.length <= 0) {
        return { accepted: 0, interactionIds: [] };
    }
    const acceptedIds = [];
    for (const rawItem of list) {
        const item = normalizeItem(rawItem, { workspaceId, userId, callerId });
        await pool.query(
            `
            INSERT INTO cli_memory_items (
                interaction_id, workspace_id, user_id, caller_type, caller_id, source_channel, command_name, category,
                session_id, task_id, job_id, goal_key, intent_key, host, capability, status, latency_ms,
                request_hash, response_hash, error_code, privacy_class, redaction_version, quality_score, importance_score,
                token_in, token_out, schema_version, payload_json, created_at, updated_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, NOW(), ?)
            ON DUPLICATE KEY UPDATE
                updated_at = NOW(),
                status = VALUES(status),
                latency_ms = VALUES(latency_ms),
                error_code = VALUES(error_code),
                quality_score = COALESCE(VALUES(quality_score), quality_score),
                importance_score = COALESCE(VALUES(importance_score), importance_score),
                payload_json = VALUES(payload_json),
                expires_at = VALUES(expires_at)
            `,
            [
                item.interactionId,
                item.workspaceId,
                item.userId,
                item.callerType,
                item.callerId,
                item.sourceChannel,
                item.commandName,
                item.category,
                item.sessionId,
                item.taskId,
                item.jobId,
                item.goalKey,
                item.intentKey,
                item.host,
                item.capability,
                item.status,
                item.latencyMs,
                item.requestHash,
                item.responseHash,
                item.errorCode,
                item.privacyClass,
                item.redactionVersion,
                item.qualityScore,
                item.importanceScore,
                item.tokenIn,
                item.tokenOut,
                item.schemaVersion,
                JSON.stringify(item.payloadJson || {}),
                item.createdAt,
                item.expiresAt
            ]
        );
        acceptedIds.push(item.interactionId);
    }
    return { accepted: acceptedIds.length, interactionIds: acceptedIds };
};

export const queryMemoryItems = async ({
    workspaceId,
    userId,
    commandName,
    callerType,
    category,
    goalKey,
    limit = 20,
    offset = 0,
    searchText = ''
} = {}, _tenantId = null) => {
    const safeWorkspaceId = normalizeString(workspaceId);
    if (!safeWorkspaceId) throw new Error('workspaceId is required');
    const clauses = ['workspace_id = ?'];
    const params = [safeWorkspaceId];
    const safeUserId = toNullableInt(userId);
    if (safeUserId != null) {
        clauses.push('user_id = ?');
        params.push(safeUserId);
    }
    const safeCommand = normalizeString(commandName);
    if (safeCommand) {
        clauses.push('command_name = ?');
        params.push(safeCommand);
    }
    const safeCaller = normalizeString(callerType);
    if (safeCaller) {
        clauses.push('caller_type = ?');
        params.push(normalizeCallerType(safeCaller));
    }
    const safeCategory = normalizeString(category);
    if (safeCategory) {
        clauses.push('category = ?');
        params.push(normalizeCategory(safeCategory));
    }
    const safeGoalKey = normalizeString(goalKey);
    if (safeGoalKey) {
        clauses.push('goal_key = ?');
        params.push(safeGoalKey);
    }
    const q = normalizeString(searchText);
    if (q) {
        clauses.push('(JSON_UNQUOTE(JSON_EXTRACT(payload_json, "$.summary")) LIKE ? OR JSON_UNQUOTE(JSON_EXTRACT(payload_json, "$.message")) LIKE ?)');
        params.push(`%${q}%`, `%${q}%`);
    }
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 20));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const [rows] = await pool.query(
        `
        SELECT *
        FROM cli_memory_items
        WHERE ${clauses.join(' AND ')}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?
        `,
        [...params, safeLimit, safeOffset]
    );
    return rows;
};

export const buildMemoryHintsForGoal = async ({
    workspaceId,
    goal = '',
    commandName = '',
    callerType = '',
    automationProfile = null,
    userId = null,
    limit = 8,
    /** When true, only memory rows with status=succeeded are considered (avoids failed runs steering the planner). */
    succeededOnly = false
} = {}, tenantId = null) => {
    const safeWorkspaceId = normalizeString(workspaceId);
    if (!safeWorkspaceId) throw new Error('workspaceId is required');
    const safeGoal = normalizeString(goal).toLowerCase();
    const words = safeGoal.split(/[\s,.;:，。；：]+/).map((w) => w.trim()).filter((w) => w.length >= 3).slice(0, 12);
    const safeUserId = toNullableInt(userId);
    const candidates = await queryMemoryItems({
        workspaceId: safeWorkspaceId,
        userId: safeUserId != null ? safeUserId : undefined,
        commandName,
        callerType,
        limit: 120
    }, tenantId);
    const succeededNorm = (row) => String(row?.status || '').trim().toLowerCase() === 'succeeded';
    const poolRows = succeededOnly ? candidates.filter(succeededNorm) : candidates;
    const normalizeProfileValue = (value) => normalizeString(value).toLowerCase();
    const profileTarget = automationProfile && typeof automationProfile === 'object'
        ? {
            profileId: normalizeProfileValue(automationProfile?.workflow?.profileId || automationProfile?.profileId),
            route: normalizeProfileValue(automationProfile?.workflow?.route || automationProfile?.route),
            appScope: normalizeProfileValue(automationProfile?.workflow?.appScope || automationProfile?.appScope),
            runtimeScope: normalizeProfileValue(automationProfile?.workflow?.runtimeScope || automationProfile?.runtimeScope),
            interactionMode: normalizeProfileValue(automationProfile?.workflow?.interactionMode || automationProfile?.interactionMode)
        }
        : null;
    const scoreProfileSimilarity = (payload = {}) => {
        if (!profileTarget) return 0;
        const source = payload?.automationProfile && typeof payload.automationProfile === 'object'
            ? payload.automationProfile
            : {};
        const profileId = normalizeProfileValue(source?.profileId);
        if (profileTarget.profileId && profileId && profileTarget.profileId === profileId) return 2.2;
        let score = 0;
        if (profileTarget.route && normalizeProfileValue(source?.route) === profileTarget.route) score += 0.7;
        if (profileTarget.appScope && normalizeProfileValue(source?.appScope) === profileTarget.appScope) score += 0.5;
        if (profileTarget.runtimeScope && normalizeProfileValue(source?.runtimeScope) === profileTarget.runtimeScope) score += 0.5;
        if (profileTarget.interactionMode && normalizeProfileValue(source?.interactionMode) === profileTarget.interactionMode) score += 0.5;
        return score;
    };
    const scored = poolRows.map((row) => {
        const payload = row?.payload_json && typeof row.payload_json === 'object' ? row.payload_json : {};
        const summary = normalizeString(payload.summary || payload.message || row.command_name);
        const haystack = `${summary} ${normalizeString(payload.goal)} ${normalizeString(row.goal_key)}`.toLowerCase();
        let score = Number(row.quality_score || 0);
        for (const word of words) {
            if (haystack.includes(word)) score += 1;
        }
        if (row.status === 'succeeded') score += 0.75;
        if (row.category === 'feedback_quality') score += 0.25;
        score += scoreProfileSimilarity(payload);
        return { row, summary, score };
    });
    scored.sort((a, b) => b.score - a.score || new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime());
    const top = scored.slice(0, Math.max(1, Math.min(32, Number(limit) || 8)));
    return {
        workspaceId: safeWorkspaceId,
        goal: safeGoal,
        hints: top.map((entry) => ({
            interactionId: entry.row.interaction_id,
            commandName: entry.row.command_name,
            category: entry.row.category,
            summary: entry.summary || '(no summary)',
            qualityScore: Number(entry.row.quality_score || 0),
            status: entry.row.status,
            createdAt: entry.row.created_at
        }))
    };
};

export const upsertMemoryFeedback = async ({
    workspaceId,
    targetInteractionId,
    feedbackType,
    scoreDelta = 0,
    reasonCode = '',
    reviewerId = null
} = {}, tenantId = null) => {
    const safeWorkspaceId = normalizeString(workspaceId);
    if (!safeWorkspaceId) throw new Error('workspaceId is required');
    const safeTargetId = normalizeString(targetInteractionId);
    if (!safeTargetId) throw new Error('targetInteractionId is required');
    const delta = Number.isFinite(Number(scoreDelta)) ? Number(scoreDelta) : 0;
    await pool.query(
        `
        UPDATE cli_memory_items
        SET quality_score = COALESCE(quality_score, 0) + ?,
            updated_at = NOW()
        WHERE interaction_id = ? AND workspace_id = ?
        `,
        [delta, safeTargetId, safeWorkspaceId]
    );
    const feedbackInteractionId = crypto.randomUUID();
    await ingestMemoryItems({
        workspaceId: safeWorkspaceId,
        userId: reviewerId,
        items: [{
            interactionId: feedbackInteractionId,
            commandName: 'memory-feedback',
            callerType: 'human_cli',
            sourceChannel: 'http',
            category: 'feedback_quality',
            status: 'succeeded',
            qualityScore: delta,
            payload: {
                feedbackType: normalizeString(feedbackType) || 'manual',
                targetInteractionId: safeTargetId,
                scoreDelta: delta,
                reasonCode: normalizeString(reasonCode) || null
            }
        }]
    }, tenantId);
    return {
        interactionId: feedbackInteractionId,
        targetInteractionId: safeTargetId,
        appliedScoreDelta: delta
    };
};

export const syncMemoryBatch = async ({
    workspaceId,
    userId,
    callerId,
    items = [],
    syncScope = 'global'
} = {}, tenantId = null) => {
    const safeItems = Array.isArray(items) ? items : [];
    const result = await ingestMemoryItems({
        workspaceId,
        userId,
        callerId,
        items: safeItems
    }, tenantId);
    const localSequences = safeItems
        .map((item) => Number(item?.localSequence))
        .filter((value) => Number.isFinite(value) && value >= 0);
    const lastAckSequence = localSequences.length > 0 ? Math.max(...localSequences) : 0;
    await pool.query(
        `
        INSERT INTO cli_memory_sync_state (
            workspace_id, caller_id, sync_scope, last_ack_sequence, last_ack_interaction_id, last_sync_at, status, error_message, updated_at
        ) VALUES (?, ?, ?, ?, ?, NOW(), 'idle', NULL, NOW())
        ON DUPLICATE KEY UPDATE
            last_ack_sequence = GREATEST(last_ack_sequence, VALUES(last_ack_sequence)),
            last_ack_interaction_id = VALUES(last_ack_interaction_id),
            last_sync_at = NOW(),
            status = 'idle',
            error_message = NULL,
            updated_at = NOW()
        `,
        [
            normalizeString(workspaceId),
            normalizeString(callerId) || null,
            normalizeString(syncScope) || 'global',
            lastAckSequence,
            result.interactionIds[result.interactionIds.length - 1] || null
        ]
    );
    return {
        ...result,
        lastAckSequence
    };
};

const maskEmail = (email) => {
    const s = normalizeString(email);
    if (!s) return '***';
    const [local, domain] = s.split('@');
    if (!domain) return '***';
    const visibleLocal = local.length <= 2 ? local[0] + '***' : local[0] + '***' + local.slice(-1);
    return `${visibleLocal}@${domain}`;
};

export const requestMemoryErase = async ({ userId } = {}) => {
    const safeUserId = toNullableInt(userId);
    if (!safeUserId) throw new Error('userId is required');

    const [users] = await pool.query(
        'SELECT id, name, email FROM users WHERE id = ? LIMIT 1',
        [safeUserId]
    );
    if (!users.length) throw new Error('User not found');
    const user = users[0];
    const email = normalizeString(user.email);
    if (!email) throw new Error('User has no email configured');

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60000);

    await pool.query(
        'INSERT INTO login_codes (email, code, expires_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE code = ?, expires_at = ?',
        [email, code, expiresAt, code, expiresAt]
    );

    const html = getActionVerificationTemplate(user.name || email, code, 'Erase CLI Memory');
    const subject = '[DSphere] 安全验证：Erase CLI Memory';
    await sendEmail(email, subject, html);

    return { codeSent: true, emailHint: maskEmail(email) };
};

export const confirmMemoryErase = async ({ userId, workspaceId, code } = {}, tenantId = null) => {
    const safeUserId = toNullableInt(userId);
    if (!safeUserId) throw new Error('userId is required');
    const safeWorkspaceId = normalizeString(workspaceId);
    if (!safeWorkspaceId) throw new Error('workspaceId is required');
    const safeCode = normalizeString(code);
    if (!safeCode) throw new Error('verification code is required');

    const [users] = await pool.query(
        'SELECT id, email FROM users WHERE id = ? LIMIT 1',
        [safeUserId]
    );
    if (!users.length) throw new Error('User not found');
    const email = normalizeString(users[0].email);
    if (!email) throw new Error('User has no email configured');

    const [codeRows] = await pool.query(
        'SELECT * FROM login_codes WHERE email = ? AND code = ? AND expires_at > NOW()',
        [email, safeCode]
    );
    if (!codeRows.length) throw new Error('Invalid or expired verification code');

    await pool.query('DELETE FROM login_codes WHERE email = ?', [email]);

    const [itemsResult] = await pool.query(
        'DELETE FROM cli_memory_items WHERE user_id = ? AND workspace_id = ?',
        [safeUserId, safeWorkspaceId]
    );
    const [syncResult] = await pool.query(
        'DELETE FROM cli_memory_sync_state WHERE workspace_id = ?',
        [safeWorkspaceId]
    );
    const tw = tenantWhere(tenantId);
    const [cacheResult] = await pool.query(
        `DELETE FROM cli_memory_cache WHERE user_id = ? AND workspace_id = ? AND (${tw.whereClause})`,
        [safeUserId, safeWorkspaceId, ...tw.params]
    );

    const deletedCount = (itemsResult?.affectedRows || 0)
        + (syncResult?.affectedRows || 0)
        + (cacheResult?.affectedRows || 0);

    return { erased: true, deletedCount };
};
