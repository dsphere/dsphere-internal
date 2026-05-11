/**
 * Strict tenant guard for multi-tenant modules.
 * Fail-closed to prevent cross-tenant data exposure.
 */
export const requireTenantContext = (req, res, next) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenantId) {
        return res.status(403).json({
            error: 'Tenant context is required for this API.'
        });
    }
    return next();
};

