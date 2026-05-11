export async function up(knex) {
    await knex.schema.table('product_requirements', (table) => {
        table.integer('project_requirement_id').unsigned().nullable().after('requirement_field');
        table.index('project_requirement_id', 'product_requirements_project_requirement_id_index');
    });
}

export async function down(knex) {
    await knex.schema.table('product_requirements', (table) => {
        table.dropIndex('project_requirement_id', 'product_requirements_project_requirement_id_index');
        table.dropColumn('project_requirement_id');
    });
}
