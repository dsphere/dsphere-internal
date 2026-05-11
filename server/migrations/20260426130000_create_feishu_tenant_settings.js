/**
 * Per-tenant Feishu parameters moved from `system_settings` (keys `feishu_%`) to `feishu_tenant_settings`.
 */
const TABLE = 'feishu_tenant_settings';

export const up = async function (knex) {
  if (!(await knex.schema.hasTable(TABLE))) {
    await knex.schema.createTable(TABLE, (table) => {
      table.increments('id').unsigned().primary();
      table.string('tenant_id', 36).notNullable();
      table.string('setting_key', 100).notNullable();
      table.specificType('setting_value', 'longtext');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['tenant_id', 'setting_key'], 'uq_feishu_tenant_settings_t_key');
      table.index(['tenant_id'], 'idx_feishu_tenant_settings_tenant_id');
      table
        .foreign('tenant_id', 'fk_feishu_tenant_settings_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
  }

  if (!(await knex.schema.hasTable('system_settings'))) return;

  const n = await knex('system_settings')
    .where('setting_key', 'like', 'feishu%')
    .count({ c: '*' })
    .first();
  if (Number(n?.c ?? 0) < 1) return;

  await knex.raw(
    `
    INSERT INTO \`${TABLE}\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`, \`created_at\`, \`updated_at\`)
    SELECT s.\`tenant_id\`, s.\`setting_key\`, s.\`setting_value\`, NOW(), NOW()
    FROM \`system_settings\` s
    WHERE s.\`setting_key\` LIKE 'feishu%'
    ON DUPLICATE KEY UPDATE
      \`setting_value\` = VALUES(\`setting_value\`),
      \`updated_at\` = VALUES(\`updated_at\`)
  `
  );

  await knex('system_settings').where('setting_key', 'like', 'feishu%').delete();
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('system_settings')) || !(await knex.schema.hasTable(TABLE))) {
    if (await knex.schema.hasTable(TABLE)) {
      await knex.schema.dropTable(TABLE);
    }
    return;
  }
  const rows = await knex(TABLE).select('tenant_id', 'setting_key', 'setting_value');
  for (const r of rows) {
    await knex.raw(
      `INSERT INTO \`system_settings\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE \`setting_value\` = VALUES(\`setting_value\`)`,
      [r.tenant_id, r.setting_key, r.setting_value]
    );
  }
  await knex.schema.dropTable(TABLE);
};
