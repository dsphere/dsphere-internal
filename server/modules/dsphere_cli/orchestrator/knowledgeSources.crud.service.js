/**
 * knowledgeSources.crud.service
 *
 * V1 Step 3 — server-side CRUD for `ao_knowledge_sources`. Companion to the
 * read-only sync/search/fetch paths in `dspherecli.knowledgeSync.service.js`
 * (do NOT touch that file). Powers the new admin UI under
 * `/api/dsphere/knowledge/sources`.
 *
 * Multi-tenant convention:
 *   - Every row must carry a non-empty tenant_id.
 *   - Rows with NULL / empty tenant_id are treated as dirty data and are
 *     never returned or mutated by this service.
 *
 * Visibility/edit rule:
 *   strict tenant match only — caller tenant_id must be present and equal to
 *   row tenant_id. NULL-tenant rows are ignored as dirty data.
 *
 * Style: raw SQL via `mysql2/promise` pool (server/db.js) — no knex. Mirrors
 * `dspherecli.orchestrator.service.js`.
 */

import pool from '../../../db.js';

const VALID_SOURCE_TYPES = new Set(['git', 'lark', 'internal_db', 'mcp']);
const VALID_SCOPES = new Set(['global', 'workspace', 'user']);
const NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;

const normalizeTenantId = (tenantId) => {
    if (typeof tenantId !== 'string') return null;
    const v = tenantId.trim();
    return v.length > 0 ? v : null;
};

const requireTenantId = (tenantId) => {
    const normalized = normalizeTenantId(tenantId);
    if (!normalized) {
        const err = new Error('tenant_id is required and cannot be null/empty');
        err.code = 'invalid_tenant_id';
        throw err;
    }
    return normalized;
};

const knowledgeTenantFilter = (column, tenantId) => {
    const effectiveTenantId = requireTenantId(tenantId);
    return { sql: `${column} = ?`, params: [effectiveTenantId] };
};

const normalizeRow = (row) => {
    if (!row) return row;
    const out = { ...row };
    for (const col of ['config_json', 'sync_policy_json']) {
        const v = out[col];
        if (typeof v === 'string' && v.length > 0) {
            try { out[col] = JSON.parse(v); } catch { /* leave as string */ }
        }
    }
    return out;
};

const normalizeUserId = (value) => {
    const n = Number.parseInt(String(value ?? ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const extractCreatorUserId = (row) => normalizeUserId(row?.created_by_user_id);

const attachCreatorUsers = async (rows = []) => {
    if (!Array.isArray(rows) || rows.length === 0) return rows;
    const creatorIds = [...new Set(rows
        .map(extractCreatorUserId)
        .filter((id) => Number.isInteger(id) && id > 0))];
    if (creatorIds.length === 0) {
        return rows.map((row) => ({
            ...row,
            created_by_user_id: null,
            created_by_name: null,
            created_by_avatar_url: null,
        }));
    }

    const placeholders = creatorIds.map(() => '?').join(', ');
    const [userRows] = await pool.execute(
        `SELECT id, name, avatar_url
           FROM users
          WHERE id IN (${placeholders})`,
        creatorIds
    );
    const userById = new Map(userRows.map((u) => [Number(u.id), u]));

    return rows.map((row) => {
        const creatorUserId = extractCreatorUserId(row);
        const user = creatorUserId ? userById.get(creatorUserId) : null;
        return {
            ...row,
            created_by_user_id: creatorUserId,
            created_by_name: user?.name || null,
            created_by_avatar_url: user?.avatar_url || null,
        };
    });
};

/**
 * List active knowledge sources visible to the caller.
 *
 * @param {object} input
 * @param {string|null} [input.tenantId]
 * @returns {Promise<Array<{id:number, tenant_id:string|null, name:string, source_type:string, config_json:object, sync_policy_json:object|null, scope:string, is_active:number}>>}
 */
export async function listKnowledgeSources({ tenantId = null } = {}) {
    const tf = knowledgeTenantFilter('tenant_id', tenantId);
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, created_by_user_id, name, source_type, config_json, sync_policy_json,
                scope, is_active, created_at, updated_at
           FROM ao_knowledge_sources
          WHERE is_active = 1
            AND tenant_id IS NOT NULL
            AND ${tf.sql}
          ORDER BY name ASC`,
        tf.params
    );
    return attachCreatorUsers(rows.map(normalizeRow));
}

/**
 * Create a new knowledge source row.
 *
 * For source_type='git', `gitUrl` is required and is persisted into
 * `config_json` as `{ git_url, branch }` (branch defaults to 'main'). For
 * other source types, the caller may pass an open-shape `configJson` object
 * which is JSON-stringified into `config_json`.
 *
 * @param {object} input
 * @param {string|null} [input.tenantId]
 * @param {string} input.name
 * @param {'git'|'lark'|'internal_db'|'mcp'} input.sourceType
 * @param {string} [input.gitUrl] - required iff sourceType === 'git'
 * @param {string} [input.branch] - optional, defaults to 'main' for git
 * @param {object} [input.configJson] - used for non-git source types
 * @param {object} [input.syncPolicyJson]
 * @param {'global'|'workspace'|'user'} [input.scope='global']
 * @param {boolean} [input.isActive=true]
 * @returns {Promise<object>} the created row (normalised JSON columns)
 * @throws {Error} code='invalid_source_type' / 'invalid_name' / 'invalid_scope'
 *                / 'git_url_required' / 'duplicate_name'
 */
export async function createKnowledgeSource({
    tenantId = null,
    createdByUserId = null,
    name,
    sourceType,
    gitUrl = null,
    branch = null,
    configJson = null,
    syncPolicyJson = null,
    scope = 'global',
    isActive = true
} = {}) {
    const effectiveTenantId = requireTenantId(tenantId);
    if (!name || typeof name !== 'string' || !NAME_RE.test(name)) {
        const err = new Error('name must match [A-Za-z0-9._-]{1,64}');
        err.code = 'invalid_name';
        throw err;
    }
    if (!VALID_SOURCE_TYPES.has(sourceType)) {
        const err = new Error(`invalid source_type: ${sourceType}`);
        err.code = 'invalid_source_type';
        throw err;
    }
    if (!VALID_SCOPES.has(scope)) {
        const err = new Error(`invalid scope: ${scope}`);
        err.code = 'invalid_scope';
        throw err;
    }

    let cfg;
    if (sourceType === 'git') {
        if (!gitUrl || typeof gitUrl !== 'string' || gitUrl.trim() === '') {
            const err = new Error('git_url is required for source_type=git');
            err.code = 'git_url_required';
            throw err;
        }
        cfg = { git_url: gitUrl, branch: branch || 'main' };
    } else {
        // Open-shape config for lark / internal_db / mcp. Default to empty
        // object so the NOT NULL constraint is satisfied even if the caller
        // did not pass configJson (admin UI may fill it in later).
        cfg = (configJson && typeof configJson === 'object') ? configJson : {};
    }

    const policyJson = syncPolicyJson === null || syncPolicyJson === undefined
        ? null
        : JSON.stringify(syncPolicyJson);
    const creatorUserId = normalizeUserId(createdByUserId);

    let result;
    try {
        [result] = await pool.execute(
            `INSERT INTO ao_knowledge_sources
                (tenant_id, created_by_user_id, name, source_type, config_json, sync_policy_json,
                 scope, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
                effectiveTenantId,
                creatorUserId,
                name,
                sourceType,
                JSON.stringify(cfg),
                policyJson,
                scope,
                isActive ? 1 : 0
            ]
        );
    } catch (err) {
        if (err && err.code === 'ER_DUP_ENTRY') {
            const dup = new Error(`duplicate knowledge source name for tenant: ${name}`);
            dup.code = 'duplicate_name';
            throw dup;
        }
        throw err;
    }

    const insertedId = result?.insertId;
    if (!insertedId) {
        // Defensive — mysql2 always returns insertId for AUTO_INCREMENT.
        return {
            id: null,
            tenant_id: effectiveTenantId,
            name,
            source_type: sourceType,
            config_json: cfg,
            sync_policy_json: syncPolicyJson || null,
            scope,
            is_active: isActive ? 1 : 0,
            created_by_user_id: creatorUserId,
            created_by_name: null,
            created_by_avatar_url: null,
        };
    }
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, created_by_user_id, name, source_type, config_json, sync_policy_json,
                scope, is_active, created_at, updated_at
           FROM ao_knowledge_sources
          WHERE id = ?`,
        [insertedId]
    );
    const enriched = await attachCreatorUsers([normalizeRow(rows[0])]);
    return enriched[0];
}

/**
 * Partial update of a knowledge source row. Only the supplied fields are
 * touched. Tenant guard: caller tenant_id is required and must equal row
 * tenant_id. NULL-tenant rows are ignored as dirty data.
 *
 * For source_type='git' transitions, `gitUrl` and/or `branch` patch the stored
 * config_json. For other source types, pass `configJson` to replace the entire
 * blob.
 *
 * @param {object} input
 * @param {number} input.id
 * @param {string|null} [input.tenantId]
 * @param {boolean} [input.allowGlobalEdit=false]
 * @param {string} [input.name]
 * @param {string} [input.gitUrl]
 * @param {string} [input.branch]
 * @param {object} [input.configJson]
 * @param {object} [input.syncPolicyJson]
 * @param {string} [input.scope]
 * @param {boolean} [input.isActive]
 * @returns {Promise<object>} updated row
 * @throws code='not_found' | 'forbidden' | 'invalid_*' | 'duplicate_name'
 */
export async function updateKnowledgeSource({
    id,
    tenantId = null,
    allowGlobalEdit: _allowGlobalEdit = false,
    name,
    gitUrl,
    branch,
    configJson,
    syncPolicyJson,
    scope,
    isActive
} = {}) {
    const effectiveTenantId = requireTenantId(tenantId);
    if (!id) {
        const err = new Error('id is required');
        err.code = 'invalid_id';
        throw err;
    }

    const [rows] = await pool.execute(
        `SELECT id, tenant_id, created_by_user_id, name, source_type, config_json, sync_policy_json,
                scope, is_active
           FROM ao_knowledge_sources
          WHERE id = ? AND tenant_id IS NOT NULL`,
        [id]
    );
    if (rows.length === 0) {
        const err = new Error(`knowledge source not found: ${id}`);
        err.code = 'not_found';
        throw err;
    }
    const row = normalizeRow(rows[0]);

    // Tenant guard.
    const rowTenant = row.tenant_id;
    if (rowTenant !== effectiveTenantId) {
        const err = new Error('cross-tenant edit forbidden');
        err.code = 'forbidden';
        throw err;
    }

    if (name !== undefined && !NAME_RE.test(String(name))) {
        const err = new Error('name must match [A-Za-z0-9._-]{1,64}');
        err.code = 'invalid_name';
        throw err;
    }
    if (scope !== undefined && !VALID_SCOPES.has(scope)) {
        const err = new Error(`invalid scope: ${scope}`);
        err.code = 'invalid_scope';
        throw err;
    }

    // Compute the next config_json. For git rows, gitUrl/branch patch the
    // existing object. For non-git rows, configJson replaces it wholesale.
    let nextConfig = row.config_json;
    if (row.source_type === 'git' && (gitUrl !== undefined || branch !== undefined)) {
        const base = (typeof nextConfig === 'object' && nextConfig !== null) ? nextConfig : {};
        nextConfig = {
            ...base,
            ...(gitUrl !== undefined ? { git_url: gitUrl } : {}),
            ...(branch !== undefined ? { branch } : {})
        };
    } else if (row.source_type !== 'git' && configJson !== undefined) {
        nextConfig = (configJson && typeof configJson === 'object') ? configJson : {};
    }

    const sets = [];
    const params = [];
    if (name !== undefined) { sets.push('name = ?'); params.push(name); }
    if (scope !== undefined) { sets.push('scope = ?'); params.push(scope); }
    if (isActive !== undefined) { sets.push('is_active = ?'); params.push(isActive ? 1 : 0); }
    if (nextConfig !== row.config_json) {
        sets.push('config_json = ?');
        params.push(JSON.stringify(nextConfig));
    }
    if (syncPolicyJson !== undefined) {
        sets.push('sync_policy_json = ?');
        params.push(syncPolicyJson === null ? null : JSON.stringify(syncPolicyJson));
    }
    if (sets.length === 0) {
        // Nothing to update; return the row as-is.
        return row;
    }
    sets.push('updated_at = NOW()');
    params.push(id);

    try {
        await pool.execute(
            `UPDATE ao_knowledge_sources SET ${sets.join(', ')} WHERE id = ?`,
            params
        );
    } catch (err) {
        if (err && err.code === 'ER_DUP_ENTRY') {
            const dup = new Error('duplicate knowledge source name for tenant');
            dup.code = 'duplicate_name';
            throw dup;
        }
        throw err;
    }

    const [updated] = await pool.execute(
        `SELECT id, tenant_id, created_by_user_id, name, source_type, config_json, sync_policy_json,
                scope, is_active, created_at, updated_at
           FROM ao_knowledge_sources
          WHERE id = ? AND tenant_id IS NOT NULL`,
        [id]
    );
    const enriched = await attachCreatorUsers([normalizeRow(updated[0])]);
    return enriched[0];
}

/**
 * Soft-delete a knowledge source row (sets is_active = 0). Tenant guard mirrors
 * `updateKnowledgeSource`.
 *
 * @param {object} input
 * @param {number} input.id
 * @param {string|null} [input.tenantId]
 * @param {boolean} [input.allowGlobalEdit=false]
 * @returns {Promise<{ ok: true, id: number, is_active: 0 }>}
 * @throws code='not_found' | 'forbidden'
 */
export async function deleteKnowledgeSource({
    id,
    tenantId = null,
    allowGlobalEdit: _allowGlobalEdit = false
} = {}) {
    const effectiveTenantId = requireTenantId(tenantId);
    if (!id) {
        const err = new Error('id is required');
        err.code = 'invalid_id';
        throw err;
    }
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, is_active
           FROM ao_knowledge_sources
          WHERE id = ? AND tenant_id IS NOT NULL`,
        [id]
    );
    if (rows.length === 0) {
        const err = new Error(`knowledge source not found: ${id}`);
        err.code = 'not_found';
        throw err;
    }
    const rowTenant = rows[0].tenant_id;
    if (rowTenant !== effectiveTenantId) {
        const err = new Error('cross-tenant delete forbidden');
        err.code = 'forbidden';
        throw err;
    }

    await pool.execute(
        `UPDATE ao_knowledge_sources SET is_active = 0, updated_at = NOW() WHERE id = ?`,
        [id]
    );
    return { ok: true, id, is_active: 0 };
}

// Exposed for tests.
export const __internal = { knowledgeTenantFilter, NAME_RE, normalizeTenantId, requireTenantId };
