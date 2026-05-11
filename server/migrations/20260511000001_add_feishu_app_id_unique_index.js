/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  // 先把 longtext 改成 varchar(64)
  await knex.schema.alterTable('feishu_tenant_settings', (table) => {
    table.string('feishu_app_id', 64).nullable().alter();
  });
  // 加唯一索引（MySQL unique 索引允许多条 null，符合预期）
  await knex.raw('CREATE UNIQUE INDEX `idx_feishu_tenant_settings_app_id` ON `feishu_tenant_settings` (`feishu_app_id`)');
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
  await knex.raw('DROP INDEX `idx_feishu_tenant_settings_app_id` ON `feishu_tenant_settings`');
  await knex.schema.alterTable('feishu_tenant_settings', (table) => {
    table.text('feishu_app_id').alter();
  });
}
