/**
 * skill_marketplace / taskBinding.service.js  (Task 7, V3.1)
 *
 * CRUD for `skill_task_bindings` — the per-tenant mapping between a
 * planner task_type (e.g. "prd.refine", "arch.design") and a skill in
 * `skill_marketplace_skills`.
 *
 * V3.1 multi-tenant convention (aligned with skill_task_bindings migration
 * 20260418140007 which adds nullable `tenant_id varchar(36)`):
 *   - tenant_id IS NULL  ⇒ global default binding (applies to all tenants)
 *   - tenant_id = 'T-x'  ⇒ tenant-specific override / addition
 *
 * Service signatures always accept a `tenantId` param:
 *   - tenantId === undefined  → no tenant filter (admin / global view)
 *   - tenantId === null       → only rows where tenant_id IS NULL (global)
 *   - tenantId === 'T-x'      → only rows where tenant_id = 'T-x'
 *
 * This codebase uses mysql2/promise pool (see server/db.js) — NOT knex — so
 * we write raw SQL. See dspherecli.orchestrator.service.js for the same
 * pattern (pool.query / pool.execute).
 */

import pool from '../../db.js';

/**
 * Build a tenant_id WHERE fragment with a tri-state semantics:
 *   - omitted (hasTenant=false)   → no tenant filter (admin / global view)
 *   - tenantId === null           → WHERE tenant_id IS NULL
 *   - tenantId = 'T-x'            → WHERE tenant_id = ?
 *
 * Because default destructure of `{ tenantId = null }` collapses the
 * undefined-vs-missing distinction, callers should pass an `opts` object
 * and this helper uses `'tenantId' in opts` to differentiate. A dedicated
 * `allowAdminAll` sentinel opt-in is also accepted.
 *
 * @param {{ tenantId?: string|null, allowAdminAll?: boolean }} opts
 * @param {string} [prefix] column prefix, e.g. 'b' → 'b.tenant_id'
 * @returns {{ sql: string, params: any[] }}
 */
const tenantClause = (opts = {}, prefix = '') => {
    const col = prefix ? `${prefix}.tenant_id` : 'tenant_id';
    const hasTenant = opts && Object.prototype.hasOwnProperty.call(opts, 'tenantId');
    // Admin / unfiltered view:
    //   - explicit opts.allowAdminAll === true, or
    //   - key omitted entirely, or
    //   - key present but value is undefined (matches "no filter" intent
    //     in loose callers). Only an explicit `null` means "global rows only".
    if (opts?.allowAdminAll === true || !hasTenant || opts.tenantId === undefined) {
        return { sql: '1=1', params: [] };
    }
    if (opts.tenantId === null) return { sql: `${col} IS NULL`, params: [] };
    return { sql: `${col} = ?`, params: [opts.tenantId] };
};

/**
 * Upsert a binding row for (tenant_id, task_type, skill_id).
 * Returns the numeric id of the affected row.
 */
export async function upsertBinding(opts = {}) {
    const {
        taskType,
        skillId,
        bindingKind = 'required',
        scope = 'skill',
        priority = 0,
        createdBy
    } = opts;
    if (!taskType) throw new Error('taskType is required');
    if (!skillId) throw new Error('skillId is required');

    // For upsert, tenantId must be part of the unique key lookup.
    // Treat omitted tenantId as null (global binding) — this is the most
    // common default when a controller has no resolved tenant context.
    const tenantIdForKey = Object.prototype.hasOwnProperty.call(opts, 'tenantId')
        ? opts.tenantId
        : null;
    const tenantClauseOpts = { tenantId: tenantIdForKey };
    const { sql: tSql, params: tParams } = tenantClause(tenantClauseOpts);
    const [existingRows] = await pool.execute(
        `SELECT id FROM skill_task_bindings
         WHERE task_type = ? AND skill_id = ? AND ${tSql}
         LIMIT 1`,
        [taskType, skillId, ...tParams]
    );
    const existing = existingRows?.[0];
    if (existing) {
        await pool.execute(
            `UPDATE skill_task_bindings
             SET binding_kind = ?, scope = ?, priority = ?, is_active = 1,
                 updated_by = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [bindingKind, scope, priority, createdBy ?? null, existing.id]
        );
        return existing.id;
    }
    const [result] = await pool.execute(
        `INSERT INTO skill_task_bindings
            (tenant_id, task_type, skill_id, binding_kind, scope, priority,
             is_active, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
            tenantIdForKey ?? null,
            taskType,
            skillId,
            bindingKind,
            scope,
            priority,
            createdBy ?? 1
        ]
    );
    return result?.insertId ?? null;
}

/**
 * List active bindings for a given task_type, optionally scoped to tenant.
 * Plain rows (no join).
 */
export async function listBindingsForTaskType(taskType, opts = {}) {
    const { sql: tSql, params: tParams } = tenantClause(opts);
    const [rows] = await pool.execute(
        `SELECT * FROM skill_task_bindings
         WHERE task_type = ? AND is_active = 1 AND ${tSql}
         ORDER BY priority DESC, id ASC`,
        [taskType, ...tParams]
    );
    return rows;
}

/**
 * List all active bindings joined with their skill metadata.
 * Used by the admin UI BindingsTabPanel.
 */
export async function listAllBindings(opts = {}) {
    const { sql: tSql, params: tParams } = tenantClause(opts, 'b');
    // COLLATE on the join condition because skill_task_bindings was created
    // in a migration that used the server default collation (utf8mb4_0900_ai_ci
    // on MySQL 8) while skill_marketplace_skills was created with the older
    // utf8mb4_unicode_ci. Forcing one side avoids "Illegal mix of collations".
    const [rows] = await pool.execute(
        `SELECT
            b.*,
            s.name AS skill_name,
            s.description AS skill_description
         FROM skill_task_bindings b
         LEFT JOIN skill_marketplace_skills s
            ON b.skill_id COLLATE utf8mb4_unicode_ci = s.id
         WHERE b.is_active = 1 AND ${tSql}
         ORDER BY b.task_type ASC, b.priority DESC, b.id ASC`,
        tParams
    );
    return rows;
}

/**
 * Hard-delete a binding row by (tenant_id, task_type, skill_id).
 */
export async function deleteBinding(opts = {}) {
    const { taskType, skillId } = opts;
    if (!taskType) throw new Error('taskType is required');
    if (!skillId) throw new Error('skillId is required');
    // deleteBinding requires a tenant scope — default to null (global) if omitted.
    const tenantIdForKey = Object.prototype.hasOwnProperty.call(opts, 'tenantId')
        ? opts.tenantId
        : null;
    const { sql: tSql, params: tParams } = tenantClause({ tenantId: tenantIdForKey });
    await pool.execute(
        `DELETE FROM skill_task_bindings
         WHERE task_type = ? AND skill_id = ? AND ${tSql}`,
        [taskType, skillId, ...tParams]
    );
    return { ok: true };
}
