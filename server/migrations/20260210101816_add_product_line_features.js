/**
 * Migration: Add product line fields and create product features table
 * Date: 2026-02-10 10:18:16
 * Description: 
 * - Add logo_url and website fields to existing product_lines table
 * - Create product_line_features table for managing product features
 */

export const up = function (knex) {
    return knex.schema
        // Add new fields to existing product_lines table
        .table('product_lines', function (table) {
            table.string('logo_url', 500).nullable().comment('Product logo URL');
            table.string('website', 500).nullable().comment('Product website URL');
        })
        // Create product_line_features table
        .createTableIfNotExists('product_line_features', function (table) {
            table.increments('id').primary();
            table.string('product_line_id', 36).notNullable().comment('Product line ID');
            table.string('page_menu', 255).notNullable().comment('Product page/menu name');
            table.string('feature_name', 255).notNullable().comment('Feature name');
            table.text('feature_description').nullable().comment('Feature description');
            table.integer('sort_order').defaultTo(0).comment('Display order');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            // Indexes
            table.index('product_line_id', 'idx_product_features_product_line_id');
            table.index('page_menu', 'idx_product_features_page_menu');

            // Foreign key
            table.foreign('product_line_id', 'product_line_features_ibfk_1')
                .references('id')
                .inTable('product_lines')
                .onDelete('CASCADE')
                .onUpdate('CASCADE');
        });
};

export const down = function (knex) {
    return knex.schema
        .dropTableIfExists('product_line_features')
        .table('product_lines', function (table) {
            table.dropColumn('logo_url');
            table.dropColumn('website');
        });
};
