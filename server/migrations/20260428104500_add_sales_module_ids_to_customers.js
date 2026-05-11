/**
 * Add customer-level selected sales modules (product feature ids).
 * Stored as JSON string array in customers.sales_module_ids.
 */

export const up = async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('customers', 'sales_module_ids');
  if (!hasColumn) {
    await knex.schema.alterTable('customers', (table) => {
      table.json('sales_module_ids').nullable();
    });
  }
};

export const down = async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('customers', 'sales_module_ids');
  if (hasColumn) {
    await knex.schema.alterTable('customers', (table) => {
      table.dropColumn('sales_module_ids');
    });
  }
};

