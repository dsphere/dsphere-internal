export async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('cloud_credentials', 'remark');
  if (hasColumn) return;

  await knex.schema.alterTable('cloud_credentials', (table) => {
    table.string('remark', 255).nullable().after('region');
  });
}

export async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('cloud_credentials', 'remark');
  if (!hasColumn) return;

  await knex.schema.alterTable('cloud_credentials', (table) => {
    table.dropColumn('remark');
  });
}
