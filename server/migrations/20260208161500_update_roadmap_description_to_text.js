/**
 * Migration: Update Product Description to TEXT
 * Date: 2026-02-08 16:15:00
 * Description: Changes the description column in product_roadmaps table from VARCHAR(1000) to TEXT.
 */

export const up = function (knex) {
    return knex.schema.alterTable('product_roadmaps', function (table) {
        table.text('description').alter();
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('product_roadmaps', function (table) {
        table.string('description', 1000).alter();
    });
};
