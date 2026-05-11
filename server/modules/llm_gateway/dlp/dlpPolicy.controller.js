import { dlpPolicyService } from './dlpPolicyService.js';
import { dlpLogService } from './dlpLogService.js';
import { DLPScanner } from './dlpScanner.js';
import { hasApiPermissionFromReq } from '../../../config/authz.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || null;

export const dlpPolicyController = {
    async list(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Settings read permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const policies = await dlpPolicyService.list(tenantId);
            res.json(policies);
        } catch (error) {
            console.error('Error listing DLP policies:', error);
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to list DLP policies' });
        }
    },

    async getById(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Settings read permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const policy = await dlpPolicyService.getById(tenantId, req.params.id);
            res.json(policy);
        } catch (error) {
            console.error('Error getting DLP policy:', error);
            if (error.code === 'NOT_FOUND') {
                return res.status(404).json({ error: error.message });
            }
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to get DLP policy' });
        }
    },

    async create(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT')) {
                return res.status(403).json({ error: 'Access denied. Settings edit permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const actorUserId = userIdFromReq(req);
            const policy = await dlpPolicyService.create(tenantId, req.body, actorUserId);
            res.status(201).json(policy);
        } catch (error) {
            console.error('Error creating DLP policy:', error);
            if (error.code === 'VALIDATION_ERROR') {
                return res.status(400).json({ error: error.message });
            }
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to create DLP policy' });
        }
    },

    async update(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT')) {
                return res.status(403).json({ error: 'Access denied. Settings edit permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const policy = await dlpPolicyService.update(tenantId, req.params.id, req.body);
            res.json(policy);
        } catch (error) {
            console.error('Error updating DLP policy:', error);
            if (error.code === 'NOT_FOUND') {
                return res.status(404).json({ error: error.message });
            }
            if (error.code === 'VALIDATION_ERROR') {
                return res.status(400).json({ error: error.message });
            }
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to update DLP policy' });
        }
    },

    async delete(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'DELETE')) {
                return res.status(403).json({ error: 'Access denied. Settings delete permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            await dlpPolicyService.delete(tenantId, req.params.id);
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting DLP policy:', error);
            if (error.code === 'NOT_FOUND') {
                return res.status(404).json({ error: error.message });
            }
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to delete DLP policy' });
        }
    },

    async toggle(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT')) {
                return res.status(403).json({ error: 'Access denied. Settings edit permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const { enabled } = req.body;
            if (enabled === undefined) {
                return res.status(400).json({ error: 'enabled field is required' });
            }

            const policy = await dlpPolicyService.toggle(tenantId, req.params.id, enabled);
            res.json(policy);
        } catch (error) {
            console.error('Error toggling DLP policy:', error);
            if (error.code === 'NOT_FOUND') {
                return res.status(404).json({ error: error.message });
            }
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to toggle DLP policy' });
        }
    },

    async test(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Settings read permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const { text } = req.body;
            if (!text) {
                return res.status(400).json({ error: 'text field is required' });
            }

            const policies = await dlpPolicyService.listEnabled(tenantId);
            const scanner = new DLPScanner(policies);
            const result = await scanner.scan(text, { mask: true });

            res.json({
                hasSensitiveData: result.hasSensitiveData,
                findings: result.findings.map(f => ({
                    type: f.type,
                    detector: f.detector,
                    match: f.match.substring(0, 20) + (f.match.length > 20 ? '...' : ''),
                    start: f.start,
                    end: f.end,
                    action: f.action,
                })),
                action: result.action,
                masked: result.masked,
            });
        } catch (error) {
            console.error('Error testing DLP rules:', error);
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to test DLP rules' });
        }
    },

    async getLogs(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Settings read permission required.' });
            }

            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const result = await dlpLogService.list(tenantId, {
                page: parseInt(req.query.page, 10) || 1,
                pageSize: parseInt(req.query.pageSize, 10) || 20,
                detectorType: req.query.detectorType,
                actionTaken: req.query.actionTaken,
                startDate: req.query.startDate,
                endDate: req.query.endDate,
                userId: req.query.userId,
                requestId: req.query.requestId,
            });

            res.json(result);
        } catch (error) {
            console.error('Error getting DLP logs:', error);
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to get DLP logs' });
        }
    },
};

export default dlpPolicyController;
