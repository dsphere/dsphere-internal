/**
 * Migration: Add requirement_ids to product_iterations
 * Date: 2026-02-13 12:14:00
 * Description: Add requirement_ids field to link iterations with product requirements
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('product_iterations', 'requirement_ids');
    if (!hasColumn) {
        await knex.schema.table('product_iterations', function (table) {
            table.json('requirement_ids').nullable().comment('Array of product requirement IDs');
        });
    }
};

export const down = function (knex) {
    return knex.schema.table('product_iterations', function (table) {
        table.dropColumn('requirement_ids');
    });
};
