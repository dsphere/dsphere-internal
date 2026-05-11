/**
 * Migration: Add customer_ids to rd_projects
 * Date: 2026-02-12 13:57:00
 * Description: Add customer_ids field to rd_projects table to allow linking multiple customers to an R&D project
 */

export const up = function (knex) {
    return knex.schema.table('rd_projects', function (table) {
        table.json('customer_ids').nullable().after('members');
    });
};

export const down = function (knex) {
    return knex.schema.table('rd_projects', function (table) {
        table.dropColumn('customer_ids');
    });
};
