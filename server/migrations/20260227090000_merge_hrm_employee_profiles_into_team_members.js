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

const ensureTeamMembersColumns = async (knex) => {
    const hasTeamMembers = await knex.schema.hasTable('team_members');
    if (!hasTeamMembers) return;

    if (!(await hasColumn(knex, 'team_members', 'org_id'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('org_id', 36).nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'employee_no'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('employee_no', 64).nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'position_id'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('position_id', 36).nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'line_manager_user_id'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.integer('line_manager_user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'join_date'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.date('join_date').nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'probation_end_date'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.date('probation_end_date').nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'last_working_day'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.date('last_working_day').nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'employment_status'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('employment_status', 32).notNullable().defaultTo('ACTIVE');
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'work_location'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('work_location', 128).nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'phone'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('phone', 64).nullable();
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'created_by'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'created_at'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.timestamp('created_at').defaultTo(knex.fn.now());
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'updated_at'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        });
    }
    if (!(await hasColumn(knex, 'team_members', 'hrm_profile_id'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.string('hrm_profile_id', 36).nullable();
        });
    }
};

const backfillTeamMembersFromProfiles = async (knex) => {
    const hasProfiles = await knex.schema.hasTable('hrm_employee_profiles');
    if (!hasProfiles) return;

    const [teamRows] = await knex.raw('SELECT id FROM teams ORDER BY id ASC LIMIT 1');
    const fallbackTeamId = Array.isArray(teamRows) && teamRows[0] ? Number(teamRows[0].id) : null;

    await knex.raw(
        `INSERT INTO team_members
         (team_id, user_id, role, joined_at, org_id, employee_no, position_id, line_manager_user_id, join_date,
          probation_end_date, last_working_day, employment_status, work_location, phone, created_by, created_at, updated_at, hrm_profile_id)
         SELECT
            COALESCE(u.team_id, ?) AS team_id,
            p.user_id,
            'Employee' AS role,
            COALESCE(p.join_date, p.created_at, NOW()) AS joined_at,
            p.org_id,
            p.employee_no,
            p.position_id,
            p.line_manager_user_id,
            p.join_date,
            p.probation_end_date,
            p.last_working_day,
            p.employment_status,
            p.work_location,
            p.phone,
            p.created_by,
            p.created_at,
            p.updated_at,
            p.id
         FROM hrm_employee_profiles p
         LEFT JOIN users u ON u.id = p.user_id
         LEFT JOIN team_members tm ON tm.user_id = p.user_id
         WHERE tm.id IS NULL
           AND COALESCE(u.team_id, ?) IS NOT NULL`,
        [fallbackTeamId, fallbackTeamId]
    );

    await knex.raw(
        `UPDATE team_members tm
         JOIN (
            SELECT user_id, MIN(id) AS min_id
            FROM team_members
            GROUP BY user_id
         ) primary_tm ON primary_tm.min_id = tm.id
         JOIN hrm_employee_profiles p ON p.user_id = tm.user_id
         SET tm.org_id = p.org_id,
             tm.employee_no = p.employee_no,
             tm.position_id = p.position_id,
             tm.line_manager_user_id = p.line_manager_user_id,
             tm.join_date = p.join_date,
             tm.probation_end_date = p.probation_end_date,
             tm.last_working_day = p.last_working_day,
             tm.employment_status = p.employment_status,
             tm.work_location = p.work_location,
             tm.phone = p.phone,
             tm.created_by = p.created_by,
             tm.created_at = COALESCE(tm.created_at, p.created_at),
             tm.updated_at = COALESCE(p.updated_at, tm.updated_at, NOW()),
             tm.hrm_profile_id = p.id`
    );
};

const addAndBackfillTeamMemberId = async (knex, tableName) => {
    if (!(await knex.schema.hasTable(tableName))) return;

    if (!(await hasColumn(knex, tableName, 'team_member_id'))) {
        await knex.schema.alterTable(tableName, (table) => {
            table.integer('team_member_id').nullable();
        });
    }

    await knex.raw(
        `UPDATE ${tableName} t
         JOIN hrm_employee_profiles p ON p.id = t.employee_profile_id
         JOIN (
            SELECT user_id, MIN(id) AS team_member_id
            FROM team_members
            GROUP BY user_id
         ) tm ON tm.user_id = p.user_id
         SET t.team_member_id = tm.team_member_id
         WHERE t.team_member_id IS NULL`
    );
};

const assertNoUnmappedRows = async (knex, tableName) => {
    if (!(await knex.schema.hasTable(tableName))) return;
    if (!(await hasColumn(knex, tableName, 'employee_profile_id'))) return;
    if (!(await hasColumn(knex, tableName, 'team_member_id'))) return;

    const [rows] = await knex.raw(
        `SELECT COUNT(*) AS total
         FROM ${tableName}
         WHERE employee_profile_id IS NOT NULL
           AND team_member_id IS NULL`
    );
    const total = Number(rows?.[0]?.total || 0);
    if (total > 0) {
        throw new Error(`[HRM migration] ${tableName} has ${total} rows without mapped team_member_id`);
    }
};

export async function up(knex) {
    await ensureTeamMembersColumns(knex);
    await backfillTeamMembersFromProfiles(knex);

    for (const tableName of HRM_CHILD_TABLES) {
        await addAndBackfillTeamMemberId(knex, tableName);
        await assertNoUnmappedRows(knex, tableName);
    }

    // Add new unique constraints with team_member_id variants.
    if (await knex.schema.hasTable('hrm_attendance_records')) {
        await knex.schema.alterTable('hrm_attendance_records', (table) => {
            table.unique(['team_member_id', 'work_date'], { indexName: 'uq_hrm_attendance_team_member_date' });
        }).catch(() => {});
    }
    if (await knex.schema.hasTable('hrm_leave_balances')) {
        await knex.schema.alterTable('hrm_leave_balances', (table) => {
            table.unique(['team_member_id', 'leave_type', 'year'], { indexName: 'uq_hrm_leave_balance_team_member_type_year' });
        }).catch(() => {});
    }

    // Add FK constraints for team_member_id.
    for (const tableName of HRM_CHILD_TABLES) {
        if (await knex.schema.hasTable(tableName)) {
            await knex.schema.alterTable(tableName, (table) => {
                table.foreign('team_member_id').references('team_members.id').onDelete('CASCADE');
            });
        }
    }

    // Drop old employee_profile_id constraints and columns.
    for (const tableName of HRM_CHILD_TABLES) {
        if (!(await knex.schema.hasTable(tableName))) continue;

        await knex.schema.alterTable(tableName, (table) => {
            table.dropForeign('employee_profile_id');
        }).catch(() => {});

        await knex.schema.alterTable(tableName, (table) => {
            table.dropColumn('employee_profile_id');
        }).catch(() => {});
    }

    if (await knex.schema.hasTable('hrm_employee_profiles')) {
        await knex.schema.dropTable('hrm_employee_profiles');
    }
}

export async function down(knex) {
    // Minimal rollback support: restore profile table and old FK columns.
    const hasProfiles = await knex.schema.hasTable('hrm_employee_profiles');
    if (!hasProfiles) {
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
        });
    }

    for (const tableName of HRM_CHILD_TABLES) {
        if (!(await knex.schema.hasTable(tableName))) continue;
        if (!(await hasColumn(knex, tableName, 'employee_profile_id'))) {
            await knex.schema.alterTable(tableName, (table) => {
                table.string('employee_profile_id', 36).nullable();
            });
        }
    }
}
