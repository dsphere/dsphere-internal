const TABLE_NAME = 'employee_labor_contracts';
const COLUMN_NAME = 'contract_file_url';

const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

const hasColumn = async (knex, tableName, columnName) => {
    const exists = await hasTable(knex, tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

export async function up(knex) {
    if (!(await hasTable(knex, TABLE_NAME))) return;
    if (await hasColumn(knex, TABLE_NAME, COLUMN_NAME)) return;
    await knex.schema.alterTable(TABLE_NAME, (table) => {
        table.string(COLUMN_NAME, 500).nullable();
    });
}

export async function down(knex) {
    if (!(await hasTable(knex, TABLE_NAME))) return;
    if (!(await hasColumn(knex, TABLE_NAME, COLUMN_NAME))) return;
    await knex.schema.alterTable(TABLE_NAME, (table) => {
        table.dropColumn(COLUMN_NAME);
    });
}
