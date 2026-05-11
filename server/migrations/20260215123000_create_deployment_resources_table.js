/**
 * Migration: Create deployment_resources table
 * Date: 2026-02-15 12:30:00
 * Description: Stores deployment resources such as database/server/network
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_resources');
    if (hasTable) return;

    return knex.schema.createTable('deployment_resources', function (table) {
        table.increments('id').primary();
        table.integer('customer_id').notNullable();
        table.string('product_line_id', 36).notNullable();
        table.enum('environment', ['Customer_IDC', 'Dsphere_Cloud']).notNullable().defaultTo('Customer_IDC');
        table.string('resource_category', 100).notNullable();
        table.enum('required_level', ['Required', 'Optional']).notNullable().defaultTo('Required');
        table.text('category_purpose', 'longtext').nullable();
        table.integer('item_no').nullable();
        table.string('resource_type', 100).notNullable();
        table.string('quantity', 100).nullable();
        table.text('configuration', 'longtext').nullable();
        table.string('resource_name', 255).notNullable();
        table.text('usage_description', 'longtext').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('customer_id')
            .references('id')
            .inTable('customers')
            .onDelete('CASCADE');

        table.foreign('product_line_id')
            .references('id')
            .inTable('product_lines')
            .onDelete('CASCADE');

        table.index('customer_id', 'idx_deployment_resources_customer_id');
        table.index('product_line_id', 'idx_deployment_resources_product_line_id');
        table.index('environment', 'idx_deployment_resources_environment');
        table.index('resource_category', 'idx_deployment_resources_resource_category');
        table.index('resource_type', 'idx_deployment_resources_resource_type');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('deployment_resources');
};
