/**
 * Migration: Create meeting_minutes table
 * Date: 2026-02-14 23:30:00
 * Description: Adds meeting_minutes table for project meeting records with attendees, contacts, summary, and todo items
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('meeting_minutes');
    if (hasTable) return;

    return knex.schema.createTable('meeting_minutes', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('subject', 255).notNullable();
        table.date('meeting_date').notNullable();
        table.json('attendee_member_ids');
        table.json('customer_contact_ids');
        table.text('summary', 'longtext');
        table.json('todo_items');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');

        table.index('project_id', 'idx_meeting_minutes_project_id');
        table.index('meeting_date', 'idx_meeting_minutes_meeting_date');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('meeting_minutes');
};
