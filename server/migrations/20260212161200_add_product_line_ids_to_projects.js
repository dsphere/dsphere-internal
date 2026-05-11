/**
 * Migration: Add product_line_ids to projects table
 * Date: 2026-02-12
 * Description: Adds a JSON field to store multiple product line IDs associated with a sales project
 */

export const up = function (knex) {
    return knex.schema.table('projects', function (table) {
        table.json('product_line_ids').nullable().after('members');
    });
};

export const down = function (knex) {
    return knex.schema.table('projects', function (table) {
        table.dropColumn('product_line_ids');
    });
};
