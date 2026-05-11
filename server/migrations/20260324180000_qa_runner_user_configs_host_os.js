/**
 * Per-user runner settings split by host OS (windows vs macos) for Technical Center / dsphere-cli.
 */

export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (!hasTable) return;

    if (!await knex.schema.hasColumn('qa_runner_user_configs', 'host_os')) {
        await knex.schema.alterTable('qa_runner_user_configs', (table) => {
            table.string('host_os', 16).notNullable().defaultTo('windows');
        });
    }

    await knex.raw('ALTER TABLE qa_runner_user_configs DROP INDEX uq_qa_runner_user_configs_user_id').catch(() => null);

    await knex.schema.alterTable('qa_runner_user_configs', (table) => {
        table.unique(['user_id', 'host_os'], { indexName: 'uq_qa_runner_user_configs_user_host_os' });
    }).catch(() => null);
};

export const down = async function down(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (!hasTable) return;

    await knex.schema.alterTable('qa_runner_user_configs', (table) => {
        table.dropUnique(['user_id', 'host_os'], 'uq_qa_runner_user_configs_user_host_os');
    }).catch(() => null);

    if (await knex.schema.hasColumn('qa_runner_user_configs', 'host_os')) {
        await knex('qa_runner_user_configs').whereNot({ host_os: 'windows' }).delete();
        await knex.schema.alterTable('qa_runner_user_configs', (table) => {
            table.dropColumn('host_os');
        });
    }

    await knex.schema.alterTable('qa_runner_user_configs', (table) => {
        table.unique(['user_id'], { indexName: 'uq_qa_runner_user_configs_user_id' });
    }).catch(() => null);
};
