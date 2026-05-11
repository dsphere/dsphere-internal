/**
 * Migration: create rd_task_saved_views table
 * Why: persist per-user RD task filter/search/sort views per project in DB.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('rd_task_saved_views');
    if (hasTable) {
        // Recover safely if a previous failed run created a partial table.
        await knex.schema.dropTable('rd_task_saved_views');
    }

    await knex.schema.createTable('rd_task_saved_views', function (table) {
        table.charset('utf8mb4');
        table.collate('utf8mb4_unicode_ci');
        table.integer('user_id').notNullable();
        // Must match rd_projects.id exactly for FK compatibility.
        table.specificType('project_id', 'varchar(36) COLLATE utf8mb4_unicode_ci').notNullable();
        table.string('view_id', 64).notNullable();
        table.string('name', 120).notNullable();
        table.json('filters').notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.primary(['user_id', 'project_id', 'view_id']);
        table.index(['user_id', 'project_id'], 'idx_rd_task_saved_views_user_project');
        table
            .foreign('project_id', 'rd_task_saved_views_ibfk_1')
            .references('id')
            .inTable('rd_projects')
            .onDelete('CASCADE');
        table
            .foreign('user_id', 'rd_task_saved_views_ibfk_2')
            .references('id')
            .inTable('users')
            .onDelete('CASCADE');
    });
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('rd_task_saved_views');
};

