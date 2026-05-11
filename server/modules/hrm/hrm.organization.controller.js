/**
 * HRM Organization Controller
 * REST API routes:
 *   router.get('/organizations', listOrganizations)         // req.auth, tenantId filter
 *   router.post('/organizations', createOrganization)       // req.user, tenant_id: req
 *   router.put('/organizations/:id', updateOrganization)   // req.auth, tenantId: req
 */
import {
    createHrmOrganization,
    listHrmOrganizations,
    updateHrmOrganization
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listOrganizations = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.query) {
            return res.status(400).json({ error: 'Query parameters required' });
        }
        try {
            return listHrmOrganizations(ctx, req.query || {}, tenantId);
        } catch (error) {
            console.error('Error fetching organizations:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch organizations'
);

export const createOrganization = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body required' });
        }
        try {
            return createHrmOrganization(ctx, req.body || {}, tenantId);
        } catch (error) {
            console.error('Error creating organization:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to create organization'
);

export const updateOrganization = withHrmContext(
    async ({ ctx, req, res, tenantId }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.params.id) {
            return res.status(400).json({ error: 'ID parameter required' });
        }
        try {
            return updateHrmOrganization(ctx, req.params.id, req.body || {}, tenantId);
        } catch (error) {
            console.error('Error updating organization:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to update organization'
);
