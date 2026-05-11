/**
 * Migration: Create Product Tables
 * Date: 2026-02-08 15:46:00
 * Description: Creates tables for product, features, meetings, and related entities.
 */

export const up = function (knex) {
    return knex.schema
        .createTable('product_lines', function (table) {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.text('description');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        })
        .createTable('product_roadmaps', function (table) {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.string('version', 50);
            table.string('product_line_id', 36).references('id').inTable('product_lines').onDelete('SET NULL');
            table.string('description', 1000); // Increased length or use text if supported, knex .text usually maps to TEXT
            table.enum('status', ['Planning', 'In Progress', 'Completed', 'On Hold', 'Cancelled']).defaultTo('Planning');
            table.enum('priority', ['Low', 'Medium', 'High', 'Critical']).defaultTo('Medium');
            table.date('start_date');
            table.date('end_date');
            table.integer('owner_id').references('id').inTable('users');
            table.integer('engineer_owner_id').references('id').inTable('users');
            table.integer('project_owner_id').references('id').inTable('users');
            table.json('tags');
            table.json('linked_ticket_ids');
            table.json('linked_rd_task_ids');
            table.json('attachments'); // For simple attachment URLs if needed, though usually separate table or generic attachments
            table.integer('created_by').references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('product_line_id');
            table.index('owner_id');
            table.index('status');
        })
        .createTable('roadmap_features', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('name', 255).notNullable();
            table.text('description');
            table.enum('status', ['Planned', 'In Progress', 'Completed', 'Delayed', 'Cancelled']).defaultTo('Planned');
            table.enum('priority', ['Low', 'Medium', 'High', 'Critical']).defaultTo('Medium');
            table.date('target_date');
            table.integer('assignee_id').references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('roadmap_id');
            table.index('assignee_id');
        })
        .createTable('roadmap_meetings', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.date('date').notNullable();
            table.json('attendees'); // Array of user IDs
            table.text('summary');
            table.text('decisions');
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index('roadmap_id');
        })
        .createTable('roadmap_knowledge_urls', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.string('url', 1000).notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index('roadmap_id');
        })
        .createTable('roadmap_tasks', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.enum('status', ['Pending', 'Completed']).defaultTo('Pending');
            table.integer('assigned_to').references('id').inTable('users');
            table.date('due_date');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('roadmap_id');
            table.index('assigned_to');
        });
};

export const down = function (knex) {
    return knex.schema
        .dropTableIfExists('roadmap_tasks')
        .dropTableIfExists('roadmap_knowledge_urls')
        .dropTableIfExists('roadmap_meetings')
        .dropTableIfExists('roadmap_features')
        .dropTableIfExists('product_roadmaps')
        .dropTableIfExists('product_lines');
};
