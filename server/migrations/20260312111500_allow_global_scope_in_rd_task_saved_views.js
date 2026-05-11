/**
 * Allow global RD task saved views.
 * Why: projectId "__all__" is not a real rd_projects.id, so project_id FK blocks saving global views.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('rd_task_saved_views');
    if (!hasTable) return;

    const result = await knex.raw(`
        SELECT CONSTRAINT_NAME
        FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'rd_task_saved_views'
          AND COLUMN_NAME = 'project_id'
          AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    const rows = Array.isArray(result?.[0]) ? result[0] : (Array.isArray(result) ? result : []);
    const hasProjectFk = rows.some((row) => row.CONSTRAINT_NAME === 'rd_task_saved_views_ibfk_1');

    if (hasProjectFk) {
        await knex.schema.alterTable('rd_task_saved_views', (table) => {
            table.dropForeign('project_id', 'rd_task_saved_views_ibfk_1');
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('rd_task_saved_views');
    if (!hasTable) return;

    // Remove rows that cannot satisfy FK before restoring it.
    await knex.raw(`
        DELETE v
        FROM rd_task_saved_views v
        LEFT JOIN rd_projects p ON p.id = v.project_id
        WHERE p.id IS NULL
    `);

    const result = await knex.raw(`
        SELECT CONSTRAINT_NAME
        FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'rd_task_saved_views'
          AND COLUMN_NAME = 'project_id'
          AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    const rows = Array.isArray(result?.[0]) ? result[0] : (Array.isArray(result) ? result : []);
    const hasProjectFk = rows.some((row) => row.CONSTRAINT_NAME === 'rd_task_saved_views_ibfk_1');

    if (!hasProjectFk) {
        await knex.schema.alterTable('rd_task_saved_views', (table) => {
            table
                .foreign('project_id', 'rd_task_saved_views_ibfk_1')
                .references('id')
                .inTable('rd_projects')
                .onDelete('CASCADE');
        });
    }
};
