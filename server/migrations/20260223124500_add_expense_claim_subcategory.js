export const up = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('expense_claims', 'subcategory');
  if (!hasColumn) {
    await knex.schema.alterTable('expense_claims', (table) => {
      table.string('subcategory', 100).nullable().after('category');
    });
  }
};

export const down = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('expense_claims', 'subcategory');
  if (hasColumn) {
    await knex.schema.alterTable('expense_claims', (table) => {
      table.dropColumn('subcategory');
    });
  }
};
