/**
 * Drop legacy HRM leave tables (replaced by leave_types / leave_entitlements / leave_requests).
 * Rollback recreates empty tables matching the last application schema (no data restore).
 */

export const up = async function (knex) {
    await knex.schema.dropTableIfExists('hrm_leave_requests');
    await knex.schema.dropTableIfExists('hrm_leave_balances');
    await knex.schema.dropTableIfExists('hrm_leave_policies');
};

export const down = async function (knex) {
    if (!(await knex.schema.hasTable('hrm_leave_policies'))) {
        await knex.schema.createTable('hrm_leave_policies', function (table) {
            table.string('id', 36).primary();
            table.string('leave_type', 32).notNullable();
            table.string('calculation_type', 16).notNullable().defaultTo('FIXED');
            table.decimal('annual_quota_days', 8, 2).notNullable().defaultTo(0);
            table.string('gender', 16).nullable().defaultTo('ALL');
            table.string('status', 20).notNullable().defaultTo('ACTIVE');
            table.text('description').nullable();
            table.integer('created_by').unsigned().nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['leave_type', 'status'], 'idx_hrm_leave_policy_type_status');
            table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (!(await knex.schema.hasTable('hrm_leave_balances'))) {
        await knex.schema.createTable('hrm_leave_balances', function (table) {
            table.string('id', 36).primary();
            table.integer('user_id').unsigned().notNullable();
            table.string('leave_type', 32).notNullable();
            table.integer('year').notNullable();
            table.decimal('allocated_days', 8, 2).notNullable().defaultTo(0);
            table.decimal('used_days', 8, 2).notNullable().defaultTo(0);
            table.decimal('pending_days', 8, 2).notNullable().defaultTo(0);
            table.decimal('available_days', 8, 2).notNullable().defaultTo(0);
            table.integer('updated_by').unsigned().nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.unique(['user_id', 'leave_type', 'year'], { indexName: 'uq_hrm_leave_balance_user_type_year' });
            table.index(['user_id', 'year'], 'idx_hrm_leave_balance_user_year');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
            table.foreign('updated_by').references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (!(await knex.schema.hasTable('hrm_leave_requests'))) {
        await knex.schema.createTable('hrm_leave_requests', function (table) {
            table.string('id', 36).primary();
            table.integer('user_id').unsigned().notNullable();
            table.string('policy_id', 36).nullable();
            table.string('leave_type', 32).notNullable();
            table.date('start_date').notNullable();
            table.date('end_date').notNullable();
            table.decimal('days', 8, 2).notNullable().defaultTo(0);
            table.text('reason').nullable();
            table.string('status', 20).notNullable().defaultTo('PENDING');
            table.text('review_comment').nullable();
            table.integer('reviewed_by').unsigned().nullable();
            table.timestamp('reviewed_at').nullable();
            table.integer('created_by').unsigned().nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['user_id', 'status', 'start_date'], 'idx_hrm_leave_request_user_status_start');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
            table.foreign('policy_id').references('id').inTable('hrm_leave_policies').onDelete('SET NULL');
            table.foreign('reviewed_by').references('id').inTable('users').onDelete('SET NULL');
            table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
        });
    }
};
