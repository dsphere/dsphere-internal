/**
 * Migration: add database_name to deployment_resources
 * Date: 2026-02-15 14:00:00
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_resources');
    if (!hasTable) return;

    const hasDatabaseName = await knex.schema.hasColumn('deployment_resources', 'database_name');
    if (!hasDatabaseName) {
        await knex.schema.alterTable('deployment_resources', (table) => {
            table.string('database_name', 255).nullable();
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_resources');
    if (!hasTable) return;

    const hasDatabaseName = await knex.schema.hasColumn('deployment_resources', 'database_name');
    if (hasDatabaseName) {
        await knex.schema.alterTable('deployment_resources', (table) => {
            table.dropColumn('database_name');
        });
    }
};
