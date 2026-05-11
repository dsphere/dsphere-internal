export async function up(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.json('customer_ids').after('status');
        table.date('expected_delivery_date').after('customer_ids');
    });
}

export async function down(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.dropColumn('customer_ids');
        table.dropColumn('expected_delivery_date');
    });
}
