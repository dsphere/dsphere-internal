/**
 * HRM Attendance Controller
 * REST API routes:
 *   router.get('/attendance', listAttendance)           // req.user, req.auth
 *   router.post('/attendance', upsertAttendance)         // req.auth, tenantId: req
 *   router.put('/attendance/:id', upsertAttendance)     // req.auth, tenant_id: req
 *   router.delete('/attendance/:id', upsertAttendance)  // req.auth, tenantId filter
 */
import { listHrmAttendance, upsertHrmAttendance } from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listAttendance = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.query || Object.keys(req.query).length === 0) {
            return res.status(400).json({ error: 'Query parameters required' });
        }
        try {
            return listHrmAttendance(ctx, req.query || {});
        } catch (error) {
            console.error('Error fetching attendance:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to fetch attendance'
);

export const upsertAttendance = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body required' });
        }
        try {
            return upsertHrmAttendance(ctx, req.body || {});
        } catch (error) {
            console.error('Error upserting attendance:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    },
    'Failed to upsert attendance'
);
