import pool, { paginate } from './hr.repository.shared.js';

/** Multi-linked KRs are stored in hr_okr_objective_linked_key_results (not a JSON column). */
const syncObjectiveLinkedKeyResults = async (conn, objectiveId, linkedKeyResultIds, tenantId) => {
    const tid = requireTenantId(tenantId);
    await conn.query(
        `DELETE lk
         FROM hr_okr_objective_linked_key_results lk
         INNER JOIN hr_okr_objectives o ON o.id = lk.objective_id
         WHERE lk.objective_id = ? AND o.tenant_id = ?`,
        [objectiveId, tid]
    );
    const ids = Array.isArray(linkedKeyResultIds) ? linkedKeyResultIds.filter(Boolean) : [];
    if (ids.length === 0) return;
    for (const kid of ids) {
        await conn.query(
            `INSERT INTO hr_okr_objective_linked_key_results (objective_id, key_result_id, created_at)
             SELECT ?, ?, NOW()
             FROM hr_okr_objectives o
             INNER JOIN hr_okr_key_results k ON k.id = ?
             WHERE o.id = ? AND o.tenant_id = ? AND k.tenant_id = ?`,
            [objectiveId, kid, kid, objectiveId, tid, tid]
        );
    }
};

/** Inner rows for aggregating linked KR labels (objective_id → many key_result_id). */
const linkedKrGroupFromClause = `FROM (
                 SELECT objective_id, key_result_id AS linked_kr_id
                 FROM hr_okr_objective_linked_key_results
             ) okrl`;

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const error = new Error('Tenant context is required');
        error.statusCode = 403;
        throw error;
    }
    return normalized;
};

export const getMaxObjectiveSortOrderForLevel = async (level, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        'SELECT COALESCE(MAX(sort_order), 0) AS max_sort_order FROM hr_okr_objectives WHERE level = ? AND tenant_id = ?',
        [level, tid]
    );
    return Number(rows?.[0]?.max_sort_order || 0);
};

export const createOkrObjective = async (payload) => {
    const tenantId = requireTenantId(payload.tenantId);
    const linkedKeyResultIds = Array.isArray(payload.linkedKeyResultIds) ? payload.linkedKeyResultIds : [];
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query(
            `INSERT INTO hr_okr_objectives
             (id, tenant_id, title, description, level, parent_objective_id, linked_key_result_id, owner_user_id, team_id, period_start, period_end, status, progress, sort_order, created_by, archived_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NOW(), NOW())`,
            [
                payload.id,
                tenantId,
                payload.title,
                payload.description || '',
                payload.level,
                payload.parentObjectiveId || null,
                payload.linkedKeyResultId || null,
                payload.ownerUserId,
                payload.teamId || null,
                payload.periodStart,
                payload.periodEnd,
                payload.status || 'Draft',
                payload.progress || 0,
                Number(payload.sortOrder || await getMaxObjectiveSortOrderForLevel(payload.level, tenantId)) + 1,
                payload.createdBy
            ]
        );
        await syncObjectiveLinkedKeyResults(conn, payload.id, linkedKeyResultIds, tenantId);
        await conn.commit();
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }
};

export const updateOkrObjective = async (id, payload) => {
    const tenantId = requireTenantId(payload.tenantId);
    const linkedKeyResultIds = Array.isArray(payload.linkedKeyResultIds) ? payload.linkedKeyResultIds : [];
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query(
            `UPDATE hr_okr_objectives
             SET title = ?, description = ?, level = ?, parent_objective_id = ?, linked_key_result_id = ?, owner_user_id = ?, team_id = ?, period_start = ?, period_end = ?, status = ?, progress = ?, updated_at = NOW()
             WHERE id = ? AND tenant_id = ?`,
            [
                payload.title,
                payload.description || '',
                payload.level,
                payload.parentObjectiveId || null,
                payload.linkedKeyResultId || null,
                payload.ownerUserId,
                payload.teamId || null,
                payload.periodStart,
                payload.periodEnd,
                payload.status || 'Draft',
                payload.progress || 0,
                id,
                tenantId
            ]
        );
        await syncObjectiveLinkedKeyResults(conn, id, linkedKeyResultIds, tenantId);
        await conn.commit();
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }
};

export const archiveOkrObjective = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    await pool.query(
        'UPDATE hr_okr_objectives SET archived_at = NOW(), updated_at = NOW() WHERE id = ? AND tenant_id = ?',
        [id, tid]
    );
};

export const deleteOkrObjective = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    await pool.query('DELETE FROM hr_okr_objectives WHERE id = ? AND tenant_id = ?', [id, tid]);
};

export const updateOkrObjectiveProgress = async (id, progress, tenantId) => {
    const tid = requireTenantId(tenantId);
    await pool.query(
        'UPDATE hr_okr_objectives SET progress = ?, updated_at = NOW() WHERE id = ? AND tenant_id = ?',
        [progress, id, tid]
    );
};

export const findOkrObjectiveById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT o.*,
                parent.title AS parent_title,
                linkedKr.title AS linked_kr_title,
                linkedGroup.linked_kr_ids,
                linkedGroup.linked_kr_titles,
                linkedGroup.linked_kr_owner_ids,
                linkedGroup.linked_kr_owner_names,
                owner.name AS owner_name,
                creator.name AS created_by_name
         FROM hr_okr_objectives o
         LEFT JOIN hr_okr_objectives parent ON parent.id = o.parent_objective_id
         LEFT JOIN hr_okr_key_results linkedKr ON linkedKr.id = o.linked_key_result_id
         LEFT JOIN users owner ON owner.id = o.owner_user_id
         LEFT JOIN users creator ON creator.id = o.created_by
         LEFT JOIN (
             SELECT okrl.objective_id,
                    GROUP_CONCAT(okr.id ORDER BY okr.sort_order SEPARATOR ',') AS linked_kr_ids,
                    GROUP_CONCAT(COALESCE(okr.title, '') ORDER BY okr.sort_order SEPARATOR '|||') AS linked_kr_titles,
                    GROUP_CONCAT(COALESCE(okr.created_by, '') ORDER BY okr.sort_order SEPARATOR ',') AS linked_kr_owner_ids,
                    GROUP_CONCAT(COALESCE(owner.name, '') ORDER BY okr.sort_order SEPARATOR '|||') AS linked_kr_owner_names
             ${linkedKrGroupFromClause}
             LEFT JOIN hr_okr_key_results okr ON okr.id = okrl.linked_kr_id
             LEFT JOIN users owner ON owner.id = okr.created_by
             GROUP BY okrl.objective_id
         ) linkedGroup ON linkedGroup.objective_id = o.id
         WHERE o.id = ?
           AND o.tenant_id = ?
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const listOkrObjectives = async ({
    tenantId,
    level,
    levels,
    ownerUserId,
    teamId,
    status,
    periodStart,
    periodEnd,
    progressMin,
    progressMax,
    keyword,
    krStatus,
    krProgressMin,
    krProgressMax,
    page,
    limit
}) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = ['o.archived_at IS NULL', 'o.tenant_id = ?'];
    const args = [tid];
    if (level) {
        filters.push('o.level = ?');
        args.push(level);
    } else if (Array.isArray(levels) && levels.length > 0) {
        filters.push(`o.level IN (${levels.map(() => '?').join(', ')})`);
        args.push(...levels);
    }
    if (ownerUserId) {
        filters.push('o.owner_user_id = ?');
        args.push(ownerUserId);
    }
    if (teamId) {
        filters.push('o.team_id = ?');
        args.push(teamId);
    }
    if (Array.isArray(status) && status.length > 0) {
        filters.push(`o.status IN (${status.map(() => '?').join(', ')})`);
        args.push(...status);
    }
    if (periodStart) {
        filters.push('o.period_start >= ?');
        args.push(periodStart);
    }
    if (periodEnd) {
        filters.push('o.period_end <= ?');
        args.push(periodEnd);
    }
    if (progressMin != null) {
        filters.push('o.progress >= ?');
        args.push(progressMin);
    }
    if (progressMax != null) {
        filters.push('o.progress <= ?');
        args.push(progressMax);
    }
    if (keyword) {
        filters.push('(o.title LIKE ? OR o.description LIKE ?)');
        args.push(`%${keyword}%`, `%${keyword}%`);
    }
    if (Array.isArray(krStatus) && krStatus.length > 0) {
        filters.push(`EXISTS (
            SELECT 1 FROM hr_okr_key_results okr2
            WHERE okr2.objective_id = o.id
              AND okr2.status IN (${krStatus.map(() => '?').join(', ')})
        )`);
        args.push(...krStatus);
    }
    if (krProgressMin != null || krProgressMax != null) {
        const extra = [];
        if (krProgressMin != null) extra.push('((okr2.current_value - okr2.start_value) / NULLIF(okr2.target_value - okr2.start_value, 0)) * 100 >= ?');
        if (krProgressMax != null) extra.push('((okr2.current_value - okr2.start_value) / NULLIF(okr2.target_value - okr2.start_value, 0)) * 100 <= ?');
        filters.push(`EXISTS (
            SELECT 1 FROM hr_okr_key_results okr2
            WHERE okr2.objective_id = o.id
              AND ${extra.join(' AND ')}
        )`);
        if (krProgressMin != null) args.push(krProgressMin);
        if (krProgressMax != null) args.push(krProgressMax);
    }
    const where = `WHERE ${filters.join(' AND ')}`;
    const baseSelect = `SELECT o.*,
                parent.title AS parent_title,
                linkedKr.title AS linked_kr_title,
                linkedGroup.linked_kr_ids,
                linkedGroup.linked_kr_titles,
                linkedGroup.linked_kr_owner_ids,
                linkedGroup.linked_kr_owner_names,
                owner.name AS owner_name,
                creator.name AS created_by_name
         FROM hr_okr_objectives o
         LEFT JOIN hr_okr_objectives parent ON parent.id = o.parent_objective_id
         LEFT JOIN hr_okr_key_results linkedKr ON linkedKr.id = o.linked_key_result_id
         LEFT JOIN users owner ON owner.id = o.owner_user_id
         LEFT JOIN users creator ON creator.id = o.created_by
         LEFT JOIN (
             SELECT okrl.objective_id,
                    GROUP_CONCAT(okr.id ORDER BY okr.sort_order SEPARATOR ',') AS linked_kr_ids,
                    GROUP_CONCAT(COALESCE(okr.title, '') ORDER BY okr.sort_order SEPARATOR '|||') AS linked_kr_titles,
                    GROUP_CONCAT(COALESCE(okr.created_by, '') ORDER BY okr.sort_order SEPARATOR ',') AS linked_kr_owner_ids,
                    GROUP_CONCAT(COALESCE(owner.name, '') ORDER BY okr.sort_order SEPARATOR '|||') AS linked_kr_owner_names
             ${linkedKrGroupFromClause}
             LEFT JOIN hr_okr_key_results okr ON okr.id = okrl.linked_kr_id
             LEFT JOIN users owner ON owner.id = okr.created_by
             GROUP BY okrl.objective_id
         ) linkedGroup ON linkedGroup.objective_id = o.id
         ${where}`;
    const [rows] = await pool.query(
        `${baseSelect}
         ORDER BY FIELD(o.level, 'COMPANY', 'TEAM', 'MEMBER'), o.sort_order ASC, o.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM hr_okr_objectives o
         ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const getMaxKeyResultSortOrderForObjective = async (objectiveId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT COALESCE(MAX(okr.sort_order), 0) AS max_sort_order
         FROM hr_okr_key_results okr
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE okr.objective_id = ? AND o.tenant_id = ?`,
        [objectiveId, tid]
    );
    return Number(rows?.[0]?.max_sort_order || 0);
};

export const createOkrKeyResult = async (payload) => {
    const tenantId = requireTenantId(payload.tenantId);
    await pool.query(
        `INSERT INTO hr_okr_key_results
         (id, tenant_id, objective_id, title, description, unit, start_value, current_value, target_value, weight, status, confidence, sort_order, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            tenantId,
            payload.objectiveId,
            payload.title,
            payload.description || '',
            payload.unit || '%',
            payload.startValue || 0,
            payload.currentValue || 0,
            payload.targetValue || 0,
            payload.weight || 1,
            payload.status || 'Not Started',
            payload.confidence || null,
            Number(payload.sortOrder || await getMaxKeyResultSortOrderForObjective(payload.objectiveId, tenantId)) + 1,
            payload.createdBy
        ]
    );
};

export const updateOkrKeyResult = async (id, payload) => {
    const tenantId = requireTenantId(payload.tenantId);
    await pool.query(
        `UPDATE hr_okr_key_results
         SET objective_id = ?, title = ?, description = ?, unit = ?, start_value = ?, current_value = ?, target_value = ?, weight = ?, status = ?, confidence = ?, updated_at = NOW()
         WHERE id = ? AND tenant_id = ?`,
        [
            payload.objectiveId,
            payload.title,
            payload.description || '',
            payload.unit || '%',
            payload.startValue || 0,
            payload.currentValue || 0,
            payload.targetValue || 0,
            payload.weight || 1,
            payload.status || 'Not Started',
            payload.confidence || null,
            id,
            tenantId
        ]
    );
};

export const deleteOkrKeyResult = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    await pool.query('DELETE FROM hr_okr_key_results WHERE id = ? AND tenant_id = ?', [id, tid]);
};

export const findOkrKeyResultById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT okr.*
         FROM hr_okr_key_results okr
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE okr.id = ? AND o.tenant_id = ?
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const reorderObjectivesByLevel = async (level, objectiveIds, tenantId) => {
    const tid = requireTenantId(tenantId);
    for (let index = 0; index < objectiveIds.length; index += 1) {
        await pool.query(
            'UPDATE hr_okr_objectives SET sort_order = ?, updated_at = NOW() WHERE id = ? AND level = ? AND tenant_id = ?',
            [index + 1, objectiveIds[index], level, tid]
        );
    }
};

export const reorderKeyResultsByObjective = async (objectiveId, keyResultIds, tenantId) => {
    const tid = requireTenantId(tenantId);
    for (let index = 0; index < keyResultIds.length; index += 1) {
        await pool.query(
            'UPDATE hr_okr_key_results SET sort_order = ?, updated_at = NOW() WHERE id = ? AND objective_id = ? AND tenant_id = ?',
            [index + 1, keyResultIds[index], objectiveId, tid]
        );
    }
};

export const listOkrKeyResultsByObjective = async (objectiveId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT okr.*
         FROM hr_okr_key_results okr
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE okr.objective_id = ? AND o.tenant_id = ?
         ORDER BY okr.sort_order ASC, okr.created_at ASC`,
        [objectiveId, tid]
    );
    return rows;
};

export const createOkrKrProgressFollowUp = async (payload) => {
    const tenantId = requireTenantId(payload.tenantId);
    await pool.query(
        `INSERT INTO hr_okr_kr_progress_followups
         (id, key_result_id, follow_up_date, comment, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
        [payload.id, payload.keyResultId, payload.followUpDate, payload.comment, payload.createdBy]
    );
    await pool.query(
        `UPDATE hr_okr_key_results
         SET updated_at = NOW()
         WHERE id = ? AND tenant_id = ?`,
        [payload.keyResultId, tenantId]
    );
};

export const listOkrKrProgressFollowUpsByKr = async (keyResultId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT f.*
         FROM hr_okr_kr_progress_followups f
         INNER JOIN hr_okr_key_results okr ON okr.id = f.key_result_id
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE f.key_result_id = ?
           AND o.tenant_id = ?
         ORDER BY f.follow_up_date DESC, f.created_at DESC`,
        [keyResultId, tid]
    );
    return rows;
};

export const findOkrKrProgressFollowUpById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT f.*
         FROM hr_okr_kr_progress_followups f
         INNER JOIN hr_okr_key_results okr ON okr.id = f.key_result_id
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE f.id = ? AND o.tenant_id = ?
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const deleteOkrKrProgressFollowUp = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    await pool.query(
        `DELETE f
         FROM hr_okr_kr_progress_followups f
         INNER JOIN hr_okr_key_results okr ON okr.id = f.key_result_id
         INNER JOIN hr_okr_objectives o ON o.id = okr.objective_id
         WHERE f.id = ? AND o.tenant_id = ?`,
        [id, tid]
    );
};

export const findTeamManagerId = async (teamId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT manager_id
         FROM teams
         WHERE id = ?
           AND tenant_id = ?
         LIMIT 1`,
        [teamId, tid]
    );
    return rows?.[0]?.manager_id || null;
};

export const findUserManagerId = async (userId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT line_manager_user_id
         FROM users
         WHERE id = ?
           AND tenant_id = ?
         LIMIT 1`,
        [userId, tid]
    );
    return rows?.[0]?.line_manager_user_id || null;
};

export const isUserManagingTeam = async ({ userId, teamId, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT 1 AS yes
         FROM teams
         WHERE id = ?
           AND manager_id = ?
           AND tenant_id = ?
         LIMIT 1`,
        [teamId, userId, tid]
    );
    return Array.isArray(rows) && rows.length > 0;
};

export const isUserInTeam = async ({ userId, teamId, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT 1 AS yes
         FROM users
         WHERE id = ?
           AND team_id = ?
           AND tenant_id = ?
         LIMIT 1`,
        [userId, teamId, tid]
    );
    return Array.isArray(rows) && rows.length > 0;
};

/** Primary org team for OKR scoping (users.team_id). */
export const findUserPrimaryTeamId = async (userId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT team_id
         FROM users
         WHERE id = ?
           AND tenant_id = ?
         LIMIT 1`,
        [userId, tid]
    );
    const raw = rows?.[0]?.team_id;
    if (raw == null || String(raw).trim() === '') return null;
    return String(raw).trim();
};

export const listUserTeamIds = async (userId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT id
         FROM teams
         WHERE manager_id = ?
           AND tenant_id = ?`,
        [userId, tid]
    );
    return rows.map((row) => row.id);
};
