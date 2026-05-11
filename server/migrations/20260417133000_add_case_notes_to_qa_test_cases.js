/**
 * Add case-level notes field for QA test cases.
 * This stores unified notes at case level instead of per-step notes.
 */
export const up = async function(knex) {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasCaseNotes = await knex.schema.hasColumn('qa_test_cases', 'case_notes');
    if (hasCaseNotes) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.text('case_notes', 'longtext').nullable().after('preconditions');
    });
};

export const down = async function(knex) {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasCaseNotes = await knex.schema.hasColumn('qa_test_cases', 'case_notes');
    if (!hasCaseNotes) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('case_notes');
    });
};
