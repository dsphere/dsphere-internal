import * as deployLogService from './customerDeployLog.service.js';
import { hasApiPermissionFromReq, hasPagePermissionFromReq } from '../../config/authz.js';
import { PAGE_CUSTOMERS_DEPLOY_LOG_DELETE } from '../../config/permissions.js';
import { logAction } from '../../auditService.js';

const getUserId = (req) => req.headers['x-user-id'] || req.user?.id || null;
const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const getUserName = (req) => {
  const raw = req.headers['x-user-name'];
  if (raw) {
    try { return decodeURIComponent(String(raw)); } catch { return String(raw); }
  }
  return req.user?.username || req.user?.name || 'Unknown';
};

export const getDeployLogs = async (req, res) => {
  try {
    const logs = await deployLogService.getDeployLogs(req.params.id, getTenantId(req));
    res.json(logs);
  } catch (error) {
    console.error('Error fetching deploy logs:', error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    res.status(500).json({ error: error.message });
  }
};

export const createDeployLog = async (req, res) => {
  try {
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const userId = getUserId(req);
    const log = await deployLogService.createDeployLog(req.params.id, req.body, userId, getTenantId(req));
    const userName = getUserName(req);
    await logAction(String(userId), userName, 'CREATE', 'CustomerDeployLog', log.id, { title: log.title }, req.ip);
    res.status(201).json(log);
  } catch (error) {
    console.error('Error creating deploy log:', error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    res.status(500).json({ error: error.message });
  }
};

export const updateDeployLog = async (req, res) => {
  try {
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const log = await deployLogService.updateDeployLog(req.params.logId, req.body, getTenantId(req));
    const userId = getUserId(req);
    const userName = getUserName(req);
    await logAction(String(userId), userName, 'UPDATE', 'CustomerDeployLog', log.id, { title: log.title }, req.ip);
    res.json(log);
  } catch (error) {
    console.error('Error updating deploy log:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Deploy log not found' });
    }
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    res.status(500).json({ error: error.message });
  }
};

export const deleteDeployLog = async (req, res) => {
  try {
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'DELETE')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (!hasPagePermissionFromReq(req, PAGE_CUSTOMERS_DEPLOY_LOG_DELETE)) {
      return res.status(403).json({ error: 'Forbidden: missing deploy log delete permission' });
    }
    await deployLogService.deleteDeployLog(req.params.logId, getTenantId(req));
    const userId = getUserId(req);
    const userName = getUserName(req);
    await logAction(String(userId), userName, 'DELETE', 'CustomerDeployLog', req.params.logId, {}, req.ip);
    res.json({ message: 'Deleted' });
  } catch (error) {
    console.error('Error deleting deploy log:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Deploy log not found' });
    }
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    res.status(500).json({ error: error.message });
  }
};
