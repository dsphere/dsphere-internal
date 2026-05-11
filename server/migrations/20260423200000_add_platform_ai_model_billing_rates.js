/**
 * Add per-model wallet billing rates to platform AI catalog.
 * Rates are stored as credits charged per 1,000,000 input/output tokens.
 */

export const up = async function up(knex) {
  if (await knex.schema.hasTable('platform_ai_model_configs')) {
    await knex.schema.alterTable('platform_ai_model_configs', (table) => {
      table.decimal('billing_input_credits_per_1m', 12, 4).notNullable().defaultTo(0);
      table.decimal('billing_output_credits_per_1m', 12, 4).notNullable().defaultTo(0);
    });
  }
};

export const down = async function down(knex) {
  await knex.schema.alterTable('platform_ai_model_configs', (table) => {
    table.dropColumn('billing_output_credits_per_1m');
    table.dropColumn('billing_input_credits_per_1m');
  });
};
