// server/migrations/20260418140002_create_ao_runs.js
// agent_id references vibe_code_agents.id (string, master schema)
export function up(knex) {
    return knex.schema.createTable('ao_runs', (t) => {
        t.string('id', 36).primary();
        t.string('tenant_id', 36).nullable();           // V3.1
        t.string('task_id', 36).notNullable();
        t.string('agent_id', 36).notNullable();         // → vibe_code_agents.id
        t.string('daemon_id', 255).nullable();           // → vibe_code_agents.daemon_id (master uses 255)
        t.string('session_id', 128).nullable();
        t.integer('pid').nullable();
        t.enum('status', ['queued', 'running', 'succeeded', 'failed', 'cancelled']).defaultTo('queued');
        t.datetime('started_at').nullable();
        t.datetime('finished_at').nullable();
        t.json('skills_snapshot_json').nullable();
        t.json('plugin_snapshot_json').nullable();
        t.json('rules_snapshot_json').nullable();
        t.integer('cost_tokens_in').nullable();
        t.integer('cost_tokens_out').nullable();
        t.decimal('cost_usd', 10, 4).nullable();
        t.datetime('created_at').defaultTo(knex.fn.now());
        t.index(['tenant_id'], 'idx_ao_runs_tenant_id');     // V3.1
        t.index(['task_id', 'started_at']);
        t.index('status');
        t.index('daemon_id');
        t.index('agent_id');
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('ao_runs');
}
