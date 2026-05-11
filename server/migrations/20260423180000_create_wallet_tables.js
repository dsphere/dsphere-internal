/**
 * Create tenant wallet tables for credit-based billing and mock Alipay top-ups.
 * Keeps wallet ownership at the tenant boundary and uses an append-only ledger.
 */

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable('wallet_accounts'))) {
    await knex.schema.createTable('wallet_accounts', (table) => {
      table.increments('id').primary();
      table.string('tenant_id', 36).notNullable().unique();
      table.string('currency', 10).notNullable().defaultTo('CREDIT');
      table.integer('balance_credits').notNullable().defaultTo(0);
      table.enu('status', ['active', 'disabled']).notNullable().defaultTo('active');
      table.dateTime('last_topup_at');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table
        .foreign('tenant_id', 'fk_wallet_accounts_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      table.index(['status'], 'idx_wallet_accounts_status');
    });
  }

  if (!(await knex.schema.hasTable('wallet_topup_orders'))) {
    await knex.schema.createTable('wallet_topup_orders', (table) => {
    table.string('id', 36).primary();
    table.string('tenant_id', 36).notNullable();
    table.integer('wallet_account_id').unsigned().notNullable();
    table.string('out_trade_no', 64).notNullable().unique();
    table.integer('amount_cny_minor').notNullable();
    table.integer('credits_to_grant').notNullable();
    table
      .enu('status', ['pending', 'paid', 'failed', 'cancelled', 'refunded'])
      .notNullable()
      .defaultTo('pending');
    table.string('payment_channel', 32).notNullable().defaultTo('alipay');
    table.string('alipay_trade_no', 64);
    table.json('notify_payload_json');
    table.integer('created_by');
    table.dateTime('paid_at');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table
      .foreign('tenant_id', 'fk_wallet_topup_orders_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
    table
      .foreign('wallet_account_id', 'fk_wallet_topup_orders_wallet_account_id')
      .references('id')
      .inTable('wallet_accounts')
      .onDelete('CASCADE');
    table.index(['tenant_id'], 'idx_wallet_topup_orders_tenant_id');
    table.index(['status'], 'idx_wallet_topup_orders_status');
    table.index(['paid_at'], 'idx_wallet_topup_orders_paid_at');
    });
  }

  if (!(await knex.schema.hasTable('wallet_ai_usage'))) {
    await knex.schema.createTable('wallet_ai_usage', (table) => {
    table.string('id', 36).primary();
    table.string('tenant_id', 36).notNullable();
    table.integer('wallet_account_id').unsigned().notNullable();
    table.string('request_id', 64).notNullable().unique();
    table.string('operation', 100).notNullable();
    table.string('provider', 50).notNullable();
    table.string('model_name', 100).notNullable();
    table.string('model_source', 32).notNullable().defaultTo('platform');
    table.integer('platform_model_config_id').unsigned().nullable();
    table.integer('prompt_tokens').notNullable().defaultTo(0);
    table.integer('completion_tokens').notNullable().defaultTo(0);
    table.integer('total_tokens').notNullable().defaultTo(0);
    table.json('pricing_snapshot_json');
    table.integer('charged_credits').notNullable().defaultTo(0);
    table.enu('status', ['estimated', 'charged', 'failed', 'skipped']).notNullable().defaultTo('charged');
    table.integer('user_id');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table
      .foreign('tenant_id', 'fk_wallet_ai_usage_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
    table
      .foreign('wallet_account_id', 'fk_wallet_ai_usage_wallet_account_id')
      .references('id')
      .inTable('wallet_accounts')
      .onDelete('CASCADE');
    // Foreign key to platform_ai_model_configs added later after that table is created
    table.index(['tenant_id'], 'idx_wallet_ai_usage_tenant_id');
    table.index(['model_source'], 'idx_wallet_ai_usage_model_source');
    table.index(['created_at'], 'idx_wallet_ai_usage_created_at');
    });
  }

  if (!(await knex.schema.hasTable('wallet_transactions'))) {
    await knex.schema.createTable('wallet_transactions', (table) => {
    table.string('id', 36).primary();
    table.string('tenant_id', 36).notNullable();
    table.integer('wallet_account_id').unsigned().notNullable();
    table.string('topup_order_id', 36);
    table.string('ai_usage_id', 36);
    table.enu('type', ['topup', 'debit', 'refund', 'adjustment', 'reversal']).notNullable();
    table.enu('direction', ['credit', 'debit']).notNullable();
    table.integer('amount_credits').notNullable();
    table.integer('balance_after_credits').notNullable();
    table.string('reference_type', 50);
    table.string('reference_id', 64);
    table.string('description', 255);
    table.json('metadata_json');
    table.integer('created_by');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table
      .foreign('tenant_id', 'fk_wallet_transactions_tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE');
    table
      .foreign('wallet_account_id', 'fk_wallet_transactions_wallet_account_id')
      .references('id')
      .inTable('wallet_accounts')
      .onDelete('CASCADE');
    table
      .foreign('topup_order_id', 'fk_wallet_transactions_topup_order_id')
      .references('id')
      .inTable('wallet_topup_orders')
      .onDelete('SET NULL');
    table
      .foreign('ai_usage_id', 'fk_wallet_transactions_ai_usage_id')
      .references('id')
      .inTable('wallet_ai_usage')
      .onDelete('SET NULL');
    table.index(['tenant_id'], 'idx_wallet_transactions_tenant_id');
    table.index(['wallet_account_id', 'created_at'], 'idx_wallet_transactions_wallet_account_created');
    table.index(['direction', 'created_at'], 'idx_wallet_transactions_direction_created');
    });
  }
};

export const down = async function down(knex) {
  await knex.schema.dropTableIfExists('wallet_transactions');
  await knex.schema.dropTableIfExists('wallet_ai_usage');
  await knex.schema.dropTableIfExists('wallet_topup_orders');
  await knex.schema.dropTableIfExists('wallet_accounts');
};
