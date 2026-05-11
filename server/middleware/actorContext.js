import { resolvePermissionsForUserCached } from '../modules/auth/permissionsResolver.js';
import pool from '../db.js';

/**
 * Look up user's tenant_id from the users table.
 * Used as fallback when session/host resolution doesn't provide tenantId.
 * @param {number} userId
 * @returns {Promise<number|string|null>}
 */
async function lookupUserTenantId(userId) {
    try {
        const [rows] = await pool.execute(
            'SELECT `tenant_id` FROM `users` WHERE `id` = ? LIMIT 1',
            [userId]
        );
        if (rows.length && rows[0].tenant_id != null) {
            const tid = rows[0].tenant_id;
            // Support both numeric and string (UUID) tenant IDs
            if (typeof tid === 'string' && tid.trim()) {
                return tid.trim();
            }
            const tidNum = Number(tid);
            if (Number.isFinite(tidNum) && tidNum > 0) {
                return tidNum;
            }
        }
    } catch (e) {
        console.warn('[attachActorAuth] lookupUserTenantId failed:', e?.message || e);
    }
    return null;
}

/**
 * Public auth endpoints must stay accessible before login.
 * Ignore client identity headers here so permission resolution cannot block sign-in bootstrap flows.
 */
const PUBLIC_AUTH_PATHS = new Set([
    '/api/auth/send-code',
    '/api/auth/verify-code',
    '/api/auth/verify-action',
    '/api/auth/login',
    '/api/auth/select-tenant',
    '/api/auth/oauth/authorize/session',
    '/api/auth/oauth/authorize/session/status',
    '/api/auth/oauth/cli/authorize/session',
    '/api/auth/oauth/cli/authorize/session/status',
    '/api/auth/oauth/start',
    '/api/auth/oauth/authorize',
    '/api/auth/oauth/authorize/verify',
    '/api/auth/oauth/token',
    '/api/auth/oauth/cli/start',
    '/api/auth/oauth/cli/authorize',
    '/api/auth/oauth/cli/authorize/verify',
    '/api/auth/oauth/cli/token',
    '/api/auth/mobile/login',
    '/api/auth/mobile/select-tenant',
    '/api/auth/mobile/refresh',
    '/api/auth/mobile/logout'
]);

const isPublicAuthPath = (req) => {
    const rawPath = String(req.originalUrl || req.url || '').split('?')[0];
    return PUBLIC_AUTH_PATHS.has(rawPath);
};

/**
 * Attaches req.auth:
 * - userId
 * - pageAccess (merged permission strings, including `API_*`) from DB (see document-prd/modules/access-control/architecture.md §3) — authoritative for requireApiPermission / hasApiPermissionFromReq.
 */
export const attachActorAuth = async (req, _res, next) => {
    const base = req.auth && typeof req.auth === 'object' ? req.auth : {};
    req.auth = base;

    if (isPublicAuthPath(req)) {
        req.auth.userId = null;
        req.auth.pageAccess = undefined;
        req.auth.permissions = undefined;
        req.auth.uiPermissions = undefined;
        req.auth.apiPermissions = undefined;
        return next();
    }

    const uidRaw = String(req.headers['x-user-id'] || '').trim();
    const uid = Number.parseInt(uidRaw, 10);
    if (!Number.isFinite(uid) || uid <= 0) {
        req.auth.userId = null;
        req.auth.pageAccess = undefined;
        req.auth.permissions = undefined;
        req.auth.uiPermissions = undefined;
        req.auth.apiPermissions = undefined;
        return next();
    }

    req.auth.userId = uid;

    // Attach resolved tenant — prefer the middleware-resolved tenant, fall back to cookie value,
    // then look up user's tenant_id from DB as final fallback for legacy sessions
    let tenantId = req.resolvedTenant?.id || req.auth.tenantId || null;
    if (tenantId == null) {
        tenantId = await lookupUserTenantId(uid);
    }
    req.auth.tenantId = tenantId;

    try {
        // Cache key includes tenantId so cross-tenant permission leakage is impossible
        // tenantId is mandatory for permission resolution (fail-closed)
        if (tenantId == null) {
            console.warn('[attachActorAuth] tenantId is null for userId:', uid, '— permissions will be empty');
            req.auth.pageAccess = [];
            req.auth.permissions = [];
            req.auth.uiPermissions = [];
            req.auth.apiPermissions = [];
            return next();
        }
        const cacheKey = `${tenantId}:${uid}`;
        const resolved = await resolvePermissionsForUserCached(cacheKey, uid);
        if (resolved) {
            req.auth.pageAccess = resolved.pageAccess;
            req.auth.permissions = resolved.permissions;
            req.auth.uiPermissions = resolved.uiPermissions;
            req.auth.apiPermissions = resolved.apiPermissions;
        } else {
            req.auth.pageAccess = [];
            req.auth.permissions = [];
            req.auth.uiPermissions = [];
            req.auth.apiPermissions = [];
        }
    } catch (e) {
        console.error('[attachActorAuth] resolvePermissionsForUserCached failed:', e?.message || e);
        req.auth.pageAccess = [];
        req.auth.permissions = [];
        req.auth.uiPermissions = [];
        req.auth.apiPermissions = [];
    }
    return next();
};
