/**
 * Migration: Create product_iterations table
 * Date: 2026-02-10 13:25:00
 * Description: Create table to manage product iterations for R&D projects.
 *              Supports iteration planning with customers, dates, team members, and goals.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_iterations');
    if (!hasTable) {
        await knex.schema.createTable('product_iterations', function (table) {
            table.string('id', 36).primary().comment('UUID primary key');
            table.string('project_id', 36).notNullable().comment('Reference to rd_projects');
            table.string('name', 255).notNullable().comment('Iteration name');
            table.json('customer_ids').nullable().comment('Array of customer IDs');
            table.json('customer_names').nullable().comment('Array of customer names for display');
            table.date('start_date').nullable().comment('Iteration start date');
            table.date('end_date').nullable().comment('Iteration end date');
            table.json('member_ids').nullable().comment('Array of involved member IDs');
            table.json('member_names').nullable().comment('Array of member names for display');
            table.text('goal_description').nullable().comment('Iteration goal description (HTML)');
            table.string('created_by', 36).nullable().comment('User ID who created this iteration');
            table.string('created_by_name', 255).nullable().comment('Name of creator for display');
            table.timestamp('created_at').defaultTo(knex.fn.now()).comment('Creation timestamp');
            table.timestamp('updated_at').defaultTo(knex.fn.now()).comment('Last update timestamp');

            // Indexes
            table.index('project_id', 'idx_iterations_project_id');
            table.index('created_at', 'idx_iterations_created_at');
        });
    }
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('product_iterations');
};
