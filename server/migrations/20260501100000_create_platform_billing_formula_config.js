/**
 * Add a global platform billing formula configuration for wallet AI charges.
 * This keeps platform-wide markup, minimum charge, and rounding strategy in one singleton row.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('platform_billing_formula_config');
  if (!hasTable) {
    await knex.schema.createTable('platform_billing_formula_config', (table) => {
      table.increments('id').unsigned().primary();
      table.decimal('markup_multiplier', 8, 4).notNullable().defaultTo(1);
      table.integer('minimum_charge_credits').notNullable().defaultTo(0);
      table
        .enu('rounding_strategy', ['ceil', 'round', 'floor'])
        .notNullable()
        .defaultTo('ceil');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    });
  }

  const existingRow = await knex('platform_billing_formula_config').first('id');
  if (!existingRow) {
    await knex('platform_billing_formula_config').insert({
      markup_multiplier: 1,
      minimum_charge_credits: 0,
      rounding_strategy: 'ceil',
    });
  }
};

export const down = async function down(knex) {
  await knex.schema.dropTableIfExists('platform_billing_formula_config');
};
