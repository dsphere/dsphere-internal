// Create usage_events and optional aggregate tables for module/function usage statistics.
// Ref: document-prd/modules/module-function-usage/architecture.md

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('usage_events'))) {
    await knex.schema.createTable('usage_events', function (table) {
      table.bigIncrements('id').primary();
      table.string('user_id', 50).notNullable();
      table.specificType('occurred_at', 'datetime(3)').notNullable();
      table.string('module', 64).notNullable();
      table.string('function', 64).notNullable();
      table.string('session_id', 128).nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.index('occurred_at');
      table.index(['user_id', 'occurred_at']);
      table.index(['module', 'function', 'occurred_at']);
    });
  }

  if (!(await knex.schema.hasTable('usage_daily_module'))) {
    await knex.schema.createTable('usage_daily_module', function (table) {
      table.bigIncrements('id').primary();
      table.date('date').notNullable();
      table.string('module', 64).notNullable();
      table.string('function', 64).notNullable();
      table.integer('count').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['date', 'module', 'function'], { indexName: 'uq_usage_daily_module_date_module_function' });
    });
  }

  if (!(await knex.schema.hasTable('usage_daily_user'))) {
    await knex.schema.createTable('usage_daily_user', function (table) {
      table.bigIncrements('id').primary();
      table.date('date').notNullable();
      table.string('user_id', 50).notNullable();
      table.string('module', 64).notNullable();
      table.string('function', 64).notNullable();
      table.integer('count').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['date', 'user_id', 'module', 'function'], { indexName: 'uq_usage_daily_user_date_user_module_function' });
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('usage_daily_user');
  await knex.schema.dropTableIfExists('usage_daily_module');
  await knex.schema.dropTableIfExists('usage_events');
};
