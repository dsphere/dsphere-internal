import { globalSearch } from './search.service.js';

/**
 * Search Controller
 * REST API routes:
 *   router.get('/', search)  // req.auth, tenantId filter
 */

export const search = async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const q = String(req.query.q || '').trim();
    if (q && q.length > 500) return res.status(400).json({ error: 'Search query too long' });
    if (!q) return res.json([]);
    const types = req.query.types ? String(req.query.types).split(',').map((t) => t.trim()).filter(Boolean) : [];
    const results = await globalSearch(q, types, userId, req.auth);
    res.json(results);
  } catch (err) {
    console.error('[Search] global search error:', err);
    res.status(500).json({ error: 'Search failed' });
  }
};
