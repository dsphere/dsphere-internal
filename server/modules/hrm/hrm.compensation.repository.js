import pool, { paginate } from './hrm.repository.shared.js';

export const createCompensationChange = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_compensation_changes
         (id, user_id, effective_date, currency, current_total, proposed_total, change_type, status, reason, approved_by, approved_at, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.userId,
            payload.effectiveDate,
            payload.currency || 'CNY',
            payload.currentTotal || 0,
            payload.proposedTotal || 0,
            payload.changeType || 'ADJUSTMENT',
            payload.status || 'SUBMITTED',
            payload.reason || null,
            payload.approvedBy || null,
            payload.approvedAt || null,
            payload.createdBy || null
        ]
    );
};

export const listCompensationChanges = async ({ teamMemberId, status, page, limit }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (teamMemberId) {
        filters.push('c.user_id = ?');
        args.push(teamMemberId);
    }
    if (status) {
        filters.push('c.status = ?');
        args.push(status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT c.*,
                c.user_id,
                u.name AS employee_name
         FROM hrm_compensation_changes c
         LEFT JOIN users u ON u.id = c.user_id
         ${where}
         ORDER BY c.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hrm_compensation_changes c ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const findCompensationChangeById = async (id) => {
    const [rows] = await pool.query(
        `SELECT * FROM hrm_compensation_changes WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const updateCompensationChangeReview = async ({ id, status, approvedBy }) => {
    await pool.query(
        `UPDATE hrm_compensation_changes
         SET status = ?, approved_by = ?, approved_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        [status, approvedBy || null, id]
    );
};

export const updateCompensationChange = async (id, payload) => {
    const fields = [];
    const args = [];
    if (payload.effectiveDate !== undefined) {
        fields.push('effective_date = ?');
        args.push(payload.effectiveDate);
    }
    if (payload.currentTotal !== undefined) {
        fields.push('current_total = ?');
        args.push(payload.currentTotal);
    }
    if (payload.proposedTotal !== undefined) {
        fields.push('proposed_total = ?');
        args.push(payload.proposedTotal);
    }
    if (payload.changeType !== undefined) {
        fields.push('change_type = ?');
        args.push(payload.changeType);
    }
    if (payload.reason !== undefined) {
        fields.push('reason = ?');
        args.push(payload.reason);
    }
    if (payload.status !== undefined) {
        fields.push('status = ?');
        args.push(payload.status);
    }
    fields.push('updated_at = NOW()');
    args.push(id);
    await pool.query(
        `UPDATE hrm_compensation_changes SET ${fields.join(', ')} WHERE id = ?`,
        args
    );
};

export const deleteCompensationChange = async (id) => {
    await pool.query(`DELETE FROM hrm_compensation_changes WHERE id = ?`, [id]);
};

export const createPayrollInputBatch = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_payroll_input_batches
         (id, name, period_month, status, snapshot_version, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.periodMonth,
            payload.status || 'DRAFT',
            payload.snapshotVersion || 1,
            payload.createdBy || null
        ]
    );
};

export const findLatestPayrollBatchByPeriodMonth = async (periodMonth) => {
    const [rows] = await pool.query(
        `SELECT * FROM hrm_payroll_input_batches
         WHERE period_month = ?
         ORDER BY snapshot_version DESC
         LIMIT 1`,
        [periodMonth]
    );
    return rows[0] || null;
};

export const createPayrollInputItem = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_payroll_input_items
         (id, batch_id, user_id, currency, base_pay, adjustments, final_pay, source_change_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
            payload.id,
            payload.batchId,
            payload.userId,
            payload.currency || 'CNY',
            payload.basePay || 0,
            payload.adjustments || 0,
            payload.finalPay || 0,
            payload.sourceChangeId || null
        ]
    );
};

export const listPayrollInputBatches = async ({ page, limit }) => {
    const p = paginate(page, limit);
    const [rows] = await pool.query(
        `SELECT b.*
         FROM hrm_payroll_input_batches b
         ORDER BY b.created_at DESC
         LIMIT ? OFFSET ?`,
        [p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hrm_payroll_input_batches`
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};
