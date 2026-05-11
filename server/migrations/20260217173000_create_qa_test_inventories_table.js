/**
 * Create qa_test_inventories table for inventory CRUD.
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_inventories');
    if (exists) return;

    await knex.schema.createTable('qa_test_inventories', (table) => {
        table.string('id', 36).primary();
        table.string('name', 500).notNullable();
        table.string('product_line_id', 36).nullable();
        table.date('start_date').nullable();
        table.date('end_date').nullable();
        table.string('iteration', 255).nullable();
        table.string('status', 50).notNullable().defaultTo('Draft');
        table.integer('owner_id').nullable();
        table.json('involved_member_ids').nullable();
        table.json('linked_test_case_ids').nullable();
        table.json('test_case_execution_times').nullable();
        table.json('test_case_results').nullable();
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index('created_at', 'idx_qa_test_inventories_created_at');
        table.index('owner_id', 'idx_qa_test_inventories_owner_id');
        table.index('product_line_id', 'idx_qa_test_inventories_product_line_id');
    });

    try {
        await knex.raw(`
            ALTER TABLE qa_test_inventories
            ADD CONSTRAINT qa_test_inventories_ibfk_1
            FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}

    try {
        await knex.raw(`
            ALTER TABLE qa_test_inventories
            ADD CONSTRAINT qa_test_inventories_ibfk_2
            FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('qa_test_inventories');
}
