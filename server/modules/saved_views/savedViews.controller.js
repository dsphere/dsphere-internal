import { getSavedViews, putSavedViews } from './savedViews.service.js';
import { getTenantIdFromRequest } from '../../utils/tenantScope.js';

/**
 * Saved Views Controller
 * REST API routes:
 *   router.get('/', getViews)  // req.auth, tenantId filter
 *   router.put('/', updateViews)
 */

export const getViews = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const pageKey = String(req.query.page || '').trim();
    if (!pageKey) return res.status(400).json({ error: 'page query param is required' });
    const views = await getSavedViews(userId, pageKey, tenantId);
    res.json(views);
  } catch (err) {
    console.error('[SavedViews] getViews error:', err);
    res.status(500).json({ error: 'Failed to load saved views' });
  }
};

export const updateViews = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const pageKey = String(req.query.page || '').trim();
    if (!pageKey) return res.status(400).json({ error: 'page query param is required' });
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const { views } = req.body || {};
    if (!Array.isArray(views)) return res.status(400).json({ error: 'views array is required' });
    const result = await putSavedViews(userId, pageKey, views, tenantId);
    res.json(result);
  } catch (err) {
    console.error('[SavedViews] updateViews error:', err);
    res.status(500).json({ error: 'Failed to save views' });
  }
};
