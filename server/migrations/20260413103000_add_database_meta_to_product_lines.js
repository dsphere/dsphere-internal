/**
 * Add dedicated database_meta JSON storage to product_lines.
 * This stores backend relational schema metadata used by QA automation workflows.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'database_meta');
    if (hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.json('database_meta').nullable();
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'database_meta');
    if (!hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.dropColumn('database_meta');
    });
};
