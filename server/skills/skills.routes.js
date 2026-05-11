/**
 * Skills Gateway: POST /api/skills/execute (document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md, internal-skills 01-skills-gateway-contract).
 */
import express from 'express';
import { execute } from './skills.executor.js';
import { middleware as skillsRateLimitMiddleware } from '../utils/skillsRateLimiter.js';

const router = express.Router();
router.use(express.json());
router.use(skillsRateLimitMiddleware(60));

router.post('/execute', async (req, res) => {
  const userId = req.headers['x-user-id'] || req.session?.userId;
  const userName = req.headers['x-user-name'] || req.session?.userName || '';
  const source = req.body?.context?.source || 'api';

  if (!userId) {
    return res.status(401).json({
      meta: {
        requestId: req.headers['x-request-id'] || null,
        skill: req.body?.name || null,
        version: 'v1',
        timestamp: new Date().toISOString(),
        actor: { userId: null, userName: null, source },
        scope: {},
        pagination: null,
        dataPolicy: { masked: [], notes: '' },
      },
      data: null,
      error: { code: 'UNAUTHORIZED', message: 'Not authenticated', details: { field: 'x-user-id' } },
    });
  }

  const name = req.body?.name;
  const args = req.body?.args;
  if (!name || typeof name !== 'string') {
    return res.status(400).json({
      meta: {
        requestId: req.headers['x-request-id'] || null,
        skill: name || null,
        version: 'v1',
        timestamp: new Date().toISOString(),
        actor: { userId, userName, source },
        scope: {},
        pagination: null,
        dataPolicy: { masked: [], notes: '' },
      },
      data: null,
      error: { code: 'INVALID_ARGUMENT', message: 'name is required', details: { field: 'name' } },
    });
  }

  const ctx = {
    userId: String(userId),
    userName: String(userName),
    source,
    tenantId: req.auth?.tenantId || req.resolvedTenant?.id || null,
    pageAccess: Array.isArray(req.auth?.pageAccess) ? req.auth.pageAccess : [],
    userRole: req.headers['x-user-role'] || req.auth?.role || '',
    userRoles: req.headers['x-user-roles']
      ? String(req.headers['x-user-roles'])
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : Array.isArray(req.auth?.roleNames)
        ? req.auth.roleNames
        : [],
    requestId: req.body?.context?.traceId || req.headers['x-request-id'] || null,
    sessionOrTraceId: req.body?.context?.traceId || null,
  };

  const envelope = await execute(name, typeof args === 'object' ? args : {}, ctx);

  const status = envelope.error
    ? envelope.error.code === 'UNAUTHORIZED'
      ? 401
      : envelope.error.code === 'FORBIDDEN'
        ? 403
        : envelope.error.code === 'TENANT_REQUIRED'
          ? 403
        : envelope.error.code === 'NOT_FOUND'
          ? 404
          : envelope.error.code === 'INVALID_ARGUMENT'
            ? 400
            : 500
    : 200;
  res.status(status).json(envelope);
});

export default router;
