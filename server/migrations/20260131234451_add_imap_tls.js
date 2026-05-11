export async function up(knex) {
  const hasTable = await knex.schema.hasTable('recruitment_settings');
  if (hasTable) {
    const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'imap_tls');
    if (!hasColumn) {
      await knex.schema.alterTable('recruitment_settings', (table) => {
        table.boolean('imap_tls').defaultTo(true).after('imap_password');
      });
    }
  }
}

export async function down(knex) {
  const hasTable = await knex.schema.hasTable('recruitment_settings');
  if (hasTable) {
    const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'imap_tls');
    if (hasColumn) {
      await knex.schema.alterTable('recruitment_settings', (table) => {
        table.dropColumn('imap_tls');
      });
    }
  }
}
