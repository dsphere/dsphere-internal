/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  await knex.schema
    .createTable('leave_types', function(table) {
      table.string('id', 36).primary();
      table.string('name', 255).notNullable();
      table.enu('paid_type', ['FULL', 'UNPAID', 'PROPORTIONAL']).defaultTo('FULL');
      table.decimal('paid_ratio', 5, 2).nullable();
      table.enu('min_unit', ['DAY', 'HALF_DAY', 'HOUR']).defaultTo('HALF_DAY');
      table.json('issuance_rules').nullable();
      table.json('usage_rules').nullable();
      table.enu('status', ['ACTIVE', 'INACTIVE']).defaultTo('ACTIVE');
      table.integer('sort_order').defaultTo(0);
      table.integer('created_by').nullable();
      table.integer('updated_by').nullable();
      table.datetime('created_at').defaultTo(knex.fn.now());
      table.datetime('updated_at').defaultTo(knex.fn.now());
    })
    .createTable('leave_entitlements', function(table) {
      table.string('id', 36).primary();
      table.integer('user_id').notNullable();
      table.string('leave_type_id', 36).notNullable();
      table.decimal('total_amount', 8, 2).notNullable();
      table.decimal('used_amount', 8, 2).defaultTo(0.00);
      table.decimal('frozen_amount', 8, 2).defaultTo(0.00);
      table.date('valid_from').notNullable();
      table.date('valid_to').nullable();
      table.enu('issue_type', ['AUTO', 'MANUAL', 'CARRYOVER', 'COMPENSATORY']).defaultTo('MANUAL');
      table.integer('version').defaultTo(0); // For optimistic locking
      table.integer('created_by').nullable();
      table.datetime('created_at').defaultTo(knex.fn.now());
      table.datetime('updated_at').defaultTo(knex.fn.now());

      table.index('user_id');
      table.index('leave_type_id');
      table.index('valid_to'); // Useful for expiration queries
    })
    .createTable('leave_requests', function(table) {
      table.string('id', 36).primary();
      table.integer('user_id').notNullable();
      table.string('leave_type_id', 36).notNullable();
      table.datetime('start_time').notNullable();
      table.datetime('end_time').notNullable();
      table.decimal('duration_hours', 8, 2).notNullable();
      table.enu('status', ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'REVOKING']).defaultTo('PENDING');
      table.text('reason').nullable();
      table.json('attachments').nullable();
      table.json('deduction_details').nullable();
      table.integer('created_by').nullable();
      table.datetime('created_at').defaultTo(knex.fn.now());
      table.datetime('updated_at').defaultTo(knex.fn.now());

      table.index('user_id');
      table.index('leave_type_id');
      table.index('status');
    })
    .createTable('leave_audit_logs', function(table) {
      table.string('id', 36).primary();
      table.enu('action_type', ['ENTITLEMENT_ADJUST', 'RULE_UPDATE', 'REQUEST_CANCEL', 'ENTITLEMENT_IMPORT']).notNullable();
      table.string('target_id', 36).nullable();
      table.integer('operated_by').notNullable();
      table.json('before_state').nullable();
      table.json('after_state').nullable();
      table.text('reason').nullable();
      table.datetime('created_at').defaultTo(knex.fn.now());

      table.index('target_id');
      table.index('action_type');
    });

  // Adding the generated column for leave_entitlements.available_amount
  // Using raw SQL for MySQL specific syntax
  await knex.raw(`
    ALTER TABLE leave_entitlements 
    ADD COLUMN available_amount DECIMAL(8, 2) GENERATED ALWAYS AS (total_amount - used_amount - frozen_amount) VIRTUAL
  `);
}

export async function down(knex) {
  await knex.schema
    .dropTableIfExists('leave_audit_logs')
    .dropTableIfExists('leave_requests')
    .dropTableIfExists('leave_entitlements')
    .dropTableIfExists('leave_types');
}
