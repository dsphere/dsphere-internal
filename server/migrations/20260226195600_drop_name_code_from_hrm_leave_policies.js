const hasColumn = async (knex, tableName, columnName) => {
    const exists = await knex.schema.hasTable(tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (!(await knex.schema.hasTable('hrm_leave_policies'))) return;

    if (await hasColumn(knex, 'hrm_leave_policies', 'code')) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.dropColumn('code');
        });
    }

    if (await hasColumn(knex, 'hrm_leave_policies', 'name')) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.dropColumn('name');
        });
    }
}

export async function down(knex) {
    if (!(await knex.schema.hasTable('hrm_leave_policies'))) return;

    if (!(await hasColumn(knex, 'hrm_leave_policies', 'code'))) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.string('code', 64).nullable();
        });
    }

    if (!(await hasColumn(knex, 'hrm_leave_policies', 'name'))) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.string('name', 255).nullable();
        });
    }
}
