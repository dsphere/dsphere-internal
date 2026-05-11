/**
 * Extend change_type enum to support add_capacity and internal_adjustment.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  const hasChangeType = await knex.schema.hasColumn('subscription_payment_history', 'change_type');
  if (!hasChangeType) return;

  await knex.raw(`
    ALTER TABLE subscription_payment_history
    MODIFY COLUMN change_type
      ENUM('initial','renew','add_seats','add_storage','add_capacity','upgrade','downgrade','internal_adjustment')
      NOT NULL DEFAULT 'initial'
  `);
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('subscription_payment_history');
  if (!hasTable) return;

  await knex.raw(`
    ALTER TABLE subscription_payment_history
    MODIFY COLUMN change_type
      ENUM('initial','renew','add_seats','add_storage','upgrade','downgrade')
      NOT NULL DEFAULT 'initial'
  `);
};
