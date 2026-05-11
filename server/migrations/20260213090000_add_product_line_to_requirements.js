export async function up(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.json('product_line_ids').after('expected_delivery_date');
    });
}

export async function down(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.dropColumn('product_line_ids');
    });
}
