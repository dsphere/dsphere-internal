/**
 * Migration: Remove product_requirement_ids from tickets table
 * Date: 2026-02-14 15:27:00
 * Description: Remove product_requirement_ids column from tickets table since we're using ticket_requirements table instead
 */

export const up = function (knex) {
    return knex.schema.table('tickets', function (table) {
        table.dropColumn('product_requirement_ids');
    });
};

export const down = function (knex) {
    return knex.schema.table('tickets', function (table) {
        table.json('product_requirement_ids').nullable().comment('Array of linked product requirement IDs');
    });
};
