import * as productManualService from './productManual.service.js';

const getActorId = (req) => req.headers['x-user-id'] || req.query.userId || null;
const getActorName = (req) => req.headers['x-user-name'] || '';
const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getProductManualFeatureFlags = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const flags = productManualService.getFeatureFlags();
        res.json(flags);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to fetch feature flags') });
    }
};

export const listProductManualDocuments = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const rows = await productManualService.listProductManualDocuments(req.query || {});
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to list product manuals') });
    }
};

export const getProductManualDocumentById = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const row = await productManualService.getProductManualDocumentById(req.params.id);
        if (!row) return res.status(404).json({ error: 'Product manual not found' });
        res.json(row);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to get product manual') });
    }
};

export const getLatestApprovedProductManual = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const row = await productManualService.getLatestApprovedProductManual({
            productLineId: req.query.productLineId,
            productLineName: req.query.productLineName
        });
        if (!row) return res.status(404).json({ error: 'Approved product manual not found' });
        res.json(row);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to get latest product manual') });
    }
};

export const listProductManualJobs = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const rows = await productManualService.listManualJobs(req.query || {});
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to list product manual jobs') });
    }
};

export const createProductManualJob = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const row = await productManualService.createManualJob(req.body || {}, getActorId(req));
        res.status(201).json(row);
    } catch (error) {
        res.status(400).json({ error: String(error?.message || 'Failed to create product manual job') });
    }
};

export const getProductManualJobById = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const row = await productManualService.getManualJobById(req.params.id);
        if (!row) return res.status(404).json({ error: 'Product manual job not found' });
        res.json(row);
    } catch (error) {
        res.status(500).json({ error: String(error?.message || 'Failed to get product manual job') });
    }
};

export const updateProductManualJobStatus = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const payload = { ...(req.body || {}), jobId: req.params.id };
        const row = await productManualService.updateManualJobStatus(payload);
        if (!row) return res.status(404).json({ error: 'Product manual job not found' });
        res.json(row);
    } catch (error) {
        res.status(400).json({ error: String(error?.message || 'Failed to update product manual job status') });
    }
};

export const completeProductManualJob = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const row = await productManualService.upsertManualDocumentFromJob({
            ...(req.body || {}),
            jobId: req.params.id,
            userId: getActorId(req),
            userName: getActorName(req)
        });
        res.json(row);
    } catch (error) {
        res.status(400).json({ error: String(error?.message || 'Failed to complete product manual job') });
    }
};
