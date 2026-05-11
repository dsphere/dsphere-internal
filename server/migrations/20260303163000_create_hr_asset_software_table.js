/**
 * Create HR asset software inventory table.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_software');
  if (hasTable) return;

  await knex.schema.createTable('hr_asset_software', (table) => {
    table.string('id', 36).primary();
    table.string('name', 255).notNullable();
    table.enu('type', ['SERVICE', 'SOFTWARE']).notNullable().defaultTo('SOFTWARE');
    table.string('website', 500).nullable();
    table.date('purchase_date').nullable();
    table.enu('cost_currency', ['CNY', 'USD', 'EUR']).notNullable().defaultTo('CNY');
    table.decimal('cost', 12, 2).nullable();
    table.date('expiration_date').nullable();
    table.string('account', 255).nullable();
    table.text('password_enc').nullable();
    table.text('usage_description').nullable();
    table.string('owner', 255).nullable();
    table.json('access_holder_ids').nullable();
    table.integer('created_by').nullable();
    table.integer('updated_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

    table.index(['type'], 'idx_hr_asset_software_type');
    table.index(['owner'], 'idx_hr_asset_software_owner');
    table.index(['expiration_date'], 'idx_hr_asset_software_expiration_date');
    table.index(['created_by'], 'idx_hr_asset_software_created_by');
    table.index(['updated_by'], 'idx_hr_asset_software_updated_by');

    table.foreign('created_by', 'hr_asset_software_created_by_foreign').references('id').inTable('users');
    table.foreign('updated_by', 'hr_asset_software_updated_by_foreign').references('id').inTable('users');
  });
};

export const down = async function (knex) {
  return knex.schema.dropTableIfExists('hr_asset_software');
};
