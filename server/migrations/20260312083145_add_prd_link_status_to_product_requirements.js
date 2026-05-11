export const up = function(knex) {
    return knex.schema.alterTable('product_requirements', (table) => {
        table.string('prd_link', 2048).nullable().defaultTo(null);
        table.string('prd_status', 20).nullable().defaultTo(null);
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('product_requirements', (table) => {
        table.dropColumn('prd_link');
        table.dropColumn('prd_status');
    });
};
