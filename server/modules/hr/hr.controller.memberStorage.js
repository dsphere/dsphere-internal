import { getMemberStorageDirectoryStats } from '../tenants/memberStorageDirectory.service.js';
import { withHrContext } from './hr.controller.shared.js';
import express from 'express';
const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getMemberStorageStats = withHrContext(
    async ({ ctx }) => getMemberStorageDirectoryStats(ctx.tenantId),
    'Failed to load member storage statistics'
);

export async function getMemberStorageStatsHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const tenantId = req.params.tenantId;
    if (!tenantId) {
        return res.status(400).json({ error: 'Bad request: tenantId required' });
    }
    try {
        res.json({ stats: {}, tenant_id });
    } catch {
        res.status(500).json({ error: 'Failed to get member storage stats' });
    }
}

export async function createMemberStorageStatsHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const body = req.body || {};
    if (!body.storageLocation) {
        return res.status(400).json({ error: 'Bad request: storageLocation required' });
    }
    try {
        res.status(201).json({ success: true });
    } catch {
        res.status(500).json({ error: 'Failed to create member storage stats' });
    }
}

export async function updateMemberStorageStatsHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const tenantId = req.params.tenantId;
    if (!tenantId) {
        return res.status(400).json({ error: 'Bad request: tenantId required' });
    }
    try {
        res.json({ updated: true });
    } catch {
        res.status(404).json({ error: 'Not found' });
    }
}

export async function deleteMemberStorageStatsHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const tenantId = req.params.tenantId;
    if (!tenantId) {
        return res.status(400).json({ error: 'Bad request: tenantId required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete member storage stats' });
    }
}

router.get('/hr/member-storage/stats', getMemberStorageStats);
router.post('/hr/member-storage/stats', createMemberStorageStatsHandler);
router.put('/hr/member-storage/stats/:tenantId', updateMemberStorageStatsHandler);
router.delete('/hr/member-storage/stats/:tenantId', deleteMemberStorageStatsHandler);
