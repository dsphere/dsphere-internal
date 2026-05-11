import { randomUUID } from 'crypto';
import pool from '../../../db.js';
import { parseJsonArray, toNullableInt } from '../shared/dspherecli.shared.js';

const VIBE_IDE_TYPES = new Set([
    'cursor',
    'qoder',
    'claude_code',
    'trae',
    'antigravity',
    'codex',
    'openclaw',
    'opencode',
    'hermes',
    'gemini',
    'pi'
]);
const PLATFORMS = new Set(['windows', 'mac', 'linux']);

const toMysqlDatetime = (value) => {
    if (!value) return null;
    const ms = Date.parse(String(value));
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
};

const toUnixTs = (val) => {
    if (!val) return null;
    const ms = Date.parse(String(val));
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};
const AUTO_SCANNED_AGENT_TYPES = new Set([
    'cursor',
    'claude_code',
    'antigravity',
    'codex',
    'openclaw',
    'opencode',
    'hermes',
    'gemini',
    'pi'
]);

const parseJsonSafe = (val) => {
    if (!val) return null;
    try { return JSON.parse(val); } catch { return null; }
};

const normalizeAgentRow = (row) => ({
    id: row.id,
    userId: row.user_id != null ? String(row.user_id) : null,
    agentType: row.agent_type,
    agentName: row.agent_name || '',
    platform: row.platform,
    agentPath: row.agent_path || '',
    agentCliPath: row.agent_cli_path || '',
    runtimeMode: row.runtime_mode || 'local',
    status: row.status || 'offline',
    lastSeenAt: toUnixTs(row.last_seen_at),
    deviceName: row.device_name || '',
    deviceVersion: row.device_version || '',
    daemonId: row.daemon_id || '',
    cliVersion: row.cli_version || '',
    cliVersionLatest: row.cli_version_latest || '',
    metadata: parseJsonSafe(row.metadata_json),
    createdAt: toUnixTs(row.created_at),
    updatedAt: toUnixTs(row.updated_at)
});

const normalizeGlobalRuleRow = (row) => ({
    id: row.id,
    type: row.agent_type,
    ruleName: row.rule_name || '',
    createdBy: row.creator_name || (row.created_by_user_id != null ? String(row.created_by_user_id) : ''),
    createdByUserId: row.created_by_user_id != null ? String(row.created_by_user_id) : null,
    ruleDescription: row.rule_description || '',
    ruleFileName: row.rule_file_name || '',
    ruleFilePath: row.rule_file_path || '',
    ruleFileUrl: row.rule_file_url || '',
    ruleFileLocalPath: row.rule_file_local_path || '',
    version: row.version || '',
    tags: parseJsonArray(row.tags_json),
    isActive: row.is_active === 0 || row.is_active === false ? false : true,
    createdAt: toUnixTs(row.created_at),
    updatedAt: toUnixTs(row.updated_at)
});

const sanitizeAgentPayload = (payload) => {
    const agentType = String(payload?.agentType || payload?.agent_type || '').trim().toLowerCase();
    if (!VIBE_IDE_TYPES.has(agentType)) {
        throw new Error('invalid agent type');
    }
    const platform = String(payload?.platform || '').trim().toLowerCase();
    if (!PLATFORMS.has(platform)) {
        throw new Error('platform must be windows, mac, or linux');
    }
    const agentName = String(payload?.agentName || payload?.agent_name || '').trim();
    if (!agentName) throw new Error('agent name is required');
    return {
        agentType,
        agentName: agentName.slice(0, 255),
        platform,
        agentPath: String(payload?.agentPath || payload?.agent_path || '').trim().slice(0, 2048),
        agentCliPath: String(payload?.agentCliPath || payload?.agent_cli_path || '').trim().slice(0, 2048),
        runtimeMode: String(payload?.runtimeMode || payload?.runtime_mode || 'local').trim().slice(0, 32),
        status: String(payload?.status || 'offline').trim().slice(0, 32),
        lastSeenAt: toMysqlDatetime(payload?.lastSeenAt || payload?.last_seen_at),
        deviceName: String(payload?.deviceName || payload?.device_name || '').trim().slice(0, 255),
        deviceVersion: String(payload?.deviceVersion || payload?.device_version || '').trim().slice(0, 128),
        daemonId: String(payload?.daemonId || payload?.daemon_id || '').trim().slice(0, 255),
        cliVersion: String(payload?.cliVersion || payload?.cli_version || '').trim().slice(0, 64),
        cliVersionLatest: String(payload?.cliVersionLatest || payload?.cli_version_latest || '').trim().slice(0, 64),
        metadataJson: payload?.metadata != null ? JSON.stringify(payload.metadata).slice(0, 65000) : (payload?.metadata_json ?? payload?.metadataJson ?? null)
    };
};

const sanitizeGlobalRulePayload = (payload, options = {}) => {
    const agentType = String(payload?.agentType || payload?.type || '').trim().toLowerCase();
    if (!VIBE_IDE_TYPES.has(agentType)) {
        throw new Error('vibe coding rule type is invalid');
    }
    const ruleName = String(payload?.ruleName || '').trim();
    if (!ruleName) throw new Error('rule name is required');
    const ruleFilePath = String(payload?.ruleFilePath || '').trim();
    const ruleFileName = String(payload?.ruleFileName || '').trim();
    const ruleFileLocalPath = String(payload?.ruleFileLocalPath || '').trim();
    if (!ruleFilePath || !ruleFileName || !ruleFileLocalPath) {
        throw new Error('rule file path, name, and local path are required');
    }
    const tags = Array.isArray(payload?.tags)
        ? payload.tags.map((t) => String(t || '').trim()).filter(Boolean)
        : parseJsonArray(payload?.tags);
    const out = {
        agentType,
        ruleName: ruleName.slice(0, 512),
        ruleDescription: String(payload?.ruleDescription || '').trim(),
        ruleFileName: ruleFileName.slice(0, 512),
        ruleFilePath: ruleFilePath.slice(0, 1024),
        ruleFileUrl: String(payload?.ruleFileUrl || '').trim().slice(0, 2048) || null,
        ruleFileLocalPath: ruleFileLocalPath.slice(0, 2048),
        version: String(payload?.version || '').trim().slice(0, 64) || null,
        tagsJson: tags.length > 0 ? JSON.stringify(tags) : null,
        isActive: payload?.isActive === false ? 0 : 1
    };
    if (options.forCreate) {
        const c = toNullableInt(options.creatorUserIdNum);
        if (!c) throw new Error('userId is required');
        out.createdByUserId = c;
    }
    return out;
};

export const listVibeCodeAgentsForUser = async (userId) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const [rows] = await pool.query(
        `
        SELECT a.*, u.name AS user_name
        FROM vibe_code_agents a
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.user_id = ?
        ORDER BY a.agent_type ASC, a.platform ASC
        `,
        [actorId]
    );
    return (rows || []).map((r) => ({
        ...normalizeAgentRow(r),
        userName: r.user_name || null
    }));
};

/** One row for the signed-in user, or null if missing / wrong owner. */
export const getVibeCodeAgentByIdForUser = async (agentId, userId) => {
    const actorId = toNullableInt(userId);
    if (!actorId) return null;
    const id = String(agentId || '').trim();
    if (!id) return null;
    const [rows] = await pool.query(
        `
        SELECT a.*, u.name AS user_name
        FROM vibe_code_agents a
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.id = ? AND a.user_id = ?
        LIMIT 1
        `,
        [id, actorId]
    );
    if (!rows?.length) return null;
    return { ...normalizeAgentRow(rows[0]), userName: rows[0].user_name || null };
};

export const upsertVibeCodeAgent = async (payload, userId) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const [userRows] = await pool.query('SELECT id FROM users WHERE id = ? LIMIT 1', [actorId]);
    if (!userRows.length) throw new Error('user not found');
    const s = sanitizeAgentPayload(payload);
    const requestedId = String(payload?.id || '').trim();

    let rowId = requestedId;
    if (requestedId) {
        const [existingOwn] = await pool.query(
            'SELECT id FROM vibe_code_agents WHERE id = ? AND user_id = ? LIMIT 1',
            [requestedId, actorId]
        );
        if (existingOwn.length) {
            const [other] = await pool.query(
                `
                SELECT id FROM vibe_code_agents
                WHERE user_id = ? AND agent_type = ? AND platform = ? AND id <> ?
                LIMIT 1
                `,
                [actorId, s.agentType, s.platform, requestedId]
            );
            if (other.length) {
                throw new Error('Another row already uses this agent type and platform');
            }
            await pool.query(
                `
                UPDATE vibe_code_agents
                SET agent_type = ?, agent_name = ?, platform = ?, agent_path = ?, agent_cli_path = ?,
                    runtime_mode = ?, status = ?, last_seen_at = ?, device_name = ?, device_version = ?,
                    daemon_id = ?, cli_version = ?, cli_version_latest = ?, metadata_json = ?, updated_at = NOW()
                WHERE id = ? AND user_id = ?
                `,
                [s.agentType, s.agentName, s.platform, s.agentPath, s.agentCliPath,
                 s.runtimeMode, s.status, s.lastSeenAt, s.deviceName, s.deviceVersion,
                 s.daemonId, s.cliVersion, s.cliVersionLatest, s.metadataJson, requestedId, actorId]
            );
            rowId = requestedId;
        } else {
            const [dupMis] = await pool.query(
                `
                SELECT id FROM vibe_code_agents
                WHERE user_id = ? AND agent_type = ? AND platform = ?
                LIMIT 1
                `,
                [actorId, s.agentType, s.platform]
            );
            if (dupMis.length) {
                rowId = dupMis[0].id;
                await pool.query(
                    `
                    UPDATE vibe_code_agents
                    SET agent_name = ?, agent_path = ?, agent_cli_path = ?,
                        runtime_mode = ?, status = ?, last_seen_at = ?, device_name = ?, device_version = ?,
                        daemon_id = ?, cli_version = ?, cli_version_latest = ?, metadata_json = ?, updated_at = NOW()
                    WHERE id = ? AND user_id = ?
                    `,
                    [s.agentName, s.agentPath, s.agentCliPath,
                     s.runtimeMode, s.status, s.lastSeenAt, s.deviceName, s.deviceVersion,
                     s.daemonId, s.cliVersion, s.cliVersionLatest, s.metadataJson, rowId, actorId]
                );
            } else {
                rowId = randomUUID();
                await pool.query(
                    `
                    INSERT INTO vibe_code_agents (
                        id, user_id, agent_type, agent_name, platform, agent_path, agent_cli_path,
                        runtime_mode, status, last_seen_at, device_name, device_version,
                        daemon_id, cli_version, cli_version_latest, metadata_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                    `,
                    [rowId, actorId, s.agentType, s.agentName, s.platform, s.agentPath, s.agentCliPath,
                     s.runtimeMode, s.status, s.lastSeenAt, s.deviceName, s.deviceVersion,
                     s.daemonId, s.cliVersion, s.cliVersionLatest, s.metadataJson]
                );
            }
        }
    } else {
        const [dup] = await pool.query(
            `
            SELECT id FROM vibe_code_agents
            WHERE user_id = ? AND agent_type = ? AND platform = ?
            LIMIT 1
            `,
            [actorId, s.agentType, s.platform]
        );
        if (dup.length) {
            rowId = dup[0].id;
            await pool.query(
                `
                UPDATE vibe_code_agents
                SET agent_name = ?, agent_path = ?, agent_cli_path = ?,
                    runtime_mode = ?, status = ?, last_seen_at = ?, device_name = ?, device_version = ?,
                    daemon_id = ?, cli_version = ?, cli_version_latest = ?, metadata_json = ?, updated_at = NOW()
                WHERE id = ? AND user_id = ?
                `,
                [s.agentName, s.agentPath, s.agentCliPath,
                 s.runtimeMode, s.status, s.lastSeenAt, s.deviceName, s.deviceVersion,
                 s.daemonId, s.cliVersion, s.cliVersionLatest, s.metadataJson, rowId, actorId]
            );
        } else {
            rowId = randomUUID();
            await pool.query(
                `
                INSERT INTO vibe_code_agents (
                    id, user_id, agent_type, agent_name, platform, agent_path, agent_cli_path,
                    runtime_mode, status, last_seen_at, device_name, device_version,
                    daemon_id, cli_version, cli_version_latest, metadata_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                `,
                [rowId, actorId, s.agentType, s.agentName, s.platform, s.agentPath, s.agentCliPath,
                 s.runtimeMode, s.status, s.lastSeenAt, s.deviceName, s.deviceVersion,
                 s.daemonId, s.cliVersion, s.cliVersionLatest, s.metadataJson]
            );
        }
    }

    const [rows] = await pool.query(
        `
        SELECT a.*, u.name AS user_name
        FROM vibe_code_agents a
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.id = ? AND a.user_id = ?
        LIMIT 1
        `,
        [rowId, actorId]
    );
    if (!rows.length) throw new Error('failed to load saved agent');
    return { ...normalizeAgentRow(rows[0]), userName: rows[0].user_name || null };
};

export const deleteVibeCodeAgent = async (agentId, userId) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const id = String(agentId || '').trim();
    if (!id) throw new Error('agent id is required');
    const [result] = await pool.query('DELETE FROM vibe_code_agents WHERE id = ? AND user_id = ?', [id, actorId]);
    return { deleted: Number(result?.affectedRows || 0) > 0 };
};

/**
 * Sync local machine-detected code agents for one user/platform.
 * Replaces only auto-scanned types on that platform, preserving manual-only rows (qoder/trae).
 */
export const syncDetectedVibeCodeAgents = async (payload = {}, userId = null) => {
    const actorId = toNullableInt(payload?.userId || userId);
    if (!actorId) throw new Error('userId is required');
    const platform = String(payload?.platform || '').trim().toLowerCase();
    if (!PLATFORMS.has(platform)) {
        throw new Error('platform must be windows, mac, or linux');
    }
    const incomingRows = Array.isArray(payload?.agents) ? payload.agents : [];
    const sanitizedByType = new Map();
    for (const row of incomingRows) {
        try {
            const s = sanitizeAgentPayload({
                ...row,
                platform
            });
            if (!AUTO_SCANNED_AGENT_TYPES.has(s.agentType)) continue;
            sanitizedByType.set(s.agentType, s);
        } catch {
            // Ignore malformed rows from scanner payload.
        }
    }
    const sanitizedRows = [...sanitizedByType.values()];
    const scannedTypes = sanitizedRows.map((row) => row.agentType);
    const autoTypeList = [...AUTO_SCANNED_AGENT_TYPES];

    if (autoTypeList.length > 0) {
        const typePlaceholders = autoTypeList.map(() => '?').join(', ');
        if (scannedTypes.length > 0) {
            const keepPlaceholders = scannedTypes.map(() => '?').join(', ');
            await pool.query(
                `
                DELETE FROM vibe_code_agents
                WHERE user_id = ?
                  AND platform = ?
                  AND agent_type IN (${typePlaceholders})
                  AND agent_type NOT IN (${keepPlaceholders})
                `,
                [actorId, platform, ...autoTypeList, ...scannedTypes]
            );
        } else {
            await pool.query(
                `
                DELETE FROM vibe_code_agents
                WHERE user_id = ?
                  AND platform = ?
                  AND agent_type IN (${typePlaceholders})
                `,
                [actorId, platform, ...autoTypeList]
            );
        }
    }

    const upserted = [];
    for (const row of sanitizedRows) {
        // Reuse canonical upsert path to keep behavior consistent.
         
        const saved = await upsertVibeCodeAgent(row, actorId);
        upserted.push(saved);
    }

    const [currentRows] = await pool.query(
        `
        SELECT a.*, u.name AS user_name
        FROM vibe_code_agents a
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.user_id = ?
          AND a.platform = ?
          AND a.agent_type IN (${autoTypeList.map(() => '?').join(', ')})
        ORDER BY a.agent_type ASC
        `,
        [actorId, platform, ...autoTypeList]
    );

    return {
        platform,
        detectedCount: sanitizedRows.length,
        syncedCount: upserted.length,
        agents: (currentRows || []).map((row) => ({
            ...normalizeAgentRow(row),
            userName: row.user_name || null
        }))
    };
};

export const listGlobalVibeRules = async () => {
    const [rows] = await pool.query(
        `
        SELECT r.*, u.name AS creator_name
        FROM vibe_coding_global_rules r
        LEFT JOIN users u ON u.id = r.created_by_user_id
        ORDER BY r.updated_at DESC
        `
    );
    return (rows || []).map(normalizeGlobalRuleRow);
};

/** For ai_module_model vibe:: validation — active global rule by id. */
export const isGlobalVibeRuleActive = async (ruleId) => {
    const id = String(ruleId || '').trim();
    if (!id) return false;
    const [rows] = await pool.query(
        'SELECT id FROM vibe_coding_global_rules WHERE id = ? AND is_active = 1 LIMIT 1',
        [id]
    );
    return rows.length > 0;
};

export const createGlobalVibeRule = async (payload, actorUserId) => {
    const actorId = toNullableInt(actorUserId);
    if (!actorId) throw new Error('userId is required');
    const s = sanitizeGlobalRulePayload(payload, { forCreate: true, creatorUserIdNum: actorId });
    const id = String(payload?.id || '').trim() || randomUUID();
    await pool.query(
        `
        INSERT INTO vibe_coding_global_rules (
            id, agent_type, rule_name, created_by_user_id, rule_description,
            rule_file_name, rule_file_path, rule_file_url, rule_file_local_path,
            version, tags_json, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `,
        [
            id,
            s.agentType,
            s.ruleName,
            s.createdByUserId,
            s.ruleDescription || null,
            s.ruleFileName,
            s.ruleFilePath,
            s.ruleFileUrl,
            s.ruleFileLocalPath,
            s.version,
            s.tagsJson,
            s.isActive
        ]
    );
    const [rows] = await pool.query(
        `
        SELECT r.*, u.name AS creator_name
        FROM vibe_coding_global_rules r
        LEFT JOIN users u ON u.id = r.created_by_user_id
        WHERE r.id = ?
        LIMIT 1
        `,
        [id]
    );
    return normalizeGlobalRuleRow(rows[0]);
};

export const updateGlobalVibeRule = async (ruleId, payload) => {
    const id = String(ruleId || '').trim();
    if (!id) throw new Error('rule id is required');
    const [existing] = await pool.query(
        'SELECT id FROM vibe_coding_global_rules WHERE id = ? LIMIT 1',
        [id]
    );
    if (!existing.length) throw new Error('rule not found');
    const s = sanitizeGlobalRulePayload(payload);
    await pool.query(
        `
        UPDATE vibe_coding_global_rules
        SET agent_type = ?, rule_name = ?, rule_description = ?,
            rule_file_name = ?, rule_file_path = ?, rule_file_url = ?, rule_file_local_path = ?,
            version = ?, tags_json = ?, is_active = ?, updated_at = NOW()
        WHERE id = ?
        `,
        [
            s.agentType,
            s.ruleName,
            s.ruleDescription || null,
            s.ruleFileName,
            s.ruleFilePath,
            s.ruleFileUrl,
            s.ruleFileLocalPath,
            s.version,
            s.tagsJson,
            s.isActive,
            id
        ]
    );
    const [rows] = await pool.query(
        `
        SELECT r.*, u.name AS creator_name
        FROM vibe_coding_global_rules r
        LEFT JOIN users u ON u.id = r.created_by_user_id
        WHERE r.id = ?
        LIMIT 1
        `,
        [id]
    );
    return normalizeGlobalRuleRow(rows[0]);
};

export const deleteGlobalVibeRule = async (ruleId) => {
    const id = String(ruleId || '').trim();
    if (!id) throw new Error('rule id is required');
    const [result] = await pool.query('DELETE FROM vibe_coding_global_rules WHERE id = ?', [id]);
    return { deleted: Number(result?.affectedRows || 0) > 0 };
};

/**
 * Legacy shape for CLI + GET /dspherecli/vibe-coding-rules: global rules visible to all users.
 * @param {string|number|null} userId - optional, echoed in response for clients
 */
export const getVibeCodingRulesConfig = async (userId) => {
    const rules = await listGlobalVibeRules();
    const uid = userId != null && String(userId).trim() !== '' ? String(userId) : null;
    let userName = null;
    if (uid) {
        const n = toNullableInt(uid);
        if (n) {
            const [urows] = await pool.query('SELECT name FROM users WHERE id = ? LIMIT 1', [n]);
            userName = urows[0]?.name || null;
        }
    }
    return {
        userId: uid,
        userName,
        rules
    };
};

/**
 * @deprecated Bulk replace removed; use create/update/delete global rule endpoints.
 */
export const upsertVibeCodingRulesConfig = async () => {
    throw new Error('Bulk Vibe rules save is deprecated; use per-rule create/update APIs.');
};
