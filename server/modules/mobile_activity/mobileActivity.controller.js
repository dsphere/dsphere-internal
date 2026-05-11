/**
 * Mobile Activity Feed Controller
 */
import { getActivityFeed } from './mobileActivity.service.js';

const getTenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * GET /api/mobile/activity-feed
 * Query params: limit (default 20, max 50)
 */
export const getActivityFeedHandler = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = getTenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }

        const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
        const items = await getActivityFeed(userId, tenantId, limit);

        res.json({ items });
    } catch (err) {
        console.error('[MobileActivity] getActivityFeed error:', err);
        const status = err.statusCode || 500;
        res.status(status).json({ error: err.message || 'Failed to load activity feed' });
    }
};
