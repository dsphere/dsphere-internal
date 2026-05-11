export async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('system_settings', 'default_product_line_id');
  if (!hasColumn) {
    await knex.raw(`
      ALTER TABLE system_settings
      ADD COLUMN default_product_line_id VARCHAR(36) DEFAULT NULL
      COMMENT 'Default product line ID for delivery center'
      AFTER access_denial_cooldown_seconds
    `);
  }
}

export async function down(knex) {
  await knex.raw(`
    ALTER TABLE system_settings
    DROP COLUMN default_product_line_id
  `);
}
