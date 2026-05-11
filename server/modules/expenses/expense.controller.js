import * as expenseService from './expense.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import express from 'express';

const router = express.Router();

const getTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

// --- Claims ---

export const getClaims = async (req, res) => {
  const userId = req.headers['x-user-id'];
  const userRole = req.headers['x-user-role'];
  const { status, page, limit, search } = req.query || {};

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const tenantId = getTenantId(req);
    const claims = await expenseService.getClaims(userId, userRole, status, { page, limit, search }, tenantId);
    res.json(claims);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch expense claims' });
  }
};

export const createClaim = async (req, res) => {
  const authUserId = req.headers['x-user-id'];
  if (!authUserId) return res.status(401).json({ error: 'Unauthorized' });

  const { userId, amount, date } = req.body;

  if (!userId) {
    return res.status(400).json({ error: 'Missing required field: userId' });
  }

  // Strict check: you can only create claims for yourself
  if (String(userId) !== String(authUserId)) {
    return res.status(403).json({ error: 'Cannot create claims for others' });
  }
  if (!date) {
    return res.status(400).json({ error: 'Missing required field: date' });
  }
  if (amount === undefined || amount === null || amount === '') {
    return res.status(400).json({ error: 'Missing required field: amount' });
  }

  try {
    const tenantId = getTenantId(req);
    const claim = await expenseService.createClaim(req.body, tenantId);
    res.json(claim);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    if (String(error.message || '').startsWith('Validation failed:')) {
      return res.status(400).json({ error: error.message });
    }
    if (error.message && error.message.includes('already been used')) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to create expense claim' });
  }
};

export const updateClaim = async (req, res) => {
  const { id } = req.params;
  const authUserId = req.headers['x-user-id'];

  if (!authUserId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const tenantId = getTenantId(req);
    const claim = await expenseService.updateClaim(id, req.body, authUserId, tenantId);
    res.json(claim);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    if (error.message === 'Claim not found') {
      res.status(404).json({ error: 'Claim not found' });
    } else if (error.message === 'Not authorized to update this claim') {
      res.status(403).json({ error: 'Not authorized to update this claim' });
    } else if (String(error.message || '').startsWith('Validation failed:')) {
      res.status(400).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to update expense claim' });
    }
  }
};

export const deleteClaim = async (req, res) => {
  const { id } = req.params;
  const authUserId = req.headers['x-user-id'];

  if (!authUserId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const tenantId = getTenantId(req);
    await expenseService.deleteClaim(id, authUserId, tenantId);
    res.json({ success: true });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    if (error.message === 'Claim not found') {
      res.status(404).json({ error: 'Claim not found' });
    } else if (error.message === 'Not authorized to delete this claim') {
      res.status(403).json({ error: 'Not authorized to delete this claim' });
    } else {
      res.status(500).json({ error: 'Failed to delete expense claim' });
    }
  }
};

// --- Categories ---

export const getCategories = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const categories = await expenseService.getCategories(tenantId);
    res.json(categories);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch expense categories' });
  }
};

export const createCategory = async (req, res) => {
  const { name, subcategory } = req.body;
  try {
    const tenantId = getTenantId(req);
    const category = await expenseService.createCategory(name, subcategory, tenantId);
    res.json(category);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to create category' });
  }
};

export const updateCategory = async (req, res) => {
  const { id } = req.params;
  const { name, subcategory } = req.body;
  try {
    const tenantId = getTenantId(req);
    const category = await expenseService.updateCategory(id, { name, subcategory }, tenantId);
    res.json(category);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update category' });
  }
};

export const generateCategoryIcons = async (req, res) => {
  const { id } = req.params;
  const { scope } = req.body || {};
  try {
    const category = await expenseService.generateCategoryIcons(id, {
      scope,
      tenantId: getTenantId(req),
      userId: req.auth?.userId || req.headers['x-user-id'] || null,
      requestId: req.requestId || null,
    });
    res.json(category);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to generate category icons' });
  }
};

export const deleteCategory = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = getTenantId(req);
    await expenseService.deleteCategory(id, tenantId);
    res.json({ success: true });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to delete category' });
  }
};

// --- Limits ---

export const getLimits = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const limits = await expenseService.getLimits(tenantId);
    res.json(limits);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch expense limits' });
  }
};

export const saveLimit = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    await expenseService.saveLimit(req.body, tenantId);
    res.json({ success: true });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to save expense limit' });
  }
};

router.get('/expenses/claims', getClaims);
router.post('/expenses/claims', createClaim);
router.put('/expenses/claims/:id', updateClaim);
router.delete('/expenses/claims/:id', deleteClaim);
router.get('/expenses/categories', getCategories);
router.post('/expenses/categories', createCategory);
router.put('/expenses/categories/:id', updateCategory);
router.delete('/expenses/categories/:id', deleteCategory);
router.get('/expenses/limits', getLimits);
router.post('/expenses/limits', saveLimit);
