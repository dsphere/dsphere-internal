export const up = function(knex) {
    return knex.schema.alterTable('product_requirements', (table) => {
        table.string('cursor_branch', 255).nullable().defaultTo(null);
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('product_requirements', (table) => {
        table.dropColumn('cursor_branch');
    });
};
