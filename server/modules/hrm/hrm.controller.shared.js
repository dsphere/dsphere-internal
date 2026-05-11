/**
 * HRM Controller Shared Utilities
 * Provides authentication, error handling, and tenant context for HRM controllers.
 *
 * REST API routes (used by HRM controllers):
 *   All routes protected by ensureAuthenticated middleware
 *   Tenant isolation via req.auth.tenantId or req.resolvedTenant.id
 */
import { ensureAuthenticated, parseUserContext } from './hrm.acl.js';

export const handleError = (res, error, fallbackMessage) => {
    const statusCode = error?.statusCode
        || (error?.message === 'Unauthorized' ? 401 : undefined)
        || (error?.message === 'Forbidden' ? 403 : undefined)
        || (error?.message === 'Not Found' ? 404 : undefined)
        || 500;
    if (statusCode >= 500) {
        console.error('[HRM]', error);
    }
    return res.status(statusCode).json({ error: error?.message || fallbackMessage });
};

export const withHrmContext = (handler, fallbackMessage) => async (req, res) => {
    const ctx = parseUserContext(req);
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    try {
        ensureAuthenticated(ctx);
        const result = await handler({ ctx, req, res, tenantId });
        if (!res.headersSent && result !== undefined) {
            res.json(result);
        }
    } catch (error) {
        handleError(res, error, fallbackMessage);
    }
};
