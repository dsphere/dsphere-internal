export const up = async function (knex) {
  const hasNameIndex = await knex.schema.hasColumn('expense_categories', 'name');
  if (!hasNameIndex) return;

  // Drop legacy UNIQUE KEY `name` so same category can own multiple subcategories.
  try {
    await knex.raw('ALTER TABLE `expense_categories` DROP INDEX `name`');
  } catch {
    // ignore when index does not exist
  }

  // Keep a normal index for lookups by category name.
  try {
    await knex.raw('CREATE INDEX `idx_expense_categories_name` ON `expense_categories` (`name`)');
  } catch {
    // ignore when already exists
  }
};

export const down = async function (knex) {
  try {
    await knex.raw('DROP INDEX `idx_expense_categories_name` ON `expense_categories`');
  } catch {
    // ignore when index does not exist
  }

  try {
    await knex.raw('ALTER TABLE `expense_categories` ADD UNIQUE INDEX `name` (`name`)');
  } catch {
    // ignore when already exists
  }
};
