/**
 * Adds qa_test_cases.qa_resource_menu_ref (JSON) for linking a test case to a
 * license resource version menu/strategy path (v1 object shape, validated in qa.service).
 */
export const up = async function up(knex) {
    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.json('qa_resource_menu_ref').nullable();
    });
};

export const down = async function down(knex) {
    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('qa_resource_menu_ref');
    });
};
