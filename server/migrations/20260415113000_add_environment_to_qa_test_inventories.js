/**
 * Add optional environment reference to QA test inventories.
 */
export const up = async function(knex) {
    const hasTable = await knex.schema.hasTable('qa_test_inventories');
    if (!hasTable) return;

    const hasEnvironmentId = await knex.schema.hasColumn('qa_test_inventories', 'environment_id');
    if (!hasEnvironmentId) {
        await knex.schema.alterTable('qa_test_inventories', (table) => {
            table.string('environment_id', 36).nullable().after('product_line_id');
            table.index('environment_id', 'idx_qa_test_inventories_environment_id');
        });
    }

    try {
        await knex.raw(`
            ALTER TABLE qa_test_inventories
            ADD CONSTRAINT qa_test_inventories_ibfk_3
            FOREIGN KEY (environment_id) REFERENCES qa_test_environments(id) ON DELETE SET NULL
        `);
    } catch {}
};

export const down = async function(knex) {
    const hasTable = await knex.schema.hasTable('qa_test_inventories');
    if (!hasTable) return;

    const hasEnvironmentId = await knex.schema.hasColumn('qa_test_inventories', 'environment_id');
    if (!hasEnvironmentId) return;

    try {
        await knex.raw('ALTER TABLE qa_test_inventories DROP FOREIGN KEY qa_test_inventories_ibfk_3');
    } catch {}

    await knex.schema.alterTable('qa_test_inventories', (table) => {
        table.dropIndex('environment_id', 'idx_qa_test_inventories_environment_id');
        table.dropColumn('environment_id');
    });
};
