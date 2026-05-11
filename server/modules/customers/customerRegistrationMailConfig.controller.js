import { hasApiPermissionFromReq, hasPagePermissionFromReq } from '../../config/authz.js';
import { PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE } from '../../config/permissions.js';
import {
  createTenantRegistrationMailConfig,
  deleteTenantRegistrationMailConfig,
  listTenantRegistrationMailConfigs,
  updateTenantRegistrationMailConfig
} from './customerRegistrationMailConfig.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const canRead = (req) =>
  hasApiPermissionFromReq(req, 'CUSTOMERS', 'READ') &&
  hasPagePermissionFromReq(req, PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE);

const canEdit = (req) =>
  hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT') &&
  hasPagePermissionFromReq(req, PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE);

const failForbidden = (res) => res.status(403).json({ error: 'Forbidden: customer mail settings permission required' });

const handleError = (res, error, fallbackMessage) => {
  if (error?.code === 'TENANT_REQUIRED' || error?.statusCode === 403) {
    return res.status(403).json({ error: error.message || 'Forbidden' });
  }
  if (error?.statusCode === 400) {
    return res.status(400).json({ error: error.message || 'Bad request' });
  }
  if (error?.statusCode === 404) {
    return res.status(404).json({ error: error.message || 'Not found' });
  }
  return res.status(500).json({ error: fallbackMessage });
};

export async function getRegistrationMailConfigs(req, res) {
  if (!canRead(req)) return failForbidden(res);
  try {
    const data = await listTenantRegistrationMailConfigs(getTenantId(req));
    return res.json(data);
  } catch (error) {
    console.error('Failed to list customer registration mail configs:', error);
    return handleError(res, error, 'Failed to load mail configurations');
  }
}

export async function createRegistrationMailConfig(req, res) {
  if (!canEdit(req)) return failForbidden(res);
  try {
    const data = await createTenantRegistrationMailConfig(getTenantId(req), req.body || {});
    return res.status(201).json(data);
  } catch (error) {
    console.error('Failed to create customer registration mail config:', error);
    return handleError(res, error, 'Failed to create mail configuration');
  }
}

export async function updateRegistrationMailConfig(req, res) {
  if (!canEdit(req)) return failForbidden(res);
  try {
    const data = await updateTenantRegistrationMailConfig(getTenantId(req), req.params.configId, req.body || {});
    return res.json(data);
  } catch (error) {
    console.error('Failed to update customer registration mail config:', error);
    return handleError(res, error, 'Failed to update mail configuration');
  }
}

export async function deleteRegistrationMailConfig(req, res) {
  if (!canEdit(req)) return failForbidden(res);
  try {
    const data = await deleteTenantRegistrationMailConfig(getTenantId(req), req.params.configId);
    return res.json(data);
  } catch (error) {
    console.error('Failed to delete customer registration mail config:', error);
    return handleError(res, error, 'Failed to delete mail configuration');
  }
}
