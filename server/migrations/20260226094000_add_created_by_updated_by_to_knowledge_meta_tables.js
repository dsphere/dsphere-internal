export async function up(knex) {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) return;

  const hasCategories = await knex.schema.hasTable('knowledge_categories');
  if (hasCategories) {
    const hasCreatedBy = await knex.schema.hasColumn('knowledge_categories', 'created_by');
    const hasUpdatedBy = await knex.schema.hasColumn('knowledge_categories', 'updated_by');

    await knex.schema.alterTable('knowledge_categories', function (table) {
      if (!hasCreatedBy) table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      if (!hasUpdatedBy) table.integer('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    });
  }

  const hasTags = await knex.schema.hasTable('knowledge_tags');
  if (hasTags) {
    const hasCreatedBy = await knex.schema.hasColumn('knowledge_tags', 'created_by');
    const hasUpdatedBy = await knex.schema.hasColumn('knowledge_tags', 'updated_by');

    await knex.schema.alterTable('knowledge_tags', function (table) {
      if (!hasCreatedBy) table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      if (!hasUpdatedBy) table.integer('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    });
  }
}

export async function down(knex) {
  const hasCategories = await knex.schema.hasTable('knowledge_categories');
  if (hasCategories) {
    const hasCreatedBy = await knex.schema.hasColumn('knowledge_categories', 'created_by');
    const hasUpdatedBy = await knex.schema.hasColumn('knowledge_categories', 'updated_by');

    await knex.schema.alterTable('knowledge_categories', function (table) {
      if (hasUpdatedBy) table.dropColumn('updated_by');
      if (hasCreatedBy) table.dropColumn('created_by');
    });
  }

  const hasTags = await knex.schema.hasTable('knowledge_tags');
  if (hasTags) {
    const hasCreatedBy = await knex.schema.hasColumn('knowledge_tags', 'created_by');
    const hasUpdatedBy = await knex.schema.hasColumn('knowledge_tags', 'updated_by');

    await knex.schema.alterTable('knowledge_tags', function (table) {
      if (hasUpdatedBy) table.dropColumn('updated_by');
      if (hasCreatedBy) table.dropColumn('created_by');
    });
  }
}
