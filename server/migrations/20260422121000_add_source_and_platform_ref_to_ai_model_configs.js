export const up = async function(knex) {
  const hasSource = await knex.schema.hasColumn('ai_model_configs', 'source');
  const hasPlatformRef = await knex.schema.hasColumn('ai_model_configs', 'platform_model_config_id');
  const hasApiKey = await knex.schema.hasColumn('ai_model_configs', 'api_key');

  if (!hasSource || !hasPlatformRef) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      if (!hasSource) {
        table.string('source', 32).notNullable().defaultTo('custom').after('tenant_id');
      }
      if (!hasPlatformRef) {
        table.integer('platform_model_config_id').unsigned().nullable().after('source');
      }
    });
  }

  if (hasApiKey) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.string('api_key', 512).nullable().alter();
    });
  }

  await knex.raw(
    'ALTER TABLE `ai_model_configs` ADD CONSTRAINT `fk_ai_model_configs_platform_model_config_id` FOREIGN KEY (`platform_model_config_id`) REFERENCES `platform_ai_model_configs` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION'
  ).catch(() => {});

  await knex.raw(
    'CREATE INDEX `idx_ai_model_configs_platform_model_config_id` ON `ai_model_configs` (`platform_model_config_id`)'
  ).catch(() => {});
};

export const down = async function(knex) {
  await knex.raw(
    'DROP INDEX `idx_ai_model_configs_platform_model_config_id` ON `ai_model_configs`'
  ).catch(() => {});

  await knex.raw(
    'ALTER TABLE `ai_model_configs` DROP FOREIGN KEY `fk_ai_model_configs_platform_model_config_id`'
  ).catch(() => {});

  const hasSource = await knex.schema.hasColumn('ai_model_configs', 'source');
  const hasPlatformRef = await knex.schema.hasColumn('ai_model_configs', 'platform_model_config_id');
  const hasApiKey = await knex.schema.hasColumn('ai_model_configs', 'api_key');

  if (hasPlatformRef || hasSource) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      if (hasPlatformRef) {
        table.dropColumn('platform_model_config_id');
      }
      if (hasSource) {
        table.dropColumn('source');
      }
    });
  }

  if (hasApiKey) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.string('api_key', 512).notNullable().alter();
    });
  }
};
