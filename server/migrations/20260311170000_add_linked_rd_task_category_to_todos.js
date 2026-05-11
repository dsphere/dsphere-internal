// Add linked_rd_task_category column to todos table
// to display the task type tag (e.g. Product Demand / Issue / Dev Task) in the todo list.

export const up = function (knex) {
    return knex.schema.alterTable('todos', (table) => {
        table.string('linked_rd_task_category', 50).nullable().after('linked_rd_task_title');
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('todos', (table) => {
        table.dropColumn('linked_rd_task_category');
    });
};
