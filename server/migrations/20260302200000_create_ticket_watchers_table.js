/**
 * Migration: Create ticket_watchers table
 * Date: 2026-03-02
 * Description:
 * - Add ticket_watchers junction table for many-to-many ticket-user watching.
 * - Watchers receive notifications on any ticket change.
 * - Ticket creator is auto-added as a watcher on creation (handled in app code).
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('ticket_watchers');
    if (!hasTable) {
        await knex.schema.createTable('ticket_watchers', (table) => {
            table.increments('id').primary();
            table.integer('ticket_id').notNullable();
            table.integer('user_id').notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.unique(['ticket_id', 'user_id'], { indexName: 'uq_ticket_watchers_ticket_user' });
            table.index(['user_id'], 'idx_ticket_watchers_user');

            table.foreign('ticket_id').references('id').inTable('tickets').onDelete('CASCADE');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('ticket_watchers');
};
