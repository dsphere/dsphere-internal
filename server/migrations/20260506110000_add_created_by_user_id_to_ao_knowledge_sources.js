/**
 * Add creator user linkage to knowledge sources for Technical Center "Created By" display.
 */
export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('ao_knowledge_sources');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('ao_knowledge_sources', 'created_by_user_id');
    if (hasColumn) return;

    await knex.schema.alterTable('ao_knowledge_sources', (table) => {
        // users.id in this repository is signed INT, so keep this signed as well.
        table.integer('created_by_user_id').nullable();
        table.index(['created_by_user_id'], 'idx_ao_knowledge_sources_created_by_user_id');
    });
};

export const down = async function down(knex) {
    const hasTable = await knex.schema.hasTable('ao_knowledge_sources');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('ao_knowledge_sources', 'created_by_user_id');
    if (!hasColumn) return;

    await knex.schema.alterTable('ao_knowledge_sources', (table) => {
        table.dropIndex(['created_by_user_id'], 'idx_ao_knowledge_sources_created_by_user_id');
        table.dropColumn('created_by_user_id');
    });
};
