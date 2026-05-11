// Add qa_module_id column to qa_test_cases for linking test cases to QA modules

export const up = function (knex) {
    return knex.schema.alterTable('qa_test_cases', (table) => {
        table.string('qa_module_id', 36).nullable().after('feature_name');
    })
    .then(() => knex.schema.raw(
        'ALTER TABLE `qa_test_cases` ADD INDEX `idx_qa_test_cases_qa_module_id` (`qa_module_id`)'
    ))
    .then(() => knex.schema.raw(
        'ALTER TABLE `qa_test_cases` ADD CONSTRAINT `qa_test_cases_ibfk_3` FOREIGN KEY (`qa_module_id`) REFERENCES `qa_modules` (`id`) ON DELETE SET NULL'
    ));
};

export const down = function (knex) {
    return knex.schema.raw(
        'ALTER TABLE `qa_test_cases` DROP FOREIGN KEY `qa_test_cases_ibfk_3`'
    )
    .then(() => knex.schema.raw(
        'ALTER TABLE `qa_test_cases` DROP INDEX `idx_qa_test_cases_qa_module_id`'
    ))
    .then(() => knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('qa_module_id');
    }));
};
