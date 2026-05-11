const HRM_CHILD_TABLES = [
    'hrm_employee_lifecycle_history',
    'hrm_attendance_records',
    'hrm_leave_balances',
    'hrm_leave_requests',
    'hrm_checklist_instances',
    'hrm_performance_reviews',
    'hrm_compensation_changes',
    'hrm_payroll_input_items'
];

const hasColumn = async (knex, tableName, columnName) => knex.schema.hasColumn(tableName, columnName);

const ensureUsersMetadataColumns = async (knex) => {
    if (!(await knex.schema.hasTable('users'))) return;

    await knex.schema.alterTable('users', (table) => {
        if (!table) return;
    });

    if (!(await hasColumn(knex, 'users', 'org_id'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('org_id', 36).nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'employee_no'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('employee_no', 64).nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'position_id'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('position_id', 36).nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'line_manager_user_id'))) {
        await knex.schema.alterTable('users', (table) => {
            table.integer('line_manager_user_id').nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'join_date'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('join_date').nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'probation_end_date'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('probation_end_date').nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'fitst_working_date'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('fitst_working_date').nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'last_working_day'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('last_working_day').nullable();
        });
    }
    if (!(await hasColumn(knex, 'users', 'employment_status'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('employment_status', 32).notNullable().defaultTo('ACTIVE');
        });
    }
    if (!(await hasColumn(knex, 'users', 'resume_file_url'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('resume_file_url', 500).nullable();
        });
    }

    // Add indexes/foreign keys after columns exist.
    await knex.schema.alterTable('users', (table) => {
        table.index(['employee_no'], 'idx_users_employee_no');
    }).catch(() => {});
    await knex.schema.alterTable('users', (table) => {
        table.foreign('line_manager_user_id').references('users.id').onDelete('SET NULL');
    }).catch(() => {});
    await knex.schema.alterTable('users', (table) => {
        table.foreign('org_id').references('hrm_organizations.id').onDelete('SET NULL');
    }).catch(() => {});
    await knex.schema.alterTable('users', (table) => {
        table.foreign('position_id').references('hrm_positions.id').onDelete('SET NULL');
    }).catch(() => {});
};

const backfillUsersFromTeamMembers = async (knex) => {
    if (!(await knex.schema.hasTable('team_members'))) return;

    await knex.raw(
        `UPDATE users u
         JOIN (
           SELECT tm.*
           FROM team_members tm
           JOIN (
             SELECT user_id, MIN(id) AS min_id
             FROM team_members
             GROUP BY user_id
           ) pick ON pick.min_id = tm.id
         ) src ON src.user_id = u.id
         SET
           u.team_id = COALESCE(u.team_id, src.team_id),
           u.org_id = COALESCE(u.org_id, src.org_id),
           u.employee_no = COALESCE(u.employee_no, src.employee_no),
           u.position_id = COALESCE(u.position_id, src.position_id),
           u.line_manager_user_id = COALESCE(u.line_manager_user_id, src.line_manager_user_id),
           u.join_date = COALESCE(u.join_date, src.join_date),
           u.probation_end_date = COALESCE(u.probation_end_date, src.probation_end_date),
           u.fitst_working_date = COALESCE(u.fitst_working_date, src.fitst_working_date),
           u.last_working_day = COALESCE(u.last_working_day, src.last_working_day),
           u.employment_status = COALESCE(u.employment_status, src.employment_status),
           u.location = COALESCE(NULLIF(u.location, ''), src.work_location),
           u.phone = COALESCE(NULLIF(u.phone, ''), src.phone)`
    );
};

const migrateChildTableToUserId = async (knex, tableName) => {
    if (!(await knex.schema.hasTable(tableName))) return;

    if (!(await hasColumn(knex, tableName, 'user_id'))) {
        await knex.schema.alterTable(tableName, (table) => {
            table.integer('user_id').nullable();
        });
    }

    if (await hasColumn(knex, tableName, 'team_member_id') && await knex.schema.hasTable('team_members')) {
        await knex.raw(
            `UPDATE ${tableName} t
             JOIN team_members tm ON tm.id = t.team_member_id
             SET t.user_id = tm.user_id
             WHERE t.user_id IS NULL`
        );
    }

    await knex.schema.alterTable(tableName, (table) => {
        table.foreign('user_id').references('users.id').onDelete('CASCADE');
    }).catch(() => {});

    await knex.schema.alterTable(tableName, (table) => {
        table.dropForeign('team_member_id');
    }).catch(() => {});
    await knex.schema.alterTable(tableName, (table) => {
        table.dropColumn('team_member_id');
    }).catch(() => {});
};

export async function up(knex) {
    await ensureUsersMetadataColumns(knex);
    await backfillUsersFromTeamMembers(knex);

    for (const tableName of HRM_CHILD_TABLES) {
        await migrateChildTableToUserId(knex, tableName);
    }

    if (await knex.schema.hasTable('hrm_attendance_records')) {
        await knex.schema.alterTable('hrm_attendance_records', (table) => {
            table.unique(['user_id', 'work_date'], { indexName: 'uq_hrm_attendance_user_date' });
        }).catch(() => {});
    }

    if (await knex.schema.hasTable('hrm_leave_balances')) {
        await knex.schema.alterTable('hrm_leave_balances', (table) => {
            table.unique(['user_id', 'leave_type', 'year'], { indexName: 'uq_hrm_leave_balance_user_type_year' });
        }).catch(() => {});
    }

    if (await knex.schema.hasTable('team_members')) {
        await knex.schema.dropTable('team_members');
    }
}

export async function down() {
    // Irreversible by design: this migration consolidates team_members into users.
}
