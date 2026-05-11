/**
 * HRM Employee Controller
 * REST API routes:
 *   router.get('/employees', listEmployeeProfiles)              // req.auth, tenantId filter
 *   router.post('/employees', createEmployeeProfile)           // req.user, tenant_id: req
 *   router.put('/employees/:id', updateEmployeeProfile)        // req.auth, tenantId: req
 *   router.get('/employees/:id/lifecycle', getEmployeeLifecycleHistory) // req.auth
 */
import {
    createHrmEmployeeProfile,
    getHrmEmployeeLifecycleHistory,
    listHrmEmployeeProfiles,
    updateHrmEmployeeProfile
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listEmployeeProfiles = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.query) {
            return res.status(400).json({ error: 'Query parameters required' });
        }
        try {
            return listHrmEmployeeProfiles(ctx, req.query || {}, tenantId);
        } catch (error) {
            console.error('Error fetching employee profiles:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch employee profiles'
);

export const createEmployeeProfile = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body required' });
        }
        try {
            return createHrmEmployeeProfile(ctx, req.body || {}, {}, tenantId);
        } catch (error) {
            console.error('Error creating employee profile:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to create employee profile'
);

export const updateEmployeeProfile = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.params.id) {
            return res.status(400).json({ error: 'ID parameter required' });
        }
        try {
            return updateHrmEmployeeProfile(ctx, req.params.id, req.body || {}, {}, tenantId);
        } catch (error) {
            console.error('Error updating employee profile:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to update employee profile'
);

export const getEmployeeLifecycleHistory = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.params.id) {
            return res.status(400).json({ error: 'ID parameter required' });
        }
        try {
            return getHrmEmployeeLifecycleHistory(ctx, req.params.id, tenantId);
        } catch (error) {
            console.error('Error fetching employee lifecycle history:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch employee lifecycle history'
);
