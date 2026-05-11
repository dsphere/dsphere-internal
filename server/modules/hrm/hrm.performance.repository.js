import pool, { paginate } from './hrm.repository.shared.js';

export const createPerformanceCycle = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_performance_cycles
         (id, name, period_start, period_end, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [payload.id, payload.name, payload.periodStart, payload.periodEnd, payload.status || 'OPEN', payload.createdBy || null]
    );
};

export const listPerformanceCycles = async ({ status, page, limit }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (status) {
        filters.push('c.status = ?');
        args.push(status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT c.*
         FROM hrm_performance_cycles c
         ${where}
         ORDER BY c.period_end DESC, c.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hrm_performance_cycles c ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const findPerformanceCycleById = async (id) => {
    const [rows] = await pool.query(
        `SELECT * FROM hrm_performance_cycles WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const createPerformanceReview = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_performance_reviews
         (id, cycle_id, user_id, reviewer_user_id, score, status, summary, created_by, submitted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW())`,
        [
            payload.id,
            payload.cycleId,
            payload.userId,
            payload.reviewerUserId,
            payload.score || null,
            payload.status || 'SUBMITTED',
            payload.summary || null,
            payload.createdBy || null
        ]
    );
};
