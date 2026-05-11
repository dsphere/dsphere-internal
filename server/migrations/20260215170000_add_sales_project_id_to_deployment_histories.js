/**
 * Migration: Add sales_project_id to deployment_histories table
 * Date: 2026-02-15 17:00:00
 * Description: Link deployment history to sales project
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('deployment_histories', 'sales_project_id');
    if (!hasColumn) {
        await knex.schema.alterTable('deployment_histories', (table) => {
            table.integer('sales_project_id').nullable().after('customer_id');
        });
    }

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.index(['sales_project_id'], 'idx_deployment_histories_sales_project_id');
    }).catch(() => {});

    await knex.schema.alterTable('deployment_histories', (table) => {
        table
            .foreign('sales_project_id', 'deployment_histories_ibfk_3')
            .references('id')
            .inTable('projects')
            .onDelete('SET NULL');
    }).catch(() => {});
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;
    const hasColumn = await knex.schema.hasColumn('deployment_histories', 'sales_project_id');
    if (!hasColumn) return;

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.dropForeign(['sales_project_id'], 'deployment_histories_ibfk_3');
    }).catch(() => {});

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.dropIndex(['sales_project_id'], 'idx_deployment_histories_sales_project_id');
    }).catch(() => {});

    await knex.schema.alterTable('deployment_histories', (table) => {
        table.dropColumn('sales_project_id');
    });
};
