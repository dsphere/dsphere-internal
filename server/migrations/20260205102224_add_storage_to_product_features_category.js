/**
 * Migration: 20260205102224_add_storage_to_product_features_category
 * Date: 2026-02-05 10:22:24
 * Description: Add 'Storage' to the allowed values of the 'category' enum column in the 'product_features' table.
 */

export const up = function (knex) {
    return knex.schema.alterTable('product_features', function (table) {
        // Modify the column to include 'Storage' in the enum
        // Note: Knex abstractions for enum modification can be db-specific.
        // For MySQL, we often drop and recreate or use a raw query if alter() isn't sufficient.
        // However, table.enu().alter() is the standard Knex attempt.
        table.enu('category', ['Functionality', 'Service', 'Storage']).defaultTo('Functionality').alter();
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('product_features', function (table) {
        // Revert back to original enum values
        // WARNING: This will fail if there are rows with 'Storage' value.
        table.enu('category', ['Functionality', 'Service']).defaultTo('Functionality').alter();
    });
};
