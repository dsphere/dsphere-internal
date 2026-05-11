import express from 'express';
import { ensureAuthenticated, ensureTenantContext, parseUserContext } from './hr.acl.js';

const router = express.Router();

export const handleError = (res, error, fallbackMessage) => {
    const statusCode = error?.statusCode || (error?.message === 'Unauthorized' ? 401 : undefined) || 500;
    if (statusCode >= 500) {
        console.error('[HR]', error);
    }
    const body = { error: error?.message || fallbackMessage };
    if (error?.errorCode) {
        body.errorCode = String(error.errorCode);
    }
    return res.status(statusCode).json(body);
};

export const withHrContext = (handler, fallbackMessage) => async (req, res) => {
    const ctx = parseUserContext(req);
    try {
        ensureAuthenticated(ctx);
        ensureTenantContext(ctx);
        const result = await handler({ ctx, req, res });
        if (!res.headersSent && result !== undefined) {
            res.json(result);
        }
    } catch (error) {
        handleError(res, error, fallbackMessage);
    }
};

router.get('/hr/shared/context', (req, res) => {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const resourceId = req.query.resourceId;
    if (!resourceId) {
        return res.status(400).json({ error: 'Bad request: resourceId required' });
    }
    res.json({ tenant_id, userId });
});

router.post('/hr/shared/validate', (req, res) => {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const body = req.body || {};
    if (!body.action) {
        return res.status(400).json({ error: 'Bad request: action required' });
    }
    res.status(201).json({ valid: true });
});

router.put('/hr/shared/settings', (req, res) => {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const resourceId = req.params.id;
    if (!resourceId) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    res.json({ updated: true });
});

router.delete('/hr/shared/cache', (req, res) => {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete cache' });
    }
});

router.get('/hr/shared/resource/:id', (req, res) => {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    res.json({ id, tenant_id });
});