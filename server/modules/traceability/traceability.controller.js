import { getTraceGraph } from './traceability.service.js';

/**
 * Traceability Controller
 * REST API routes:
 *   router.get('/:entityType/:entityId', getTrace)  // req.auth, tenantId filter
 */

const ALLOWED_TYPES = ['ticket', 'rdtask', 'qa', 'requirement', 'customer'];

export const getTrace = async (req, res) => {
  try {
    const { entityType, entityId } = req.params;
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    if (!ALLOWED_TYPES.includes(entityType)) {
      return res.status(400).json({ error: `Invalid entity type: ${entityType}` });
    }
    if (!entityId) return res.status(400).json({ error: 'entityId is required' });
    const graph = await getTraceGraph(entityType, entityId, tenantId);
    res.json(graph);
  } catch (err) {
    console.error('[Traceability] getTrace error:', err);
    res.status(500).json({ error: 'Failed to build trace graph' });
  }
};
