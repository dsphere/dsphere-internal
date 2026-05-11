import { upsertRecentItem, getRecentItems } from './recentItems.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getRecent = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const tenantId = tenantIdFromReq(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 20);
    const items = await getRecentItems(userId, limit, tenantId);
    res.json(items);
  } catch (err) {
    console.error('[RecentItems] getRecent error:', err);
    res.status(500).json({ error: 'Failed to load recent items' });
  }
};

export const trackRecent = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const tenantId = tenantIdFromReq(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const { entityType, entityId, title, url } = req.body;
    if (!entityType || !entityId) {
      return res.status(400).json({ error: 'entityType and entityId are required' });
    }
    await upsertRecentItem(userId, { entityType, entityId: String(entityId), title: title || '', url: url || '' }, tenantId);
    res.json({ success: true });
  } catch (err) {
    console.error('[RecentItems] trackRecent error:', err);
    res.status(500).json({ error: 'Failed to track recent item' });
  }
};
