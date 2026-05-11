/**
 * Migration: Add PendingRelease to iteration status values
 * Date: 2026-03-16 18:00:00
 * Description: product_iterations.status is varchar(50), no DDL change needed.
 *   Adds PendingRelease (待发布) as a valid status value alongside:
 *   NotStarted, InProgress, Paused, Completed, Closed.
 *   This migration updates the column comment to document the new value.
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('product_iterations', 'status');
    if (hasColumn) {
        await knex.schema.alterTable('product_iterations', (table) => {
            table
                .string('status', 50)
                .defaultTo('NotStarted')
                .comment('NotStarted | InProgress | Paused | PendingRelease | Completed | Closed')
                .alter();
        });
    }
};

export const down = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('product_iterations', 'status');
    if (hasColumn) {
        await knex.schema.alterTable('product_iterations', (table) => {
            table
                .string('status', 50)
                .defaultTo('NotStarted')
                .comment('NotStarted | InProgress | Paused | Completed | Closed')
                .alter();
        });
    }
};
