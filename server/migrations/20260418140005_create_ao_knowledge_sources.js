// server/migrations/20260418140005_create_ao_knowledge_sources.js
// V3.1: + tenant_id (NULL = globally shared knowledge such as llm-wiki)
export function up(knex) {
    return knex.schema.createTable('ao_knowledge_sources', (t) => {
        t.increments('id');
        t.string('tenant_id', 36).nullable();           // V3.1: NULL = global, otherwise scoped to tenant
        t.string('name', 64).notNullable();
        t.enum('source_type', ['git', 'lark', 'internal_db', 'mcp']).notNullable();
        t.json('config_json').notNullable();
        t.json('sync_policy_json').nullable();
        t.enum('scope', ['global', 'workspace', 'user']).defaultTo('global');
        t.tinyint('is_active').defaultTo(1);
        t.timestamps(true, true);
        // V3.1: name unique within (tenant_id, name) — same global names allowed across tenants
        t.unique(['tenant_id', 'name'], 'uq_ao_knowledge_sources_tenant_name');
        t.index(['tenant_id'], 'idx_ao_knowledge_sources_tenant_id');     // V3.1
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('ao_knowledge_sources');
}
