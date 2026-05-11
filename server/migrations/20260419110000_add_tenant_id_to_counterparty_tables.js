/**
 * Add tenant_id to counterparty tables used by expense and employee-loan flows.
 * Ensures structural tenant scoping for counterparty entities and accounts.
 */

const TABLES = [
  { name: 'counterparty_entities', index: 'idx_counterparty_entities_tenant_id' },
  { name: 'counterparty_accounts', index: 'idx_counterparty_accounts_tenant_id' },
];

export const up = async function up(knex) {
  for (const { name, index } of TABLES) {
    const exists = await knex.schema.hasTable(name);
    if (!exists) continue;
    const hasTenant = await knex.schema.hasColumn(name, 'tenant_id');
    if (hasTenant) continue;
    const hasId = await knex.schema.hasColumn(name, 'id');
    await knex.schema.alterTable(name, (table) => {
      const col = table.string('tenant_id', 36).nullable();
      if (hasId) col.after('id');
      table.index(['tenant_id'], index);
    });
  }
};

export const down = async function down(knex) {
  for (const { name, index } of TABLES) {
    const exists = await knex.schema.hasTable(name);
    if (!exists) continue;
    const hasTenant = await knex.schema.hasColumn(name, 'tenant_id');
    if (!hasTenant) continue;
    await knex.schema.alterTable(name, (table) => {
      table.dropIndex(['tenant_id'], index);
      table.dropColumn('tenant_id');
    });
  }
};
