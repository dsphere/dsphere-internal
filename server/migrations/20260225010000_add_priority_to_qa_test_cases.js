export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasPriority = await knex.schema.hasColumn('qa_test_cases', 'priority');
    if (!hasPriority) {
        await knex.schema.alterTable('qa_test_cases', (table) => {
            table.string('priority', 20).notNullable().defaultTo('Level 3').after('description');
        });
    }

    // Backfill old rows in case defaults were not applied for existing records.
    await knex('qa_test_cases').whereNull('priority').update({ priority: 'Level 3' });

    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_priority (priority)');
    } catch {}
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_priority');
    } catch {}

    const hasPriority = await knex.schema.hasColumn('qa_test_cases', 'priority');
    if (hasPriority) {
        await knex.schema.alterTable('qa_test_cases', (table) => {
            table.dropColumn('priority');
        });
    }
};
