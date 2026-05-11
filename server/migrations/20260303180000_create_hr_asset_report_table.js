/**
 * Create HR asset report inventory table.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('hr_asset_report');
  if (hasTable) return;

  await knex.schema.createTable('hr_asset_report', (table) => {
    table.string('id', 36).primary();
    table.string('name', 255).notNullable();
    table.enu('type', ['RECEIVED', 'SEND_OUT']).notNullable().defaultTo('RECEIVED');
    table.string('file_name', 255).nullable();
    table.date('date').nullable();
    table.string('file_url', 1024).nullable();
    table.string('file_path', 1024).nullable();
    table.string('following_member', 255).nullable();
    table.text('description').nullable();
    table.integer('created_by').nullable();
    table.integer('updated_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

    table.index(['type'], 'idx_hr_asset_report_type');
    table.index(['date'], 'idx_hr_asset_report_date');
    table.index(['following_member'], 'idx_hr_asset_report_following_member');
    table.index(['created_by'], 'idx_hr_asset_report_created_by');
    table.index(['updated_by'], 'idx_hr_asset_report_updated_by');

    table.foreign('created_by', 'hr_asset_report_created_by_foreign').references('id').inTable('users');
    table.foreign('updated_by', 'hr_asset_report_updated_by_foreign').references('id').inTable('users');
  });
};

export const down = async function (knex) {
  return knex.schema.dropTableIfExists('hr_asset_report');
};
