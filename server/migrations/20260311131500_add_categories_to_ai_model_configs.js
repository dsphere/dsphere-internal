export const up = async function(knex) {
  const hasColumn = await knex.schema.hasColumn('ai_model_configs', 'categories');
  if (!hasColumn) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.json('categories').nullable().after('model_name');
    });
  }
};

export const down = async function(knex) {
  const hasColumn = await knex.schema.hasColumn('ai_model_configs', 'categories');
  if (hasColumn) {
    await knex.schema.alterTable('ai_model_configs', (table) => {
      table.dropColumn('categories');
    });
  }
};
