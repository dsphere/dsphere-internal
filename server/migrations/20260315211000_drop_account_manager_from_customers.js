export const up = function(knex) {
  return knex.schema.alterTable('customers', (table) => {
    table.dropColumn('account_manager');
  });
};

export const down = function(knex) {
  return knex.schema.alterTable('customers', (table) => {
    table.string('account_manager', 255).nullable().defaultTo(null);
  });
};
