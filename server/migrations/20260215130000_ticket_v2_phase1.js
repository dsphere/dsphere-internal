/**
 * Migration: Ticket V2 phase 1 (additive)
 * Date: 2026-02-15
 * Description:
 * - Add SLA/triage/workflow fields to tickets
 * - Add optimistic version column
 * - Add ticket_events audit timeline table
 */

export const up = async function (knex) {
    const hasTickets = await knex.schema.hasTable('tickets');
    if (hasTickets) {
        const addColumnIfMissing = async (name, cb) => {
            const exists = await knex.schema.hasColumn('tickets', name);
            if (!exists) {
                await knex.schema.alterTable('tickets', cb);
            }
        };

        await addColumnIfMissing('impact', (table) => table.string('impact', 20).nullable());
        await addColumnIfMissing('urgency', (table) => table.string('urgency', 20).nullable());
        await addColumnIfMissing('environment', (table) => table.string('environment', 30).nullable());
        await addColumnIfMissing('product_module', (table) => table.string('product_module', 100).nullable());
        await addColumnIfMissing('root_cause', (table) => table.text('root_cause').nullable());
        await addColumnIfMissing('resolution_summary', (table) => table.text('resolution_summary').nullable());
        await addColumnIfMissing('pending_customer_since', (table) => table.timestamp('pending_customer_since').nullable());
        await addColumnIfMissing('first_responded_at', (table) => table.timestamp('first_responded_at').nullable());
        await addColumnIfMissing('first_response_due_at', (table) => table.timestamp('first_response_due_at').nullable());
        await addColumnIfMissing('resolution_due_at', (table) => table.timestamp('resolution_due_at').nullable());
        await addColumnIfMissing('reopened_count', (table) => table.integer('reopened_count').defaultTo(0));
        await addColumnIfMissing('version', (table) => table.integer('version').defaultTo(1));
    }

    const hasTicketEvents = await knex.schema.hasTable('ticket_events');
    if (!hasTicketEvents) {
        await knex.schema.createTable('ticket_events', (table) => {
            table.increments('id').primary();
            table.integer('ticket_id').notNullable();
            table.string('event_type', 50).notNullable();
            table.integer('actor_id').nullable();
            table.json('payload').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['ticket_id', 'created_at'], 'idx_ticket_events_ticket_created');
            table.index(['event_type'], 'idx_ticket_events_type');
            table.index(['actor_id'], 'idx_ticket_events_actor');

            table.foreign('ticket_id').references('id').inTable('tickets').onDelete('CASCADE');
            table.foreign('actor_id').references('id').inTable('users').onDelete('SET NULL');
        });
    }
};

export const down = async function (knex) {
    const hasTicketEvents = await knex.schema.hasTable('ticket_events');
    if (hasTicketEvents) {
        await knex.schema.dropTable('ticket_events');
    }

    const hasTickets = await knex.schema.hasTable('tickets');
    if (hasTickets) {
        const dropColumnIfExists = async (name) => {
            const exists = await knex.schema.hasColumn('tickets', name);
            if (exists) {
                await knex.schema.alterTable('tickets', (table) => {
                    table.dropColumn(name);
                });
            }
        };

        await dropColumnIfExists('impact');
        await dropColumnIfExists('urgency');
        await dropColumnIfExists('environment');
        await dropColumnIfExists('product_module');
        await dropColumnIfExists('root_cause');
        await dropColumnIfExists('resolution_summary');
        await dropColumnIfExists('pending_customer_since');
        await dropColumnIfExists('first_responded_at');
        await dropColumnIfExists('first_response_due_at');
        await dropColumnIfExists('resolution_due_at');
        await dropColumnIfExists('reopened_count');
        await dropColumnIfExists('version');
    }
};
