// server/migrations/20260418140008_create_skill_sync_logs.js
// V3.1: + tenant_id (audit trail per tenant; NULL = global / system-level sync)
export function up(knex) {
    return knex.schema.createTable('skill_sync_logs', (t) => {
        t.bigIncrements('id');
        t.string('tenant_id', 36).nullable();           // V3.1
        t.datetime('synced_at').notNullable();
        t.string('repo_url', 256).notNullable();
        t.string('repo_commit_sha', 64).notNullable();
        t.integer('skills_added').defaultTo(0);
        t.integer('skills_updated').defaultTo(0);
        t.integer('skills_removed').defaultTo(0);
        t.json('errors_json').nullable();
        t.enum('triggered_by', ['cron', 'user', 'startup']).notNullable();
        t.bigInteger('triggered_by_user_id').unsigned().nullable();
        t.integer('duration_ms').nullable();
        t.index(['tenant_id'], 'idx_skill_sync_logs_tenant_id');     // V3.1
        t.index('synced_at');
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('skill_sync_logs');
}
