export async function up(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.json('product_requirement_ids').nullable().after('product_line_ids');
    });
}

export async function down(knex) {
    await knex.schema.table('project_requirements', (table) => {
        table.dropColumn('product_requirement_ids');
    });
}
