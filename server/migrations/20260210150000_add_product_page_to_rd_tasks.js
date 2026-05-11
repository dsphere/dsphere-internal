/**
 * Migration: Add product_page to rd_tasks
 * Date: 2026-02-10
 * Description: Add product_page field to rd_tasks table
 */

export const up = async (knex) => {
    const hasProductPage = await knex.schema.hasColumn('rd_tasks', 'product_page');

    if (!hasProductPage) {
        await knex.schema.table('rd_tasks', (table) => {
            // Add after product_line_id if it exists, otherwise default
            // Since we ensured product_line_id exists in the previous migration (20260210142300),
            // it is safe to reference it here if we assume chronological execution.
            table.string('product_page', 255).nullable().after('product_line_id');
        });
    }
};

export const down = async (knex) => {
    const hasProductPage = await knex.schema.hasColumn('rd_tasks', 'product_page');
    if (hasProductPage) {
        await knex.schema.table('rd_tasks', (table) => {
            table.dropColumn('product_page');
        });
    }
};
