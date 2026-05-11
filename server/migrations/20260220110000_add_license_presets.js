export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('license_presets');
  if (!hasTable) {
    await knex.schema.createTable('license_presets', (table) => {
      table.string('id', 36).primary();
      table.string('name', 255).notNullable();
      table.string('resource_version_id', 36).notNullable();
      table.string('resource_version', 50).nullable();
      table.json('config_json').nullable();
      table.string('created_by', 255).nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());

      table
        .foreign('resource_version_id')
        .references('id')
        .inTable('license_resource_versions')
        .onDelete('NO ACTION')
        .onUpdate('NO ACTION');
    });
  }
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('license_presets');
  if (hasTable) {
    await knex.schema.dropTable('license_presets');
  }
};

