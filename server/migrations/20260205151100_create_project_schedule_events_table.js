/**
 * Migration: Create project_schedule_events table
 * Date: 2026-02-05 15:11:00
 * Description: Adds project_schedule_events table for calendar scheduling and project milestones
 */

export const up = function (knex) {
    return knex.schema.createTable('project_schedule_events', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('title', 255).notNullable();
        table.enum('type', [
            'Meeting',
            'Milestone',
            'Deadline',
            'Deployment',
            'Other'
        ]).notNullable().defaultTo('Other');
        table.date('start_date').notNullable();
        table.date('end_date').nullable();
        table.text('description', 'longtext').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        // Foreign key
        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');

        // Indexes
        table.index('project_id', 'idx_project_schedule_events_project_id');
        table.index('type', 'idx_project_schedule_events_type');
        table.index('start_date', 'idx_project_schedule_events_start_date');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('project_schedule_events');
};
