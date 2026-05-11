/**
 * Phase 2 batch E — Add tenant_id to QA / Automation / CLI tables:
 * qa_test_runs, qa_test_cases, qa_test_inventories, qa_test_environments,
 * qa_modules, browser_workflow_recordings, cli_memory_cache, cli_automation_runs,
 * dsphere_cli_runtime, dsphere_cli_user_configs, local_source_projects,
 * dsphere_cli_client_configs, dsphere_browser_extension_configs,
 * vibe_code_agents, vibe_coding_rules
 */

const QA_CLI_TABLES = [
    'qa_test_runs',
    'qa_test_cases',
    'qa_test_inventories',
    'qa_test_environments',
    'qa_modules',
    'browser_workflow_recordings',
    'cli_memory_cache',
    'cli_automation_runs',
    'dsphere_cli_runtime',
    'dsphere_cli_user_configs',
    'local_source_projects',
    'dsphere_cli_client_configs',
    'dsphere_browser_extension_configs',
    'vibe_code_agents',
    'vibe_coding_rules',
    'skill_marketplace',
    // rd_task_agent_assignees is handled in 20260418200200 (RD tables batch)
];

export const up = async function up(knex) {
    for (const tableName of QA_CLI_TABLES) {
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
    for (const tableName of QA_CLI_TABLES) {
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
