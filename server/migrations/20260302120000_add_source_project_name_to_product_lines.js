/**
 * Add source_project_name to product_lines for linking source-code project naming.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'source_project_name');
    if (hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.string('source_project_name', 255).nullable();
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'source_project_name');
    if (!hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.dropColumn('source_project_name');
    });
};
