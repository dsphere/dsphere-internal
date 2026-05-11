// server/migrations/20260418140009_create_skill_usage_records.js
// V3.1: + tenant_id (usage analytics per tenant)
export function up(knex) {
    return knex.schema.createTable('skill_usage_records', (t) => {
        t.bigIncrements('id');
        t.string('tenant_id', 36).nullable();           // V3.1
        t.string('task_id', 36).notNullable();
        t.string('run_id', 36).notNullable();
        t.string('skill_id', 36).notNullable();
        t.string('skill_version', 32).nullable();
        t.json('context_json').nullable();
        t.datetime('created_at').defaultTo(knex.fn.now());
        t.index(['tenant_id'], 'idx_skill_usage_records_tenant_id');     // V3.1
        t.index('task_id');
        t.index(['skill_id', 'created_at']);
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('skill_usage_records');
}
