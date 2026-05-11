export async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('sales_project', 'deployment_mode');
  if (!hasColumn) {
    await knex.raw(
      "ALTER TABLE `sales_project` ADD COLUMN `deployment_mode` enum('SaaS','Semi-SaaS','On-Premises') NULL AFTER `delivery_status`"
    );
  }
}

export async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('sales_project', 'deployment_mode');
  if (hasColumn) {
    await knex.schema.alterTable('sales_project', (table) => {
      table.dropColumn('deployment_mode');
    });
  }
}
