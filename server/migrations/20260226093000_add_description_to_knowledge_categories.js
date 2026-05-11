export async function up(knex) {
  const hasTable = await knex.schema.hasTable('knowledge_categories');
  if (!hasTable) return;

  const hasDescription = await knex.schema.hasColumn('knowledge_categories', 'description');
  if (!hasDescription) {
    await knex.schema.alterTable('knowledge_categories', function (table) {
      table.text('description').nullable().after('name');
    });
  }
}

export async function down(knex) {
  const hasTable = await knex.schema.hasTable('knowledge_categories');
  if (!hasTable) return;

  const hasDescription = await knex.schema.hasColumn('knowledge_categories', 'description');
  if (hasDescription) {
    await knex.schema.alterTable('knowledge_categories', function (table) {
      table.dropColumn('description');
    });
  }
}
