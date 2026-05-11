import pool, { paginate } from './hr.repository.shared.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const error = new Error('Tenant context is required');
        error.code = 'TENANT_REQUIRED';
        throw error;
    }
    return normalized;
};

export const createSickLeave = async (payload) => {
    await pool.query(
        `INSERT INTO hr_sick_leave_requests
         (id, employee_id, leave_type, start_date, end_date, days, reason, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', NOW(), NOW())`,
        [payload.id, payload.employeeId, payload.leaveType, payload.startDate, payload.endDate, payload.days, payload.reason]
    );
};

export const updateSickLeave = async (id, payload) => {
    await pool.query(
        `UPDATE hr_sick_leave_requests
         SET leave_type = ?, start_date = ?, end_date = ?, days = ?, reason = ?, updated_at = NOW()
         WHERE id = ?`,
        [payload.leaveType, payload.startDate, payload.endDate, payload.days, payload.reason, id]
    );
};

export const findSickLeaveById = async (id) => {
    const [rows] = await pool.query(
        `SELECT l.*, u.name AS employee_name, reviewer.name AS reviewed_by_name
         FROM hr_sick_leave_requests l
         LEFT JOIN users u ON u.id = l.employee_id
         LEFT JOIN users reviewer ON reviewer.id = l.reviewed_by
         WHERE l.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const listSickLeave = async ({ employeeId, status, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [tid];
    filters.push('EXISTS (SELECT 1 FROM users tu WHERE tu.id = l.employee_id AND tu.tenant_id = ?)');
    if (employeeId) {
        filters.push('l.employee_id = ?');
        args.push(employeeId);
    }
    if (status) {
        filters.push('l.status = ?');
        args.push(status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT l.*, u.name AS employee_name, reviewer.name AS reviewed_by_name
         FROM hr_sick_leave_requests l
         LEFT JOIN users u ON u.id = l.employee_id
         LEFT JOIN users reviewer ON reviewer.id = l.reviewed_by
         ${where}
         ORDER BY l.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hr_sick_leave_requests l ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const reviewSickLeave = async ({ id, status, reviewComment, reviewerId }) => {
    await pool.query(
        `UPDATE hr_sick_leave_requests
         SET status = ?, review_comment = ?, reviewed_by = ?, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        [status, reviewComment || null, reviewerId || null, id]
    );
};

export const deleteSickLeaveById = async (id) => {
    await pool.query('DELETE FROM hr_sick_leave_requests WHERE id = ? LIMIT 1', [id]);
};

const HR_SALARY_TABLE = 'hr_salary_records';
const HR_SALARY_AUDIT_TABLE = 'hr_salary_access_audit';

export const createSalary = async (payload) => {
    await pool.query(
        `INSERT INTO ${HR_SALARY_TABLE}
         (id, employee_id, effective_date, currency, base_salary_enc, bonus_enc, allowance_enc, deduction_enc, total_comp_enc, fixed_salary_enc, other_deduction_enc, payable_salary_enc, pension_enc, medical_enc, unemployment_enc, housing_fund_enc, pre_tax_salary_enc, personal_tax_enc, actual_salary_enc, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.employeeId,
            payload.effectiveDate,
            payload.currency,
            payload.baseSalaryEnc,
            payload.bonusEnc,
            payload.allowanceEnc,
            payload.deductionEnc,
            payload.totalCompEnc,
            payload.fixedSalaryEnc,
            payload.otherDeductionEnc,
            payload.payableSalaryEnc,
            payload.pensionEnc,
            payload.medicalEnc,
            payload.unemploymentEnc,
            payload.housingFundEnc,
            payload.preTaxSalaryEnc,
            payload.personalTaxEnc,
            payload.actualSalaryEnc,
            payload.createdBy
        ]
    );
};

export const updateSalary = async (id, payload) => {
    await pool.query(
        `UPDATE ${HR_SALARY_TABLE}
         SET effective_date = ?, currency = ?, base_salary_enc = ?, bonus_enc = ?, allowance_enc = ?, deduction_enc = ?, total_comp_enc = ?, fixed_salary_enc = ?, other_deduction_enc = ?, payable_salary_enc = ?, pension_enc = ?, medical_enc = ?, unemployment_enc = ?, housing_fund_enc = ?, pre_tax_salary_enc = ?, personal_tax_enc = ?, actual_salary_enc = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.effectiveDate,
            payload.currency,
            payload.baseSalaryEnc,
            payload.bonusEnc,
            payload.allowanceEnc,
            payload.deductionEnc,
            payload.totalCompEnc,
            payload.fixedSalaryEnc,
            payload.otherDeductionEnc,
            payload.payableSalaryEnc,
            payload.pensionEnc,
            payload.medicalEnc,
            payload.unemploymentEnc,
            payload.housingFundEnc,
            payload.preTaxSalaryEnc,
            payload.personalTaxEnc,
            payload.actualSalaryEnc,
            id
        ]
    );
};

export const deleteSalary = async (id) => {
    await pool.query(`DELETE FROM ${HR_SALARY_TABLE} WHERE id = ?`, [id]);
};

export const findSalaryById = async (id) => {
    const [rows] = await pool.query(
        `SELECT s.*, u.name AS employee_name
         FROM ${HR_SALARY_TABLE} s
         LEFT JOIN users u ON u.id = s.employee_id
         WHERE s.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const findSalaryByEmployeeAndEffectiveDate = async ({ employeeId, effectiveDate, excludeId = null }) => {
    let query = `SELECT *
         FROM ${HR_SALARY_TABLE}
         WHERE employee_id = ?
           AND effective_date = ?`;
    const params = [employeeId, effectiveDate];
    if (excludeId != null) {
        query += ' AND id <> ?';
        params.push(excludeId);
    }
    query += ' LIMIT 1';
    const [rows] = await pool.query(query, params);
    return rows[0] || null;
};

export const findLatestSalaryByEmployee = async (employeeId) => {
    const [rows] = await pool.query(
        `SELECT s.*, u.name AS employee_name
         FROM ${HR_SALARY_TABLE} s
         LEFT JOIN users u ON u.id = s.employee_id
         WHERE s.employee_id = ?
         ORDER BY s.effective_date DESC, s.created_at DESC
         LIMIT 1`,
        [employeeId]
    );
    return rows[0] || null;
};

export const listSalaryHistoryByEmployee = async (employeeId, { page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const [rows] = await pool.query(
        `SELECT s.*, u.name AS employee_name
         FROM ${HR_SALARY_TABLE} s
         LEFT JOIN users u ON u.id = s.employee_id
         WHERE s.employee_id = ?
           AND EXISTS (SELECT 1 FROM users tu WHERE tu.id = s.employee_id AND tu.tenant_id = ?)
         ORDER BY s.effective_date DESC, s.created_at DESC
         LIMIT ? OFFSET ?`,
        [employeeId, tid, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM ${HR_SALARY_TABLE} s
         WHERE s.employee_id = ?
           AND EXISTS (SELECT 1 FROM users tu WHERE tu.id = s.employee_id AND tu.tenant_id = ?)`,
        [employeeId, tid]
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const listSalaryRecords = async ({ employeeId, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [tid];
    filters.push('EXISTS (SELECT 1 FROM users tu WHERE tu.id = s.employee_id AND tu.tenant_id = ?)');
    if (employeeId) {
        filters.push('s.employee_id = ?');
        args.push(employeeId);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT s.*, u.name AS employee_name
         FROM ${HR_SALARY_TABLE} s
         LEFT JOIN users u ON u.id = s.employee_id
         ${where}
         ORDER BY s.effective_date DESC, s.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM ${HR_SALARY_TABLE} s ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const insertSalaryAudit = async ({ actorUserId, targetEmployeeId, action, reason }) => {
    await pool.query(
        `INSERT INTO ${HR_SALARY_AUDIT_TABLE} (id, actor_user_id, target_employee_id, action, reason, created_at)
         VALUES (UUID(), ?, ?, ?, ?, NOW())`,
        [actorUserId, targetEmployeeId, action, reason || null]
    );
};

export const createSalaryBase = async (payload) => {
    await pool.query(
        `INSERT INTO hr_salary_base
         (id, employee_id, effective_date, base_salary_enc, bonus_enc, allowance_enc, allowance_description, house_funding_base_enc, pension_enc, medical_enc, unemployment_enc, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.employeeId,
            payload.effectiveDate,
            payload.baseSalaryEnc,
            payload.bonusEnc,
            payload.allowanceEnc,
            payload.allowanceDescription || null,
            payload.houseFundingBaseEnc,
            payload.pensionEnc,
            payload.medicalEnc,
            payload.unemploymentEnc,
            payload.createdBy
        ]
    );
};

export const updateSalaryBase = async (id, payload) => {
    await pool.query(
        `UPDATE hr_salary_base
         SET effective_date = ?, base_salary_enc = ?, bonus_enc = ?, allowance_enc = ?, allowance_description = ?, house_funding_base_enc = ?, pension_enc = ?, medical_enc = ?, unemployment_enc = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.effectiveDate,
            payload.baseSalaryEnc,
            payload.bonusEnc,
            payload.allowanceEnc,
            payload.allowanceDescription || null,
            payload.houseFundingBaseEnc,
            payload.pensionEnc,
            payload.medicalEnc,
            payload.unemploymentEnc,
            id
        ]
    );
};

export const findSalaryBaseById = async (id) => {
    const [rows] = await pool.query(
        `SELECT b.*, u.name AS employee_name
         FROM hr_salary_base b
         LEFT JOIN users u ON u.id = b.employee_id
         WHERE b.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const listSalaryBase = async ({ employeeId, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [tid];
    filters.push('EXISTS (SELECT 1 FROM users tu WHERE tu.id = b.employee_id AND tu.tenant_id = ?)');
    if (employeeId) {
        filters.push('b.employee_id = ?');
        args.push(employeeId);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT b.*, u.name AS employee_name
         FROM hr_salary_base b
         LEFT JOIN users u ON u.id = b.employee_id
         ${where}
         ORDER BY b.effective_date DESC, b.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hr_salary_base b ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const listEmployeeAssurance = async ({ page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const [rows] = await pool.query(
        `SELECT a.* FROM hr_employee_assurance a
         WHERE EXISTS (SELECT 1 FROM users tu WHERE tu.id = a.created_by AND tu.tenant_id = ?)
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [tid, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM hr_employee_assurance a
         WHERE EXISTS (SELECT 1 FROM users tu WHERE tu.id = a.created_by AND tu.tenant_id = ?)`,
        [tid]
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createEmployeeAssurance = async (payload) => {
    await pool.query(
        `INSERT INTO hr_employee_assurance
         (id, pension_enc, medical_enc, unemployment_enc, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
        [payload.id, payload.pensionEnc, payload.medicalEnc, payload.unemploymentEnc, payload.createdBy]
    );
};

export const updateEmployeeAssurance = async (id, payload) => {
    await pool.query(
        `UPDATE hr_employee_assurance
         SET pension_enc = ?, medical_enc = ?, unemployment_enc = ?, updated_at = NOW()
         WHERE id = ?`,
        [payload.pensionEnc, payload.medicalEnc, payload.unemploymentEnc, id]
    );
};

export const findEmployeeAssuranceById = async (id) => {
    const [rows] = await pool.query(
        `SELECT * FROM hr_employee_assurance WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};
