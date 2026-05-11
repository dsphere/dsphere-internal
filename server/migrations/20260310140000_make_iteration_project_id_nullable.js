// Make product_iterations.project_id nullable to support product-line-centric iterations
// that are no longer bound to a single R&D project.

export const up = function(knex) {
  return knex.schema.alterTable('product_iterations', (table) => {
    table.string('project_id', 36).nullable().alter();
  });
};

export const down = function(knex) {
  return knex.schema.alterTable('product_iterations', (table) => {
    table.string('project_id', 36).notNullable().alter();
  });
};
