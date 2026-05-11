/**
 * Drop legacy purchase request tables (052 §12.7: no data migration).
 */

export async function up(knex) {
    if (await knex.schema.hasTable('purchase_request_approvals')) {
        await knex.schema.dropTable('purchase_request_approvals');
    }
    if (await knex.schema.hasTable('purchase_requests')) {
        await knex.schema.dropTable('purchase_requests');
    }
}

export async function down(knex) {
    // Intentionally not recreating purchase_requests — restore from backup if needed.
    void knex;
}
