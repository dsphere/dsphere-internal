export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasTestCaseType = await knex.schema.hasColumn('qa_test_cases', 'test_case_type');
    if (!hasTestCaseType) return;

    // Backfill old rows before enforcing NOT NULL.
    await knex('qa_test_cases').whereNull('test_case_type').update({ test_case_type: 'Unit Testing' });

    await knex.raw(
        "ALTER TABLE qa_test_cases MODIFY COLUMN test_case_type VARCHAR(50) NOT NULL DEFAULT 'Unit Testing'"
    );
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasTestCaseType = await knex.schema.hasColumn('qa_test_cases', 'test_case_type');
    if (!hasTestCaseType) return;

    await knex.raw(
        'ALTER TABLE qa_test_cases MODIFY COLUMN test_case_type VARCHAR(50) NULL DEFAULT NULL'
    );
};
