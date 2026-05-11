/**
 * Live log buffer for web CLI relay: runner appends chunks while job is running; UI polls status.
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('runner_web_cli_relay_jobs');
    if (!hasTable) return;
    const hasCol = await knex.schema.hasColumn('runner_web_cli_relay_jobs', 'running_log');
    if (hasCol) return;
    await knex.schema.alterTable('runner_web_cli_relay_jobs', (table) => {
        table.specificType('running_log', 'LONGTEXT').nullable();
    });
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('runner_web_cli_relay_jobs');
    if (!hasTable) return;
    const hasCol = await knex.schema.hasColumn('runner_web_cli_relay_jobs', 'running_log');
    if (!hasCol) return;
    await knex.schema.alterTable('runner_web_cli_relay_jobs', (table) => {
        table.dropColumn('running_log');
    });
}
