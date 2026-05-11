/**
 * Migration: Iteration status enum values
 * Date: 2026-03-05 12:00:00
 * Description: Update product_iterations.status to use new enum values:
 *   NotStarted (未开始), InProgress (进行中), Paused (暂停), Completed (完成), Closed (关闭).
 *   Migrate old values: Pending -> NotStarted, In Progress -> InProgress,
 *   Completed -> Completed, Cancelled -> Closed. Default to NotStarted.
 */

export const up = async function (knex) {
    await knex('product_iterations')
        .where('status', 'Pending')
        .orWhereNull('status')
        .update({ status: 'NotStarted' });
    await knex('product_iterations').where('status', 'In Progress').update({ status: 'InProgress' });
    await knex('product_iterations').where('status', 'Cancelled').update({ status: 'Closed' });
    await knex.schema.alterTable('product_iterations', (table) => {
        table.string('status', 50).defaultTo('NotStarted').alter();
    });
};

export const down = async function (knex) {
    await knex.schema.alterTable('product_iterations', (table) => {
        table.string('status', 50).defaultTo('Pending').alter();
    });
    await knex('product_iterations').where('status', 'NotStarted').update({ status: 'Pending' });
    await knex('product_iterations').where('status', 'InProgress').update({ status: 'In Progress' });
    await knex('product_iterations').where('status', 'Paused').update({ status: 'In Progress' });
    await knex('product_iterations').where('status', 'Closed').update({ status: 'Cancelled' });
};
