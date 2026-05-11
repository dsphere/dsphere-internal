/**
 * Migration: Add product_requirement_ids to tickets table
 * Date: 2026-02-14 15:25:00
 * Description: Add product_requirement_ids JSON column to tickets table to enable bidirectional linking between tickets and product requirements
 */

export const up = function (knex) {
    return knex.schema.table('tickets', function (table) {
        table.json('product_requirement_ids').nullable().comment('Array of linked product requirement IDs');
    });
};

export const down = function (knex) {
    return knex.schema.table('tickets', function (table) {
        table.dropColumn('product_requirement_ids');
    });
};
