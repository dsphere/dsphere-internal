const hasColumn = async (knex, tableName, columnName) => {
    const exists = await knex.schema.hasTable(tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (await knex.schema.hasTable('hrm_leave_policies') && !(await hasColumn(knex, 'hrm_leave_policies', 'calculation_type'))) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.string('calculation_type', 16).notNullable().defaultTo('FIXED');
        });
    }
}

export async function down(knex) {
    if (await hasColumn(knex, 'hrm_leave_policies', 'calculation_type')) {
        await knex.schema.alterTable('hrm_leave_policies', (table) => {
            table.dropColumn('calculation_type');
        });
    }
}

