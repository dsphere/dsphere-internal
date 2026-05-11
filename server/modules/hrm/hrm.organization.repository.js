import pool, { paginate } from './hrm.repository.shared.js';
import { requireTenantId } from '../../utils/tenantScope.js';

/** When tenantId is set, restrict org rows to those referenced by at least one user in that tenant (hrm_organizations has no tenant_id column). */
const orgTenantExistsSql = (tenantId, allowUnscoped = false) => {
    if (allowUnscoped) return { sql: '1=1', params: [] };
    const tid = requireTenantId(tenantId, 'hrm.orgTenantExistsSql');
    return {
        sql: `EXISTS (
            SELECT 1 FROM users u
            WHERE u.org_id COLLATE utf8mb4_unicode_ci = o.id
              AND u.tenant_id = ?
        )`,
        params: [tid]
    };
};

export const createOrganization = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_organizations
         (id, code, name, parent_org_id, status, manager_user_id, description, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.code,
            payload.name,
            payload.parentOrgId || null,
            payload.status || 'ACTIVE',
            payload.managerUserId || null,
            payload.description || null,
            payload.createdBy || null
        ]
    );
};

export const updateOrganization = async (id, payload, tenantId = null) => {
    const { sql: orgTenantSql, params: orgTenantParams } = orgTenantExistsSql(tenantId);
    await pool.query(
        `UPDATE hrm_organizations o
         SET code = ?, name = ?, parent_org_id = ?, status = ?, manager_user_id = ?, description = ?, updated_at = NOW()
         WHERE o.id = ?
           AND (${orgTenantSql})`,
        [
            payload.code,
            payload.name,
            payload.parentOrgId || null,
            payload.status || 'ACTIVE',
            payload.managerUserId || null,
            payload.description || null,
            id,
            ...orgTenantParams
        ]
    );
};

export const findOrganizationById = async (id, tenantId = null, options = {}) => {
    const { sql: orgTenantSql, params: orgTenantParams } = orgTenantExistsSql(tenantId, options.allowUnscoped === true);
    const [rows] = await pool.query(
        `SELECT o.*, manager.name AS manager_name
         FROM hrm_organizations o
         LEFT JOIN users manager ON manager.id = o.manager_user_id
         WHERE o.id = ?
           AND (${orgTenantSql})
         LIMIT 1`,
        [id, ...orgTenantParams]
    );
    return rows[0] || null;
};

export const listOrganizations = async ({ status, page, limit, tenantId = null }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (status) {
        filters.push('o.status = ?');
        args.push(status);
    }
    const { sql: orgTenantSql, params: orgTenantParams } = orgTenantExistsSql(tenantId);
    filters.push(`(${orgTenantSql})`);
    args.push(...orgTenantParams);
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT o.*, manager.name AS manager_name
         FROM hrm_organizations o
         LEFT JOIN users manager ON manager.id = o.manager_user_id
         ${where}
         ORDER BY o.name ASC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM hrm_organizations o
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
