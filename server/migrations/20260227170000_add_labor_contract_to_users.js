const hasColumn = async (knex, tableName, columnName) => {
    const exists = await knex.schema.hasTable(tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (!(await hasColumn(knex, 'users', 'labor_contract'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('labor_contract', 500).nullable();
        });
    }
}

export async function down(knex) {
    if (await hasColumn(knex, 'users', 'labor_contract')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('labor_contract');
        });
    }
}

