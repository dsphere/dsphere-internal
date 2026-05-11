import { hasApiPermissionFromReq } from '../../config/authz.js';
import * as settingsService from './settings.service.js';

/**
 * Settings Controller
 * REST API routes:
 *   router.get('/', getSystemSettings)  // req.auth, tenantId filter
 *   router.post('/', saveSystemSettings)
 *   router.get('/bank-accounts', getCompanyBankAccounts)
 *   router.post('/bank-accounts', createCompanyBankAccount)
 *   router.put('/bank-accounts/:id', updateCompanyBankAccount)
 *   router.delete('/bank-accounts/:id', deleteCompanyBankAccount)
 *   router.get('/export', exportSystemData)
 *   router.post('/import', importSystemData)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getSystemSettings = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const settings = await settingsService.getSystemSettings(tenantId);
    res.json(settings);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
};

export const saveSystemSettings = async (req, res) => {
  const settings = req.body;
  const userName = req.headers['x-user-name'] || 'System';
  const canEditFeishuReminderFields = hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT');

  try {
    const tenantId = tenantIdFromReq(req);
    const result = await settingsService.saveSystemSettings(settings, userName, canEditFeishuReminderFields, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    if (error?.code === 'TENANT_SCHEMA_REQUIRED') return res.status(409).json({ error: error.message });
    if (error?.code === 'INVALID_OSS_PLATFORM_BUCKET') return res.status(400).json({ error: error.message });
    if (error?.code === 'INVALID_CUSTOM_OSS') return res.status(400).json({ error: error.message });
    res.status(500).json({ error: 'Failed to save settings' });
  }
};

export const getCompanyBankAccounts = async (req, res) => {
  try {
    const accounts = await settingsService.getCompanyBankAccounts(tenantIdFromReq(req));
    res.json(accounts);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    res.status(500).json({ error: 'Failed to fetch bank accounts' });
  }
};

export const createCompanyBankAccount = async (req, res) => {
  const userName = req.headers['x-user-name'] || 'System';
  try {
    const result = await settingsService.createCompanyBankAccount(req.body, userName, tenantIdFromReq(req));
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    if (error?.code === 'TENANT_SCHEMA_REQUIRED') return res.status(409).json({ error: error.message });
    res.status(500).json({ error: 'Failed to add bank account' });
  }
};

export const updateCompanyBankAccount = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  try {
    const result = await settingsService.updateCompanyBankAccount(id, req.body, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    if (error?.code === 'TENANT_SCHEMA_REQUIRED') return res.status(409).json({ error: error.message });
    res.status(500).json({ error: 'Failed to update bank account' });
  }
};

export const deleteCompanyBankAccount = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  try {
    const result = await settingsService.deleteCompanyBankAccount(id, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
    if (error?.code === 'TENANT_SCHEMA_REQUIRED') return res.status(409).json({ error: error.message });
    res.status(500).json({ error: 'Failed to delete bank account' });
  }
};

export const exportSystemData = async (req, res) => {
  const userEmail = req.headers['x-user-email'];
  const { email, code } = req.query;
  const isAuthorized = hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT');

  try {
    const data = await settingsService.exportSystemData(isAuthorized, userEmail, email, code);
    
    const timestamp = new Date().toISOString();
    const fileName = `dsphere_backup_${timestamp.replace(/[:.]/g, '-')}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    res.json(data);
  } catch (error) {
    console.error('Export failed:', error);
    if (error.message.includes('Access denied')) {
        return res.status(403).json({ error: error.message });
    }
    if (error.message.includes('Invalid or expired verification code')) {
        return res.status(401).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to export system data' });
  }
};

export const importSystemData = async (req, res) => {
  const userName = req.headers['x-user-name'] || 'System';
  const { code, email } = req.query;
  const otpCode = code || req.headers['x-otp-code'];
  const userEmail = email || req.headers['x-user-email'];
  const importData = req.body;
  const isAuthorized = hasApiPermissionFromReq(req, 'SETTINGS', 'EDIT');

  if (!importData || typeof importData !== 'object') {
    return res.status(400).json({ error: 'Invalid import data format' });
  }

  try {
    const result = await settingsService.importSystemData(importData, isAuthorized, userEmail, otpCode, email, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error('Import failed:', error);
    if (error.message.includes('Access denied')) {
        return res.status(403).json({ error: error.message });
    }
    if (error.message.includes('Invalid or expired verification code')) {
        return res.status(401).json({ error: error.message });
    }
    res.status(500).json({ error: error.message });
  }
};
