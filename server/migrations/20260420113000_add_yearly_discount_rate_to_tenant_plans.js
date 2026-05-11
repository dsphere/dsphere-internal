/**
 * Add yearly_discount_rate to tenant_plans.
 *
 * yearly_discount_rate is a percentage (0-100) applied when billing_cycle=yearly.
 * Formula: yearly_total = unit_price_monthly * 12 * seat_count * (1 - rate/100)
 */
export const up = async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('tenant_plans', 'yearly_discount_rate');
  if (!hasColumn) {
    await knex.schema.alterTable('tenant_plans', (table) => {
      table.decimal('yearly_discount_rate', 5, 2).notNullable().defaultTo(0)
        .comment('Yearly billing discount rate percentage (0-100)');
    });
  }
};

export const down = async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('tenant_plans', 'yearly_discount_rate');
  if (hasColumn) {
    await knex.schema.alterTable('tenant_plans', (table) => {
      table.dropColumn('yearly_discount_rate');
    });
  }
};
