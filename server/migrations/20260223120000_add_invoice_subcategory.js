export const up = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('invoices', 'subcategory');
  if (!hasColumn) {
    await knex.schema.alterTable('invoices', (table) => {
      table.string('subcategory', 100).nullable().after('category');
    });
  }
};

export const down = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('invoices', 'subcategory');
  if (hasColumn) {
    await knex.schema.alterTable('invoices', (table) => {
      table.dropColumn('subcategory');
    });
  }
};
