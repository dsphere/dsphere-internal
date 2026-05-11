/**
 * Migration: Add status to deployment_histories table
 * Date: 2026-02-15 18:00:00
 * Description: Adds deployment status (In Progress, Canceled, Completed)
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('deployment_histories', 'status');
    if (!hasColumn) {
        await knex.schema.alterTable('deployment_histories', (table) => {
            table.string('status', 30).notNullable().defaultTo('In Progress').after('environment');
        });
    }

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.index(['status'], 'idx_deployment_histories_status');
    }).catch(() => {});
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('deployment_histories', 'status');
    if (!hasColumn) return;

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.dropIndex(['status'], 'idx_deployment_histories_status');
    }).catch(() => {});

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.dropColumn('status');
    });
};
