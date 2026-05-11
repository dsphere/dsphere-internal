/**
 * Access permission denials audit: log 403 from page-access gate (see document-prd/modules/access-control/architecture.md).
 */
export const up = function (knex) {
  return knex.schema.createTable('access_permission_denials', (table) => {
    table.increments('id').primary();
    table.string('user_id', 50).nullable().index();
    table.string('user_name', 255).nullable();
    table.string('denial_kind', 64).notNullable().index();
    table.text('required_permission').nullable();
    table.string('module_code', 128).nullable();
    table.string('http_method', 16).notNullable();
    table.string('path', 512).notNullable();
    table.string('ip_address', 64).nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now()).index();
  });
};

export const down = function (knex) {
  return knex.schema.dropTableIfExists('access_permission_denials');
};
