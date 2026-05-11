/**
 * Create HR asset hardware table for inventory management.
 */
export const up = function (knex) {
  return knex.schema.hasTable('hr_asset_hardware').then((exists) => {
    if (exists) return null;
    return knex.schema.createTable('hr_asset_hardware', (table) => {
    table.string('id', 36).primary();
    table.string('name', 255).notNullable();
    table.string('asset_no', 128).notNullable().unique();
    table.enu('status', ['IN_USE', 'SOLD', 'UNUSED', 'FOR_SALE', 'SCRAP']).notNullable().defaultTo('UNUSED');
    table.enu('asset_type', ['FIXED_ASSET', 'CONSUMABLE']).notNullable().defaultTo('FIXED_ASSET');
    table.enu('category', [
      'LAPTOP',
      'DISPLAYER',
      'MAINFRAME_BOX',
      'MOUSE',
      'MOBILE_PHONE',
      'DOCKING_STATION',
      'HARDDISK',
      'PRINTER',
      'PAPER_SHREDDER',
      'TV_SET',
      'SERVER',
      'ROUTER',
      'BALER'
    ]).notNullable();
    table.string('model', 255).nullable();
    table.string('color', 100).nullable();
    table.string('screen_size', 100).nullable();
    table.string('operation_system', 255).nullable();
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
    ]).nullable();
    table.enu('cost_currency', ['CNY', 'USD', 'EUR']).notNullable().defaultTo('CNY');
    table.date('purchase_date').nullable();
    table.decimal('cost', 12, 2).nullable();
    table.string('owner', 255).nullable();
    table.string('location', 255).nullable();
    table.string('account', 255).nullable();
    table.string('password', 255).nullable();
    table.text('notes').nullable();
    table.integer('created_by').nullable();
    table.integer('updated_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

    table.index(['status'], 'idx_hr_asset_hardware_status');
    table.index(['asset_type'], 'idx_hr_asset_hardware_asset_type');
    table.index(['category'], 'idx_hr_asset_hardware_category');
    table.index(['chip_type'], 'idx_hr_asset_hardware_chip_type');
    table.index(['purchase_date'], 'idx_hr_asset_hardware_purchase_date');
    table.index(['created_by'], 'idx_hr_asset_hardware_created_by');
    table.index(['updated_by'], 'idx_hr_asset_hardware_updated_by');

    table.foreign('created_by', 'hr_asset_hardware_created_by_foreign').references('id').inTable('users');
    table.foreign('updated_by', 'hr_asset_hardware_updated_by_foreign').references('id').inTable('users');
    });
  });
};

export const down = function (knex) {
  return knex.schema.dropTableIfExists('hr_asset_hardware');
};
