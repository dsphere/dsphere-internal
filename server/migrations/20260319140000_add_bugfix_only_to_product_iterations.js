// Add bugfix_only column to product_iterations table
// Persists the "Bug Fix Only" flag so it can be recalled when editing an iteration

export const up = function(knex) {
    return knex.schema.alterTable('product_iterations', (table) => {
        table.boolean('bugfix_only').notNullable().defaultTo(false).after('version');
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('product_iterations', (table) => {
        table.dropColumn('bugfix_only');
    });
};
