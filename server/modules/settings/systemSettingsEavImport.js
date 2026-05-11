/**
 * EAV (tenant_id, setting_key, setting_value) → per-tenant wide `system_settings` and side tables.
 * Shared by migration `20260501120000_system_settings_wide_table.js` and the manual restore script.
 */
import { WIDE_SYSTEM_SETTINGS_TEXT_KEYS } from './wideSystemSettingsColumns.js';
import {
  FEISHU_TENANT_SETTING_FIELD_KEYS,
  FEISHU_TENANT_SETTING_FIELD_SET,
} from '../feishu/feishuTenantSettingsColumns.js';
import {
  TENANT_EMAIL_SETTINGS_FIELD_KEYS,
  TENANT_EMAIL_SETTINGS_FIELD_SET,
  TENANT_EMAIL_SETTINGS_SECRET_KEYS,
} from './tenantEmailSettingsColumns.js';
import {
  TENANT_TICKET_SETTINGS_FIELD_KEYS,
  TENANT_TICKET_SETTINGS_FIELD_SET,
} from './tenantTicketSettingsColumns.js';
import {
  TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS,
  TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET,
} from './tenantAliyunBalanceSettingsColumns.js';
import {
  TENANT_MCP_SETTINGS_FIELD_KEYS,
  TENANT_MCP_SETTINGS_FIELD_SET,
  TENANT_MCP_SETTINGS_SECRET_KEYS,
} from './tenantMcpSettingsColumns.js';
import {
  TENANT_OSS_SETTINGS_FIELD_KEYS,
  TENANT_OSS_SETTINGS_FIELD_SET,
  TENANT_OSS_SETTINGS_SECRET_KEYS,
} from './tenantOssSettingsColumns.js';
import { migratePlainCredential } from './migrateSystemSettingSecret.js';

export const SS = 'system_settings';
const TEMAIL = 'tenant_email_settings';
const TTICK = 'tenant_ticket_settings';
const TALIY = 'tenant_aliyun_balance_settings';
const TMCP = 'tenant_mcp_settings';
const TFEISH = 'feishu_tenant_settings';
const TOSS = 'tenant_oss_settings';
const TCUSTOM = 'tenant_custom_oss_storage';
export const DEFAULT_EAV_BACKUP_TABLE = 'system_settings_eav_backup_20260501120000';
const DROPPED_KEYS = new Set(['technical_vibe_coding_rules', 'invoice_parsing_model']);
const BYOK = ['oss_region', 'oss_endpoint', 'oss_bucket', 'oss_access_key_id', 'oss_access_key_secret'];
const BYOK_SET = new Set(BYOK);
const SS_TENANT_FK = 'fk_system_settings_tenant_id';

const buildNonWideExclude = () =>
  new Set([
    ...FEISHU_TENANT_SETTING_FIELD_KEYS,
    ...TENANT_OSS_SETTINGS_FIELD_KEYS,
    ...TENANT_TICKET_SETTINGS_FIELD_KEYS,
    ...TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS,
    ...TENANT_MCP_SETTINGS_FIELD_KEYS,
    ...BYOK,
    ...DROPPED_KEYS,
  ]);

export const ensureAllTenantEmailColumns = async (knex) => {
  if (!(await knex.schema.hasTable(TEMAIL))) return;
  for (const col of TENANT_EMAIL_SETTINGS_FIELD_KEYS) {
    if (!(await knex.schema.hasColumn(TEMAIL, col))) {
      await knex.schema.alterTable(TEMAIL, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
};

export const ensureTenantTicketTable = async (knex) => {
  if (await knex.schema.hasTable(TTICK)) {
    for (const col of TENANT_TICKET_SETTINGS_FIELD_KEYS) {
      if (!(await knex.schema.hasColumn(TTICK, col))) {
        await knex.schema.alterTable(TTICK, (t) => {
          t.specificType(col, 'longtext');
        });
      }
    }
    return;
  }
  await knex.schema.createTable(TTICK, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of TENANT_TICKET_SETTINGS_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', 'fk_tenant_ticket_settings_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const upsertTicketRowsFromEav = async (knex, ticketByTenant) => {
  if (!(await knex.schema.hasTable(TTICK)) || ticketByTenant.size === 0) return;
  for (const [tid, m] of ticketByTenant) {
    const record = { tenant_id: tid };
    for (const k of TENANT_TICKET_SETTINGS_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      record[k] = String(raw);
    }
    if (Object.keys(record).length <= 1) continue;
    const existing = await knex(TTICK).where({ tenant_id: tid }).first();
    const { tenant_id: _tid, ...rest } = record;
    if (existing) {
      await knex(TTICK).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TTICK).insert({ ...record, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

export const ensureTenantAliyunTable = async (knex) => {
  if (await knex.schema.hasTable(TALIY)) {
    for (const col of TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS) {
      if (!(await knex.schema.hasColumn(TALIY, col))) {
        await knex.schema.alterTable(TALIY, (t) => {
          t.specificType(col, 'longtext');
        });
      }
    }
    return;
  }
  await knex.schema.createTable(TALIY, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', 'fk_tenant_aliyun_balance_settings_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const upsertAliyunRowsFromEav = async (knex, aliyunByTenant) => {
  if (!(await knex.schema.hasTable(TALIY)) || aliyunByTenant.size === 0) return;
  for (const [tid, m] of aliyunByTenant) {
    const record = { tenant_id: tid };
    for (const k of TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      record[k] = String(raw);
    }
    if (Object.keys(record).length <= 1) continue;
    const existing = await knex(TALIY).where({ tenant_id: tid }).first();
    const { tenant_id: _tid, ...rest } = record;
    if (existing) {
      await knex(TALIY).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TALIY).insert({ ...record, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

export const ensureTenantMcpTable = async (knex) => {
  if (await knex.schema.hasTable(TMCP)) {
    for (const col of TENANT_MCP_SETTINGS_FIELD_KEYS) {
      if (!(await knex.schema.hasColumn(TMCP, col))) {
        await knex.schema.alterTable(TMCP, (t) => {
          t.specificType(col, 'longtext');
        });
      }
    }
    return;
  }
  await knex.schema.createTable(TMCP, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of TENANT_MCP_SETTINGS_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', 'fk_tenant_mcp_settings_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const ensureFeishuTable = async (knex) => {
  if (await knex.schema.hasTable(TFEISH)) {
    for (const col of FEISHU_TENANT_SETTING_FIELD_KEYS) {
      if (!(await knex.schema.hasColumn(TFEISH, col))) {
        await knex.schema.alterTable(TFEISH, (t) => {
          t.specificType(col, 'longtext');
        });
      }
    }
    return;
  }
  await knex.schema.createTable(TFEISH, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of FEISHU_TENANT_SETTING_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', 'fk_feishu_tenant_settings_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const ensureTenantOssTable = async (knex) => {
  if (await knex.schema.hasTable(TOSS)) {
    for (const col of TENANT_OSS_SETTINGS_FIELD_KEYS) {
      if (!(await knex.schema.hasColumn(TOSS, col))) {
        await knex.schema.alterTable(TOSS, (t) => {
          t.specificType(col, 'longtext');
        });
      }
    }
    return;
  }
  await knex.schema.createTable(TOSS, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of TENANT_OSS_SETTINGS_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', 'fk_tenant_oss_settings_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const upsertFeishuRowsFromEav = async (knex, feishuByTenant) => {
  if (!(await knex.schema.hasTable(TFEISH)) || feishuByTenant.size === 0) return;
  for (const [tid, m] of feishuByTenant) {
    const rest = {};
    for (const k of FEISHU_TENANT_SETTING_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      rest[k] = String(raw);
    }
    if (Object.keys(rest).length === 0) continue;
    const existing = await knex(TFEISH).where({ tenant_id: tid }).first();
    if (existing) {
      await knex(TFEISH).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TFEISH).insert({ tenant_id: tid, ...rest, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

export const upsertOssRowsFromEav = async (knex, ossByTenant) => {
  if (!(await knex.schema.hasTable(TOSS)) || ossByTenant.size === 0) return;
  const { encrypt, decrypt } = await import('../../encryption.js');
  for (const [tid, m] of ossByTenant) {
    const record = { tenant_id: tid };
    for (const k of TENANT_OSS_SETTINGS_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      if (TENANT_OSS_SETTINGS_SECRET_KEYS.has(k)) {
        const plain = await migratePlainCredential(String(raw), tid, decrypt);
        record[k] = plain ? await encrypt(plain, tid) : null;
      } else {
        record[k] = String(raw);
      }
    }
    if (Object.keys(record).length <= 1) continue;
    const existing = await knex(TOSS).where({ tenant_id: tid }).first();
    const { tenant_id: _tid, ...rest } = record;
    if (existing) {
      await knex(TOSS).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TOSS).insert({ ...record, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

export const upsertCustomOssFromEav = async (knex, byokByTenant) => {
  if (!(await knex.schema.hasTable(TCUSTOM)) || byokByTenant.size === 0) return;
  const { encrypt, decrypt } = await import('../../encryption.js');
  for (const [tenantId, m] of byokByTenant) {
    const already = await knex(TCUSTOM).where({ tenant_id: tenantId }).first();
    if (already) {
      continue;
    }
    const bucket = m.oss_bucket != null && String(m.oss_bucket).trim() !== '' ? String(m.oss_bucket).trim() : '';
    const rawAk = m.oss_access_key_id;
    const rawSk = m.oss_access_key_secret;
    if (!bucket || rawAk == null || String(rawAk).trim() === '' || rawSk == null || String(rawSk).trim() === '') {
      continue;
    }
    const region =
      m.oss_region != null && String(m.oss_region).trim() !== '' ? String(m.oss_region).trim() : 'oss-cn-hangzhou';
    const endpoint =
      m.oss_endpoint != null && String(m.oss_endpoint).trim() !== '' ? String(m.oss_endpoint).trim() : null;
    const plainAk = await migratePlainCredential(String(rawAk), tenantId, decrypt);
    const plainSk = await migratePlainCredential(String(rawSk), tenantId, decrypt);
    if (!plainAk || !plainSk) {
      continue;
    }
    const access_key_id_ciphertext = await encrypt(plainAk, tenantId);
    const access_key_secret_ciphertext = await encrypt(plainSk, tenantId);
    await knex(TCUSTOM).insert({
      tenant_id: tenantId,
      region,
      endpoint,
      bucket,
      access_key_id_ciphertext,
      access_key_secret_ciphertext,
    });
  }
};

export const upsertMcpRowsFromEav = async (knex, mcpByTenant) => {
  if (!(await knex.schema.hasTable(TMCP)) || mcpByTenant.size === 0) return;
  const { encrypt, decrypt } = await import('../../encryption.js');
  for (const [tid, m] of mcpByTenant) {
    const record = { tenant_id: tid };
    for (const k of TENANT_MCP_SETTINGS_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(k)) {
        const plain = await migratePlainCredential(String(raw), tid, decrypt);
        record[k] = plain ? await encrypt(plain, tid) : null;
      } else {
        record[k] = String(raw);
      }
    }
    if (Object.keys(record).length <= 1) continue;
    const existing = await knex(TMCP).where({ tenant_id: tid }).first();
    const { tenant_id: _tid, ...rest } = record;
    if (existing) {
      await knex(TMCP).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TMCP).insert({ ...record, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

export const upsertEmailRowsFromEav = async (knex, emailByTenant) => {
  if (!(await knex.schema.hasTable(TEMAIL)) || emailByTenant.size === 0) return;
  const { encrypt, decrypt } = await import('../../encryption.js');
  for (const [tid, m] of emailByTenant) {
    const record = { tenant_id: tid };
    for (const k of TENANT_EMAIL_SETTINGS_FIELD_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      const raw = m[k];
      if (raw == null || String(raw) === '') continue;
      if (TENANT_EMAIL_SETTINGS_SECRET_KEYS.has(k)) {
        const plain = await migratePlainCredential(String(raw), tid, decrypt);
        record[k] = plain ? await encrypt(plain, tid) : null;
      } else {
        record[k] = String(raw);
      }
    }
    if (Object.keys(record).length <= 1) continue;
    const existing = await knex(TEMAIL).where({ tenant_id: tid }).first();
    const { tenant_id: _tid, ...rest } = record;
    if (existing) {
      await knex(TEMAIL).where({ tenant_id: tid }).update({ ...rest, updated_at: knex.fn.now() });
    } else {
      await knex(TEMAIL).insert({ ...record, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};

/**
 * @param {Array<{ tenant_id: string, setting_key: string, setting_value: unknown }>} eavRows
 */
export const partitionEavRows = (eavRows) => {
  const emailByTenant = new Map();
  const ticketByTenant = new Map();
  const aliyunByTenant = new Map();
  const mcpByTenant = new Map();
  const feishuByTenant = new Map();
  const ossByTenant = new Map();
  const byokByTenant = new Map();
  for (const r of eavRows) {
    if (TENANT_EMAIL_SETTINGS_FIELD_SET.has(r.setting_key)) {
      if (!emailByTenant.has(r.tenant_id)) emailByTenant.set(r.tenant_id, {});
      emailByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (TENANT_TICKET_SETTINGS_FIELD_SET.has(r.setting_key)) {
      if (!ticketByTenant.has(r.tenant_id)) ticketByTenant.set(r.tenant_id, {});
      ticketByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET.has(r.setting_key)) {
      if (!aliyunByTenant.has(r.tenant_id)) aliyunByTenant.set(r.tenant_id, {});
      aliyunByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (TENANT_MCP_SETTINGS_FIELD_SET.has(r.setting_key)) {
      if (!mcpByTenant.has(r.tenant_id)) mcpByTenant.set(r.tenant_id, {});
      mcpByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (FEISHU_TENANT_SETTING_FIELD_SET.has(r.setting_key)) {
      if (!feishuByTenant.has(r.tenant_id)) feishuByTenant.set(r.tenant_id, {});
      feishuByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (TENANT_OSS_SETTINGS_FIELD_SET.has(r.setting_key)) {
      if (!ossByTenant.has(r.tenant_id)) ossByTenant.set(r.tenant_id, {});
      ossByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
      continue;
    }
    if (BYOK_SET.has(r.setting_key)) {
      if (!byokByTenant.has(r.tenant_id)) byokByTenant.set(r.tenant_id, {});
      byokByTenant.get(r.tenant_id)[r.setting_key] = r.setting_value;
    }
  }
  return {
    emailByTenant,
    ticketByTenant,
    aliyunByTenant,
    mcpByTenant,
    feishuByTenant,
    ossByTenant,
    byokByTenant,
  };
};

export const buildWideByTenantMap = (eavRows) => {
  const WIDE = new Set(WIDE_SYSTEM_SETTINGS_TEXT_KEYS);
  const EXCLUDE = buildNonWideExclude();
  const byTenant = new Map();
  for (const r of eavRows) {
    const k = r.setting_key;
    if (TENANT_EMAIL_SETTINGS_FIELD_SET.has(k)) continue;
    if (TENANT_TICKET_SETTINGS_FIELD_SET.has(k)) continue;
    if (TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET.has(k)) continue;
    if (TENANT_MCP_SETTINGS_FIELD_SET.has(k)) continue;
    if (FEISHU_TENANT_SETTING_FIELD_SET.has(k)) continue;
    if (TENANT_OSS_SETTINGS_FIELD_SET.has(k)) continue;
    if (BYOK_SET.has(k)) continue;
    if (EXCLUDE.has(k) || !WIDE.has(k)) continue;
    if (!byTenant.has(r.tenant_id)) {
      byTenant.set(r.tenant_id, {});
    }
    byTenant.get(r.tenant_id)[k] = r.setting_value;
  }
  return byTenant;
};

export const ensureAllForEavImport = async (knex) => {
  await ensureAllTenantEmailColumns(knex);
  await ensureFeishuTable(knex);
  await ensureTenantTicketTable(knex);
  await ensureTenantAliyunTable(knex);
  await ensureTenantMcpTable(knex);
  await ensureTenantOssTable(knex);
};

export const applyPartitionMapsToDatabase = async (knex, maps) => {
  const {
    emailByTenant,
    feishuByTenant,
    ossByTenant,
    byokByTenant,
    ticketByTenant,
    aliyunByTenant,
    mcpByTenant,
  } = maps;
  await upsertEmailRowsFromEav(knex, emailByTenant);
  await upsertFeishuRowsFromEav(knex, feishuByTenant);
  await upsertOssRowsFromEav(knex, ossByTenant);
  await upsertCustomOssFromEav(knex, byokByTenant);
  await upsertTicketRowsFromEav(knex, ticketByTenant);
  await upsertAliyunRowsFromEav(knex, aliyunByTenant);
  await upsertMcpRowsFromEav(knex, mcpByTenant);
};

export const dropSystemSettingsBackupTenantFk = async (knex, backupTableName) => {
  await knex.raw(`ALTER TABLE \`${backupTableName}\` DROP FOREIGN KEY \`${SS_TENANT_FK}\``);
};

export const createWideSystemSettingsTable = async (knex) => {
  await knex.schema.createTable(SS, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of WIDE_SYSTEM_SETTINGS_TEXT_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', SS_TENANT_FK)
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

/**
 * New wide rows (migration path): fail if tenant_id already present.
 * @param {Map<string, Record<string, unknown>>} byTenant
 */
export const insertWideFromByTenantMap = async (knex, byTenant) => {
  for (const [tid, m] of byTenant) {
    const row = { tenant_id: tid };
    for (const col of WIDE_SYSTEM_SETTINGS_TEXT_KEYS) {
      if (Object.prototype.hasOwnProperty.call(m, col)) {
        const v = m[col];
        row[col] = v == null || String(v) === '' ? null : String(v);
      }
    }
    if (Object.keys(row).length <= 1) {
      continue;
    }
    await knex(SS).insert(row);
  }
};

/**
 * Re-apply EAV into existing wide `system_settings` (restore path): columns present in the backup
 * `byTenant` map are written; other columns on the current row are left unchanged.
 * @param {Map<string, Record<string, unknown>>} byTenant
 */
export const upsertWideFromByTenantMap = async (knex, byTenant) => {
  for (const [tid, m] of byTenant) {
    const onlyWide = {};
    for (const col of WIDE_SYSTEM_SETTINGS_TEXT_KEYS) {
      if (Object.prototype.hasOwnProperty.call(m, col)) {
        const v = m[col];
        onlyWide[col] = v == null || String(v) === '' ? null : String(v);
      }
    }
    if (Object.keys(onlyWide).length === 0) {
      continue;
    }
    const existing = await knex(SS).where({ tenant_id: tid }).first();
    if (existing) {
      await knex(SS).where({ tenant_id: tid }).update({ ...onlyWide, updated_at: knex.fn.now() });
    } else {
      await knex(SS).insert({
        tenant_id: tid,
        ...onlyWide,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
      });
    }
  }
};

/**
 * Manual restore: re-import EAV from `system_settings_eav_backup_20260501120000` (or custom name)
 * into the current per-tenant tables and wide `system_settings`.
 * Requires a wide `system_settings` schema (no `setting_key` column).
 */
export const restoreSystemSettingsFromEavBackup = async (knex, options = {}) => {
  const backupTable = options.backupTableName || DEFAULT_EAV_BACKUP_TABLE;
  const dropBackupAfter = Boolean(options.dropBackupAfter);

  if (!(await knex.schema.hasTable(backupTable))) {
    const err = new Error(`Backup table not found: ${backupTable}`);
    err.code = 'BACKUP_NOT_FOUND';
    throw err;
  }
  if (!(await knex.schema.hasColumn(backupTable, 'setting_key'))) {
    const err = new Error(`Table ${backupTable} is not EAV (missing setting_key)`);
    err.code = 'NOT_EAV_BACKUP';
    throw err;
  }
  if (!(await knex.schema.hasTable(SS))) {
    const err = new Error(`Table ${SS} is missing`);
    err.code = 'NO_SYSTEM_SETTINGS';
    throw err;
  }
  if (await knex.schema.hasColumn(SS, 'setting_key')) {
    const err = new Error(
      'system_settings is still EAV; run the wide migration first, or point restore at a true backup table.'
    );
    err.code = 'STILL_EAV';
    throw err;
  }

  const eavRows = await knex(backupTable).select('tenant_id', 'setting_key', 'setting_value');
  await ensureAllForEavImport(knex);
  const maps = partitionEavRows(eavRows);
  await applyPartitionMapsToDatabase(knex, maps);
  const byTenant = buildWideByTenantMap(eavRows);
  await upsertWideFromByTenantMap(knex, byTenant);

  if (dropBackupAfter) {
    await knex.schema.dropTableIfExists(backupTable);
  }
};
