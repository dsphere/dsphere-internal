import express from 'express';
import qaModuleService from './qaModule.service.js';

const router = express.Router();

const resolveTenantId = (req) =>
    req.auth?.tenantId || req.resolvedTenant?.id || null;
const resolveErrorStatus = (err) => err?.status || err?.statusCode || 500;

router.get('/', async (req, res) => {
    try {
        const { productLineId } = req.query;
        if (!productLineId) {
            return res.status(400).json({ error: 'productLineId is required' });
        }
        const result = await qaModuleService.getModules(productLineId, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error('GET /api/qa/modules error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const { productLineId, parentId, name, description, sortOrder } = req.body;
        if (!productLineId || !name) {
            return res.status(400).json({ error: 'productLineId and name are required' });
        }
        const result = await qaModuleService.createModule({ productLineId, parentId, name, description, sortOrder }, resolveTenantId(req));
        res.status(201).json(result);
    } catch (err) {
        console.error('POST /api/qa/modules error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const { name, description, sortOrder, parentId } = req.body;
        const result = await qaModuleService.updateModule(req.params.id, { name, description, sortOrder, parentId }, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error('PUT /api/qa/modules/:id error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const result = await qaModuleService.deleteModule(req.params.id, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error('DELETE /api/qa/modules/:id error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

router.post('/sync', async (req, res) => {
    try {
        const { productLineId } = req.body;
        if (!productLineId) {
            return res.status(400).json({ error: 'productLineId is required' });
        }
        const result = await qaModuleService.syncModules(productLineId, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error('POST /api/qa/modules/sync error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

router.get('/sync-status', async (req, res) => {
    try {
        const { productLineId } = req.query;
        if (!productLineId) {
            return res.status(400).json({ error: 'productLineId is required' });
        }
        const result = await qaModuleService.getSyncStatus(productLineId, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error('GET /api/qa/modules/sync-status error:', err);
        res.status(resolveErrorStatus(err)).json({ error: err.message });
    }
});

export default router;
