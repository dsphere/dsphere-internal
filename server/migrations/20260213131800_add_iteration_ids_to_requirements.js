/**
 * Migration: Add iteration_ids to product_requirements
 * Date: 2026-02-13 13:18:00
 * Description: Add bidirectional mapping between product requirements and iterations
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('product_requirements', 'iteration_ids');

    if (!hasColumn) {
        await knex.schema.table('product_requirements', function (table) {
            table.json('iteration_ids').comment('Array of iteration IDs that implement this requirement');
        });
    }
};

export const down = function (knex) {
    return knex.schema.table('product_requirements', function (table) {
        table.dropColumn('iteration_ids');
    });
};
