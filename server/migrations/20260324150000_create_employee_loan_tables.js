/**
 * Employee loan advances + writeoffs (replaces purchase_requests per 052).
 * Three-way sync: prisma + init_v5.sql updated in same change set.
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('employee_loan_advances'))) {
        await knex.schema.createTable('employee_loan_advances', (table) => {
            table.increments('id').primary();
            // Must match users.id (signed INT); UNSIGNED is incompatible with FK to users.
            table.integer('user_id').notNullable().comment('Applicant');
            table.decimal('amount', 15, 2).notNullable();
            table.string('currency', 10).notNullable().defaultTo('CNY');
            table.text('purpose').notNullable();
            table.text('repayment_note').nullable();
            table.json('payee_snapshot').nullable();
            table.string('status', 32).notNullable().defaultTo('draft').index();
            table.decimal('remaining_amount', 15, 2).notNullable().defaultTo(0);
            table.timestamp('paid_at').nullable();
            table.integer('paid_by_user_id').nullable();
            table.text('rejection_reason').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['user_id', 'created_at'], 'idx_employee_loan_advances_user_created');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('employee_loan_writeoffs'))) {
        await knex.schema.createTable('employee_loan_writeoffs', (table) => {
            table.increments('id').primary();
            table.integer('user_id').notNullable();
            table.decimal('total_amount', 15, 2).notNullable();
            table.json('invoice_attachment_refs').nullable();
            table.text('description').nullable();
            table.json('invoice_ai_snapshot').nullable();
            table.string('status', 32).notNullable().defaultTo('draft').index();
            table.timestamp('posted_at').nullable();
            table.text('rejection_reason').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['user_id', 'created_at'], 'idx_employee_loan_writeoffs_user_created');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('employee_loan_writeoff_allocations'))) {
        await knex.schema.createTable('employee_loan_writeoff_allocations', (table) => {
            table.increments('id').primary();
            table.integer('writeoff_id').unsigned().notNullable();
            table.integer('advance_id').unsigned().notNullable();
            table.integer('sequence_order').notNullable();
            table.decimal('allocated_amount', 15, 2).notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.unique(['writeoff_id', 'sequence_order'], 'uq_writeoff_alloc_seq');
            table.index('advance_id', 'idx_alloc_advance_id');
            table.foreign('writeoff_id').references('id').inTable('employee_loan_writeoffs').onDelete('CASCADE');
            table.foreign('advance_id').references('id').inTable('employee_loan_advances').onDelete('RESTRICT');
        });
    }

    if (!(await knex.schema.hasTable('employee_loan_advance_approvals'))) {
        await knex.schema.createTable('employee_loan_advance_approvals', (table) => {
            table.increments('id').primary();
            table.integer('advance_id').unsigned().notNullable();
            table.integer('approver_id').unsigned().nullable();
            table.string('approver_role', 50).nullable();
            table.integer('step_order').notNullable();
            table.enum('status', ['Pending', 'Approved', 'Rejected', 'Skipped']).notNullable().defaultTo('Pending');
            table.text('comments').nullable();
            table.timestamp('acted_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['advance_id', 'step_order'], 'idx_el_adv_app_adv_step');
            table.index(['advance_id', 'status'], 'idx_el_adv_app_adv_status');
            table.foreign('advance_id').references('id').inTable('employee_loan_advances').onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('employee_loan_writeoff_approvals'))) {
        await knex.schema.createTable('employee_loan_writeoff_approvals', (table) => {
            table.increments('id').primary();
            table.integer('writeoff_id').unsigned().notNullable();
            table.integer('approver_id').unsigned().nullable();
            table.string('approver_role', 50).nullable();
            table.integer('step_order').notNullable();
            table.enum('status', ['Pending', 'Approved', 'Rejected', 'Skipped']).notNullable().defaultTo('Pending');
            table.text('comments').nullable();
            table.timestamp('acted_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['writeoff_id', 'step_order'], 'idx_el_wo_app_wo_step');
            table.foreign('writeoff_id').references('id').inTable('employee_loan_writeoffs').onDelete('CASCADE');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('employee_loan_writeoff_approvals');
    await knex.schema.dropTableIfExists('employee_loan_advance_approvals');
    await knex.schema.dropTableIfExists('employee_loan_writeoff_allocations');
    await knex.schema.dropTableIfExists('employee_loan_writeoffs');
    await knex.schema.dropTableIfExists('employee_loan_advances');
}
