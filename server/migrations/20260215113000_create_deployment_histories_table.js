/**
 * Migration: Create deployment_histories table
 * Date: 2026-02-15 11:30:00
 * Description: Adds global deployment history records for sales projects deployment tab
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (hasTable) return;

    return knex.schema.createTable('deployment_histories', function (table) {
        table.increments('id').primary();
        table.integer('customer_id').notNullable();
        table.string('product_line_id', 36).notNullable();
        table.enum('environment', ['Customer_IDC', 'Dsphere_Cloud']).notNullable().defaultTo('Customer_IDC');
        table.date('date').notNullable();
        table.json('member_ids');
        table.text('description', 'longtext').nullable();
        table.text('resources', 'longtext').nullable();
        table.text('credentials', 'longtext').nullable();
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

        table.index('date', 'idx_deployment_histories_date');
        table.index('customer_id', 'idx_deployment_histories_customer_id');
        table.index('product_line_id', 'idx_deployment_histories_product_line_id');
        table.index('environment', 'idx_deployment_histories_environment');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('deployment_histories');
};
