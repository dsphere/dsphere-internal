export async function up(knex) {
  const hasTable = await knex.schema.hasTable('recruitment_settings');
  if (hasTable) {
    const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'mail_monitor_enabled');
    if (!hasColumn) {
      await knex.schema.alterTable('recruitment_settings', (table) => {
        table.boolean('mail_monitor_enabled').defaultTo(false).after('max_emails_per_cycle');
      });
    }
  }
}

export async function down(knex) {
  const hasTable = await knex.schema.hasTable('recruitment_settings');
  if (hasTable) {
    const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'mail_monitor_enabled');
    if (hasColumn) {
      await knex.schema.alterTable('recruitment_settings', (table) => {
        table.dropColumn('mail_monitor_enabled');
      });
    }
  }
}
