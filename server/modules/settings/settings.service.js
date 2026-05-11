import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { encrypt, decrypt } from '../../encryption.js';
import { tenantWhere, withTenantId } from '../../utils/tenantScope.js';
import { assertPlatformOssBucketEnabled } from '../platform_admin/platformOssBuckets.service.js';
import { assertPlatformAiModelConfigEnabled } from '../platform_admin/platformAiModelConfigs.service.js';
import {
  mergeTenantCustomOssIntoSettings,
  upsertTenantCustomOssFromSavePayload,
} from '../tenants/tenantCustomOss.service.js';
import {
  FEISHU_TENANT_SETTING_FIELD_KEYS,
  isFeishuTenantSettingField,
} from '../feishu/feishuTenantSettingsColumns.js';
import {
  TENANT_EMAIL_SETTINGS_FIELD_KEYS,
  TENANT_EMAIL_SETTINGS_SECRET_KEYS,
  isTenantEmailSettingsField,
} from './tenantEmailSettingsColumns.js';
import {
  TENANT_OSS_SETTINGS_FIELD_KEYS,
  TENANT_OSS_SETTINGS_SECRET_KEYS,
  isTenantOssSettingsField,
} from './tenantOssSettingsColumns.js';
import { isTenantAiSettingsField } from './tenantAiSettingsColumns.js';
import {
  TENANT_TICKET_SETTINGS_FIELD_KEYS,
  isTenantTicketSettingsField,
} from './tenantTicketSettingsColumns.js';
import {
  TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS,
  isTenantAliyunBalanceSettingsField,
} from './tenantAliyunBalanceSettingsColumns.js';
import {
  TENANT_MCP_SETTINGS_FIELD_KEYS,
  TENANT_MCP_SETTINGS_SECRET_KEYS,
  isTenantMcpSettingsField,
} from './tenantMcpSettingsColumns.js';
import {
  isWideSystemSettingsColumn,
  WIDE_SYSTEM_SETTINGS_TEXT_KEYS,
} from './wideSystemSettingsColumns.js';

let systemSettingsHasTenantIdColumnCache = null;
let companyBankAccountsHasTenantIdColumnCache = null;
const requireTenantId = (tenantId) => {
  const normalized = String(tenantId || '').trim();
  if (!normalized) {
    const err = new Error('Tenant context is required');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return normalized;
};

/** @param {unknown} raw */
const normalizePlatformAiModelIds = (raw) => {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => Math.floor(Number(x))).filter((n) => n > 0);
  }
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t || t === '[]') return [];
    try {
      const p = JSON.parse(t);
      return Array.isArray(p) ? p.map((x) => Math.floor(Number(x))).filter((n) => n > 0) : [];
    } catch {
      return [];
    }
  }
  return [];
};

const systemSettingsHasTenantIdColumn = async () => {
  if (typeof systemSettingsHasTenantIdColumnCache === 'boolean') {
    return systemSettingsHasTenantIdColumnCache;
  }
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT 1
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'system_settings'
          AND COLUMN_NAME = 'tenant_id'
        LIMIT 1`
    );
    systemSettingsHasTenantIdColumnCache = Array.isArray(rows) && rows.length > 0;
  } catch {
    systemSettingsHasTenantIdColumnCache = false;
  }
  return systemSettingsHasTenantIdColumnCache;
};

const companyBankAccountsHasTenantIdColumn = async () => {
  if (typeof companyBankAccountsHasTenantIdColumnCache === 'boolean') {
    return companyBankAccountsHasTenantIdColumnCache;
  }
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT 1
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'company_bank_accounts'
          AND COLUMN_NAME = 'tenant_id'
        LIMIT 1`
    );
    companyBankAccountsHasTenantIdColumnCache = Array.isArray(rows) && rows.length > 0;
  } catch {
    companyBankAccountsHasTenantIdColumnCache = false;
  }
  return companyBankAccountsHasTenantIdColumnCache;
};

export const verifyAdminCode = async (email, code) => {
  if (!email || !code) return false;

  const loginCode = await prisma.login_codes.findFirst({
    where: {
      email: email,
      code: code,
      expires_at: {
        gt: new Date()
      }
    }
  });

  if (loginCode) {
    await prisma.login_codes.deleteMany({
      where: { email: email }
    });
    return true;
  }
  return false;
};

// 飞书敏感项：返回给设置页时脱敏，避免界面显示密文或旧值混淆（实际值仅从 DB 读，由飞书 config 服务解密使用）
const FEISHU_SENSITIVE_KEYS = [
  'feishu_app_secret',
  'feishu_encrypt_key',
  'feishu_verification_token',
  'feishu_ai_encrypt_key',
  'feishu_ai_verification_token'
];

export const getSystemSettings = async (tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const canScopeByTenant = await systemSettingsHasTenantIdColumn();
  if (!canScopeByTenant) {
    return {};
  }
  const settings = {};
  try {
    const row = await prisma.system_settings.findUnique({ where: { tenant_id: tid } });
    if (row) {
      for (const k of WIDE_SYSTEM_SETTINGS_TEXT_KEYS) {
        const v = row[k];
        if (v != null && String(v).trim() !== '') {
          settings[k] = String(v);
        }
      }
    }
  } catch {
    /* table missing (pre-migration) */
  }
  try {
    const feishuRow = await prisma.feishu_tenant_settings.findUnique({ where: { tenant_id: tid } });
    if (feishuRow) {
      for (const key of FEISHU_TENANT_SETTING_FIELD_KEYS) {
        const v = feishuRow[key];
        if (FEISHU_SENSITIVE_KEYS.includes(key) && v) {
          settings[key] = '******';
        } else {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* feishu_tenant_settings not migrated yet */
  }
  try {
    const emailRow = await prisma.tenant_email_settings.findUnique({ where: { tenant_id: tid } });
    if (emailRow) {
      for (const key of TENANT_EMAIL_SETTINGS_FIELD_KEYS) {
        const v = emailRow[key];
        if (TENANT_EMAIL_SETTINGS_SECRET_KEYS.has(key) && v) {
          settings[key] = await decrypt(v, tid);
        } else {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* tenant_email_settings not migrated yet */
  }
  try {
    const ticketRow = await prisma.tenant_ticket_settings.findUnique({ where: { tenant_id: tid } });
    if (ticketRow) {
      for (const key of TENANT_TICKET_SETTINGS_FIELD_KEYS) {
        const v = ticketRow[key];
        if (v != null && String(v).trim() !== '') {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* tenant_ticket_settings not migrated yet */
  }
  try {
    const aliyunRow = await prisma.tenant_aliyun_balance_settings.findUnique({ where: { tenant_id: tid } });
    if (aliyunRow) {
      for (const key of TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS) {
        const v = aliyunRow[key];
        if (v != null && String(v).trim() !== '') {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* tenant_aliyun_balance_settings not migrated yet */
  }
  try {
    const mcpRow = await prisma.tenant_mcp_settings.findUnique({ where: { tenant_id: tid } });
    if (mcpRow) {
      for (const key of TENANT_MCP_SETTINGS_FIELD_KEYS) {
        const v = mcpRow[key];
        if (v == null || String(v).trim() === '') continue;
        if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(key) && v) {
          settings[key] = await decrypt(v, tid);
        } else {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* tenant_mcp_settings not migrated yet */
  }
  try {
    const ossSetRow = await prisma.tenant_oss_settings.findUnique({ where: { tenant_id: tid } });
    if (ossSetRow) {
      for (const key of TENANT_OSS_SETTINGS_FIELD_KEYS) {
        const v = ossSetRow[key];
        if (TENANT_OSS_SETTINGS_SECRET_KEYS.has(key) && v) {
          settings[key] = await decrypt(v, tid);
        } else {
          settings[key] = v;
        }
      }
    }
  } catch {
    /* tenant_oss_settings not migrated yet */
  }
  let oss_platform_buckets_catalog = [];
  try {
    const rows = await prisma.platform_oss_buckets.findMany({
      where: { is_enabled: true },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        display_name: true,
        region: true,
        endpoint: true,
        bucket: true,
        sort_order: true,
      },
    });
    oss_platform_buckets_catalog = rows.map((r) => ({
      id: r.id,
      name: r.display_name,
      region: r.region,
      endpoint: r.endpoint,
      bucket: r.bucket,
      sort_order: r.sort_order,
    }));
  } catch {
    oss_platform_buckets_catalog = [];
  }

  let ai_platform_models_catalog = [];
  try {
    const rows = await prisma.platform_ai_model_configs.findMany({
      where: { is_enabled: true },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        display_name: true,
        provider: true,
        model_name: true,
        base_url: true,
        is_enabled: true,
        sort_order: true,
      },
    });
    ai_platform_models_catalog = rows.map((r) => ({
      id: r.id,
      name: r.display_name,
      provider: r.provider,
      model_name: r.model_name,
      base_url: r.base_url,
      is_enabled: Boolean(r.is_enabled),
      sort_order: r.sort_order,
    }));
  } catch {
    ai_platform_models_catalog = [];
  }

  try {
    const aiSetRow = await prisma.tenant_ai_settings.findUnique({ where: { tenant_id: tid } });
    if (aiSetRow) {
      settings.ai_models_mode = aiSetRow.ai_models_mode != null
        ? String(aiSetRow.ai_models_mode) : 'custom';
      if (aiSetRow.ai_platform_model_ids != null) {
        const raw = aiSetRow.ai_platform_model_ids;
        settings.ai_platform_model_ids = Array.isArray(raw) ? JSON.stringify(raw) : String(raw);
      } else {
        settings.ai_platform_model_ids = '[]';
      }
    } else {
      settings.ai_models_mode = 'custom';
      settings.ai_platform_model_ids = '[]';
    }
  } catch {
    settings.ai_models_mode = settings.ai_models_mode || 'custom';
    settings.ai_platform_model_ids = settings.ai_platform_model_ids || '[]';
  }

  await mergeTenantCustomOssIntoSettings(settings, tid);

  return { ...settings, oss_platform_buckets_catalog, ai_platform_models_catalog };
};

export const saveSystemSettings = async (settings, userName, canEditFeishuReminderFields, tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const toSave = { ...settings };
  const SENSITIVE_PLACEHOLDER = '******';
  const SENSITIVE_KEYS_SKIP_PLACEHOLDER = [
    ...FEISHU_SENSITIVE_KEYS,
    'mcp_token'
  ];
  if (!canEditFeishuReminderFields) {
    delete toSave.feishu_reminder_enabled;
    delete toSave.feishu_reminder_times;
    delete toSave.feishu_reminder_text;
    delete toSave.feishu_reminder_active_hours;
  }
  const prepareValueToSave = async (key, value) => {
    let valueToSave = String(value);
    if (TENANT_EMAIL_SETTINGS_SECRET_KEYS.has(key) && value) {
      valueToSave = await encrypt(String(value), tenantId);
    } else if (TENANT_OSS_SETTINGS_SECRET_KEYS.has(key) && value) {
      valueToSave = await encrypt(String(value), tenantId);
    } else if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(key) && value) {
      valueToSave = await encrypt(String(value), tenantId);
    }
    return valueToSave;
  };

  const canScopeByTenant = await systemSettingsHasTenantIdColumn();

  if (!canScopeByTenant) {
    const err = new Error('System settings are not tenant-scoped in current schema');
    err.code = 'TENANT_SCHEMA_REQUIRED';
    throw err;
  } else {
    const curOssRow = await prisma.tenant_oss_settings.findUnique({ where: { tenant_id: tid } });
    const curOss = {
      oss_storage_mode: curOssRow?.oss_storage_mode,
      oss_platform_bucket_id: curOssRow?.oss_platform_bucket_id,
    };
    const nextMode = toSave.oss_storage_mode !== undefined
      ? String(toSave.oss_storage_mode || '').trim().toLowerCase()
      : String(curOss.oss_storage_mode || 'custom').trim().toLowerCase();
    const nextBucketRaw = toSave.oss_platform_bucket_id !== undefined
      ? toSave.oss_platform_bucket_id
      : curOss.oss_platform_bucket_id;
    if (nextMode === 'platform') {
      const bid = Number(nextBucketRaw);
      if (!Number.isFinite(bid) || bid <= 0) {
        const err = new Error('Select a platform OSS bucket when using Platform storage mode.');
        err.code = 'INVALID_OSS_PLATFORM_BUCKET';
        throw err;
      }
      const ok = await assertPlatformOssBucketEnabled(bid);
      if (!ok) {
        const err = new Error(
          'The selected platform OSS bucket is missing or disabled. Choose another bucket or switch to Custom Storage.'
        );
        err.code = 'INVALID_OSS_PLATFORM_BUCKET';
        throw err;
      }
    }

    const curAiRow = await prisma.tenant_ai_settings.findUnique({ where: { tenant_id: tid } });
    const curAi = {
      ai_models_mode: curAiRow?.ai_models_mode,
      ai_platform_model_ids: curAiRow?.ai_platform_model_ids,
    };
    const nextAiMode = toSave.ai_models_mode !== undefined
      ? String(toSave.ai_models_mode || '').trim().toLowerCase()
      : String(curAi.ai_models_mode || 'custom').trim().toLowerCase();
    const nextAiIdsRaw = toSave.ai_platform_model_ids !== undefined
      ? toSave.ai_platform_model_ids
      : curAi.ai_platform_model_ids;
    if (nextAiMode === 'platform') {
      const idList = normalizePlatformAiModelIds(nextAiIdsRaw);
      if (!idList.length) {
        const err = new Error('Select at least one platform AI model when using Platform mode.');
        err.code = 'INVALID_AI_PLATFORM_MODELS';
        throw err;
      }
      for (const mid of idList) {
         
        const ok = await assertPlatformAiModelConfigEnabled(mid);
        if (!ok) {
          const err = new Error(
            'One of the selected platform AI models is missing or disabled. Update your selection or switch to Custom Mode.'
          );
          err.code = 'INVALID_AI_PLATFORM_MODELS';
          throw err;
        }
      }
    }

    await upsertTenantCustomOssFromSavePayload(tid, toSave, nextMode);

    const entries = Object.entries(toSave).filter(([key, value]) => {
      if (SENSITIVE_KEYS_SKIP_PLACEHOLDER.includes(key) && String(value || '').trim() === SENSITIVE_PLACEHOLDER) {
        return false;
      }
      // Safety net: prevent generic /api/settings saves from clearing Feishu App ID accidentally.
      if (key === 'feishu_app_id' && String(value || '').trim() === '') {
        return false;
      }
      return true;
    });
    const feishuPayload = {};
    const emailSettingsPayload = {};
    const ticketSettingsPayload = {};
    const aliyunBalanceSettingsPayload = {};
    const mcpSettingsPayload = {};
    const ossSettingsPayload = {};
    const aiSettingsPayload = {};
    const widePatch = {};
    for (const [key, value] of entries) {
      const valueToSave = await prepareValueToSave(key, value);
      if (String(key || '').startsWith('feishu_')) {
        if (isFeishuTenantSettingField(key)) {
          feishuPayload[key] = valueToSave;
        }
        continue;
      }
      if (isTenantEmailSettingsField(key)) {
        emailSettingsPayload[key] = valueToSave;
        continue;
      }
      if (isTenantTicketSettingsField(key)) {
        ticketSettingsPayload[key] = valueToSave;
        continue;
      }
      if (isTenantAliyunBalanceSettingsField(key)) {
        aliyunBalanceSettingsPayload[key] = valueToSave;
        continue;
      }
      if (isTenantMcpSettingsField(key)) {
        mcpSettingsPayload[key] = valueToSave;
        continue;
      }
      if (isTenantOssSettingsField(key)) {
        ossSettingsPayload[key] = valueToSave;
        continue;
      }
      if (isTenantAiSettingsField(key)) {
        if (key === 'ai_models_mode') {
          aiSettingsPayload[key] = String(value || 'custom').trim().toLowerCase() === 'platform'
            ? 'platform' : 'custom';
        } else if (key === 'ai_platform_model_ids') {
          const ids = normalizePlatformAiModelIds(value);
          aiSettingsPayload[key] = ids;
        }
        continue;
      }
      if (isWideSystemSettingsColumn(key)) {
        widePatch[key] = valueToSave;
      }
    }
    if (Object.keys(widePatch).length > 0) {
      await prisma.system_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...widePatch },
        update: widePatch
      });
    }
    if (Object.keys(feishuPayload).length > 0) {
      await prisma.feishu_tenant_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...feishuPayload },
        update: feishuPayload
      });
    }
    if (Object.keys(emailSettingsPayload).length > 0) {
      await prisma.tenant_email_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...emailSettingsPayload },
        update: emailSettingsPayload
      });
    }
    if (Object.keys(ticketSettingsPayload).length > 0) {
      await prisma.tenant_ticket_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...ticketSettingsPayload },
        update: ticketSettingsPayload
      });
    }
    if (Object.keys(aliyunBalanceSettingsPayload).length > 0) {
      await prisma.tenant_aliyun_balance_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...aliyunBalanceSettingsPayload },
        update: aliyunBalanceSettingsPayload
      });
    }
    if (Object.keys(mcpSettingsPayload).length > 0) {
      await prisma.tenant_mcp_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...mcpSettingsPayload },
        update: mcpSettingsPayload
      });
    }
    if (Object.keys(ossSettingsPayload).length > 0) {
      await prisma.tenant_oss_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...ossSettingsPayload },
        update: ossSettingsPayload
      });
    }
    if (Object.keys(aiSettingsPayload).length > 0) {
      const createData = { tenant_id: tid, ...aiSettingsPayload };
      const updateData = { ...aiSettingsPayload };
      await prisma.tenant_ai_settings.upsert({
        where: { tenant_id: tid },
        create: createData,
        update: updateData
      });
    }
  }

  await logAction('0', userName, 'UPDATE', 'System', '0', 'Updated system settings', null, tid);
  return { message: 'Settings saved successfully' };
};

export const getCompanyBankAccounts = async (tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const canScopeByTenant = await companyBankAccountsHasTenantIdColumn();
  if (!canScopeByTenant) {
    return [];
  }
  const { whereClause, params } = tenantWhere(tid);
  return await prisma.$queryRawUnsafe(
    `SELECT * FROM company_bank_accounts WHERE ${whereClause} ORDER BY id ASC`,
    ...params
  );
};

export const createCompanyBankAccount = async (data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId);
  if (!await companyBankAccountsHasTenantIdColumn()) {
    const err = new Error('Company bank accounts are not tenant-scoped in current schema');
    err.code = 'TENANT_SCHEMA_REQUIRED';
    throw err;
  }
  const insertRow = withTenantId({
    tax_number: data.taxNumber,
    account_number: data.accountNumber,
    bank_name: data.bankName,
    bank_address: data.bankAddress,
    contact_phone: data.contactPhone,
    contact_address: data.contactAddress
  }, tid);
  const cols = Object.keys(insertRow);
  const placeholders = cols.map(() => '?').join(', ');
  await prisma.$executeRawUnsafe(
    `INSERT INTO company_bank_accounts (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${placeholders})`,
    ...cols.map((c) => insertRow[c])
  );
  const [result] = await prisma.$queryRawUnsafe(
    `SELECT * FROM company_bank_accounts WHERE id = LAST_INSERT_ID() LIMIT 1`
  );

  await logAction('0', userName, 'CREATE', 'Settings', String(result.id), `Added bank account: ${result.bank_name}`, null, tid);
  return result;
};

export const updateCompanyBankAccount = async (id, data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId);
  if (!await companyBankAccountsHasTenantIdColumn()) {
    const err = new Error('Company bank accounts are not tenant-scoped in current schema');
    err.code = 'TENANT_SCHEMA_REQUIRED';
    throw err;
  }
  const { whereClause, params } = tenantWhere(tid);
  await prisma.$executeRawUnsafe(
    `UPDATE company_bank_accounts
        SET tax_number = ?, account_number = ?, bank_name = ?, bank_address = ?, contact_phone = ?, contact_address = ?
      WHERE id = ? AND ${whereClause}`,
    data.taxNumber,
    data.accountNumber,
    data.bankName,
    data.bankAddress,
    data.contactPhone,
    data.contactAddress,
    parseInt(id),
    ...params
  );
  const [result] = await prisma.$queryRawUnsafe(
    `SELECT * FROM company_bank_accounts WHERE id = ? AND ${whereClause} LIMIT 1`,
    parseInt(id),
    ...params
  );

  await logAction('0', userName, 'UPDATE', 'Settings', String(id), `Updated bank account: ${result.bank_name}`, null, tid);
  return result;
};

export const deleteCompanyBankAccount = async (id, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId);
  if (!await companyBankAccountsHasTenantIdColumn()) {
    const err = new Error('Company bank accounts are not tenant-scoped in current schema');
    err.code = 'TENANT_SCHEMA_REQUIRED';
    throw err;
  }
  const { whereClause, params } = tenantWhere(tid);
  await prisma.$executeRawUnsafe(
    `DELETE FROM company_bank_accounts WHERE id = ? AND ${whereClause}`,
    parseInt(id),
    ...params
  );
  await logAction('0', userName, 'DELETE', 'Settings', String(id), 'Deleted bank account', null, tid);
  return { message: 'Bank account deleted successfully' };
};

const TABLES = [
  'users', 'customers', 'contacts', 'customer_addresses', 'bank_accounts',
  'interactions', 'quotes', 'orders', 'projects', 'project_events',
  'project_members', 'members', 'agencies', 'agency_contacts',
  'products', 'product_features', 'price_rules',   'system_settings',
  'ai_module_model_assignments',
  'feishu_tenant_settings',
  'tenant_email_settings',
  'tenant_ticket_settings',
  'tenant_aliyun_balance_settings',
  'tenant_mcp_settings',
  'tenant_oss_settings',
  'tenant_custom_oss_storage',
  'company_bank_accounts', 'ai_model_configs', 'cloud_credentials', 'audit_logs'
];

export const exportSystemData = async (isAuthorized, userEmail, email, code) => {
  if (!isAuthorized) {
    throw new Error('Access denied.');
  }

  const verificationEmail = email || userEmail;
  const isValid = await verifyAdminCode(verificationEmail, code);
  if (!isValid) {
    throw new Error('Invalid or expired verification code.');
  }

  const exportData = {};

  for (const table of TABLES) {
    try {
      const rows = await prisma.$queryRawUnsafe(`SELECT * FROM ${table}`);
      const serializedRows = JSON.parse(JSON.stringify(rows, (key, value) =>
        typeof value === 'bigint'
          ? value.toString()
          : value
      ));
      exportData[table] = serializedRows;
    } catch (err) {
      console.warn(`Skipping table ${table} during export: ${err.message}`);
    }
  }
  return exportData;
};

export const importSystemData = async (importData, isAuthorized, userEmail, code, email, userName, tenantId = null) => {
  if (!isAuthorized) {
    throw new Error('Access denied.');
  }

  const otpCode = code;
  const verificationEmail = email || userEmail;

  const isValid = await verifyAdminCode(verificationEmail, otpCode);
  if (!isValid) {
    throw new Error('Invalid or expired verification code.');
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');

      for (const [table, rows] of Object.entries(importData)) {
        if (!TABLES.includes(table)) continue;
        if (!Array.isArray(rows)) continue;

        await tx.$executeRawUnsafe(`TRUNCATE TABLE ${table}`);

        if (rows.length > 0) {
          const dbColumns = await tx.$queryRawUnsafe(`SHOW COLUMNS FROM ${table}`);
          const validColumnNames = new Set(dbColumns.map(col => col.Field));

          const inputColumns = Object.keys(rows[0]);
          const columns = inputColumns.filter(col => validColumnNames.has(col));

          if (columns.length === 0) continue;

          const placeholders = columns.map(() => '?').join(', ');
          const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;

          for (const row of rows) {
            const values = columns.map(col => {
              const val = row[col];
              if (val === undefined) return null;
              if (typeof val === 'object' && val !== null && !(val instanceof Date)) {
                return JSON.stringify(val);
              }
              if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
                return val.slice(0, 19).replace('T', ' ');
              }
              return val;
            });

            await tx.$executeRawUnsafe(sql, ...values);
          }
        }
      }

      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    }, {
      maxWait: 20000,
      timeout: 60000
    });

    await logAction('0', userName, 'IMPORT', 'System', '0', 'Imported/Restored system data', null, tenantId);
    return { message: 'System data imported successfully' };

  } catch (error) {
    console.error('Import failed:', error);
    throw new Error(`Failed to import system data: ${error.message}`);
  }
};
