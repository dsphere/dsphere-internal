/**
 * Add creator tracking for LLM gateway policies.
 * Keeps per-policy author metadata for DLP/Gateway governance views.
 */

export async function up(knex) {
    const hasTable = await knex.schema.hasTable('llm_gateway_policies');
    if (!hasTable) return;

    const hasCreatedBy = await knex.schema.hasColumn('llm_gateway_policies', 'created_by');
    if (!hasCreatedBy) {
        await knex.schema.alterTable('llm_gateway_policies', (table) => {
            table.string('created_by', 50).nullable().after('enabled');
        });
    }
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('llm_gateway_policies');
    if (!hasTable) return;

    const hasCreatedBy = await knex.schema.hasColumn('llm_gateway_policies', 'created_by');
    if (hasCreatedBy) {
        await knex.schema.alterTable('llm_gateway_policies', (table) => {
            table.dropColumn('created_by');
        });
    }
}
