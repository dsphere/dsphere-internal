/**
 * Migration: Drop legacy deployment_records table
 * Date: 2026-02-15 19:00:00
 * Description: Remove legacy deployment records in favor of deployment_histories
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_records');
    if (!hasTable) return;
    await knex.schema.dropTableIfExists('deployment_records');
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_records');
    if (hasTable) return;

    await knex.schema.createTable('deployment_records', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.enum('environment', ['Customized_IDC', 'Aliyun', 'AWS', 'Tencent_Cloud', 'Baidu_Cloud']).notNullable();
        table.date('date').nullable();
        table.json('members').nullable();
        table.text('comments', 'longtext').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.index('project_id', 'idx_deployment_records_project_id');
        table.index('environment', 'idx_deployment_records_environment');
        table.index('date', 'idx_deployment_records_date');
    });
};
