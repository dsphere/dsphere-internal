/**
 * Add extended QA test case fields:
 * - product_line_id
 * - test_case_type
 * - applicable_phase
 * - product_requirement_id
 * - preconditions
 * - test_steps
 * - tags
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasProductLine = await knex.schema.hasColumn('qa_test_cases', 'product_line_id');
    const hasTestCaseType = await knex.schema.hasColumn('qa_test_cases', 'test_case_type');
    const hasApplicablePhase = await knex.schema.hasColumn('qa_test_cases', 'applicable_phase');
    const hasProductRequirement = await knex.schema.hasColumn('qa_test_cases', 'product_requirement_id');
    const hasPreconditions = await knex.schema.hasColumn('qa_test_cases', 'preconditions');
    const hasTestSteps = await knex.schema.hasColumn('qa_test_cases', 'test_steps');
    const hasTags = await knex.schema.hasColumn('qa_test_cases', 'tags');

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (!hasProductLine) table.string('product_line_id', 36).nullable();
        if (!hasTestCaseType) table.string('test_case_type', 50).nullable();
        if (!hasApplicablePhase) table.string('applicable_phase', 50).nullable();
        if (!hasProductRequirement) table.string('product_requirement_id', 36).nullable();
        if (!hasPreconditions) table.text('preconditions').nullable();
        if (!hasTestSteps) table.json('test_steps').nullable();
        if (!hasTags) table.json('tags').nullable();
    });

    try { await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_product_line_id (product_line_id)'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_product_requirement_id (product_requirement_id)'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_test_case_type (test_case_type)'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_applicable_phase (applicable_phase)'); } catch {}
}

export async function down(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasProductLine = await knex.schema.hasColumn('qa_test_cases', 'product_line_id');
    const hasTestCaseType = await knex.schema.hasColumn('qa_test_cases', 'test_case_type');
    const hasApplicablePhase = await knex.schema.hasColumn('qa_test_cases', 'applicable_phase');
    const hasProductRequirement = await knex.schema.hasColumn('qa_test_cases', 'product_requirement_id');
    const hasPreconditions = await knex.schema.hasColumn('qa_test_cases', 'preconditions');
    const hasTestSteps = await knex.schema.hasColumn('qa_test_cases', 'test_steps');
    const hasTags = await knex.schema.hasColumn('qa_test_cases', 'tags');

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (hasProductLine) table.dropColumn('product_line_id');
        if (hasTestCaseType) table.dropColumn('test_case_type');
        if (hasApplicablePhase) table.dropColumn('applicable_phase');
        if (hasProductRequirement) table.dropColumn('product_requirement_id');
        if (hasPreconditions) table.dropColumn('preconditions');
        if (hasTestSteps) table.dropColumn('test_steps');
        if (hasTags) table.dropColumn('tags');
    });
}
