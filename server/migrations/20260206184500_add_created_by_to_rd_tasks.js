/**
 * Migration: Add created_by to rd_tasks
 * Date: 2026-02-06 18:45:00
 * Description: Add created_by field to rd_tasks table to track who created each task
 */

export const up = function (knex) {
    return knex.schema.table('rd_tasks', function (table) {
        table.integer('created_by').unsigned().nullable().after('assigned_to');
        table.index('created_by', 'idx_rd_tasks_created_by');
    });
};

export const down = function (knex) {
    return knex.schema.table('rd_tasks', function (table) {
        table.dropIndex('created_by', 'idx_rd_tasks_created_by');
        table.dropColumn('created_by');
    });
};
