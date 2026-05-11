/**
 * Migration: Create delivery phase tables for sales project delivery process
 * Date: 2026-03-05 10:00:00
 * Description: Adds project_delivery_phase, project_delivery_phase_outputs,
 *   project_delivery_phase_checklist, project_delivery_phase_transitions
 */

export const up = async function (knex) {
    if (await knex.schema.hasTable('project_delivery_phase')) return;

    await knex.schema.createTable('project_delivery_phase', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable().unique();
        table.string('current_stage', 20).notNullable().defaultTo('pre_poc');
        table.dateTime('pre_poc_entered_at').nullable();
        table.dateTime('poc_entered_at').nullable();
        table.dateTime('pre_prod_entered_at').nullable();
        table.dateTime('prod_entered_at').nullable();
        table.dateTime('pre_poc_updated_at').nullable();
        table.dateTime('poc_updated_at').nullable();
        table.dateTime('pre_prod_updated_at').nullable();
        table.dateTime('prod_updated_at').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.index('project_id', 'idx_project_delivery_phase_project_id');
        table.index('current_stage', 'idx_project_delivery_phase_current_stage');
    });

    await knex.schema.createTable('project_delivery_phase_outputs', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('stage', 20).notNullable();
        table.string('output_key', 64).notNullable();
        table.text('content_text', 'longtext').nullable();
        table.json('content_json').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.unique(['project_id', 'stage', 'output_key'], 'uq_delivery_phase_outputs_project_stage_key');
        table.index(['project_id', 'stage'], 'idx_delivery_phase_outputs_project_stage');
    });

    await knex.schema.createTable('project_delivery_phase_checklist', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('stage', 20).notNullable();
        table.integer('sort_order').notNullable().defaultTo(0);
        table.string('title', 512).notNullable();
        table.boolean('is_required').defaultTo(true);
        table.boolean('is_completed').defaultTo(false);
        table.dateTime('completed_at').nullable();
        table.text('note', 'longtext').nullable();
        table.boolean('is_system').defaultTo(true);
        table.integer('parent_id').unsigned().nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.index(['project_id', 'stage'], 'idx_delivery_phase_checklist_project_stage');
        table.index('sort_order', 'idx_delivery_phase_checklist_sort_order');
    });

    await knex.schema.createTable('project_delivery_phase_transitions', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('from_stage', 20).nullable();
        table.string('to_stage', 20).notNullable();
        table.integer('user_id').nullable();
        table.string('note', 512).nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.index(['project_id', 'created_at'], 'idx_delivery_phase_transitions_project_created');
    });
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('project_delivery_phase_transitions');
    await knex.schema.dropTableIfExists('project_delivery_phase_checklist');
    await knex.schema.dropTableIfExists('project_delivery_phase_outputs');
    await knex.schema.dropTableIfExists('project_delivery_phase');
};
