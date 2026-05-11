/**
 * Tracks HR manual balance adjustments separately so yearly generation
 * can update the rule-based base without wiping admin adjustments.
 * Must run after 20260327100000_create_leave_management_tables.
 *
 * @param { import("knex").Knex } knex
 */
export async function up(knex) {
  const hasTable = await knex.schema.hasTable('leave_entitlements');
  if (!hasTable) return;
  const hasCol = await knex.schema.hasColumn('leave_entitlements', 'manual_adjustment_amount');
  if (hasCol) return;
  await knex.schema.alterTable('leave_entitlements', (table) => {
    table.decimal('manual_adjustment_amount', 8, 2).notNullable().defaultTo(0);
  });
}

export async function down(knex) {
  const hasTable = await knex.schema.hasTable('leave_entitlements');
  if (!hasTable) return;
  const hasCol = await knex.schema.hasColumn('leave_entitlements', 'manual_adjustment_amount');
  if (!hasCol) return;
  await knex.schema.alterTable('leave_entitlements', (table) => {
    table.dropColumn('manual_adjustment_amount');
  });
}
