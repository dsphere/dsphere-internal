/**
 * Phase 8 — Seed migration: create the default tenant and assign all existing rows to it.
 *
 * This is a ONE-TIME migration. Run it on an existing single-tenant deployment to
 * transition to multi-tenant mode without losing any data.
 *
 * Steps:
 *   1. Insert the 'free' plan if not present.
 *   2. Create a default tenant using SEED_TENANT_ID (or generate a UUID).
 *   3. Populate tenant_key_shards row for the default tenant.
 *   4. Assign all users.tenant_id = defaultTenantId WHERE tenant_id IS NULL.
 *   5. Assign tenant_id on every data table WHERE tenant_id IS NULL.
 *   6. Copy credentials from users → user_global_credentials (password_hash, salt).
 *
 * CONFIGURATION (set these env vars before running the migration):
 *   SEED_TENANT_ID   — optional UUID; if omitted a new one is generated
 *   SEED_TENANT_NAME — display name (default: "Default Org")
 *   SEED_TENANT_SLUG — subdomain slug (default: "default")
 *
 * ROLLBACK: sets all tenant_id columns back to NULL and removes seed rows.
 * Use only if Phase 3 service scoping has NOT been deployed (queries would break).
 */

import crypto from 'crypto';

const DATA_TABLES = [
    // CRM
    'customers', 'agencies', 'agency_contacts', 'contacts',
    'customer_addresses', 'customer_costs', 'customer_follow_ups',
    'customer_deploy_logs', 'customer_marketing_docs',
    // Projects
    'sales_project', 'project_events', 'project_checklists',
    'project_delivery_phases', 'project_delivery_function_lists',
    'project_documents', 'project_schedule_events', 'project_feishu_groups',
    'poc_trials', 'meeting_minutes', 'business_plan_records',
    'deployment_histories', 'deployment_resources', 'deployment_checklists',
    'license_resource_versions', 'iteration_deployments',
    // R&D
    'rd_projects', 'rd_tasks', 'rd_task_agent_assignees', 'rd_iterations',
    'product_roadmaps', 'product_requirements', 'requirements',
    'rd_task_followups', 'rd_task_activity_buffer', 'rd_task_saved_views',
    'rd_code_reviews', 'rd_project_weekly_reports', 'product_roadmap_attachments',
    'product_features', 'product_iterations', 'project_requirements',
    'product_line_api_nodes', 'iteration_feishu_groups', 'feishu_group_members',
    // Tickets / Todos
    'tickets', 'ticket_comments', 'ticket_watchers', 'ticket_attachments',
    'ticket_events', 'ticket_feishu_groups', 'ticket_automation_module_watchers',
    'todos', 'todo_followups', 'teams', 'notifications',
    'chat_history', 'ai_chat_attachments', 'saved_views', 'user_recent_items',
    // QA / CLI
    'qa_test_runs', 'qa_test_cases', 'qa_test_inventories', 'qa_test_environments',
    'qa_modules', 'browser_workflow_recordings', 'cli_memory_cache',
    'cli_automation_runs', 'dsphere_cli_runtime', 'dsphere_cli_user_configs',
    'local_source_projects', 'dsphere_cli_client_configs',
    'dsphere_browser_extension_configs', 'vibe_code_agents', 'vibe_coding_rules',
    'skill_marketplace',
    // HR / Finance
    'expense_reports', 'expense_claims', 'expense_limits', 'employee_loans',
    'hr_okr_objectives', 'hr_okr_key_results', 'hrm_positions', 'hrm_departments',
    'leave_requests', 'leave_entitlements', 'leave_audit_logs',
    'recruitment_jobs', 'recruitment_candidates', 'candidate_evaluations',
    'interviews', 'employee_labor_contracts', 'hr_asset_reports',
    'crew_duties', 'approval_instances', 'approval_tasks', 'approval_task_actions',
    'approval_flow_definitions', 'orders', 'quotes', 'quotations', 'invoices', 'price_rules',
    // Knowledge / Audit / Settings
    'knowledge_entries', 'knowledge_entry_customers', 'knowledge_entry_attachments',
    'forum_topics', 'forum_posts', 'announcements', 'brainstorm_sessions', 'brainstorm_ideas',
    'audit_logs', 'ai_call_audit', 'access_permission_denials',
    'settings', 'roles', 'user_role_mappings',
    'email_threads', 'emails', 'email_provider_labels', 'user_email_configs',
    'feishu_automation_push_state', 'runner_web_cli_relay_logs',
];

export const up = async function up(knex) {
    const tenantId = process.env.SEED_TENANT_ID || crypto.randomUUID();
    const tenantName = process.env.SEED_TENANT_NAME || 'Default Org';
    const tenantSlug = process.env.SEED_TENANT_SLUG || 'default';

    // 1. Insert free plan
    const [existingPlan] = await knex('tenant_plans').where('name', 'free').select('id').limit(1);
    let planId;
    if (!existingPlan) {
        [planId] = await knex('tenant_plans').insert({
            name: 'free',
            price_monthly: 0,
            price_yearly: 0,
            max_members: 100,
            max_storage_gb: 50,
            description: 'Default plan for existing deployment',
            is_public: false
        });
    } else {
        planId = existingPlan.id;
    }

    // 2. Create default tenant
    const [existingTenant] = await knex('tenants').where('id', tenantId).select('id').limit(1);
    if (!existingTenant) {
        const shard1 = crypto.randomBytes(32).toString('hex');
        await knex('tenants').insert({
            id: tenantId,
            name: tenantName,
            slug: tenantSlug,
            status: 'active',
            key_shard_1: shard1,
            key_rotation_version: 0,
            plan_id: planId
        });

        // 3. Insert key shard 2
        const shard2 = crypto.randomBytes(32).toString('hex');
        await knex('tenant_key_shards').insert({
            tenant_id: tenantId,
            rotation_version: 0,
            key_shard_2: shard2
        });

        // Create active subscription
        await knex('tenant_subscriptions').insert({
            id: crypto.randomUUID(),
            tenant_id: tenantId,
            plan_id: planId,
            status: 'active',
            billing_cycle: 'monthly'
        });
    }

    // 4. Assign users.tenant_id for unscoped users
    await knex('users').whereNull('tenant_id').update({ tenant_id: tenantId });

    // 5. Copy credentials to user_global_credentials
    const users = await knex('users').whereNotNull('password_hash').select('email', 'password_hash', 'salt');
    for (const user of users) {
        if (!user.email) continue;
        await knex.raw(
            `INSERT INTO user_global_credentials (email, password_hash, salt, created_at, updated_at)
             VALUES (?, ?, ?, NOW(), NOW())
             ON DUPLICATE KEY UPDATE
               password_hash = IF(VALUES(password_hash) IS NOT NULL, VALUES(password_hash), password_hash),
               salt = IF(VALUES(salt) IS NOT NULL, VALUES(salt), salt),
               updated_at = NOW()`,
            [user.email, user.password_hash, user.salt]
        );
    }

    // 6. Assign tenant_id on all data tables
    for (const tableName of DATA_TABLES) {
        const exists = await knex.schema.hasTable(tableName);
        if (!exists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        await knex(tableName).whereNull('tenant_id').update({ tenant_id: tenantId });
    }

    console.log(`[seed-default-tenant] Seeded tenant_id=${tenantId} across all tables.`);
};

export const down = async function down(knex) {
    // Nullify tenant_id on all data tables (reverses the up migration)
    for (const tableName of DATA_TABLES) {
        const exists = await knex.schema.hasTable(tableName);
        if (!exists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        await knex(tableName).update({ tenant_id: null });
    }

    await knex('users').update({ tenant_id: null });

    // Remove seed tenant (cascade will clean up key_shards and subscriptions)
    const tenantId = process.env.SEED_TENANT_ID;
    if (tenantId) {
        await knex('tenants').where('id', tenantId).delete();
    }
};
