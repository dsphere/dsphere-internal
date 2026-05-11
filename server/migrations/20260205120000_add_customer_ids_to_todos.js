/**
 * Migration: Add customer_ids to todos
 * Date: 2026-02-05 12:00:00
 * Description: Adds a JSON column to link multiple customers to a task (todo)
 */

export const up = function (knex) {
    return knex.schema.table('todos', function (table) {
        table.json('customer_ids').nullable();
    });
};

export const down = function (knex) {
    return knex.schema.table('todos', function (table) {
        table.dropColumn('customer_ids');
    });
};
