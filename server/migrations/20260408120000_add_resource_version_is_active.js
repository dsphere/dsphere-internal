/**
 * Add `is_active` to `license_resource_versions` so one version per product line
 * (and iteration scope) can be marked active; activation clears other rows in scope.
 */

export const up = async function (knex) {
  await knex.schema.alterTable('license_resource_versions', (table) => {
    table.boolean('is_active').notNullable().defaultTo(false);
    table.index(['product_line_id', 'is_active'], 'idx_lrv_active_product_line');
  });
};

export const down = async function (knex) {
  await knex.schema.alterTable('license_resource_versions', (table) => {
    table.dropIndex(['product_line_id', 'is_active'], 'idx_lrv_active_product_line');
    table.dropColumn('is_active');
  });
};
