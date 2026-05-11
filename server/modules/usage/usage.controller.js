import * as usageService from './usage.service.js';

/**
 * Usage Controller
 * REST API routes:
 *   router.post('/events', postEvents)  // req.auth, tenantId filter
 *   router.get('/daily-by-module', getDailyByModule)
 *   router.get('/daily-by-user', getDailyByUser)
 *   router.post('/aggregate', postAggregate)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * POST /api/usage/events
 * Body: { module, function } or { events: [{ module, function, session_id? }, ...] }
 * Requires x-user-id (401 if missing). Validates (module, function) against allowed list (400 if invalid).
 */
export async function postEvents(req, res) {
  const userId = req.headers['x-user-id'];
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const body = req.body || {};
  let events = [];
  if (Array.isArray(body.events)) {
    events = body.events;
  } else if (body.module != null && body.function != null) {
    events = [{ module: body.module, function: body.function, session_id: body.session_id }];
  }

  if (events.length === 0) {
    return res.status(400).json({ error: 'Missing module/function or events array' });
  }

  try {
    const written = await usageService.writeEvents(String(userId), events, tenantIdFromReq(req));
    return res.status(200).json({ ok: true, written });
  } catch (err) {
    console.error('[usage] postEvents error', err);
    return res.status(500).json({ error: 'Failed to write usage events' });
  }
}

/**
 * GET /api/usage/daily-by-module?from=yyyy-MM-dd&to=yyyy-MM-dd&module= optional
 * Gated by `requireApiPermission('AUDIT')` on `/api/usage` (see document-prd/modules/access-control/inventory.md; index.js).
 */
export async function getDailyByModule(req, res) {
  const { from, to, module: moduleFilter } = req.query || {};
  if (!from || !to) {
    return res.status(400).json({ error: 'Query params from and to (yyyy-MM-dd) are required' });
  }
  if (from > to) {
    return res.status(400).json({ error: 'from must be <= to' });
  }

  try {
    const data = await usageService.getDailyByModule(from, to, moduleFilter || undefined, tenantIdFromReq(req));
    return res.status(200).json({ data });
  } catch (err) {
    console.error('[usage] getDailyByModule error', err);
    if (err?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to fetch usage by module' });
  }
}

/**
 * GET /api/usage/daily-by-user?from=yyyy-MM-dd&to=yyyy-MM-dd&userId=&module= optional
 * Gated by `requireApiPermission('AUDIT')` on `/api/usage` (see document-prd/modules/access-control/inventory.md; index.js).
 */
export async function getDailyByUser(req, res) {
  const { from, to, userId: userIdFilter, module: moduleFilter } = req.query || {};
  if (!from || !to) {
    return res.status(400).json({ error: 'Query params from and to (yyyy-MM-dd) are required' });
  }
  if (from > to) {
    return res.status(400).json({ error: 'from must be <= to' });
  }

  try {
    const data = await usageService.getDailyByUser(from, to, userIdFilter || undefined, moduleFilter || undefined, tenantIdFromReq(req));
    return res.status(200).json({ data });
  } catch (err) {
    console.error('[usage] getDailyByUser error', err);
    if (err?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to fetch usage by user' });
  }
}

/**
 * POST /api/usage/aggregate
 * Body: { from: "yyyy-MM-dd", to: "yyyy-MM-dd" }
 * Gated by `requireApiPermission('AUDIT')` on `/api/usage` (see document-prd/modules/access-control/inventory.md; index.js).
 */
export async function postAggregate(req, res) {
  const { from, to } = req.body || {};
  if (!from || !to) {
    return res.status(400).json({ error: 'Body from and to (yyyy-MM-dd) are required' });
  }
  if (from > to) {
    return res.status(400).json({ error: 'from must be <= to' });
  }

  try {
    await usageService.aggregateDaily(from, to);
    return res.status(200).json({ ok: true, from, to });
  } catch (err) {
    console.error('[usage] postAggregate error', err);
    return res.status(500).json({ error: 'Failed to aggregate usage' });
  }
}
