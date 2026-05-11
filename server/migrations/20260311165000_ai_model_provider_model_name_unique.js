/**
 * Ensure AI model config uniqueness is based on (provider, model_name),
 * not provider alone, so one provider can host multiple model entries.
 */
export const up = async function(knex) {
  await knex.schema.alterTable('ai_model_configs', function(table) {
    // Normalize model_name for stable composite uniqueness.
    table.string('model_name', 100).notNullable().defaultTo('').alter();
  });

  await knex.raw('ALTER TABLE `ai_model_configs` DROP INDEX `provider`');
  await knex.raw(
    'ALTER TABLE `ai_model_configs` ADD UNIQUE KEY `uq_ai_model_provider_model_name` (`provider`, `model_name`)'
  );
};

export const down = async function(knex) {
  await knex.raw('ALTER TABLE `ai_model_configs` DROP INDEX `uq_ai_model_provider_model_name`');
  await knex.raw('ALTER TABLE `ai_model_configs` ADD UNIQUE KEY `provider` (`provider`)');

  await knex.schema.alterTable('ai_model_configs', function(table) {
    table.string('model_name', 100).nullable().defaultTo(null).alter();
  });
};
