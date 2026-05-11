/**
 * Phase 2 batch G — Add tenant_id to knowledge, audit, settings, and misc tables:
 * knowledge_entries, knowledge_entry_customers, knowledge_entry_attachments,
 * forum_topics, forum_posts, announcements, brainstorm_sessions, brainstorm_ideas,
 * audit_logs, ai_call_audit, access_permission_denials,
 * settings, roles, user_role_mappings,
 * ai_model_configs (platform-level, skip), email_threads, emails,
 * email_provider_labels, user_email_configs
 */

const KNOWLEDGE_AUDIT_TABLES = [
    'knowledge_entries',
    'knowledge_entry_customers',
    'knowledge_entry_attachments',
    'forum_topics',
    'forum_posts',
    'announcements',
    'brainstorm_sessions',
    'brainstorm_ideas',
    'audit_logs',
    'ai_call_audit',
    'access_permission_denials',
    'settings',
    'roles',
    'user_role_mappings',
    'email_threads',
    'emails',
    'email_provider_labels',
    'user_email_configs',
    'feishu_automation_push_state',
    'runner_web_cli_relay_logs',
];

export const up = async function up(knex) {
    for (const tableName of KNOWLEDGE_AUDIT_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (hasCol) continue;

        const hasId = await knex.schema.hasColumn(tableName, 'id');
        await knex.schema.alterTable(tableName, (table) => {
            const col = table.string('tenant_id', 36).nullable();
            if (hasId) col.after('id');
            table.index(['tenant_id'], `idx_${tableName}_tenant_id`);
        });
    }
};

export const down = async function down(knex) {
    for (const tableName of KNOWLEDGE_AUDIT_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        await knex.schema.alterTable(tableName, (table) => {
            table.dropIndex(['tenant_id'], `idx_${tableName}_tenant_id`);
            table.dropColumn('tenant_id');
        });
    }
};
