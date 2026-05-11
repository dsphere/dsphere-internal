/**
 * Migration: Add priority and status to product_iterations
 * Date: 2026-02-13 12:27:00
 * Description: Add priority and status fields to product_iterations table
 */

export const up = async function (knex) {
    const hasPriority = await knex.schema.hasColumn('product_iterations', 'priority');
    const hasStatus = await knex.schema.hasColumn('product_iterations', 'status');

    await knex.schema.table('product_iterations', function (table) {
        if (!hasPriority) {
            table.string('priority', 50).defaultTo('Medium').comment('Priority: Low, Medium, High, Critical');
        }
        if (!hasStatus) {
            table.string('status', 50).defaultTo('Pending').comment('Status: Pending, In Progress, Completed, Cancelled');
        }
    });
};

export const down = function (knex) {
    return knex.schema.table('product_iterations', function (table) {
        table.dropColumn('priority');
        table.dropColumn('status');
    });
};
