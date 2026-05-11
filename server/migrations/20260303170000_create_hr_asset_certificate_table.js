/**
 * Create HR asset certificate inventory table.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_certificate');
  if (hasTable) return;

  await knex.schema.createTable('hr_asset_certificate', (table) => {
    table.string('id', 36).primary();
    table.string('name', 255).notNullable();
    table.enu('type', ['IDENTITY', 'PATENT', 'SOFTWARE_COPYRIGHT', 'AUTHENTICATION', 'GOVERNMENT']).notNullable().defaultTo('IDENTITY');
    table.enu('owner_entity', ['DSPHERE', 'WEBSPHERE', 'DSPHERE_LIMITED_PARTNERSHIP']).notNullable().defaultTo('DSPHERE');
    table.date('certified_date').nullable();
    table.date('effective_date').nullable();
    table.string('certificate_no', 255).nullable();
    table.string('original_file_name', 255).nullable();
    table.string('original_file_url', 1024).nullable();
    table.string('original_file_path', 1024).nullable();
    table.text('notes').nullable();
    table.integer('created_by').nullable();
    table.integer('updated_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

    table.index(['type'], 'idx_hr_asset_certificate_type');
    table.index(['owner_entity'], 'idx_hr_asset_certificate_owner_entity');
    table.index(['effective_date'], 'idx_hr_asset_certificate_effective_date');
    table.index(['certificate_no'], 'idx_hr_asset_certificate_no');
    table.index(['created_by'], 'idx_hr_asset_certificate_created_by');
    table.index(['updated_by'], 'idx_hr_asset_certificate_updated_by');

    table.foreign('created_by', 'hr_asset_certificate_created_by_foreign').references('id').inTable('users');
    table.foreign('updated_by', 'hr_asset_certificate_updated_by_foreign').references('id').inTable('users');
  });
};

export const down = async function (knex) {
  return knex.schema.dropTableIfExists('hr_asset_certificate');
};
