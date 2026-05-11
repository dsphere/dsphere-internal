import prisma from '../../utils/prisma.js';
import knex from '../../utils/db.js';
import { resolveTenantIdFromUserId, tenantWhere } from '../../utils/tenantScope.js';

/**
 * Headers may carry `encodeURIComponent` names (e.g. after session injection). Store and return plain UTF-8 for display.
 * @param {unknown} raw
 * @returns {string}
 */
function normalizeAuditUserName(raw) {
    if (raw == null || raw === '') return 'System';
    const s = String(raw).trim();
    if (!s) return 'System';
    try {
        const decoded = decodeURIComponent(s);
        return decoded.trim() || 'System';
    } catch {
        return s;
    }
}

/**
 * Log an action to the audit_logs table
 * @param {string|null|undefined} [explicitTenantId] - When set, stored as tenant_id (skips user lookup).
 */
export const logAction = async (
    userId,
    userName,
    action,
    entityType,
    entityId,
    details,
    ipAddress = null,
    explicitTenantId = undefined
) => {
    try {
        const detailsStr = typeof details === 'object' ? JSON.stringify(details) : details;

        let tid = null;
        if (explicitTenantId !== undefined && explicitTenantId !== null && String(explicitTenantId).trim() !== '') {
            tid = String(explicitTenantId).trim();
        } else {
            tid = await resolveTenantIdFromUserId(userId);
        }

        await prisma.audit_logs.create({
            data: {
                user_id: String(userId || '0'),
                user_name: normalizeAuditUserName(userName),
                action,
                entity_type: entityType,
                entity_id: String(entityId),
                details: detailsStr,
                ip_address: ipAddress,
                ...(tid ? { tenant_id: tid } : {})
            }
        });
    } catch (error) {
        console.error('Failed to write audit log:', error);
        // Don't throw error to prevent blocking the main action
    }
};

/**
 * Get audit logs with optional limit
 */
export const getAuditLogs = async (limit = 100, tenantId = null) => {
    const take = parseInt(limit, 10);
    const lim = Number.isFinite(take) && take > 0 ? take : 100;
    const { whereClause, params } = tenantWhere(tenantId);
    const rows = await knex('audit_logs')
        .whereRaw(whereClause, params)
        .orderBy('created_at', 'desc')
        .limit(lim);

    // Map snake_case DB columns to camelCase API response
    return rows.map((row) => ({
        id: String(row.id),
        userId: row.user_id,
        userName: normalizeAuditUserName(row.user_name),
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        details: row.details,
        ipAddress: row.ip_address,
        createdAt: row.created_at
    }));
};
