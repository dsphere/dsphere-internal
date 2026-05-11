import pool from './hrm.repository.shared.js';
import { tenantWhere } from '../../utils/tenantScope.js';

export const createLifecycleHistory = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_employee_lifecycle_history
         (id, user_id, from_status, to_status, effective_date, reason, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
            payload.id,
            payload.userId,
            payload.fromStatus || null,
            payload.toStatus,
            payload.effectiveDate || null,
            payload.reason || null,
            payload.changedBy || null
        ]
    );
};

export const listLifecycleHistoryByTeamMember = async (teamMemberId, tenantId = null) => {
    const { whereClause, params: twParams } = tenantWhere(tenantId, 'u');
    const [rows] = await pool.query(
        `SELECT h.*,
                actor.name AS changed_by_name
         FROM hrm_employee_lifecycle_history h
         INNER JOIN users u ON u.id = h.user_id
         LEFT JOIN users actor ON actor.id = h.changed_by
         WHERE h.user_id = ?
           AND (${whereClause})
         ORDER BY h.created_at DESC`,
        [teamMemberId, ...twParams]
    );
    return rows;
};
