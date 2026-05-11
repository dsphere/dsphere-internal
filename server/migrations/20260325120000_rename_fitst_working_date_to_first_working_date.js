const hasColumn = async (knex, tableName, columnName) => knex.schema.hasColumn(tableName, columnName);

export async function up(knex) {
    const hasUsers = await knex.schema.hasTable('users');
    if (!hasUsers) return;

    if (await hasColumn(knex, 'users', 'fitst_working_date')) {
        await knex.schema.alterTable('users', (table) => {
            table.renameColumn('fitst_working_date', 'first_working_date');
        });
    }
}

export async function down(knex) {
    const hasUsers = await knex.schema.hasTable('users');
    if (!hasUsers) return;

    if (await hasColumn(knex, 'users', 'first_working_date')) {
        await knex.schema.alterTable('users', (table) => {
            table.renameColumn('first_working_date', 'fitst_working_date');
        });
    }
}
