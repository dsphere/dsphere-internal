// server/migrations/20260418140004_create_ao_artifacts.js
// V3.1: + tenant_id
export function up(knex) {
    return knex.schema.createTable('ao_artifacts', (t) => {
        t.string('id', 36).primary();
        t.string('tenant_id', 36).nullable();           // V3.1
        t.string('run_id', 36).notNullable();
        t.string('task_id', 36).notNullable();
        t.enum('artifact_type', ['prd_md', 'arch_md', 'summary', 'raw_log', 'other']).notNullable();
        t.string('uri', 1024).nullable();
        t.text('inline_text', 'mediumtext').nullable();
        t.json('meta_json').nullable();
        t.datetime('created_at').defaultTo(knex.fn.now());
        t.index(['tenant_id'], 'idx_ao_artifacts_tenant_id');     // V3.1
        t.index('task_id');
        t.index('run_id');
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('ao_artifacts');
}
