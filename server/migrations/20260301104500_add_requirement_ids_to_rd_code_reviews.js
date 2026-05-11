export const up = async function (knex) {
  const exists = await knex.schema.hasTable('rd_code_reviews');
  if (!exists) return;

  const hasColumn = await knex.schema.hasColumn('rd_code_reviews', 'requirement_ids');
  if (!hasColumn) {
    await knex.schema.alterTable('rd_code_reviews', (table) => {
      table.json('requirement_ids').nullable();
    });
  }
};

export const down = async function (knex) {
  const exists = await knex.schema.hasTable('rd_code_reviews');
  if (!exists) return;

  const hasColumn = await knex.schema.hasColumn('rd_code_reviews', 'requirement_ids');
  if (hasColumn) {
    await knex.schema.alterTable('rd_code_reviews', (table) => {
      table.dropColumn('requirement_ids');
    });
  }
};
