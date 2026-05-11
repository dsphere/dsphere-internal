import * as contactService from './contact.service.js';
import { hasApiPermissionFromReq, hasPagePermissionFromReq } from '../../config/authz.js';
import { PAGE_CUSTOMERS_CONTACT_DELETE } from '../../config/permissions.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const updateContact = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const userRole = req.headers['x-user-role'];
  const canEditFollowingFields = hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT');

  try {
    const result = await contactService.updateContact(id, req.body, userName, userRole, canEditFollowingFields, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    const status = Number(error?.statusCode || 500);
    if (status === 403) {
      return res.status(403).json({ error: error.message || 'Forbidden' });
    }
    if (status === 404) {
      return res.status(404).json({ error: error.message || 'Contact not found' });
    }
    res.status(500).json({ error: 'Failed to update contact' });
  }
};

export const batchCreateContacts = async (req, res) => {
  const tenantId = getTenantId(req);
  const contacts = req.body;
  const userName = req.headers['x-user-name'] || 'System';
  const userRole = req.headers['x-user-role'];
  const canEditFollowingFields = hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT');

  if (!Array.isArray(contacts) || contacts.length === 0) {
      return res.status(400).json({ error: 'Invalid batch data' });
  }

  try {
    const result = await contactService.batchCreateContacts(contacts, userName, userRole, canEditFollowingFields, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    const status = Number(error?.statusCode || 500);
    if (status === 403) {
      return res.status(403).json({ error: error.message || 'Forbidden' });
    }
    res.status(500).json({ error: 'Failed to batch import contacts' });
  }
};

export const deleteContact = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';

  if (!hasPagePermissionFromReq(req, PAGE_CUSTOMERS_CONTACT_DELETE)) {
    return res.status(403).json({ error: 'Forbidden: page permission required to delete customer contacts' });
  }

  try {
    await contactService.deleteContact(id, userName, tenantId);
    res.json({ message: 'Contact deleted successfully' });
  } catch (error) {
    console.error(error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Contact not found' });
    }
    res.status(500).json({ error: 'Failed to delete contact' });
  }
};
