/**
 * Migration: Add product_line_ids and customer_requirements to product_iterations
 * Date: 2026-02-13 12:14:00
 * Description: Add product_line_ids and customer_requirements fields to product_iterations table
 */

export const up = async function (knex) {
    const hasProductLineIds = await knex.schema.hasColumn('product_iterations', 'product_line_ids');
    const hasCustomerRequirements = await knex.schema.hasColumn('product_iterations', 'customer_requirements');

    await knex.schema.table('product_iterations', function (table) {
        if (!hasProductLineIds) {
            table.json('product_line_ids').nullable().comment('Array of product line IDs');
        }
        if (!hasCustomerRequirements) {
            table.text('customer_requirements').nullable().comment('Customer requirements description (HTML)');
        }
    });
};

export const down = function (knex) {
    return knex.schema.table('product_iterations', function (table) {
        table.dropColumn('product_line_ids');
        table.dropColumn('customer_requirements');
    });
};
