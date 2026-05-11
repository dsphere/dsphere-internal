/**
 * Add subscription payment history table and link invoice requests to a payment record.
 */
export const up = async function up(knex) {
  const hasPaymentTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasPaymentTable) {
    await knex.schema.createTable('subscription_payment_history', (table) => {
      table.increments('id').primary();
      table.string('tenant_id', 36).notNullable();
      table.string('subscription_id', 36).nullable();
      table.integer('plan_id').unsigned().nullable();
      table.enum('billing_cycle', ['monthly', 'yearly']).defaultTo('monthly').notNullable();
      table.integer('seat_count').defaultTo(1).notNullable();
      table.decimal('unit_price_monthly', 10, 2).defaultTo(0).notNullable();
      table.decimal('unit_price_yearly', 10, 2).defaultTo(0).notNullable();
      table.decimal('yearly_discount_rate', 5, 2).defaultTo(0).notNullable();
      table.decimal('total_amount', 12, 2).notNullable();
      table.string('currency', 10).defaultTo('CNY').notNullable();
      table.enum('status', ['pending', 'paid', 'failed', 'refunded']).defaultTo('paid').notNullable();
      table.dateTime('paid_at').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());

      table.index(['tenant_id'], 'idx_sub_payment_tenant_id');
      table.index(['subscription_id'], 'idx_sub_payment_subscription_id');
      table.index(['status'], 'idx_sub_payment_status');

      table
        .foreign('tenant_id', 'fk_sub_payment_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
  }

  const hasPurchaseId = await knex.schema.hasColumn('subscription_invoice_requests', 'purchase_id');
  if (!hasPurchaseId) {
    await knex.schema.alterTable('subscription_invoice_requests', (table) => {
      table.integer('purchase_id').unsigned().nullable().comment('Linked payment history record');
      table.index(['purchase_id'], 'idx_invoice_req_purchase_id');
      table
        .foreign('purchase_id', 'fk_invoice_req_purchase_id')
        .references('id')
        .inTable('subscription_payment_history')
        .onDelete('SET NULL');
    });
  }
};

export const down = async function down(knex) {
  const hasPurchaseId = await knex.schema.hasColumn('subscription_invoice_requests', 'purchase_id');
  if (hasPurchaseId) {
    await knex.schema.alterTable('subscription_invoice_requests', (table) => {
      table.dropForeign(['purchase_id'], 'fk_invoice_req_purchase_id');
      table.dropIndex(['purchase_id'], 'idx_invoice_req_purchase_id');
      table.dropColumn('purchase_id');
    });
  }

  await knex.schema.dropTableIfExists('subscription_payment_history');
};
