/**
 * Migration: Add linked_task_ids to tickets table
 * Date: 2026-02-02 09:46:30
 * Description: Adds a JSON column to store linked R&D task IDs for efficient bidirectional ticket-task relationships.
 *              This enables O(1) lookups instead of O(n) filtering when displaying linked tasks in the ticket drawer.
 */

export const up = async function (knex) {
    const hasLinkedTaskIds = await knex.schema.hasColumn('tickets', 'linked_task_ids');
    if (!hasLinkedTaskIds) {
        await knex.schema.table('tickets', function (table) {
            table.json('linked_task_ids').nullable().comment('Array of linked R&D task IDs');
        });
    }
};

export const down = function (knex) {
    return knex.schema.table('tickets', function (table) {
        table.dropColumn('linked_task_ids');
    });
};
