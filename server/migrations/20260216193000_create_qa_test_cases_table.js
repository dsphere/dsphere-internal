/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (exists) return;

    await knex.schema.createTable('qa_test_cases', function (table) {
        table.string('id', 36).primary();
        table.string('title', 500).notNullable();
        table.text('description').nullable();
        table.string('status', 50).notNullable().defaultTo('Draft');
        table.string('priority', 20).notNullable().defaultTo('Medium');
        table.date('target_date').nullable();
        table.timestamp('executed_at').nullable();
        table.text('result_summary').nullable();
        table.json('linked_product_requirement_ids').nullable();
        table.json('linked_rd_task_ids').nullable();
        table.integer('created_by').nullable();
        table.integer('assigned_to').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index('status', 'idx_qa_test_cases_status');
        table.index('priority', 'idx_qa_test_cases_priority');
        table.index('created_at', 'idx_qa_test_cases_created_at');
        table.index('assigned_to', 'idx_qa_test_cases_assigned_to');
    });
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
    await knex.schema.dropTableIfExists('qa_test_cases');
}
