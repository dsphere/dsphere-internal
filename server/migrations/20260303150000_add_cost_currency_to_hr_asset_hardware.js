/**
 * Add cost_currency column to HR hardware assets.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_hardware');
  if (!hasTable) return;
  const hasColumn = await knex.schema.hasColumn('hr_asset_hardware', 'cost_currency');
  if (hasColumn) return;

  await knex.schema.alterTable('hr_asset_hardware', (table) => {
    table.enu('cost_currency', ['CNY', 'USD', 'EUR']).notNullable().defaultTo('CNY').after('chip_type');
  });
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_hardware');
  if (!hasTable) return;
  const hasColumn = await knex.schema.hasColumn('hr_asset_hardware', 'cost_currency');
  if (!hasColumn) return;

  await knex.schema.alterTable('hr_asset_hardware', (table) => {
    table.dropColumn('cost_currency');
  });
};
