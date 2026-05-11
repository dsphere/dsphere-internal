const hasColumn = async (knex, tableName, columnName) => knex.schema.hasColumn(tableName, columnName);

export async function up(knex) {
    const hasUsers = await knex.schema.hasTable('users');
    if (!hasUsers) return;

    if (await hasColumn(knex, 'users', 'work_location')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('work_location');
        });
    }
}

export async function down(knex) {
    const hasUsers = await knex.schema.hasTable('users');
    if (!hasUsers) return;

    if (!(await hasColumn(knex, 'users', 'work_location'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('work_location', 128).nullable();
        });
    }
}
