export async function up(knex) {
    await knex.schema.alterTable('product_requirements', (table) => {
        table.integer('created_by').nullable().alter();
        table.integer('updated_by').nullable().alter();
    });

    await knex.schema.alterTable('prd_documents', (table) => {
        table.integer('created_by').nullable().alter();
        table.integer('updated_by').nullable().alter();
    });

    await knex.schema.alterTable('product_iterations', (table) => {
        table.integer('created_by').nullable().alter();
    });
}

export async function down(knex) {
    await knex.schema.alterTable('product_requirements', (table) => {
        table.string('created_by', 36).nullable().alter();
        table.string('updated_by', 36).nullable().alter();
    });

    await knex.schema.alterTable('prd_documents', (table) => {
        table.string('created_by', 36).nullable().alter();
        table.string('updated_by', 36).nullable().alter();
    });

    await knex.schema.alterTable('product_iterations', (table) => {
        table.string('created_by', 36).nullable().alter();
    });
}

