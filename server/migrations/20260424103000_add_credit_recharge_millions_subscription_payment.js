/**
 * Bundled AI credit recharge (million-credit units) on subscription_payment_history.
 * Persisted on Alipay pending rows; granted to wallet after payment via wallet.service.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasCol = await knex.schema.hasColumn('subscription_payment_history', 'credit_recharge_millions');
  if (!hasCol) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table
        .decimal('credit_recharge_millions', 12, 4)
        .nullable()
        .comment('AI credits purchased in millions, bundled in subscription Alipay payment');
    });
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasCol = await knex.schema.hasColumn('subscription_payment_history', 'credit_recharge_millions');
  if (hasCol) {
    await knex.schema.alterTable('subscription_payment_history', (table) => {
      table.dropColumn('credit_recharge_millions');
    });
  }
};
