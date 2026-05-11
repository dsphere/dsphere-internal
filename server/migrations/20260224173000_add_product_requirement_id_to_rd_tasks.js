export const up = async (knex) => {
    const hasProductRequirementId = await knex.schema.hasColumn('rd_tasks', 'product_requirement_id');

    if (!hasProductRequirementId) {
        await knex.schema.table('rd_tasks', (table) => {
            table.string('product_requirement_id', 36).nullable().after('product_line_id');
            table.index('product_requirement_id', 'idx_rd_tasks_product_requirement_id');
        });
    }
};

export const down = async (knex) => {
    const hasProductRequirementId = await knex.schema.hasColumn('rd_tasks', 'product_requirement_id');
    if (hasProductRequirementId) {
        await knex.schema.table('rd_tasks', (table) => {
            table.dropIndex('product_requirement_id', 'idx_rd_tasks_product_requirement_id');
            table.dropColumn('product_requirement_id');
        });
    }
};
