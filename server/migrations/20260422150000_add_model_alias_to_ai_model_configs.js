export const up = async function(knex) {
  const hasModelAlias = await knex.schema.hasColumn('ai_model_configs', 'model_alias');
  if (!hasModelAlias) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.string('model_alias', 128).nullable().after('model_name');
    });
  }

  await knex.raw(
    "UPDATE `ai_model_configs` SET `model_alias` = LOWER(CONCAT(TRIM(COALESCE(`provider`, 'model')), '__', TRIM(COALESCE(`model_name`, 'default')))) WHERE `model_alias` IS NULL OR TRIM(`model_alias`) = ''"
  );

  await knex.schema.alterTable('ai_model_configs', (table) => {
    table.string('model_alias', 128).notNullable().alter();
  });

  await knex.raw(
    'CREATE UNIQUE INDEX `uq_ai_model_tenant_model_alias` ON `ai_model_configs` (`tenant_id`, `model_alias`)'
  ).catch(() => {});
};

export const down = async function(knex) {
  await knex.raw(
    'DROP INDEX `uq_ai_model_tenant_model_alias` ON `ai_model_configs`'
  ).catch(() => {});

  const hasModelAlias = await knex.schema.hasColumn('ai_model_configs', 'model_alias');
  if (hasModelAlias) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.dropColumn('model_alias');
    });
  }
};
