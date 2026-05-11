import pool, { paginate } from './hrm.repository.shared.js';

export const upsertAttendanceRecord = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_attendance_records
         (id, user_id, work_date, status, check_in_at, check_out_at, worked_hours, remark, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE
            status = VALUES(status),
            check_in_at = VALUES(check_in_at),
            check_out_at = VALUES(check_out_at),
            worked_hours = VALUES(worked_hours),
            remark = VALUES(remark),
            updated_at = NOW()`,
        [
            payload.id,
            payload.userId,
            payload.workDate,
            payload.status || 'PRESENT',
            payload.checkInAt || null,
            payload.checkOutAt || null,
            payload.workedHours || null,
            payload.remark || null,
            payload.createdBy || null
        ]
    );
};

export const listAttendanceRecords = async ({ teamMemberId, fromDate, toDate, status, page, limit }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (teamMemberId) {
        filters.push('a.user_id = ?');
        args.push(teamMemberId);
    }
    if (fromDate) {
        filters.push('a.work_date >= ?');
        args.push(fromDate);
    }
    if (toDate) {
        filters.push('a.work_date <= ?');
        args.push(toDate);
    }
    if (status) {
        filters.push('a.status = ?');
        args.push(status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT a.*,
                a.user_id,
                u.name AS user_name
         FROM hrm_attendance_records a
         LEFT JOIN users u ON u.id = a.user_id
         ${where}
         ORDER BY a.work_date DESC, a.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM hrm_attendance_records a
         ${where}`,
        args
    );
    return {
        rows,
        total: Number(countRows?.[0]?.total || 0),
        page: p.page,
        limit: p.limit
    };
};
