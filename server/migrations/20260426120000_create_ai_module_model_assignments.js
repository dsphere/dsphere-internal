/**
 * Per-tenant AI "module model" assignments (e.g. web_ai_chat -> provider::modelName) moved
 * from system_settings keys `ai_module_model.*` to dedicated table `ai_module_model_assignments`.
 */
const PREFIX = 'ai_module_model.';
const TABLE = 'ai_module_model_assignments';
/** SUBSTRING( setting_key, N ) is 1-based; N = first character after the prefix. */
const SUBSTRING_START = String(PREFIX.length + 1);

export const up = async function (knex) {
  if (!(await knex.schema.hasTable(TABLE))) {
    await knex.schema.createTable(TABLE, (table) => {
      table.increments('id').unsigned().primary();
      table.string('tenant_id', 36).notNullable();
      table.string('module_key', 64).notNullable();
      table.specificType('assignment_value', 'longtext');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['tenant_id', 'module_key'], 'uq_ai_module_model_assign_tenant_module');
      table.index(['tenant_id'], 'idx_ai_module_model_assign_tenant_id');
      table
        .foreign('tenant_id', 'fk_ai_module_model_assign_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
  }

  if (await knex.schema.hasTable('system_settings')) {
    const cntRes = await knex('system_settings')
      .whereRaw('LOCATE(?, `setting_key`) = 1', [PREFIX])
      .count({ c: '*' })
      .first();
    const c = Number(cntRes?.c ?? 0);
    if (c < 1) return;

    await knex.raw(
      `
      INSERT INTO \`${TABLE}\` (\`tenant_id\`, \`module_key\`, \`assignment_value\`, \`created_at\`, \`updated_at\`)
      SELECT
        s.\`tenant_id\`,
        SUBSTRING(s.\`setting_key\`, ${SUBSTRING_START}) AS \`module_key\`,
        s.\`setting_value\`,
        NOW(),
        NOW()
      FROM \`system_settings\` s
      WHERE LOCATE(?, s.\`setting_key\`) = 1
      ON DUPLICATE KEY UPDATE
        \`assignment_value\` = VALUES(\`assignment_value\`),
        \`updated_at\` = VALUES(\`updated_at\`)
    `,
      [PREFIX]
    );

    await knex('system_settings').whereRaw('LOCATE(?, `setting_key`) = 1', [PREFIX]).delete();
  }
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('system_settings')) || !(await knex.schema.hasTable(TABLE))) {
    if (await knex.schema.hasTable(TABLE)) {
      await knex.schema.dropTable(TABLE);
    }
    return;
  }
  const rows = await knex(TABLE).select('tenant_id', 'module_key', 'assignment_value');
  for (const r of rows) {
    const sk = `${PREFIX}${r.module_key}`;
    await knex.raw(
      `INSERT INTO \`system_settings\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE \`setting_value\` = VALUES(\`setting_value\`)`,
      [r.tenant_id, sk, r.assignment_value]
    );
  }
  await knex.schema.dropTable(TABLE);
};
