/**
 * Reshape `feishu_tenant_settings` from EAV (setting_key, setting_value) to one row per tenant
 * with a column per feishu setting. Backfills from existing rows via pivot.
 */
import { FEISHU_TENANT_SETTING_FIELD_KEYS } from '../modules/feishu/feishuTenantSettingsColumns.js';

const TABLE = 'feishu_tenant_settings';
const TMP = 'feishu_tenant_settings__wide_migrate_tmp';
/** Must differ from `fk_feishu_tenant_settings_tenant_id` on the EAV table until old table is dropped. */
const FK_TMP = 'fk_feishu_tenant_settings_wide_migrate_tmp_tid';
const FK_CANON = 'fk_feishu_tenant_settings_tenant_id';

function assertSafeColumnName(k) {
  if (!/^feishu_[a-z0-9_]+$/.test(k)) {
    throw new Error(`Invalid feishu column name: ${k}`);
  }
}

function buildCasePivotSql() {
  return FEISHU_TENANT_SETTING_FIELD_KEYS.map((k) => {
    assertSafeColumnName(k);
    return `MAX(CASE WHEN \`setting_key\` = '${k}' THEN \`setting_value\` END) AS \`${k}\``;
  }).join(',\n    ');
}

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable(TABLE))) {
    await knex.schema.createTable(TABLE, (t) => {
      t.string('tenant_id', 36).notNullable();
      for (const col of FEISHU_TENANT_SETTING_FIELD_KEYS) {
        t.specificType(col, 'longtext');
      }
      t.timestamp('created_at').defaultTo(knex.fn.now());
      t.timestamp('updated_at').defaultTo(knex.fn.now());
      t.primary('tenant_id');
      t
        .foreign('tenant_id', FK_CANON)
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
    return;
  }

  const hasEav = await knex.schema.hasColumn(TABLE, 'setting_key');
  if (!hasEav) {
    return;
  }

  if (await knex.schema.hasTable(TMP)) {
    await knex.schema.dropTable(TMP);
  }

  await knex.schema.createTable(TMP, (t) => {
    t.string('tenant_id', 36).notNullable();
    for (const col of FEISHU_TENANT_SETTING_FIELD_KEYS) {
      t.specificType(col, 'longtext');
    }
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.primary('tenant_id');
    t
      .foreign('tenant_id', FK_TMP)
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });

  const caseSql = buildCasePivotSql();
  const colList = ['`tenant_id`', ...FEISHU_TENANT_SETTING_FIELD_KEYS.map((c) => `\`${c}\``), '`created_at`', '`updated_at`'].join(', ');
  const pivot = `
    INSERT INTO \`${TMP}\` (${colList})
    SELECT
      t.\`tenant_id\`,
    ${FEISHU_TENANT_SETTING_FIELD_KEYS.map((c) => `    t.\`${c}\``).join(',\n')},
      NOW(),
      NOW()
    FROM (
      SELECT
        \`tenant_id\`,
    ${caseSql}
      FROM \`${TABLE}\`
      GROUP BY \`tenant_id\`
    ) t
  `;
  await knex.raw(pivot);

  await knex.schema.dropTable(TABLE);
  await knex.schema.renameTable(TMP, TABLE);
  // Replace temp-only FK with canonical name (init_v5 / Prisma map). TMP used FK_TMP while EAV still held FK_CANON.
  await knex.raw(
    `ALTER TABLE \`${TABLE}\` DROP FOREIGN KEY \`${FK_TMP}\``
  );
  await knex.raw(
    `ALTER TABLE \`${TABLE}\` ADD CONSTRAINT \`${FK_CANON}\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE CASCADE`
  );
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(TABLE))) {
    return;
  }
  const isEav = await knex.schema.hasColumn(TABLE, 'setting_key');
  if (isEav) {
    return;
  }

  const EAV = 'feishu_tenant_settings__eav_rollback';
  if (await knex.schema.hasTable(EAV)) {
    await knex.schema.dropTable(EAV);
  }
  await knex.schema.createTable(EAV, (table) => {
    table.increments('id').unsigned().primary();
    table.string('tenant_id', 36).notNullable();
    table.string('setting_key', 100).notNullable();
    table.specificType('setting_value', 'longtext');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'setting_key'], 'uq_feishu_tenant_settings_t_key_d');
    table.index(['tenant_id'], 'idx_feishu_tenant_settings_tenant_id_d');
    table
      .foreign('tenant_id', 'fk_feishu_tenant_settings_tenant_id_d')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });

  const wideRows = await knex(TABLE).select('tenant_id', ...FEISHU_TENANT_SETTING_FIELD_KEYS);
  const inserts = [];
  for (const row of wideRows) {
    const tid = row.tenant_id;
    for (const col of FEISHU_TENANT_SETTING_FIELD_KEYS) {
      const v = row[col];
      if (v == null) continue;
      const s = String(v);
      if (s === '') continue;
      inserts.push({
        tenant_id: tid,
        setting_key: col,
        setting_value: s
      });
    }
  }
  if (inserts.length > 0) {
    const chunkSize = 200;
    for (let i = 0; i < inserts.length; i += chunkSize) {
      await knex(EAV).insert(inserts.slice(i, i + chunkSize));
    }
  }

  await knex.schema.dropTable(TABLE);
  await knex.schema.renameTable(EAV, TABLE);
};
