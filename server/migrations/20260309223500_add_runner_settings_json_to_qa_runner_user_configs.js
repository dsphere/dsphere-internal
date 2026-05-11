/**
 * Store dsphere-cli runtime settings in backend config.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (!hasTable) return;
    const hasColumn = await knex.schema.hasColumn('qa_runner_user_configs', 'runner_settings_json');
    if (hasColumn) return;
    await knex.schema.alterTable('qa_runner_user_configs', (table) => {
        table.text('runner_settings_json', 'longtext').nullable().after('user_role');
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (!hasTable) return;
    const hasColumn = await knex.schema.hasColumn('qa_runner_user_configs', 'runner_settings_json');
    if (!hasColumn) return;
    await knex.schema.alterTable('qa_runner_user_configs', (table) => {
        table.dropColumn('runner_settings_json');
    });
};
