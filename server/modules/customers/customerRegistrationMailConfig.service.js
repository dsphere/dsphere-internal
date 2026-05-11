import prisma from '../../utils/prisma.js';
import { decrypt, encrypt } from '../../encryption.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

const normalizeText = (value) => {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
};

const normalizeBool = (value, fallback = true) => {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  const text = String(value).trim().toLowerCase();
  if (text === 'true' || text === '1' || text === 'yes' || text === 'on') return true;
  if (text === 'false' || text === '0' || text === 'no' || text === 'off') return false;
  return fallback;
};

const toApiConfig = async (row, tenantId) => ({
  id: String(row.id),
  name: row.name || '',
  imapHost: row.cust_reg_imap_host || '',
  imapPort: row.cust_reg_imap_port || '',
  imapUser: row.cust_reg_imap_user || '',
  imapPass: row.cust_reg_imap_pass ? await decrypt(row.cust_reg_imap_pass, tenantId) : '',
  mailFolder: row.cust_reg_mail_folder || '',
  subjectFilter: row.cust_reg_subject_filter || '',
  contentKeywords: row.cust_reg_content_keywords || '',
  productLineId: row.product_line_id || null,
  enabled: Boolean(row.is_enabled),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const assertProductLineBelongsToTenant = async (tenantId, productLineId) => {
  const normalized = normalizeText(productLineId);
  if (!normalized) return null;
  const exists = await prisma.product_lines.findFirst({
    where: { id: normalized, tenant_id: tenantId },
    select: { id: true }
  });
  if (!exists) {
    const error = new Error('Invalid product line');
    error.statusCode = 400;
    throw error;
  }
  return normalized;
};

export async function listTenantRegistrationMailConfigs(tenantId) {
  const tid = requireTenantId(tenantId, 'customers.listTenantRegistrationMailConfigs');
  const rows = await prisma.tenant_customer_registration_mail_configs.findMany({
    where: { tenant_id: tid },
    orderBy: [{ updated_at: 'desc' }, { id: 'desc' }]
  });
  return Promise.all(rows.map((row) => toApiConfig(row, tid)));
}

export async function createTenantRegistrationMailConfig(tenantId, payload = {}) {
  const tid = requireTenantId(tenantId, 'customers.createTenantRegistrationMailConfig');
  const productLineId = await assertProductLineBelongsToTenant(tid, payload.productLineId);
  const encryptedPass = normalizeText(payload.imapPass)
    ? await encrypt(String(payload.imapPass).trim(), tid)
    : null;
  await prisma.tenant_customer_registration_mail_configs.create({
    data: withTenantId({
      name: normalizeText(payload.name),
      cust_reg_imap_host: normalizeText(payload.imapHost),
      cust_reg_imap_port: normalizeText(payload.imapPort),
      cust_reg_imap_user: normalizeText(payload.imapUser),
      cust_reg_imap_pass: encryptedPass,
      cust_reg_mail_folder: normalizeText(payload.mailFolder),
      cust_reg_subject_filter: normalizeText(payload.subjectFilter),
      cust_reg_content_keywords: normalizeText(payload.contentKeywords),
      product_line_id: productLineId,
      is_enabled: normalizeBool(payload.enabled, true)
    }, tid)
  });
  return listTenantRegistrationMailConfigs(tid);
}

export async function updateTenantRegistrationMailConfig(tenantId, configId, payload = {}) {
  const tid = requireTenantId(tenantId, 'customers.updateTenantRegistrationMailConfig');
  const id = Number.parseInt(String(configId), 10);
  if (!Number.isFinite(id)) {
    const error = new Error('Invalid mail config id');
    error.statusCode = 400;
    throw error;
  }

  const existing = await prisma.tenant_customer_registration_mail_configs.findFirst({
    where: { id, tenant_id: tid }
  });
  if (!existing) {
    const error = new Error('Mail config not found');
    error.statusCode = 404;
    throw error;
  }

  const productLineId = Object.prototype.hasOwnProperty.call(payload, 'productLineId')
    ? await assertProductLineBelongsToTenant(tid, payload.productLineId)
    : existing.product_line_id;

  let encryptedPass = existing.cust_reg_imap_pass;
  if (Object.prototype.hasOwnProperty.call(payload, 'imapPass')) {
    const normalizedPass = normalizeText(payload.imapPass);
    encryptedPass = normalizedPass ? await encrypt(normalizedPass, tid) : null;
  }

  await prisma.tenant_customer_registration_mail_configs.update({
    where: { id },
    data: {
      name: Object.prototype.hasOwnProperty.call(payload, 'name') ? normalizeText(payload.name) : existing.name,
      cust_reg_imap_host: Object.prototype.hasOwnProperty.call(payload, 'imapHost') ? normalizeText(payload.imapHost) : existing.cust_reg_imap_host,
      cust_reg_imap_port: Object.prototype.hasOwnProperty.call(payload, 'imapPort') ? normalizeText(payload.imapPort) : existing.cust_reg_imap_port,
      cust_reg_imap_user: Object.prototype.hasOwnProperty.call(payload, 'imapUser') ? normalizeText(payload.imapUser) : existing.cust_reg_imap_user,
      cust_reg_imap_pass: encryptedPass,
      cust_reg_mail_folder: Object.prototype.hasOwnProperty.call(payload, 'mailFolder') ? normalizeText(payload.mailFolder) : existing.cust_reg_mail_folder,
      cust_reg_subject_filter: Object.prototype.hasOwnProperty.call(payload, 'subjectFilter') ? normalizeText(payload.subjectFilter) : existing.cust_reg_subject_filter,
      cust_reg_content_keywords: Object.prototype.hasOwnProperty.call(payload, 'contentKeywords') ? normalizeText(payload.contentKeywords) : existing.cust_reg_content_keywords,
      product_line_id: productLineId,
      is_enabled: Object.prototype.hasOwnProperty.call(payload, 'enabled') ? normalizeBool(payload.enabled, true) : Boolean(existing.is_enabled),
      updated_at: new Date()
    }
  });

  return listTenantRegistrationMailConfigs(tid);
}

export async function deleteTenantRegistrationMailConfig(tenantId, configId) {
  const tid = requireTenantId(tenantId, 'customers.deleteTenantRegistrationMailConfig');
  const id = Number.parseInt(String(configId), 10);
  if (!Number.isFinite(id)) {
    const error = new Error('Invalid mail config id');
    error.statusCode = 400;
    throw error;
  }
  const result = await prisma.tenant_customer_registration_mail_configs.deleteMany({
    where: { id, tenant_id: tid }
  });
  if (!result.count) {
    const error = new Error('Mail config not found');
    error.statusCode = 404;
    throw error;
  }
  return listTenantRegistrationMailConfigs(tid);
}

export async function listEnabledRegistrationMailConfigsForMonitor() {
  const rows = await prisma.tenant_customer_registration_mail_configs.findMany({
    where: { is_enabled: true },
    orderBy: [{ tenant_id: 'asc' }, { id: 'asc' }]
  });
  const out = [];
  for (const row of rows) {
    const tenantId = requireTenantId(row.tenant_id, 'customers.monitor.mailConfigTenant');
    out.push({
      id: row.id,
      tenantId,
      name: row.name || '',
      imapHost: row.cust_reg_imap_host || '',
      imapPort: row.cust_reg_imap_port || '',
      imapUser: row.cust_reg_imap_user || '',
      imapPass: row.cust_reg_imap_pass ? await decrypt(row.cust_reg_imap_pass, tenantId) : '',
      mailFolder: row.cust_reg_mail_folder || '',
      subjectFilter: row.cust_reg_subject_filter || '',
      contentKeywords: row.cust_reg_content_keywords || '',
      productLineId: row.product_line_id || null
    });
  }
  return out;
}
