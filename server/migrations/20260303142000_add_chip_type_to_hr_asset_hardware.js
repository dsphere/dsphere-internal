/**
 * Add chip_type column to HR hardware assets.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_hardware');
  if (!hasTable) return;
  const hasColumn = await knex.schema.hasColumn('hr_asset_hardware', 'chip_type');
  if (hasColumn) return;

  await knex.schema.alterTable('hr_asset_hardware', (table) => {
    table.enu('chip_type', [
      'INTEL',
      'ARMS',
      'APPLE_M1',
      'APPLE_M2',
      'APPLE_M3',
      'APPLE_M4',
      'APPLE_M5',
      'APPLE_M6',
      'APPLE_M7'
    ]).nullable().after('operation_system');
    table.index(['chip_type'], 'idx_hr_asset_hardware_chip_type');
  });
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_hardware');
  if (!hasTable) return;
  const hasColumn = await knex.schema.hasColumn('hr_asset_hardware', 'chip_type');
  if (!hasColumn) return;

  await knex.schema.alterTable('hr_asset_hardware', (table) => {
    table.dropIndex(['chip_type'], 'idx_hr_asset_hardware_chip_type');
    table.dropColumn('chip_type');
  });
};
