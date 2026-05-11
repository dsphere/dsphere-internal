/**
 * Add register_no field for software copyright certificates.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_certificate');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('hr_asset_certificate', 'register_no');
  if (hasColumn) return;

  await knex.schema.alterTable('hr_asset_certificate', (table) => {
    table.string('register_no', 255).nullable().after('certificate_no');
    table.index(['register_no'], 'idx_hr_asset_certificate_register_no');
  });
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_certificate');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('hr_asset_certificate', 'register_no');
  if (!hasColumn) return;

  await knex.schema.alterTable('hr_asset_certificate', (table) => {
    table.dropIndex(['register_no'], 'idx_hr_asset_certificate_register_no');
    table.dropColumn('register_no');
  });
};
