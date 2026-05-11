/**
 * Create missing HRM compensation/payroll input tables.
 * These tables are used by hrm.compensation.repository.js and must exist in all environments.
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('hrm_compensation_changes'))) {
        await knex.schema.createTable('hrm_compensation_changes', (table) => {
            table.string('id', 36).primary();
            table.string('tenant_id', 36).nullable();
            // Must match users.id (signed INT).
            table.integer('user_id').notNullable();
            table.date('effective_date').nullable();
            table.string('currency', 10).notNullable().defaultTo('CNY');
            table.decimal('current_total', 12, 2).notNullable().defaultTo(0);
            table.decimal('proposed_total', 12, 2).notNullable().defaultTo(0);
            table.string('change_type', 32).notNullable().defaultTo('ADJUSTMENT');
            table.string('status', 32).notNullable().defaultTo('SUBMITTED');
            table.text('reason').nullable();
            table.integer('approved_by').nullable();
            table.timestamp('approved_at').nullable();
            table.integer('created_by').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_hrm_compensation_changes_tenant_id');
            table.index(['user_id', 'created_at'], 'idx_hrm_comp_changes_user_created');
            table.index(['status', 'created_at'], 'idx_hrm_comp_changes_status_created');
            table.index(['effective_date'], 'idx_hrm_comp_changes_effective_date');

            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
            table.foreign('approved_by').references('id').inTable('users').onDelete('SET NULL');
            table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
        });
    }

    if (!(await knex.schema.hasTable('hrm_payroll_input_batches'))) {
        await knex.schema.createTable('hrm_payroll_input_batches', (table) => {
            table.string('id', 36).primary();
            table.string('tenant_id', 36).nullable();
            table.string('name', 255).notNullable();
            table.string('period_month', 7).notNullable();
            table.string('status', 32).notNullable().defaultTo('DRAFT');
            table.integer('snapshot_version').notNullable().defaultTo(1);
            table.integer('created_by').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_hrm_payroll_input_batches_tenant_id');
            table.index(['period_month', 'snapshot_version'], 'idx_hrm_payroll_batches_period_snapshot');
            table.index(['created_at'], 'idx_hrm_payroll_batches_created_at');

            table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
        });
    }

    if (!(await knex.schema.hasTable('hrm_payroll_input_items'))) {
        await knex.schema.createTable('hrm_payroll_input_items', (table) => {
            table.string('id', 36).primary();
            table.string('tenant_id', 36).nullable();
            table.string('batch_id', 36).notNullable();
            // Must match users.id (signed INT).
            table.integer('user_id').notNullable();
            table.string('currency', 10).notNullable().defaultTo('CNY');
            table.decimal('base_pay', 12, 2).notNullable().defaultTo(0);
            table.decimal('adjustments', 12, 2).notNullable().defaultTo(0);
            table.decimal('final_pay', 12, 2).notNullable().defaultTo(0);
            table.string('source_change_id', 36).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_hrm_payroll_input_items_tenant_id');
            table.index(['batch_id'], 'idx_hrm_payroll_items_batch_id');
            table.index(['user_id'], 'idx_hrm_payroll_items_user_id');
            table.index(['source_change_id'], 'idx_hrm_payroll_items_source_change_id');

            table.foreign('batch_id').references('id').inTable('hrm_payroll_input_batches').onDelete('CASCADE');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
            table.foreign('source_change_id').references('id').inTable('hrm_compensation_changes').onDelete('SET NULL');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('hrm_payroll_input_items');
    await knex.schema.dropTableIfExists('hrm_payroll_input_batches');
    await knex.schema.dropTableIfExists('hrm_compensation_changes');
}
