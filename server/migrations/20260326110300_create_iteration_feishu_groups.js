/**
 * Migration: Create iteration_feishu_groups table
 * Binds a product iteration (product_iterations.id) to a Feishu group chat (PRD 057).
 * One iteration ↔ one Feishu group; mirrors ticket_feishu_groups pattern.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('iteration_feishu_groups');
    if (hasTable) return;

    await knex.schema.createTable('iteration_feishu_groups', function (table) {
        table.increments('id').primary();
        table.string('iteration_id', 36).notNullable();
        table.string('feishu_group_id', 64).notNullable();
        table.string('group_name', 255).notNullable();
        table.string('group_url', 512).nullable();
        table.boolean('automation_enabled').notNullable().defaultTo(true);
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['iteration_id'], 'uk_iteration_feishu_groups_iteration');
        table.index(['feishu_group_id'], 'idx_iteration_feishu_group_id');
        table.index(['created_by'], 'idx_iteration_feishu_created_by');

        table.foreign('iteration_id')
            .references('id')
            .inTable('product_iterations')
            .onDelete('CASCADE');
        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('iteration_feishu_groups');
};
