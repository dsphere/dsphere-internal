export async function up(knex) {
    const hasSickLeave = await knex.schema.hasTable('hr_sick_leave_requests');
    if (!hasSickLeave) {
        await knex.schema.createTable('hr_sick_leave_requests', function (table) {
            table.string('id', 36).primary();
            table.integer('employee_id').notNullable().references('id').inTable('users');
            table.string('leave_type', 50).notNullable();
            table.date('start_date').notNullable();
            table.date('end_date').notNullable();
            table.decimal('days', 6, 2).notNullable().defaultTo(0);
            table.text('reason').nullable();
            table.enum('status', ['Pending', 'Approved', 'Rejected', 'Cancelled']).defaultTo('Pending');
            table.text('review_comment').nullable();
            table.integer('reviewed_by').nullable().references('id').inTable('users');
            table.timestamp('reviewed_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['employee_id', 'status', 'start_date'], 'idx_hr_leave_employee_status_start');
        });
    }

    const hasSalary = await knex.schema.hasTable('hr_salary_records');
    if (!hasSalary) {
        await knex.schema.createTable('hr_salary_records', function (table) {
            table.string('id', 36).primary();
            table.integer('employee_id').notNullable().references('id').inTable('users');
            table.date('effective_date').notNullable();
            table.string('currency', 10).defaultTo('CNY');
            table.text('base_salary_enc').notNullable();
            table.text('bonus_enc').notNullable();
            table.text('allowance_enc').notNullable();
            table.text('deduction_enc').notNullable();
            table.text('total_comp_enc').notNullable();
            table.integer('created_by').nullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['employee_id', 'effective_date'], 'idx_hr_salary_employee_effective');
        });
    }

    const hasSalaryAudit = await knex.schema.hasTable('hr_salary_access_audit');
    if (!hasSalaryAudit) {
        await knex.schema.createTable('hr_salary_access_audit', function (table) {
            table.string('id', 36).primary();
            table.integer('actor_user_id').notNullable().references('id').inTable('users');
            table.integer('target_employee_id').notNullable().references('id').inTable('users');
            table.string('action', 50).notNullable();
            table.text('reason').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.index(['target_employee_id', 'created_at'], 'idx_hr_salary_audit_target_created');
        });
    }

    const hasKpiCycle = await knex.schema.hasTable('hr_kpi_cycles');
    if (!hasKpiCycle) {
        await knex.schema.createTable('hr_kpi_cycles', function (table) {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.date('period_start').notNullable();
            table.date('period_end').notNullable();
            table.enum('status', ['Open', 'Closed']).defaultTo('Open');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        });
    }

    const hasKpiTemplate = await knex.schema.hasTable('hr_kpi_templates');
    if (!hasKpiTemplate) {
        await knex.schema.createTable('hr_kpi_templates', function (table) {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.text('description').nullable();
            table.json('weight_schema_json').nullable();
            table.integer('created_by').nullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        });
    }

    const hasKpiAssignment = await knex.schema.hasTable('hr_kpi_assignments');
    if (!hasKpiAssignment) {
        await knex.schema.createTable('hr_kpi_assignments', function (table) {
            table.string('id', 36).primary();
            table.string('cycle_id', 36).notNullable().references('id').inTable('hr_kpi_cycles').onDelete('CASCADE');
            table.integer('employee_id').notNullable().references('id').inTable('users');
            table.integer('manager_id').nullable().references('id').inTable('users');
            table.string('template_id', 36).notNullable().references('id').inTable('hr_kpi_templates');
            table.text('self_note').nullable();
            table.text('manager_score_enc').nullable();
            table.text('final_score_enc').nullable();
            table.enum('status', ['Assigned', 'In Progress', 'Reviewed', 'Closed']).defaultTo('Assigned');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['employee_id', 'cycle_id'], 'idx_hr_kpi_employee_cycle');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('hr_kpi_assignments');
    await knex.schema.dropTableIfExists('hr_kpi_templates');
    await knex.schema.dropTableIfExists('hr_kpi_cycles');
    await knex.schema.dropTableIfExists('hr_salary_access_audit');
    await knex.schema.dropTableIfExists('hr_salary_records');
    await knex.schema.dropTableIfExists('hr_sick_leave_requests');
}
