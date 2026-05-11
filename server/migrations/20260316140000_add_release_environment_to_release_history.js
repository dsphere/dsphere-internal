// Add release_environment column to release_history for storing
// the deployment environment (dev, test, uat, prod, or custom).

export const up = function(knex) {
  return knex.schema.alterTable('release_history', (table) => {
    table.string('release_environment', 50).nullable().defaultTo(null);
  });
};

export const down = function(knex) {
  return knex.schema.alterTable('release_history', (table) => {
    table.dropColumn('release_environment');
  });
};
