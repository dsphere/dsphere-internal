const TABLE_NAME = 'employee_labor_contracts';

const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

export async function up(knex) {
    if (await hasTable(knex, TABLE_NAME)) return;

    await knex.schema.createTable(TABLE_NAME, (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable().index();
        table.date('signed_date').nullable();
        table.date('start_date').nullable();
        table.date('end_date').nullable();
        table.text('description').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
    });
}

export async function down(knex) {
    if (!(await hasTable(knex, TABLE_NAME))) return;
    await knex.schema.dropTable(TABLE_NAME);
}
