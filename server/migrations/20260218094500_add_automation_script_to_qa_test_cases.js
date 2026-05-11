/**
 * Add automation_script json column to qa_test_cases.
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasAutomationScript = await knex.schema.hasColumn('qa_test_cases', 'automation_script');
    if (hasAutomationScript) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.json('automation_script').nullable();
    });
}

export async function down(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasAutomationScript = await knex.schema.hasColumn('qa_test_cases', 'automation_script');
    if (!hasAutomationScript) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('automation_script');
    });
}
