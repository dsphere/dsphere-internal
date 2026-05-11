// server/migrations/20260418140000_patch_vibe_code_agents_capabilities.js
// Adds dsphere orchestrator capability metadata to the agent table that master 91138b8a
// already daemon-ized (runtime_mode/status/last_seen_at/device_name/daemon_id/cli_version).
export function up(knex) {
    return knex.schema.alterTable('vibe_code_agents', (t) => {
        t.json('capabilities_json').nullable().after('metadata_json');
        t.integer('concurrency_limit').defaultTo(2).after('capabilities_json');
        t.tinyint('cost_tier').defaultTo(3).after('concurrency_limit');
    });
}

export function down(knex) {
    return knex.schema.alterTable('vibe_code_agents', (t) => {
        t.dropColumn('capabilities_json');
        t.dropColumn('concurrency_limit');
        t.dropColumn('cost_tier');
    });
}
