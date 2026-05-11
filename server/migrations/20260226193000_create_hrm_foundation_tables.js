export async function up(knex) {
    const hasOrganizations = await knex.schema.hasTable('hrm_organizations');
    if (!hasOrganizations) {
        await knex.schema.createTable('hrm_organizations', function (table) {
            table.string('id', 36).primary();
            table.string('code', 64).notNullable().unique();
            table.string('name', 255).notNullable();
            table.string('parent_org_id', 36).nullable().references('id').inTable('hrm_organizations').onDelete('SET NULL');
            table.string('status', 20).notNullable().defaultTo('ACTIVE');
            table.integer('manager_user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.text('description').nullable();
            table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['parent_org_id'], 'idx_hrm_org_parent');
            table.index(['status', 'name'], 'idx_hrm_org_status_name');
        });
    }

    const hasPositions = await knex.schema.hasTable('hrm_positions');
    if (!hasPositions) {
        await knex.schema.createTable('hrm_positions', function (table) {
            table.string('id', 36).primary();
            table.string('code', 64).notNullable().unique();
            table.string('title', 255).notNullable();
            table.string('org_id', 36).nullable().references('id').inTable('hrm_organizations').onDelete('SET NULL');
            table.string('level', 32).nullable();
            table.string('employment_type', 32).notNullable().defaultTo('FULL_TIME');
            table.string('status', 20).notNullable().defaultTo('ACTIVE');
            table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['org_id', 'status'], 'idx_hrm_pos_org_status');
        });
    }

    const hasEmployeeProfiles = await knex.schema.hasTable('hrm_employee_profiles');
    if (!hasEmployeeProfiles) {
        await knex.schema.createTable('hrm_employee_profiles', function (table) {
            table.string('id', 36).primary();
            table.integer('user_id').notNullable().unique().references('id').inTable('users').onDelete('CASCADE');
            table.string('employee_no', 64).notNullable().unique();
            table.string('org_id', 36).nullable().references('id').inTable('hrm_organizations').onDelete('SET NULL');
            table.string('position_id', 36).nullable().references('id').inTable('hrm_positions').onDelete('SET NULL');
            table.integer('line_manager_user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.date('join_date').nullable();
            table.date('probation_end_date').nullable();
            table.date('last_working_day').nullable();
            table.string('employment_status', 32).notNullable().defaultTo('ACTIVE');
            table.string('work_location', 128).nullable();
            table.string('phone', 64).nullable();
            table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['org_id', 'employment_status'], 'idx_hrm_profile_org_status');
            table.index(['line_manager_user_id'], 'idx_hrm_profile_manager');
        });
    }

    const hasLifecycleHistory = await knex.schema.hasTable('hrm_employee_lifecycle_history');
    if (!hasLifecycleHistory) {
        await knex.schema.createTable('hrm_employee_lifecycle_history', function (table) {
            table.string('id', 36).primary();
            table.string('employee_profile_id', 36).notNullable().references('id').inTable('hrm_employee_profiles').onDelete('CASCADE');
            table.string('from_status', 32).nullable();
            table.string('to_status', 32).notNullable();
            table.date('effective_date').nullable();
            table.text('reason').nullable();
            table.integer('changed_by').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.index(['employee_profile_id', 'created_at'], 'idx_hrm_lifecycle_profile_created');
        });
    }

    const hasAttendance = await knex.schema.hasTable('hrm_attendance_records');
    if (!hasAttendance) {
        await knex.schema.createTable('hrm_attendance_records', function (table) {
            table.string('id', 36).primary();
            table.string('employee_profile_id', 36).notNullable().references('id').inTable('hrm_employee_profiles').onDelete('CASCADE');
            table.date('work_date').notNullable();
            table.string('status', 32).notNullable().defaultTo('PRESENT');
            table.timestamp('check_in_at').nullable();
            table.timestamp('check_out_at').nullable();
            table.decimal('worked_hours', 8, 2).nullable();
            table.text('remark').nullable();
            table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.unique(['employee_profile_id', 'work_date'], { indexName: 'uq_hrm_attendance_profile_date' });
            table.index(['work_date', 'status'], 'idx_hrm_attendance_date_status');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('hrm_attendance_records');
    await knex.schema.dropTableIfExists('hrm_employee_lifecycle_history');
    await knex.schema.dropTableIfExists('hrm_employee_profiles');
    await knex.schema.dropTableIfExists('hrm_positions');
    await knex.schema.dropTableIfExists('hrm_organizations');
}
