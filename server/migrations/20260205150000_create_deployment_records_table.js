/**
 * Migration: Create deployment_records table
 * Date: 2026-02-05 15:00:00
 * Description: Adds deployment_records table to track deployment environments and progress for sales projects
 */

export const up = function (knex) {
    return knex.schema.createTable('deployment_records', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.enum('environment', [
            'Customized_IDC',
            'Aliyun',
            'AWS',
            'Tencent_Cloud',
            'Baidu_Cloud'
        ]).notNullable();
        table.date('date').nullable();
        table.json('members').nullable();
        table.text('comments', 'longtext').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        // Foreign key
        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');

        // Indexes
        table.index('project_id', 'idx_deployment_records_project_id');
        table.index('environment', 'idx_deployment_records_environment');
        table.index('date', 'idx_deployment_records_date');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('deployment_records');
};
