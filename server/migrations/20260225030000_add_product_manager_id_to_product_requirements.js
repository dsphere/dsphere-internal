export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('product_requirements');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_requirements', 'product_manager_id');
    if (!hasColumn) {
        await knex.schema.alterTable('product_requirements', (table) => {
            table.integer('product_manager_id').nullable().index('product_requirements_product_manager_id_index');
        });
    }
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('product_requirements');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('product_requirements', 'product_manager_id');
    if (hasColumn) {
        await knex.schema.alterTable('product_requirements', (table) => {
            table.dropColumn('product_manager_id');
        });
    }
};
