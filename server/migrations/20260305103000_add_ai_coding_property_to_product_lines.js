/**
 * Add ai_coding_property JSON storage to product_lines.
 * This holds synthesized and uploaded coding guidance for requirement-to-prompt conversion.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'ai_coding_property');
    if (hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.json('ai_coding_property').nullable();
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_lines', 'ai_coding_property');
    if (!hasColumn) return;

    await knex.schema.alterTable('product_lines', (table) => {
        table.dropColumn('ai_coding_property');
    });
};
