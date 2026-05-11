/**
 * Vibe Coding refactor: per-user code agent installs + org-wide rule catalog.
 * Migrates legacy rules_json from vibe_coding_user_configs into vibe_coding_global_rules.
 */

const VIBE_AGENT_TYPES = ['cursor', 'qoder', 'claude_code', 'trae', 'antigravity'];

const parseJsonArray = (raw) => {
    if (raw == null) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const v = JSON.parse(raw);
            return Array.isArray(v) ? v : [];
        } catch {
            return [];
        }
    }
    return [];
};

export const up = async function up(knex) {
    await knex.raw(`
        CREATE TABLE \`vibe_code_agents\` (
            \`id\` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`user_id\` int NOT NULL,
            \`agent_type\` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`agent_name\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`platform\` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`agent_path\` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
            \`agent_cli_path\` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
            \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            UNIQUE KEY \`uq_vibe_code_agents_user_type_platform\` (\`user_id\`, \`agent_type\`, \`platform\`),
            KEY \`idx_vibe_code_agents_user_id\` (\`user_id\`),
            CONSTRAINT \`fk_vibe_code_agents_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await knex.raw(`
        CREATE TABLE \`vibe_coding_global_rules\` (
            \`id\` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`agent_type\` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`rule_name\` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`created_by_user_id\` int DEFAULT NULL,
            \`rule_description\` text COLLATE utf8mb4_unicode_ci,
            \`rule_file_name\` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`rule_file_path\` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`rule_file_url\` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`rule_file_local_path\` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`version\` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`tags_json\` json DEFAULT NULL,
            \`is_active\` tinyint(1) NOT NULL DEFAULT '1',
            \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            KEY \`idx_vibe_coding_global_rules_agent_type\` (\`agent_type\`),
            KEY \`idx_vibe_coding_global_rules_updated_at\` (\`updated_at\`),
            CONSTRAINT \`fk_vibe_coding_global_rules_creator\` FOREIGN KEY (\`created_by_user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const rows = await knex('vibe_coding_user_configs').select('user_id', 'rules_json');
    const inserted = new Set();
    for (const row of rows) {
        const uid = row.user_id;
        const rules = parseJsonArray(row.rules_json);
        for (const item of rules) {
            const type = String(item?.type || '').trim().toLowerCase();
            if (!VIBE_AGENT_TYPES.includes(type)) continue;
            const rid = String(item?.id || '').trim();
            if (!rid || inserted.has(rid)) continue;
            inserted.add(rid);
            const tags = item?.tags;
            const tagsJson = Array.isArray(tags) ? JSON.stringify(tags) : null;
            const exists = await knex('vibe_coding_global_rules').where({ id: rid }).first();
            if (!exists) {
                await knex('vibe_coding_global_rules').insert({
                    id: rid,
                    agent_type: type,
                    rule_name: String(item?.ruleName || 'Migrated rule').trim().slice(0, 512),
                    created_by_user_id: uid,
                    rule_description: String(item?.ruleDescription || '').trim() || null,
                    rule_file_name: String(item?.ruleFileName || '').trim() || null,
                    rule_file_path: String(item?.ruleFilePath || '').trim() || null,
                    rule_file_url: String(item?.ruleFileUrl || '').trim() || null,
                    rule_file_local_path: String(item?.ruleFileLocalPath || '').trim() || null,
                    version: String(item?.version || '').trim() || null,
                    tags_json: tagsJson,
                    is_active: item?.isActive === false ? 0 : 1
                });
            }
        }
    }

    for (const row of rows) {
        await knex('vibe_coding_user_configs').where({ user_id: row.user_id }).update({ rules_json: null });
    }
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('vibe_coding_global_rules');
    await knex.schema.dropTableIfExists('vibe_code_agents');
};
