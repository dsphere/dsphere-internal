/**
 * Migration: Create customer_deploy_logs table for AES-encrypted deployment memos.
 * Also grants the two new permission keys to the Admin role.
 */

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('customer_deploy_logs'))) {
    await knex.schema.createTable('customer_deploy_logs', function (table) {
      table.increments('id').primary();
      table.integer('customer_id').notNullable();
      table.string('title', 255).notNullable();
      table.text('content', 'longtext').nullable();
      table.string('environment', 100).nullable();
      table.string('version', 100).nullable();
      table.date('deploy_date').nullable();
      table.string('status', 30).notNullable().defaultTo('Planned');
      table.integer('created_by').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());

      table.foreign('customer_id').references('id').inTable('customers').onDelete('CASCADE');
      table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');

      table.index('customer_id', 'idx_customer_deploy_logs_customer_id');
      table.index('deploy_date', 'idx_customer_deploy_logs_deploy_date');
      table.index('status', 'idx_customer_deploy_logs_status');
      table.index('created_by', 'idx_customer_deploy_logs_created_by');
    });
  }

  const NEW_KEYS = [
    'PAGE_CUSTOMERS_TAB_DEPLOY_LOGS',
    'PAGE_CUSTOMERS_DEPLOY_LOG_DELETE',
  ];

  const adminRow = await knex('roles').where({ name: 'Admin' }).first();
  if (adminRow) {
    let perms = [];
    try {
      perms = typeof adminRow.permissions === 'string'
        ? JSON.parse(adminRow.permissions)
        : (adminRow.permissions || []);
    } catch { perms = []; }
    if (!Array.isArray(perms)) perms = [];

    const missing = NEW_KEYS.filter((k) => !perms.includes(k));
    if (missing.length > 0) {
      const merged = [...perms, ...missing];
      await knex('roles').where({ name: 'Admin' }).update({
        permissions: JSON.stringify(merged),
        page_access: JSON.stringify(merged),
        updated_at: knex.fn.now(),
      });
    }
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('customer_deploy_logs');

  const REMOVE_KEYS = [
    'PAGE_CUSTOMERS_TAB_DEPLOY_LOGS',
    'PAGE_CUSTOMERS_DEPLOY_LOG_DELETE',
  ];

  const adminRow = await knex('roles').where({ name: 'Admin' }).first();
  if (adminRow) {
    let perms = [];
    try {
      perms = typeof adminRow.permissions === 'string'
        ? JSON.parse(adminRow.permissions)
        : (adminRow.permissions || []);
    } catch { perms = []; }
    if (!Array.isArray(perms)) perms = [];

    const cleaned = perms.filter((k) => !REMOVE_KEYS.includes(k));
    await knex('roles').where({ name: 'Admin' }).update({
      permissions: JSON.stringify(cleaned),
      page_access: JSON.stringify(cleaned),
      updated_at: knex.fn.now(),
    });
  }
};
