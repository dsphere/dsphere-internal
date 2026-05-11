export const up = async (knex) => {
  const hasTable = await knex.schema.hasTable('orders');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('orders', 'created_by');
  if (!hasColumn) {
    await knex.schema.alterTable('orders', (table) => {
      table.string('created_by', 255).nullable().index('idx_orders_created_by');
    });
  }
};

export const down = async (knex) => {
  const hasTable = await knex.schema.hasTable('orders');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('orders', 'created_by');
  if (hasColumn) {
    await knex.schema.alterTable('orders', (table) => {
      table.dropColumn('created_by');
    });
  }
};
