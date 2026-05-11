export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasDescription = await knex.schema.hasColumn('qa_test_cases', 'description');
    const hasExpections = await knex.schema.hasColumn('qa_test_cases', 'expections');
    if (!hasDescription || hasExpections) return;

    await knex.raw('ALTER TABLE qa_test_cases CHANGE COLUMN description expections TEXT NULL');
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasDescription = await knex.schema.hasColumn('qa_test_cases', 'description');
    const hasExpections = await knex.schema.hasColumn('qa_test_cases', 'expections');
    if (hasDescription || !hasExpections) return;

    await knex.raw('ALTER TABLE qa_test_cases CHANGE COLUMN expections description TEXT NULL');
};
