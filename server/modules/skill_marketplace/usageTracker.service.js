/**
 * skill_marketplace / usageTracker.service.js  (Task 7, V3.1)
 *
 * Records when an installed skill is actually consumed by the orchestrator
 * (workspace_prep step, planner shortlist hit, etc.) and aggregates usage
 * into per-skill insights.
 *
 * Schema note (PLAN GAP vs plan 2026-04-15):
 *   plan used columns `task_type` / `source` / `used_at`, but the shipped
 *   migration (20260418140009_create_skill_usage_records.js) uses:
 *     tenant_id | task_id | run_id | skill_id | skill_version | context_json | created_at
 *   We therefore:
 *     - store task_type + source in the `context_json` blob
 *     - time-filter on `created_at`
 *   This is noted in task-07-followups as FU-T7-01.
 *
 * V3.1 multi-tenant: all writes include tenant_id; reads filter by tenant_id
 * using the same tri-state convention as taskBinding.service.js.
 */

import pool from '../../db.js';

const tenantClause = (opts = {}, prefix = '') => {
    const col = prefix ? `${prefix}.tenant_id` : 'tenant_id';
    const hasTenant = opts && Object.prototype.hasOwnProperty.call(opts, 'tenantId');
    if (opts?.allowAdminAll === true || !hasTenant || opts.tenantId === undefined) {
        return { sql: '1=1', params: [] };
    }
    if (opts.tenantId === null) return { sql: `${col} IS NULL`, params: [] };
    return { sql: `${col} = ?`, params: [opts.tenantId] };
};

/**
 * Record one skill usage event.
 *
 * @param {object} args
 * @param {string} args.taskId    ao_tasks.id
 * @param {string} args.runId     ao_runs.id
 * @param {string} args.skillId   skill_marketplace_skills.id
 * @param {string} [args.taskType]   e.g. "prd.refine" (stored in context_json)
 * @param {string} [args.source]     e.g. "workspace_prep" | "planner" (stored in context_json)
 * @param {string} [args.skillVersion]
 * @param {string|null} [args.tenantId]  V3.1 tenant scoping
 */
export async function recordSkillUsage({
    taskId,
    runId,
    skillId,
    taskType = null,
    source = 'workspace_prep',
    skillVersion = null,
    tenantId = null
} = {}) {
    if (!taskId) throw new Error('taskId is required');
    if (!runId) throw new Error('runId is required');
    if (!skillId) throw new Error('skillId is required');
    const context = { task_type: taskType, source };
    await pool.execute(
        `INSERT INTO skill_usage_records
            (tenant_id, task_id, run_id, skill_id, skill_version, context_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
            tenantId ?? null,
            String(taskId),
            String(runId),
            String(skillId),
            skillVersion,
            JSON.stringify(context)
        ]
    );
}

/**
 * Aggregate usage into per-skill insights.
 *
 * Returns rows shaped:
 *   { skill_id, skill_name, total_uses, distinct_tasks, last_used_at }
 *
 * @param {object} [opts]
 * @param {string|Date} [opts.from]  created_at >= from
 * @param {string|Date} [opts.to]    created_at <= to
 * @param {string|null} [opts.tenantId]
 */
export async function getInsights(opts = {}) {
    const { from, to } = opts;
    const { sql: tSql, params: tParams } = tenantClause(opts, 'u');

    let whereSql = `${tSql}`;
    const params = [...tParams];
    if (from) {
        whereSql += ' AND u.created_at >= ?';
        params.push(from instanceof Date ? from.toISOString().slice(0, 19).replace('T', ' ') : from);
    }
    if (to) {
        whereSql += ' AND u.created_at <= ?';
        params.push(to instanceof Date ? to.toISOString().slice(0, 19).replace('T', ' ') : to);
    }

    // COLLATE to match taskBinding join (skill_marketplace_skills is
    // utf8mb4_unicode_ci, skill_usage_records uses server default).
    const [rows] = await pool.execute(
        `SELECT
            u.skill_id,
            s.name AS skill_name,
            COUNT(u.id) AS total_uses,
            COUNT(DISTINCT u.task_id) AS distinct_tasks,
            MAX(u.created_at) AS last_used_at
         FROM skill_usage_records u
         LEFT JOIN skill_marketplace_skills s
            ON u.skill_id COLLATE utf8mb4_unicode_ci = s.id
         WHERE ${whereSql}
         GROUP BY u.skill_id, s.name
         ORDER BY total_uses DESC, last_used_at DESC`,
        params
    );
    return rows;
}
