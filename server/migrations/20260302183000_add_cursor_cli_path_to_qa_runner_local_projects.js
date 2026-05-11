/**
 * Add per-local-project cursor CLI absolute path override.
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
    if (!hasTable) return;
    const hasColumn = await knex.schema.hasColumn('qa_runner_local_projects', 'cursor_cli_path');
    if (hasColumn) return;
    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
        table.string('cursor_cli_path', 1024).nullable();
    });
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
    if (!hasTable) return;
    const hasColumn = await knex.schema.hasColumn('qa_runner_local_projects', 'cursor_cli_path');
    if (!hasColumn) return;
    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
        table.dropColumn('cursor_cli_path');
    });
}
