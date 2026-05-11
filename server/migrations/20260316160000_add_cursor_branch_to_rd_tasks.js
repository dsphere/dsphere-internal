export const up = function(knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.string('cursor_branch', 255).nullable().defaultTo(null);
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.dropColumn('cursor_branch');
    });
};
