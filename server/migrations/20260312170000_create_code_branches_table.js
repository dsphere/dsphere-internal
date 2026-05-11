/**
 * Migration: Create code_branches table
 * Centralized registry for frontend/backend/extension code branches,
 * referenced by release forms and other modules.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('code_branches');
    if (hasTable) return;

    return knex.schema.createTable('code_branches', function (table) {
        table.increments('id').primary();
        table.enum('repo_type', ['Frontend', 'Backend', 'Extension']).notNullable();
        table.string('repo_name', 200).notNullable();
        table.string('branch_name', 255).notNullable();
        table.enum('status', ['Active', 'Merged', 'Stale']).notNullable().defaultTo('Active');
        table.string('gitlab_url', 1000).nullable();
        table.text('description').nullable();
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');

        table.index('repo_type', 'idx_code_branches_repo_type');
        table.index('status', 'idx_code_branches_status');
        table.index('branch_name', 'idx_code_branches_branch_name');
        table.index('created_by', 'idx_code_branches_created_by');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('code_branches');
};
