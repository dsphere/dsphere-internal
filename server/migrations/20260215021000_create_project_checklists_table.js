/**
 * Migration: Create project_checklists table
 * Date: 2026-02-15 02:10:00
 * Description: Adds global checklist table for sales projects
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('project_checklists');
    if (hasTable) return;

    return knex.schema.createTable('project_checklists', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable().unique();
        table.text('requirements_description', 'longtext').nullable();
        table.json('product_line_ids');
        table.json('product_feature_ids');
        table.enum('deployment_mode', ['SaaS', 'Semi-SaaS', 'On-Premises']).nullable();
        table.integer('user_quantity');
        table.date('expected_delivery_date').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');

        table.index('project_id', 'idx_project_checklists_project_id');
        table.index('expected_delivery_date', 'idx_project_checklists_expected_delivery_date');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('project_checklists');
};
