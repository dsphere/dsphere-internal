import * as customerService from './customer.service.js';
import { formatCustomer, formatInteraction, formatContact } from './customer.formatter.js';
import { decrypt } from '../../encryption.js';
import { hasApiPermissionFromReq, hasPagePermissionFromReq } from '../../config/authz.js';
import {
  PAGE_CUSTOMERS_CONTACT_UNMASK,
  PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT,
  PAGE_CUSTOMERS_RECORD_DELETE,
  PAGE_CUSTOMERS_VIEW_ALL
} from '../../config/permissions.js';

const canAssignFollowingSales = (req) =>
  hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT') &&
  hasPagePermissionFromReq(req, PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT);
/** Unmasked contact PII only when PAGE_CUSTOMERS_CONTACT_UNMASK is granted (matches UI toolbar). */
const canUnmaskCustomerPii = (req) => hasPagePermissionFromReq(req, PAGE_CUSTOMERS_CONTACT_UNMASK);
const maskEmail = (email = '') => {
  if (!email || !email.includes('@')) return email;
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const maskedLocal = local.length <= 1 ? '*' : `${local[0]}${'*'.repeat(Math.max(local.length - 1, 1))}`;
  const [host, ...rest] = domain.split('.');
  const tld = rest.length ? `.${rest.join('.')}` : '';
  const maskedHost = host ? `${host[0]}${'*'.repeat(Math.max(host.length - 1, 1))}` : '*';
  return `${maskedLocal}@${maskedHost}${tld}`;
};

const maskPhone = (phone = '') => {
  if (!phone) return phone;
  const chars = String(phone);
  if (chars.length <= 4) return '*'.repeat(chars.length);
  return `${chars.slice(0, 3)}${'*'.repeat(Math.max(chars.length - 5, 1))}${chars.slice(-2)}`;
};

/** Mask display name when contact PII must be redacted (aligned with PAGE_CUSTOMERS_CONTACT_UNMASK). */
const maskPersonName = (name = '') => {
  const s = String(name).trim();
  if (!s) return s;
  return s
    .split(/\s+/)
    .map((part) => {
      const p = part.trim();
      if (!p) return '';
      if (p.length <= 1) return '*';
      return `${p[0]}${'*'.repeat(p.length - 1)}`;
    })
    .filter(Boolean)
    .join(' ');
};

const maskContactForRole = (contact, req) => {
  if (canUnmaskCustomerPii(req)) return contact;
  return {
    ...contact,
    name: maskPersonName(contact?.name || ''),
    email: maskEmail(contact?.email || ''),
    phone: maskPhone(contact?.phone || '')
  };
};

const canViewSensitiveCustomerData = (customer, req, userName) => {
  if (canUnmaskCustomerPii(req)) return true;
  const actor = String(userName || '').trim().toLowerCase();
  const owner = String(customer?.followingSalesMember || '').trim().toLowerCase();
  if (!actor || !owner) return false;
  return actor === owner;
};

const maskCustomerForRole = (customer, req, userName) => {
  const withPhone =
    canViewSensitiveCustomerData(customer, req, userName)
      ? { ...customer }
      : {
          ...customer,
          phoneNumber: customer?.phoneNumber ? maskPhone(customer.phoneNumber) : customer?.phoneNumber,
        };
  // Contact PII is gated by PAGE_CUSTOMERS_CONTACT_UNMASK — not by following-sales ownership.
  return {
    ...withPhone,
    contacts: (withPhone.contacts || []).map((contact) => maskContactForRole(contact, req)),
  };
};

const formatFollowUp = (followUp) => ({
  id: followUp.id.toString(),
  customerId: followUp.customer_id.toString(),
  type: followUp.type || 'Update',
  description: followUp.description || '',
  createdBy: followUp.created_by || 'System',
  createdAt: followUp.created_at,
  updatedAt: followUp.updated_at
});

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const handleTenantError = (error, res) => {
  if (error?.code === 'TENANT_REQUIRED') {
    res.status(403).json({ error: error.message || 'Tenant context is required' });
    return true;
  }
  return false;
};

const decryptContactForTenant = async (contact, tenantId) => {
  if (!contact || typeof contact !== 'object') return contact;
  const [email, phone] = await Promise.all([
    decrypt(contact.email, tenantId),
    decrypt(contact.phone, tenantId),
  ]);
  return { ...contact, email, phone };
};

const decryptCustomerPiiForTenant = async (customer, tenantId) => {
  if (!customer || typeof customer !== 'object') return customer;
  const [phoneNumber, contacts] = await Promise.all([
    decrypt(customer.phoneNumber, tenantId),
    Promise.all((customer.contacts || []).map((contact) => decryptContactForTenant(contact, tenantId))),
  ]);
  return { ...customer, phoneNumber, contacts };
};

export const getCustomers = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const userName = req.headers['x-user-name'];
    const { page, limit, search, status, sortBy, sortDir } = req.query;
    const useListMode = page !== undefined || limit !== undefined || search !== undefined || status !== undefined || sortBy !== undefined || sortDir !== undefined;

    if (useListMode) {
      const canViewAll = hasPagePermissionFromReq(req, PAGE_CUSTOMERS_VIEW_ALL);
      const result = await customerService.getCustomerList({
        userName,
        page: page || 1,
        limit: limit || 10,
        search: search || '',
        status,
        sortBy,
        sortDir,
        restrictToOwnFollowingSales: !canViewAll,
        tenantId, filterTenantId: tenantId
      });
      return res.json({
        data: result.data
          .map(formatCustomer)
          .map((customer) => maskCustomerForRole(customer, req, userName)),
        pagination: result.pagination
      });
    }

    const canViewAll = hasPagePermissionFromReq(req, PAGE_CUSTOMERS_VIEW_ALL);
    const customers = await customerService.getAllCustomers(
      userName,
      {
        restrictToOwnFollowingSales: !canViewAll,
      },
      tenantId
    );
    const formatted = customers
      .map(formatCustomer)
      .map((customer) => maskCustomerForRole(customer, req, userName));
    return res.json(formatted);
  } catch (error) {
    console.error('Error fetching customers:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

export const getCustomerDirectory = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const userName = req.headers['x-user-name'];
    const idsRaw = String(req.query?.ids || '').trim();
    const ids = idsRaw ? idsRaw.split(',').map((id) => id.trim()).filter(Boolean) : [];
    const canViewAll = hasPagePermissionFromReq(req, PAGE_CUSTOMERS_VIEW_ALL);
    const rows = await customerService.getCustomerDirectory({
      ids,
      userName,
      restrictToOwnFollowingSales: !canViewAll,
      tenantId
    });
    res.json(rows);
  } catch (error) {
    console.error('Error fetching customer directory:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to fetch customer directory' });
  }
};

export const getCustomerById = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const userName = req.headers['x-user-name'];
    const view = String(req.query?.view || '').trim().toLowerCase();

    if (view === 'sales_project_detail') {
      const customer = await customerService.getCustomerByIdForSalesProjectDetail(id, userName, tenantId);
      if (!customer) {
        return res.status(404).json({ error: 'Customer not found or access denied' });
      }
      if (!hasPagePermissionFromReq(req, PAGE_CUSTOMERS_VIEW_ALL)) {
        const actor = String(userName || '').trim().toLowerCase();
        const owner = String(customer.following_sales_member || '').trim().toLowerCase();
        if (!actor || !owner || actor !== owner) {
          return res.status(404).json({ error: 'Customer not found or access denied' });
        }
      }

      return res.json({
        id: customer.id.toString(),
        companyName: customer.company_name || '',
        shortName: customer.short_name || '',
        logo: customer.logo || '',
        salesModuleIds: (() => {
          const raw = customer.sales_module_ids;
          if (Array.isArray(raw)) return raw.map((id) => String(id)).filter(Boolean);
          if (typeof raw === 'string') {
            try {
              const parsed = JSON.parse(raw);
              return Array.isArray(parsed) ? parsed.map((id) => String(id)).filter(Boolean) : [];
            } catch {
              return [];
            }
          }
          return [];
        })(),
        contacts: (customer.contacts || []).map((contact) => {
          const rawName = contact.name || '';
          return {
            id: contact.id.toString(),
            name: canUnmaskCustomerPii(req) ? rawName : maskPersonName(rawName),
            role: contact.role || '',
          };
        }),
      });
    }

    const customer = await customerService.getCustomerById(id, userName, tenantId);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found or access denied' });
    }

    if (!hasPagePermissionFromReq(req, PAGE_CUSTOMERS_VIEW_ALL)) {
      const actor = String(userName || '').trim().toLowerCase();
      const owner = String(customer.following_sales_member || '').trim().toLowerCase();
      if (!actor || !owner || actor !== owner) {
        return res.status(404).json({ error: 'Customer not found or access denied' });
      }
    }

    const decryptedCustomer = await decryptCustomerPiiForTenant(formatCustomer(customer), tenantId);
    const formattedCustomer = maskCustomerForRole(decryptedCustomer, req, userName);
    res.json(formattedCustomer);
  } catch (error) {
    console.error('Error fetching customer details:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to fetch customer details' });
  }
};

export const getCustomerInteractions = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const interactions = await customerService.getCustomerInteractions(id, tenantId);
    res.json(interactions.map(formatInteraction));
  } catch (error) {
    console.error('Error fetching interactions:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to fetch interactions' });
  }
};

export const getCustomerContacts = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const userName = req.headers['x-user-name'];
    const customer = await customerService.getCustomerById(id, userName, tenantId);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found or access denied' });
    }
    const contacts = await customerService.getCustomerContacts(id, tenantId);
    const formattedContacts = await Promise.all(
      contacts.map((contact) => decryptContactForTenant(formatContact(contact), tenantId))
    );
    res.json(formattedContacts.map((contact) => maskContactForRole(contact, req)));
  } catch (error) {
    console.error('Error fetching contacts:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
};

export const createCustomer = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'followingSalesMember') && !canAssignFollowingSales(req)) {
      return res.status(403).json({
        error:
          'Forbidden: Customers API edit and page action Edit Following Sales Field are required to set Following Sales',
      });
    }
    const userName = req.headers['x-user-name'] || 'System';
    const newCustomer = await customerService.createCustomer(req.body, userName, tenantId);
    res.status(201).json(maskCustomerForRole(formatCustomer(newCustomer), req, userName));
  } catch (error) {
    console.error('Error creating customer:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to create customer' });
  }
};

export const batchCreateCustomers = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const customers = req.body;
    const userName = req.headers['x-user-name'] || 'System';

    if (!Array.isArray(customers) || customers.length === 0) {
      return res.status(400).json({ error: 'Invalid batch data' });
    }
    const hasFollowingSales = customers.some((row) => Object.prototype.hasOwnProperty.call(row || {}, 'followingSalesMember'));
    if (hasFollowingSales && !canAssignFollowingSales(req)) {
      return res.status(403).json({
        error:
          'Forbidden: Customers API edit and page action Edit Following Sales Field are required to set Following Sales',
      });
    }

    const createdCustomers = await customerService.batchCreateCustomers(customers, userName, tenantId);
    res.status(201).json({ count: createdCustomers.length, message: 'Batch creation successful' });
  } catch (error) {
    console.error('Error batch creating customers:', error);
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to create customers' });
  }
};

export const updateCustomer = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const canEditFollowing =
      hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT') &&
      hasPagePermissionFromReq(req, PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT);
    const updatedCustomer = await customerService.updateCustomer(id, req.body, userName, undefined, canEditFollowing, tenantId);
    res.json(maskCustomerForRole(formatCustomer(updatedCustomer), req, userName));
  } catch (error) {
    console.error('Error updating customer:', error);
    if (error?.statusCode === 403) {
      return res.status(403).json({ error: error.message || 'Forbidden' });
    }
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to update customer' });
  }
};

export const addContact = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const canEditFollowing = hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT');
    const newContact = await customerService.addContact(id, req.body, userName, undefined, canEditFollowing, tenantId);
    res.status(201).json(maskContactForRole(formatContact(newContact), req));
  } catch (error) {
    console.error('Error adding contact:', error);
    if (error?.statusCode === 403) {
      return res.status(403).json({ error: error.message || 'Forbidden' });
    }
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to add contact' });
  }
};

export const getCustomerFollowUps = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const followUps = await customerService.getCustomerFollowUps(id, tenantId);
    res.json((followUps || []).map(formatFollowUp));
  } catch (error) {
    console.error('Error fetching customer follow-ups:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to fetch customer follow-ups' });
  }
};

export const createCustomerFollowUp = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const { description } = req.body || {};
  const userName = req.headers['x-user-name'] || 'System';

  if (!description) {
    return res.status(400).json({ error: 'Description is required' });
  }

  try {
    const followUp = await customerService.createCustomerFollowUp(id, req.body, userName, tenantId);
    res.status(201).json(formatFollowUp(followUp));
  } catch (error) {
    console.error('Error creating customer follow-up:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to create customer follow-up' });
  }
};

export const updateCustomerFollowUp = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id, followUpId } = req.params;
  const { description } = req.body || {};
  const userName = req.headers['x-user-name'] || 'System';

  if (!description) {
    return res.status(400).json({ error: 'Description is required' });
  }

  try {
    const followUp = await customerService.updateCustomerFollowUp(id, followUpId, req.body, userName, tenantId);
    res.json(formatFollowUp(followUp));
  } catch (error) {
    console.error('Error updating customer follow-up:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer follow-up not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to update customer follow-up' });
  }
};

export const deleteCustomerFollowUp = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id, followUpId } = req.params;
  const userName = req.headers['x-user-name'] || 'System';

  try {
    const result = await customerService.deleteCustomerFollowUp(id, followUpId, userName, tenantId);
    res.json(result);
  } catch (error) {
    console.error('Error deleting customer follow-up:', error);
    if (error?.statusCode === 404) {
      return res.status(404).json({ error: error.message || 'Customer follow-up not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to delete customer follow-up' });
  }
};

export const deleteCustomer = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';

    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'DELETE')) {
      return res.status(403).json({ error: 'Forbidden: insufficient permission to delete customers' });
    }
    if (!hasPagePermissionFromReq(req, PAGE_CUSTOMERS_RECORD_DELETE)) {
      return res.status(403).json({ error: 'Forbidden: page permission required to delete customer records' });
    }

    const result = await customerService.deleteCustomer(id, userName, tenantId);
    res.json(result);
  } catch (error) {
    console.error('Error deleting customer:', error);
    if (error.message === 'Customer not found') {
      return res.status(404).json({ error: 'Customer not found' });
    }
    if (handleTenantError(error, res)) return;
    res.status(500).json({ error: 'Failed to delete customer' });
  }
};