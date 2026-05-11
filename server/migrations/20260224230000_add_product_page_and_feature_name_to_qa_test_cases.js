export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasProductPage = await knex.schema.hasColumn('qa_test_cases', 'product_page');
    const hasFeatureName = await knex.schema.hasColumn('qa_test_cases', 'feature_name');

    if (!hasProductPage || !hasFeatureName) {
        await knex.schema.alterTable('qa_test_cases', (table) => {
            if (!hasProductPage) table.string('product_page', 255).nullable().after('product_line_id');
            if (!hasFeatureName) table.string('feature_name', 255).nullable().after('product_page');
        });
    }

    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_product_page (product_page)');
    } catch {}

    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_feature_name (feature_name)');
    } catch {}
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_product_page');
    } catch {}

    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_feature_name');
    } catch {}

    const hasProductPage = await knex.schema.hasColumn('qa_test_cases', 'product_page');
    const hasFeatureName = await knex.schema.hasColumn('qa_test_cases', 'feature_name');

    if (hasProductPage || hasFeatureName) {
        await knex.schema.alterTable('qa_test_cases', (table) => {
            if (hasFeatureName) table.dropColumn('feature_name');
            if (hasProductPage) table.dropColumn('product_page');
        });
    }
};
