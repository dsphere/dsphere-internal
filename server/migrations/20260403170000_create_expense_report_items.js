/**
 * Create expense_report_items to directly link reports and invoices.
 * This is the first phase of removing expense_claims from new flows.
 */

export const up = async function (knex) {
  const exists = await knex.schema.hasTable('expense_report_items');
  if (exists) return;

  let invoicesIdIsUnsigned = false;
  try {
    const [rows] = await knex.raw(
      `SELECT COLUMN_TYPE
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'invoices'
          AND COLUMN_NAME = 'id'
        LIMIT 1`
    );
    const columnType = String(rows?.[0]?.COLUMN_TYPE || rows?.[0]?.column_type || '').toLowerCase();
    invoicesIdIsUnsigned = columnType.includes('unsigned');
  } catch {
    invoicesIdIsUnsigned = false;
  }

  await knex.schema.createTable('expense_report_items', function (table) {
    table.increments('id').unsigned().primary();
    table.integer('report_id').unsigned().notNullable();
    if (invoicesIdIsUnsigned) {
      table.integer('invoice_id').unsigned().notNullable();
    } else {
      table.integer('invoice_id').notNullable();
    }
    table.decimal('amount', 10, 2).nullable();
    table.string('currency', 10).notNullable().defaultTo('CNY');
    table.json('invoice_snapshot').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());

    table.unique(['report_id', 'invoice_id'], 'uniq_report_invoice');
    table.index(['report_id'], 'idx_report_id');
    table.index(['invoice_id'], 'idx_invoice_id');

    table
      .foreign('report_id', 'fk_report_item_report')
      .references('id')
      .inTable('expense_reports')
      .onDelete('CASCADE');
    table
      .foreign('invoice_id', 'fk_report_item_invoice')
      .references('id')
      .inTable('invoices');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('expense_report_items');
};
