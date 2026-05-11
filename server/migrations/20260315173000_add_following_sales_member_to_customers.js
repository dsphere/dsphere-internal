export const up = function(knex) {
  return knex.schema.alterTable('customers', (table) => {
    table.string('following_sales_member', 255).nullable().defaultTo(null);
  });
};

export const down = function(knex) {
  return knex.schema.alterTable('customers', (table) => {
    table.dropColumn('following_sales_member');
  });
};
