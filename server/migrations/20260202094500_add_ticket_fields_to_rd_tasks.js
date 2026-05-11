/**
 * Migration: Add ticket_ids and ticket_titles to rd_tasks table
 * Date: 2026-02-02 09:45:00
 * Description: Support connecting tickets to R&D tasks for better traceability.
 *              Adds JSON fields to store linked ticket IDs and their titles for display purposes.
 */

export const up = async function (knex) {
    const hasTicketIds = await knex.schema.hasColumn('rd_tasks', 'ticket_ids');
    if (!hasTicketIds) {
        await knex.schema.table('rd_tasks', function (table) {
            table.json('ticket_ids').nullable().comment('Array of linked ticket IDs');
            table.json('ticket_titles').nullable().comment('Array of linked ticket titles');
        });
    }
};

export const down = function (knex) {
    return knex.schema.table('rd_tasks', function (table) {
        table.dropColumn('ticket_ids');
        table.dropColumn('ticket_titles');
    });
};
