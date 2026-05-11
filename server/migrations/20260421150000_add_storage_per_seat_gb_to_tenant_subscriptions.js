/**
 * Adds storage_per_seat_gb to tenant_subscriptions.
 * Billable storage for pricing is max(actual usage, seat_count × storage_per_seat_gb) when per-seat GB > 0.
 */

export const up = async function up(knex) {
    await knex.schema.alterTable('tenant_subscriptions', (table) => {
        table.decimal('storage_per_seat_gb', 10, 2).notNullable().defaultTo(0).comment('GB per billed seat (committed pool)');
    });
};

export const down = async function down(knex) {
    await knex.schema.alterTable('tenant_subscriptions', (table) => {
        table.dropColumn('storage_per_seat_gb');
    });
};
