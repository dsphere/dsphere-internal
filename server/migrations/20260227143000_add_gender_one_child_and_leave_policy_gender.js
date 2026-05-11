const hasColumn = async (knex, tableName, columnName) => {
    const exists = await knex.schema.hasTable(tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (!(await hasColumn(knex, 'users', 'gender'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('gender', 16).nullable();
        });
    }

    if (!(await hasColumn(knex, 'users', 'one_child'))) {
        await knex.schema.alterTable('users', (table) => {
            table.boolean('one_child').notNullable().defaultTo(false);
        });
    }

    if (await knex.schema.hasTable('hrm_leave_policies') && !(await hasColumn(knex, 'hrm_leave_policies', 'gender'))) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.string('gender', 16).nullable().defaultTo('ALL');
        });
    }
}

export async function down(knex) {
    if (await hasColumn(knex, 'hrm_leave_policies', 'gender')) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.dropColumn('gender');
        });
    }

    if (await hasColumn(knex, 'users', 'one_child')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('one_child');
        });
    }

    if (await hasColumn(knex, 'users', 'gender')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('gender');
        });
    }
}

