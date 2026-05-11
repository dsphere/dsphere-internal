/**
 * Add source_page_urls JSON column for product line API requests.
 * Stores frontend page URL list that triggers each API request.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_line_api_requests');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_line_api_requests', 'source_page_urls');
    if (hasColumn) return;

    await knex.schema.alterTable('product_line_api_requests', (table) => {
        table.json('source_page_urls').nullable();
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_line_api_requests');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_line_api_requests', 'source_page_urls');
    if (!hasColumn) return;

    await knex.schema.alterTable('product_line_api_requests', (table) => {
        table.dropColumn('source_page_urls');
    });
};
