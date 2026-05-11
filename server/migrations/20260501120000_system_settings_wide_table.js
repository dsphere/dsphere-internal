/**
 * Replace EAV `system_settings` (tenant_id, setting_key, setting_value) with one row per tenant
 * and explicit LONGTEXT columns. Legacy keys `technical_vibe_coding_rules` and
 * `invoice_parsing_model` are not migrated (dropped). Keys owned by `feishu_tenant_settings`,
 * `tenant_email_settings`, `tenant_ticket_settings`, `tenant_aliyun_balance_settings`, `tenant_mcp_settings`, `tenant_oss_settings`, and BYOK OSS are not stored on the wide row;
 * they are copied from EAV into `feishu_tenant_settings`, `tenant_oss_settings`, and
 * `tenant_custom_oss_storage` in this step so data is not lost.
 */
import { WIDE_SYSTEM_SETTINGS_TEXT_KEYS } from '../modules/settings/wideSystemSettingsColumns.js';
import {
  SS,
  applyPartitionMapsToDatabase,
  buildWideByTenantMap,
  createWideSystemSettingsTable,
  dropSystemSettingsBackupTenantFk,
  ensureAllForEavImport,
  insertWideFromByTenantMap,
  partitionEavRows,
  DEFAULT_EAV_BACKUP_TABLE,
} from '../modules/settings/systemSettingsEavImport.js';

const BACKUP = DEFAULT_EAV_BACKUP_TABLE;
const SS_TENANT_FK = 'fk_system_settings_tenant_id';

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable(SS))) {
    return;
  }
  const hasEav = await knex.schema.hasColumn(SS, 'setting_key');
  if (!hasEav) {
    return;
  }

  await ensureAllForEavImport(knex);

  const eavRows = await knex(SS).select('tenant_id', 'setting_key', 'setting_value');
  const maps = partitionEavRows(eavRows);

  await knex.schema.renameTable(SS, BACKUP);
  await dropSystemSettingsBackupTenantFk(knex, BACKUP);

  await createWideSystemSettingsTable(knex);

  await applyPartitionMapsToDatabase(knex, maps);

  const byTenant = buildWideByTenantMap(eavRows);
  await insertWideFromByTenantMap(knex, byTenant);

  await knex.schema.dropTableIfExists(BACKUP);
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(SS))) {
    return;
  }
  if (await knex.schema.hasColumn(SS, 'setting_key')) {
    return;
  }

  const wideRows = await knex(SS).select('tenant_id', ...WIDE_SYSTEM_SETTINGS_TEXT_KEYS);
  await knex.schema.renameTable(SS, BACKUP);
  await dropSystemSettingsBackupTenantFk(knex, BACKUP);

  await knex.schema.createTable(SS, (t) => {
    t.string('tenant_id', 36).notNullable();
    t.string('setting_key', 50).notNullable();
    t.text('setting_value');
    t.primary(['tenant_id', 'setting_key']);
    t.index(['tenant_id'], 'idx_system_settings_tenant_id');
    t
      .foreign('tenant_id', SS_TENANT_FK)
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });

  for (const row of wideRows) {
    const tid = row.tenant_id;
    for (const col of WIDE_SYSTEM_SETTINGS_TEXT_KEYS) {
      const v = row[col];
      if (v == null || String(v).trim() === '') continue;
      await knex(SS).insert({
        tenant_id: tid,
        setting_key: col,
        setting_value: String(v),
      });
    }
  }

  await knex.schema.dropTableIfExists(BACKUP);
};
