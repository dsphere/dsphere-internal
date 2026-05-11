import pool, { paginate } from './hrm.repository.shared.js';
import { tenantWhere } from '../../utils/tenantScope.js';

export const findEmployeeProfileById = async (id, tenantId = null) => {
    const { whereClause, params: twParams } = tenantWhere(tenantId, 'u');
    const [rows] = await pool.query(
        `SELECT u.id,
                u.team_id,
                u.id AS user_id,
                u.name AS user_name,
                u.email AS user_email,
                u.employee_no,
                u.org_id,
                o.name AS org_name,
                u.position_id,
                u.line_manager_user_id,
                manager.name AS line_manager_name
         ,      u.birth_date,
                u.join_date,
                u.probation_end_date,
                u.first_working_date,
                u.last_working_day,
                u.employment_status,
                u.gender,
                u.one_child,
                u.location AS work_location,
                u.phone,
                u.labor_contract,
                u.personal_email,
                u.employment_type,
                u.chinese_id_number,
                u.id_expiry_date,
                u.home_address,
                u.registered_residence_city,
                u.registered_residence_full_address,
                u.nation,
                u.chinese_nationality,
                u.politics_status,
                u.marital_status,
                u.bank_card_number,
                u.bank_name,
                u.social_security_payment_location,
                u.social_security_contribution_base,
                u.university_name,
                u.major,
                u.degree,
                u.education_level,
                u.enrollment_date,
                u.graduation_date,
                u.is_full_time,
                u.campus_positions_honors,
                u.emergency_contact_name,
                u.emergency_contact_relationship,
                u.emergency_contact_phone,
                u.emergency_contact_address,
                NULL AS created_by,
                u.created_at,
                NULL AS updated_at
         FROM users u
         LEFT JOIN hrm_organizations o ON o.id = (u.org_id COLLATE utf8mb4_unicode_ci)
         LEFT JOIN users manager ON manager.id = u.line_manager_user_id
         WHERE u.id = ?
           AND u.employee_no IS NOT NULL
           AND (${whereClause})
         LIMIT 1`,
        [id, ...twParams]
    );
    return rows[0] || null;
};

export const findEmployeeProfileByUserId = async (userId, tenantId = null) => {
    const { whereClause, params: twParams } = tenantWhere(tenantId, 'u');
    const [rows] = await pool.query(
        `SELECT u.id,
                u.team_id,
                u.id AS user_id,
                u.employee_no,
                u.org_id,
                u.position_id,
                u.line_manager_user_id,
                u.birth_date,
                u.join_date,
                u.probation_end_date,
                u.first_working_date,
                u.last_working_day,
                u.employment_status,
                u.gender,
                u.one_child,
                u.location AS work_location,
                u.phone,
                u.labor_contract,
                u.personal_email,
                u.employment_type,
                u.chinese_id_number,
                u.id_expiry_date,
                u.home_address,
                u.registered_residence_city,
                u.registered_residence_full_address,
                u.nation,
                u.chinese_nationality,
                u.politics_status,
                u.marital_status,
                u.bank_card_number,
                u.bank_name,
                u.social_security_payment_location,
                u.social_security_contribution_base,
                u.university_name,
                u.major,
                u.degree,
                u.education_level,
                u.enrollment_date,
                u.graduation_date,
                u.is_full_time,
                u.campus_positions_honors,
                u.emergency_contact_name,
                u.emergency_contact_relationship,
                u.emergency_contact_phone,
                u.emergency_contact_address,
                u.created_at,
                NULL AS updated_at
         FROM users u
         WHERE u.id = ?
           AND u.employee_no IS NOT NULL
           AND (${whereClause})
         LIMIT 1`,
        [userId, ...twParams]
    );
    return rows[0] || null;
};

export const listEmployeeProfiles = async ({ orgId, employmentStatus, page, limit, tenantId = null }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    const { whereClause, params: twParams } = tenantWhere(tenantId, 'u');
    filters.push(whereClause);
    args.push(...twParams);
    if (orgId) {
        filters.push('u.org_id = ?');
        args.push(orgId);
    }
    if (employmentStatus) {
        filters.push('u.employment_status = ?');
        args.push(employmentStatus);
    }
    filters.push('u.employee_no IS NOT NULL');
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT u.id,
                u.team_id,
                u.id AS user_id,
                u.name AS user_name,
                u.email AS user_email,
                u.employee_no,
                u.org_id,
                o.name AS org_name,
                u.position_id,
                u.line_manager_user_id,
                manager.name AS line_manager_name
         ,      u.birth_date,
                u.join_date,
                u.probation_end_date,
                u.first_working_date,
                u.last_working_day,
                u.employment_status,
                u.gender,
                u.one_child,
                u.location AS work_location,
                u.phone,
                u.labor_contract,
                u.personal_email,
                u.employment_type,
                u.chinese_id_number,
                u.id_expiry_date,
                u.home_address,
                u.registered_residence_city,
                u.registered_residence_full_address,
                u.nation,
                u.chinese_nationality,
                u.politics_status,
                u.marital_status,
                u.bank_card_number,
                u.bank_name,
                u.social_security_payment_location,
                u.social_security_contribution_base,
                u.university_name,
                u.major,
                u.degree,
                u.education_level,
                u.enrollment_date,
                u.graduation_date,
                u.is_full_time,
                u.campus_positions_honors,
                u.emergency_contact_name,
                u.emergency_contact_relationship,
                u.emergency_contact_phone,
                u.emergency_contact_address,
                NULL AS created_by,
                u.created_at,
                NULL AS updated_at
         FROM users u
         LEFT JOIN hrm_organizations o ON o.id = (u.org_id COLLATE utf8mb4_unicode_ci)
         LEFT JOIN users manager ON manager.id = u.line_manager_user_id
         ${where}
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM users u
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
