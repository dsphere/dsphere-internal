import express from 'express';
import { getTenantIdFromRequest } from '../../utils/tenantScope.js';
import {
  createMockWalletTopup,
  getTenantWalletSummary,
  listTenantAiUsage,
  listTenantWalletTransactions,
} from './wallet.service.js';

const router = express.Router();

router.get('/summary', async (req, res) => {
  try {
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required for this API.' });
    }
    const summary = await getTenantWalletSummary(tenantId);
    return res.json(summary);
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    const body = { error: error?.message || 'Failed to load wallet summary' };
    if (process.env.NODE_ENV !== 'production' && status === 500 && error) {
      body.debug = {
        code: error.code,
        errno: error.errno,
        sqlState: error.sqlState,
        sqlMessage: error.sqlMessage,
      };
    }
    return res.status(status).json(body);
  }
});

router.get('/transactions', async (req, res) => {
  try {
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required for this API.' });
    }
    const limit = Number(req.query.limit);
    const rows = await listTenantWalletTransactions(tenantId, { limit });
    return res.json({ rows });
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    return res.status(status).json({ error: error?.message || 'Failed to load wallet transactions' });
  }
});

router.get('/ai-usage', async (req, res) => {
  try {
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required for this API.' });
    }
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 20;
    const result = await listTenantAiUsage(tenantId, { page, pageSize });
    return res.json(result);
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    return res.status(status).json({ error: error?.message || 'Failed to load AI usage history' });
  }
});

router.post('/topups/mock', async (req, res) => {
  try {
    const tenantId = getTenantIdFromRequest(req);
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required for this API.' });
    }
    const summary = await createMockWalletTopup(tenantId, req.auth?.userId, req.body || {});
    return res.status(201).json(summary);
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    return res.status(status).json({ error: error?.message || 'Failed to create mock wallet top-up' });
  }
});

export default router;
