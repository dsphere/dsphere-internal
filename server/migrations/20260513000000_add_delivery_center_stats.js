/**
 * Migration: Add delivery_center_stats table for dashboard metrics
 *
 * Stores daily aggregated metrics for the delivery center dashboard:
 * POC in progress count, delivering count, pending items, completed count,
 * maintenance count, and license expiring count (within 30 days).
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('delivery_center_stats');
    if (exists) return;

    await knex.schema.createTable('delivery_center_stats', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.date('stat_date').notNullable();
        table.integer('poc_in_progress').notNullable().defaultTo(0);
        table.integer('delivering').notNullable().defaultTo(0);
        table.integer('pending_count').notNullable().defaultTo(0);
        table.integer('completed').notNullable().defaultTo(0);
        table.integer('maintenance').notNullable().defaultTo(0);
        table.integer('license_expiring').notNullable().defaultTo(0);
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['tenant_id', 'stat_date'], { indexName: 'uq_delivery_center_stats_tenant_date' });
        table.index(['tenant_id'], 'idx_delivery_center_stats_tenant_id');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('delivery_center_stats');
};