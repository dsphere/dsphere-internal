/**
 * Link invoice requests to wallet_topup_orders for credit top-up invoicing
 * (mock recharge and subscription-bundled credit lines).
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('subscription_invoice_requests');
  if (!hasTable) return;

  const hasWalletTopupTable = await knex.schema.hasTable('wallet_topup_orders');
  if (!hasWalletTopupTable) return;

  const hasCol = await knex.schema.hasColumn('subscription_invoice_requests', 'wallet_topup_order_id');
  if (!hasCol) {
    await knex.schema.alterTable('subscription_invoice_requests', (table) => {
      table
        .string('wallet_topup_order_id', 36)
        .nullable()
        .comment('Linked wallet top-up row when invoicing a credit recharge');
      table.index(['wallet_topup_order_id'], 'idx_invoice_req_wallet_topup_order_id');
      table
        .foreign('wallet_topup_order_id', 'fk_invoice_req_wallet_topup_order_id')
        .references('id')
        .inTable('wallet_topup_orders')
        .onDelete('SET NULL');
    });
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('subscription_invoice_requests');
  if (!hasTable) return;

  const hasCol = await knex.schema.hasColumn('subscription_invoice_requests', 'wallet_topup_order_id');
  if (hasCol) {
    await knex.schema.alterTable('subscription_invoice_requests', (table) => {
      table.dropForeign(['wallet_topup_order_id'], 'fk_invoice_req_wallet_topup_order_id');
      table.dropIndex(['wallet_topup_order_id'], 'idx_invoice_req_wallet_topup_order_id');
      table.dropColumn('wallet_topup_order_id');
    });
  }
};
