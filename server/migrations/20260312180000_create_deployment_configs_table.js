/**
 * Migration: Create deployment_configs table
 * Stores Nacos / Nginx long-text config files per environment,
 * referenced by release tickets.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_configs');
    if (hasTable) return;

    return knex.schema.createTable('deployment_configs', function (table) {
        table.increments('id').primary();
        table.enum('config_type', ['Nacos', 'Nginx']).notNullable();
        table.enum('environment', ['Test', 'UAT', 'Prod']).notNullable();
        table.string('config_name', 300).notNullable();
        table.enum('syntax_format', ['yaml', 'properties', 'json', 'nginx']).notNullable().defaultTo('yaml');
        table.longtext('content').notNullable();
        table.string('version', 100).nullable();
        table.enum('status', ['Active', 'Archived']).notNullable().defaultTo('Active');
        table.text('remarks').nullable();
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');

        table.index('config_type', 'idx_deploy_configs_config_type');
        table.index('environment', 'idx_deploy_configs_environment');
        table.index('status', 'idx_deploy_configs_status');
        table.index('created_by', 'idx_deploy_configs_created_by');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('deployment_configs');
};
