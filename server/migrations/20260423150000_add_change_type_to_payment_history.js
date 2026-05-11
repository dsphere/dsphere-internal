/**
 * Add change_type, previous snapshot, and proration fields to subscription_payment_history.
 * Supports subscription stacking: distinguishing initial/renew/add_seats/upgrade/downgrade.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasChangeType = await knex.schema.hasColumn('subscription_payment_history', 'change_type');
  if (!hasChangeType) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table
        .enum('change_type', ['initial', 'renew', 'add_seats', 'add_storage', 'upgrade', 'downgrade'])
        .defaultTo('initial')
        .notNullable()
        .after('status');
      table.integer('previous_seat_count').nullable().after('change_type');
      table.decimal('previous_storage_per_seat_gb', 10, 4).nullable().after('previous_seat_count');
      table.integer('previous_plan_id').unsigned().nullable().after('previous_storage_per_seat_gb');
      table.decimal('proration_ratio', 5, 4).nullable().after('previous_plan_id');
      table.decimal('proration_amount', 12, 2).nullable().after('proration_ratio');
    });
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasChangeType = await knex.schema.hasColumn('subscription_payment_history', 'change_type');
  if (hasChangeType) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table.dropColumn('proration_amount');
      table.dropColumn('proration_ratio');
      table.dropColumn('previous_plan_id');
      table.dropColumn('previous_storage_per_seat_gb');
      table.dropColumn('previous_seat_count');
      table.dropColumn('change_type');
    });
  }
};
