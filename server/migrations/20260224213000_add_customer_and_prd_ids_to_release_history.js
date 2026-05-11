export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('release_history');
    if (!hasTable) return;

    const hasCustomerIds = await knex.schema.hasColumn('release_history', 'customer_ids');
    const hasPrdIds = await knex.schema.hasColumn('release_history', 'prd_ids');

    await knex.schema.alterTable('release_history', (table) => {
        if (!hasCustomerIds) {
            table.json('customer_ids').nullable().after('product_name');
        }
        if (!hasPrdIds) {
            table.json('prd_ids').nullable().after('prd_link');
        }
    });
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('release_history');
    if (!hasTable) return;

    const hasCustomerIds = await knex.schema.hasColumn('release_history', 'customer_ids');
    const hasPrdIds = await knex.schema.hasColumn('release_history', 'prd_ids');

    await knex.schema.alterTable('release_history', (table) => {
        if (hasCustomerIds) {
            table.dropColumn('customer_ids');
        }
        if (hasPrdIds) {
            table.dropColumn('prd_ids');
        }
    });
};
