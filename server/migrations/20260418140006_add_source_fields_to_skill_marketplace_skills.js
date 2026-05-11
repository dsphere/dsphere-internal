// server/migrations/20260418140006_add_source_fields_to_skill_marketplace_skills.js
// V3.1: position changed from "after metadata_json" (does not exist on master) to "after storage_type"
// (master actual columns: id / tenant_id / name / description / version / tags_json /
//  runtime_skill_ids_json / manifest_json / package_file_name / package_path / package_url /
//  storage_type / created_by / updated_by / created_at / updated_at)
// We use raw ALTER TABLE to control AFTER positioning since knex.alterTable lacks granular AFTER support.
export async function up(knex) {
    // Defensive: skip columns that already exist (idempotent)
    const cols = ['source_repo', 'source_path', 'source_commit_sha', 'last_synced_at', 'asset_kind', 'runtime_adapters_json', 'trigger_description'];
    const existing = new Set();
    for (const c of cols) {
        if (await knex.schema.hasColumn('skill_marketplace_skills', c)) existing.add(c);
    }
    const ddl = [];
    if (!existing.has('source_repo'))           ddl.push("ADD COLUMN `source_repo` varchar(128) NULL AFTER `storage_type`");
    if (!existing.has('source_path'))           ddl.push("ADD COLUMN `source_path` varchar(512) NULL AFTER `source_repo`");
    if (!existing.has('source_commit_sha'))     ddl.push("ADD COLUMN `source_commit_sha` varchar(64) NULL AFTER `source_path`");
    if (!existing.has('last_synced_at'))        ddl.push("ADD COLUMN `last_synced_at` datetime NULL AFTER `source_commit_sha`");
    if (!existing.has('asset_kind'))            ddl.push("ADD COLUMN `asset_kind` enum('skill','plugin','legacy_local') NOT NULL DEFAULT 'skill' AFTER `last_synced_at`");
    if (!existing.has('runtime_adapters_json')) ddl.push("ADD COLUMN `runtime_adapters_json` json NULL AFTER `asset_kind`");
    if (!existing.has('trigger_description'))   ddl.push("ADD COLUMN `trigger_description` text NULL AFTER `runtime_adapters_json`");
    if (ddl.length === 0) return;
    await knex.raw(`ALTER TABLE \`skill_marketplace_skills\` ${ddl.join(', ')}`);
}

export async function down(knex) {
    const cols = ['trigger_description', 'runtime_adapters_json', 'asset_kind', 'last_synced_at', 'source_commit_sha', 'source_path', 'source_repo'];
    const ddl = [];
    for (const c of cols) {
        if (await knex.schema.hasColumn('skill_marketplace_skills', c)) ddl.push(`DROP COLUMN \`${c}\``);
    }
    if (ddl.length === 0) return;
    await knex.raw(`ALTER TABLE \`skill_marketplace_skills\` ${ddl.join(', ')}`);
}
