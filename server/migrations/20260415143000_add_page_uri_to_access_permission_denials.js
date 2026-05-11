/**
 * Access permission denials: optional client-reported SPA path (x-page-uri) for tracing which UI page triggered the API call.
 */
export const up = function (knex) {
  return knex.schema.alterTable('access_permission_denials', (table) => {
    table.string('page_uri', 2048).nullable();
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('access_permission_denials', (table) => {
    table.dropColumn('page_uri');
  });
};
