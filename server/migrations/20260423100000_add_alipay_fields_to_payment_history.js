/**
 * Add Alipay tracking columns to subscription_payment_history:
 *   out_trade_no        — our order id sent to Alipay (precreate)
 *   alipay_trade_no     — Alipay's own trade number after payment
 *   storage_per_seat_gb — stored so we can replay changePlan after async notify
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasOutTradeNo = await knex.schema.hasColumn('subscription_payment_history', 'out_trade_no');
  if (!hasOutTradeNo) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table.string('out_trade_no', 64).nullable().after('status');
      table.index(['out_trade_no'], 'idx_sub_payment_out_trade_no');
    });
  }

  const hasAlipayTradeNo = await knex.schema.hasColumn('subscription_payment_history', 'alipay_trade_no');
  if (!hasAlipayTradeNo) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table.string('alipay_trade_no', 64).nullable().after('out_trade_no');
    });
  }

  const hasStoragePerSeat = await knex.schema.hasColumn('subscription_payment_history', 'storage_per_seat_gb');
  if (!hasStoragePerSeat) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table.decimal('storage_per_seat_gb', 10, 4).defaultTo(0).nullable().after('alipay_trade_no');
    });
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  for (const col of ['storage_per_seat_gb', 'alipay_trade_no', 'out_trade_no']) {
    const has = await knex.schema.hasColumn('subscription_payment_history', col);
    if (has) {
      await knex.schema.alterTable('subscription_payment_history', (table) => {
        if (col === 'out_trade_no') table.dropIndex([], 'idx_sub_payment_out_trade_no');
        table.dropColumn(col);
      });
    }
  }
};
