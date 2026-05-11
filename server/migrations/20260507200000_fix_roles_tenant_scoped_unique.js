/**
 * Fix roles unique constraint to be tenant-scoped.
 *
 * Before: UNIQUE KEY `name` (`name`) — global uniqueness across all tenants
 * After:  UNIQUE KEY `uk_roles_tenant_name` (`tenant_id`, `name`) — per-tenant uniqueness
 *
 * This allows different tenants to have roles with the same name (e.g., "accountant").
 */

export const up = function (knex) {
  return knex.schema.alterTable('roles', (table) => {
    table.dropUnique(['name'], 'name');
    table.unique(['tenant_id', 'name'], { indexName: 'uk_roles_tenant_name' });
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('roles', (table) => {
    table.dropUnique(['tenant_id', 'name'], 'uk_roles_tenant_name');
    table.unique(['name'], { indexName: 'name' });
  });
};
