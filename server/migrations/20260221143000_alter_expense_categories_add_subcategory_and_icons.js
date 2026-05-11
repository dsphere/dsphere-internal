export const up = async function (knex) {
  const hasSubcategory = await knex.schema.hasColumn('expense_categories', 'subcategory');
  if (!hasSubcategory) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.string('subcategory', 100).nullable().after('name');
    });
  }

  const hasIconSvg = await knex.schema.hasColumn('expense_categories', 'icon_svg');
  if (!hasIconSvg) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.text('icon_svg').nullable().after('subcategory');
    });
  }

  const hasSubcategoryIconSvg = await knex.schema.hasColumn('expense_categories', 'subcategory_icon_svg');
  if (!hasSubcategoryIconSvg) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.text('subcategory_icon_svg').nullable().after('icon_svg');
    });
  }
};

export const down = async function (knex) {
  const hasSubcategoryIconSvg = await knex.schema.hasColumn('expense_categories', 'subcategory_icon_svg');
  if (hasSubcategoryIconSvg) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.dropColumn('subcategory_icon_svg');
    });
  }

  const hasIconSvg = await knex.schema.hasColumn('expense_categories', 'icon_svg');
  if (hasIconSvg) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.dropColumn('icon_svg');
    });
  }

  const hasSubcategory = await knex.schema.hasColumn('expense_categories', 'subcategory');
  if (hasSubcategory) {
    await knex.schema.alterTable('expense_categories', (table) => {
      table.dropColumn('subcategory');
    });
  }
};
