/**
 * Create HR asset purchase contract inventory table.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_purchase_contract');
  if (hasTable) return;

  await knex.schema.createTable('hr_asset_purchase_contract', (table) => {
    table.string('id', 36).primary();
    table.string('seller_name', 255).notNullable();
    table.enu('type', [
      'RENT',
      'AGENCY_ACCOUNTING',
      'FINANCIAL_SUBSIDY',
      'LEGAL',
      'COUNSEL',
      'PRODUCT_DESIGN',
      'TRADEMARK_SERVICE',
      'PATENT_SERVICE',
      'SECURITY_CERTIFICATE_APPLICATION_SERVICE'
    ]).notNullable().defaultTo('RENT');
    table.date('start_date').nullable();
    table.date('end_date').nullable();
    table.enu('cost_currency', ['CNY', 'USD', 'EUR']).notNullable().defaultTo('CNY');
    table.decimal('cost', 12, 2).nullable();
    table.boolean('requirement_fulfilled').notNullable().defaultTo(false);
    table.string('contract_file_name', 255).nullable();
    table.string('contract_file_url', 1024).nullable();
    table.string('contract_file_path', 1024).nullable();
    table.string('following_member', 255).nullable();
    table.text('notes').nullable();
    table.integer('created_by').nullable();
    table.integer('updated_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

    table.index(['type'], 'idx_hr_asset_purchase_contract_type');
    table.index(['start_date'], 'idx_hr_asset_purchase_contract_start_date');
    table.index(['end_date'], 'idx_hr_asset_purchase_contract_end_date');
    table.index(['requirement_fulfilled'], 'idx_hr_asset_purchase_contract_fulfilled');
    table.index(['following_member'], 'idx_hr_asset_purchase_contract_following_member');
    table.index(['created_by'], 'idx_hr_asset_purchase_contract_created_by');
    table.index(['updated_by'], 'idx_hr_asset_purchase_contract_updated_by');

    table.foreign('created_by', 'hr_asset_purchase_contract_created_by_foreign').references('id').inTable('users');
    table.foreign('updated_by', 'hr_asset_purchase_contract_updated_by_foreign').references('id').inTable('users');
  });
};

export const down = async function (knex) {
  return knex.schema.dropTableIfExists('hr_asset_purchase_contract');
};
