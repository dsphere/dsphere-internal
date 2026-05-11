/**
 * Tenant Scope Utilities
 *
 * Helpers for safely injecting tenant_id into SQL queries.
 * Use these in all service modules as part of the Phase 3 migration.
 *
 * Pattern:
 *   const { whereClause, params } = tenantWhere(tenantId, 'customer');
 *   const [rows] = await pool.execute(
 *     `SELECT * FROM customers WHERE ${whereClause} ORDER BY created_at DESC`,
 *     params
 *   );
 *
 * Fail-closed: tenantId is mandatory.
 * Missing tenant context throws, so callers cannot accidentally
 * execute cross-tenant reads/writes.
 */

import pool from '../db.js';

/**
 * Canonical tenant id from an Express request (session + host resolution).
 * @param {import('express').Request} req
 * @returns {string|null}
 */
export const getTenantIdFromRequest = (req) => {
    const raw = req?.auth?.tenantId || req?.resolvedTenant?.id || null;
    const tid = String(raw || '').trim();
    return tid || null;
};

/**
 * Resolve a user's home tenant for row-level scoping (audit, chat, etc.).
 * @param {string|number|null|undefined} userId
 * @returns {Promise<string|null>}
 */
export async function resolveTenantIdFromUserId(userId) {
    const id = String(userId ?? '').trim();
    if (!id || id === '0') return null;
    try {
        const [[u]] = await pool.query('SELECT `tenant_id` FROM `users` WHERE `id` = ? LIMIT 1', [id]);
        const tid = u?.tenant_id;
        return tid != null && String(tid).trim() !== '' ? String(tid).trim() : null;
    } catch {
        return null;
    }
}

/**
 * Build a tenant-scoped WHERE fragment.
 * @param {string|null} tenantId
 * @param {string} [alias] - optional table alias for the column (e.g. 'c' → 'c.tenant_id')
 * @returns {{ whereClause: string, params: any[] }}
 *
 * @example
 * const { whereClause, params } = tenantWhere(tenantId);
 * // tenantId = 'abc' → { whereClause: 'tenant_id = ?', params: ['abc'] }
 * // tenantId = null  → throws Error (fail-closed)
 */
export const tenantWhere = (tenantId, alias = null) => {
    requireTenantId(tenantId, 'tenantWhere');
    const col = alias ? `\`${alias}\`.tenant_id` : 'tenant_id';
    return { whereClause: `${col} = ?`, params: [tenantId] };
};

/**
 * Append tenant_id to an INSERT payload object.
 * @param {Record<string, any>} payload
 * @param {string|null} tenantId
 * @returns {Record<string, any>}
 */
export const withTenantId = (payload, tenantId) => {
    requireTenantId(tenantId, 'withTenantId');
    return { tenant_id: tenantId, ...payload };
};

/**
 * Assert that a tenantId is provided; throw if not.
 * Use in Phase 3 once all callers are confirmed to pass tenantId.
 * @param {string|null} tenantId
 * @param {string} [context] - name of the operation for error message
 */
export const requireTenantId = (tenantId, context = 'operation') => {
    const t = tenantId == null ? '' : String(tenantId).trim();
    if (!t) {
        const err = new Error(`[tenantScope] tenantId is required for: ${context}`);
        err.code = 'TENANT_REQUIRED';
        err.statusCode = 403;
        throw err;
    }
    return t;
};

/**
 * Prisma `where` fragment `{ tenant_id: <uuid> }`. Throws if tenantId is missing (multi-tenant APIs).
 * Operation Platform and other global jobs must pass an explicit tenant or use raw queries.
 */
export const prismaTenantWhere = (tenantId) => ({ tenant_id: requireTenantId(tenantId, 'prismaTenantWhere') });

/**
 * Prisma `data` fragment for creates/updates. Throws if tenantId is missing.
 */
export const prismaTenantData = (tenantId) => ({ tenant_id: requireTenantId(tenantId, 'prismaTenantData') });
