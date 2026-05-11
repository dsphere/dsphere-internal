export const up = async function (knex) {
    const hasCol = await knex.schema.hasColumn('product_iterations', 'version');
    if (!hasCol) {
        await knex.schema.alterTable('product_iterations', (table) => {
            table.string('version', 50).nullable().defaultTo(null).after('status');
        });
    }
    await knex('product_iterations').whereNull('version').update({ version: '1.0.0' });
};

export const down = function (knex) {
    return knex.schema.alterTable('product_iterations', (table) => {
        table.dropColumn('version');
    });
};
