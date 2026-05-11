const hasColumn = async (knex, tableName, columnName) => {
    const exists = await knex.schema.hasTable(tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (!(await hasColumn(knex, 'users', 'birth_date'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('birth_date').nullable();
        });
    }
}

export async function down(knex) {
    if (await hasColumn(knex, 'users', 'birth_date')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('birth_date');
        });
    }
}

