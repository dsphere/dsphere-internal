/**
 * Add linked_ticket_ids json column to qa_test_cases.
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasLinkedTicketIds = await knex.schema.hasColumn('qa_test_cases', 'linked_ticket_ids');
    if (hasLinkedTicketIds) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.json('linked_ticket_ids').nullable();
    });
}

export async function down(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasLinkedTicketIds = await knex.schema.hasColumn('qa_test_cases', 'linked_ticket_ids');
    if (!hasLinkedTicketIds) return;

    await knex.schema.alterTable('qa_test_cases', (table) => {
        table.dropColumn('linked_ticket_ids');
    });
}
