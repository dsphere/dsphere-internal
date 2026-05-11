/**
 * Per-tenant OSS mode / platform bucket / temp OSS credentials in `tenant_oss_settings`
 * (replaces matching `system_settings` rows). Secret columns use v1 tenant AES ciphertext.
 */
import { TENANT_OSS_SETTINGS_FIELD_KEYS } from '../modules/settings/tenantOssSettingsColumns.js';
import { migratePlainCredential } from '../modules/settings/migrateSystemSettingSecret.js';

const TABLE = 'tenant_oss_settings';
const SS = 'system_settings';
const KEYS = [...TENANT_OSS_SETTINGS_FIELD_KEYS];
const SECRET = new Set(['temp_oss_access_key_id', 'temp_oss_access_key_secret']);

export const up = async function up(knex) {
  if (await knex.schema.hasTable(TABLE)) {
    return;
  }

  await knex.schema.createTable(TABLE, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of KEYS) {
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

  if (!(await knex.schema.hasTable(SS))) {
    return;
  }

  const { encrypt, decrypt } = await import('../encryption.js');
  const rows = await knex(SS).whereIn('setting_key', KEYS).select('tenant_id', 'setting_key', 'setting_value');
  const byTenant = new Map();
  for (const r of rows) {
    const tid = r.tenant_id;
    if (!byTenant.has(tid)) byTenant.set(tid, {});
    byTenant.get(tid)[r.setting_key] = r.setting_value;
  }

  for (const [tenantId, m] of byTenant) {
    const hasAny = KEYS.some((k) => m[k] != null && String(m[k]).trim() !== '');
    if (!hasAny) continue;
    const record = { tenant_id: tenantId };
    for (const k of KEYS) {
      if (SECRET.has(k)) {
        const raw = m[k];
        if (raw == null || String(raw).trim() === '') {
          record[k] = null;
        } else {
          const plain = await migratePlainCredential(String(raw), tenantId, decrypt);
          record[k] = plain ? await encrypt(plain, tenantId) : null;
        }
      } else {
        const v = m[k];
        record[k] = v == null || String(v) === '' ? null : String(v);
      }
    }
    await knex(TABLE).insert(record);
  }

  if (rows.length > 0) {
    await knex(SS).whereIn('setting_key', KEYS).delete();
  }
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(TABLE))) {
    return;
  }

  const wide = await knex(TABLE).select('tenant_id', ...KEYS);
  for (const row of wide) {
    const tid = row.tenant_id;
    for (const k of KEYS) {
      const v = row[k];
      if (v == null || String(v) === '') continue;
      const out = String(v);
      await knex.raw(
        `INSERT INTO \`${SS}\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE \`setting_value\` = VALUES(\`setting_value\`)`,
        [tid, k, out]
      );
    }
  }

  await knex.schema.dropTableIfExists(TABLE);
};
