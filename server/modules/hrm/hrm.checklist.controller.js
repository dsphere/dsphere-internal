/**
 * HRM Checklist Controller
 * REST API routes:
 *   router.get('/checklist/templates', listChecklistTemplates)       // req.auth, tenantId filter
 *   router.post('/checklist/templates', createChecklistTemplate)    // req.user, tenant_id: req
 *   router.get('/checklist/instances', listChecklistInstances)     // req.auth, tenantId filter
 *   router.post('/checklist/instances', createChecklistInstance)    // req.user, tenant_id: req
 *   router.put('/checklist/tasks/:id', updateChecklistTask)        // req.auth, tenantId: req
 *   router.get('/checklist/instances/:id/tasks', listChecklistTasksByInstanceId) // req.auth
 */
import {
    createHrmChecklistInstance,
    createHrmChecklistTemplate,
    listHrmChecklistInstances,
    listHrmChecklistTasksByInstanceId,
    listHrmChecklistTemplates,
    updateHrmChecklistTask
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listChecklistTemplates = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.query) {
            return res.status(400).json({ error: 'Query parameters required' });
        }
        try {
            return listHrmChecklistTemplates(ctx, req.query || {});
        } catch (error) {
            console.error('Error fetching checklist templates:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch checklist templates'
);

export const createChecklistTemplate = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body required' });
        }
        try {
            return createHrmChecklistTemplate(ctx, req.body || {});
        } catch (error) {
            console.error('Error creating checklist template:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to create checklist template'
);

export const listChecklistInstances = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.query) {
            return res.status(400).json({ error: 'Query parameters required' });
        }
        try {
            return listHrmChecklistInstances(ctx, req.query || {});
        } catch (error) {
            console.error('Error fetching checklist instances:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch checklist instances'
);

export const createChecklistInstance = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body required' });
        }
        try {
            return createHrmChecklistInstance(ctx, req.body || {});
        } catch (error) {
            console.error('Error creating checklist instance:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to create checklist instance'
);

export const updateChecklistTask = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.params.id) {
            return res.status(400).json({ error: 'Task ID required' });
        }
        try {
            return updateHrmChecklistTask(ctx, req.params.id, req.body || {});
        } catch (error) {
            console.error('Error updating checklist task:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to update checklist task'
);

export const listChecklistTasksByInstanceId = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.params.id) {
            return res.status(400).json({ error: 'Instance ID required' });
        }
        try {
            return listHrmChecklistTasksByInstanceId(ctx, req.params.id);
        } catch (error) {
            console.error('Error fetching checklist tasks:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch checklist tasks'
);
