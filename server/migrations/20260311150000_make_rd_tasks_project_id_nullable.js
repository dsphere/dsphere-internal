// Make rd_tasks.project_id nullable to allow tasks without an RD project association
// (e.g. tasks created from sales project context).

export const up = function (knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.string('project_id', 36).nullable().alter();
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.string('project_id', 36).notNullable().alter();
    });
};
