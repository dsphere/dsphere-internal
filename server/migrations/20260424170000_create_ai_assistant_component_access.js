/**
 * Per-tenant AI Assistant component access flags.
 * Default behavior remains deny when no row exists.
 */
const TABLE = 'ai_assistant_component_access';

export const up = async function (knex) {
  if (await knex.schema.hasTable(TABLE)) return;
  await knex.schema.createTable(TABLE, (table) => {
    table.increments('id').unsigned().primary();
    table.string('tenant_id', 36).notNullable();
    table.string('component_key', 64).notNullable();
    table.boolean('can_read').notNullable().defaultTo(false);
    table.boolean('can_update').notNullable().defaultTo(false);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'component_key'], 'uq_ai_assistant_component_access_tenant_component');
    table.index(['tenant_id'], 'idx_ai_assistant_component_access_tenant_id');
    table
      .foreign('tenant_id', 'fk_ai_assistant_component_access_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists(TABLE);
};

