// Add case_status column to qa_test_cases for case review workflow
// Values: PendingReview, Normal, Blocked, Researching

export const up = function(knex) {
    return knex.schema.alterTable('qa_test_cases', (table) => {
        table.string('case_status', 30).defaultTo('PendingReview').after('priority');
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('case_status');
    });
};
