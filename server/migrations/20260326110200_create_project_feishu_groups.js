/**
 * Migration: Create project_feishu_groups table
 * Binds a sales project (projects.id) to a Feishu group chat (PRD 055).
 * Mirrors ticket_feishu_groups pattern; one project ↔ one Feishu group.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('project_feishu_groups');
    if (hasTable) return;

    await knex.schema.createTable('project_feishu_groups', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('feishu_group_id', 64).notNullable();
        table.string('group_name', 255).notNullable();
        table.string('group_url', 512).nullable();
        table.boolean('automation_enabled').notNullable().defaultTo(true);
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['project_id'], 'uk_project_feishu_groups_project');
        table.index(['feishu_group_id'], 'idx_project_feishu_group_id');
        table.index(['created_by'], 'idx_project_feishu_created_by');

        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');
        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('project_feishu_groups');
};
