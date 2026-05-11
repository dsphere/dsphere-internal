import knex from 'knex';
import path from 'path';
import { fileURLToPath } from 'url';
import knexConfig from '../../knexfile.js';

// jest.mock('../../db.js') // Edge case: mock database for migration integrity tests

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure we use the test config
const db = knex(knexConfig.test);
let dbAvailable = true;

describe('Migration Integrity Test', () => {
  beforeAll(async () => {
    // Wait for DB connection
    try {
        await db.raw('SELECT 1');
    } catch {
        console.error('Failed to connect to test database. Ensure docker-compose.test.yml is running.');
        dbAvailable = false;
    }
  });

  afterAll(async () => {
    await db.destroy();
  });

  test('should run all migrations successfully', async () => {
    if (!dbAvailable) {
      console.warn('Skipping migration integrity test: test database unavailable.');
      return;
    }
    // 1. Clean up database manually to ensure fresh state even if previous runs failed
    try {
        await db.raw('SET FOREIGN_KEY_CHECKS = 0');
        const [tables] = await db.raw('SHOW TABLES');
        const tableNames = tables.map(t => Object.values(t)[0]);
        for (const tableName of tableNames) {
            await db.schema.dropTableIfExists(tableName);
        }
        await db.raw('SET FOREIGN_KEY_CHECKS = 1');
    } catch (e) {
        console.warn('Manual cleanup failed:', e.message);
    }

    console.log('Rolling back all migrations (just in case)...');
    // 2. Rollback everything first to start clean (clears migration history)
    try {
        await db.migrate.rollback(null, true);
    } catch (e) {
        console.warn('Rollback failed (might be expected if db empty):', e.message);
    }

    console.log('Running all migrations...');
    // 3. Run all migrations - THIS SHOULD FAIL if there are type mismatches
    await db.migrate.latest();
    console.log('Migrations completed successfully.');

        // Verify that critical columns exist
        const hasProductPage = await db.schema.hasColumn('rd_tasks', 'product_page');
        if (!hasProductPage) {
            throw new Error('Verification failed: rd_tasks table is missing product_page column!');
        }
        console.log('Verification passed: rd_tasks.product_page exists.');

        const hasMeetingMinutesTable = await db.schema.hasTable('meeting_minutes');
        if (!hasMeetingMinutesTable) {
            throw new Error('Verification failed: meeting_minutes table is missing!');
        }
        console.log('Verification passed: meeting_minutes exists.');

        const hasMeetingMinutesAudioUrl = await db.schema.hasColumn('meeting_minutes', 'audio_url');
        if (!hasMeetingMinutesAudioUrl) {
            throw new Error('Verification failed: meeting_minutes.audio_url column is missing!');
        }
        console.log('Verification passed: meeting_minutes.audio_url exists.');

        const hasMeetingMinutesAudioName = await db.schema.hasColumn('meeting_minutes', 'audio_name');
        if (!hasMeetingMinutesAudioName) {
            throw new Error('Verification failed: meeting_minutes.audio_name column is missing!');
        }
        console.log('Verification passed: meeting_minutes.audio_name exists.');

        const hasMeetingMinutesAudioDuration = await db.schema.hasColumn('meeting_minutes', 'audio_duration_sec');
        if (!hasMeetingMinutesAudioDuration) {
            throw new Error('Verification failed: meeting_minutes.audio_duration_sec column is missing!');
        }
        console.log('Verification passed: meeting_minutes.audio_duration_sec exists.');

        const hasMeetingMinutesAudioSize = await db.schema.hasColumn('meeting_minutes', 'audio_size_bytes');
        if (!hasMeetingMinutesAudioSize) {
            throw new Error('Verification failed: meeting_minutes.audio_size_bytes column is missing!');
        }
        console.log('Verification passed: meeting_minutes.audio_size_bytes exists.');

        const hasMeetingMinutesAudioMimeType = await db.schema.hasColumn('meeting_minutes', 'audio_mime_type');
        if (!hasMeetingMinutesAudioMimeType) {
            throw new Error('Verification failed: meeting_minutes.audio_mime_type column is missing!');
        }
        console.log('Verification passed: meeting_minutes.audio_mime_type exists.');

        const hasProjectChecklistsTable = await db.schema.hasTable('project_checklists');
        if (!hasProjectChecklistsTable) {
            throw new Error('Verification failed: project_checklists table is missing!');
        }
        console.log('Verification passed: project_checklists exists.');

        const hasDeploymentHistoriesTable = await db.schema.hasTable('deployment_histories');
        if (!hasDeploymentHistoriesTable) {
            throw new Error('Verification failed: deployment_histories table is missing!');
        }
        console.log('Verification passed: deployment_histories exists.');

        const hasDeploymentHistoryResourceIds = await db.schema.hasColumn('deployment_histories', 'resource_ids');
        if (!hasDeploymentHistoryResourceIds) {
            throw new Error('Verification failed: deployment_histories.resource_ids column is missing!');
        }
        console.log('Verification passed: deployment_histories.resource_ids exists.');

        const hasDeploymentHistorySalesProjectId = await db.schema.hasColumn('deployment_histories', 'sales_project_id');
        if (!hasDeploymentHistorySalesProjectId) {
            throw new Error('Verification failed: deployment_histories.sales_project_id column is missing!');
        }
        console.log('Verification passed: deployment_histories.sales_project_id exists.');

        const hasDeploymentHistoryStatus = await db.schema.hasColumn('deployment_histories', 'status');
        if (!hasDeploymentHistoryStatus) {
            throw new Error('Verification failed: deployment_histories.status column is missing!');
        }
        console.log('Verification passed: deployment_histories.status exists.');

        const hasDeploymentResourcesTable = await db.schema.hasTable('deployment_resources');
        if (!hasDeploymentResourcesTable) {
            throw new Error('Verification failed: deployment_resources table is missing!');
        }
        console.log('Verification passed: deployment_resources exists.');

        const hasDeploymentResourcesDatabaseName = await db.schema.hasColumn('deployment_resources', 'database_name');
        if (!hasDeploymentResourcesDatabaseName) {
            throw new Error('Verification failed: deployment_resources.database_name column is missing!');
        }
        console.log('Verification passed: deployment_resources.database_name exists.');

        const hasProjectDocumentsTable = await db.schema.hasTable('project_documents');
        if (!hasProjectDocumentsTable) {
            throw new Error('Verification failed: project_documents table is missing!');
        }
        console.log('Verification passed: project_documents exists.');

        const hasProjectDocumentsConfirmedContacts = await db.schema.hasColumn('project_documents', 'confirmed_contact_ids');
        if (!hasProjectDocumentsConfirmedContacts) {
            throw new Error('Verification failed: project_documents.confirmed_contact_ids column is missing!');
        }
        console.log('Verification passed: project_documents.confirmed_contact_ids exists.');

        const hasProjectDocumentsConfirmedMembers = await db.schema.hasColumn('project_documents', 'confirmed_member_ids');
        if (!hasProjectDocumentsConfirmedMembers) {
            throw new Error('Verification failed: project_documents.confirmed_member_ids column is missing!');
        }
        console.log('Verification passed: project_documents.confirmed_member_ids exists.');

        const hasPrdDocumentsContent = await db.schema.hasColumn('prd_documents', 'content');
        if (!hasPrdDocumentsContent) {
            throw new Error('Verification failed: prd_documents.content column is missing!');
        }
        console.log('Verification passed: prd_documents.content exists.');

        const hasProductRequirementsPrdId = await db.schema.hasColumn('product_requirements', 'prd_id');
        if (!hasProductRequirementsPrdId) {
            throw new Error('Verification failed: product_requirements.prd_id column is missing!');
        }
        console.log('Verification passed: product_requirements.prd_id exists.');

        const hasProductRequirementsManagerId = await db.schema.hasColumn('product_requirements', 'product_manager_id');
        if (!hasProductRequirementsManagerId) {
            throw new Error('Verification failed: product_requirements.product_manager_id column is missing!');
        }
        console.log('Verification passed: product_requirements.product_manager_id exists.');

        const hasOrdersCreatedBy = await db.schema.hasColumn('orders', 'created_by');
        if (!hasOrdersCreatedBy) {
            throw new Error('Verification failed: orders.created_by column is missing!');
        }
        console.log('Verification passed: orders.created_by exists.');

        const hasRdTaskBlockedByTaskId = await db.schema.hasColumn('rd_tasks', 'blocked_by_task_id');
        if (!hasRdTaskBlockedByTaskId) {
            throw new Error('Verification failed: rd_tasks.blocked_by_task_id column is missing!');
        }
        console.log('Verification passed: rd_tasks.blocked_by_task_id exists.');

        const hasRdTaskBlockerReason = await db.schema.hasColumn('rd_tasks', 'blocker_reason');
        if (!hasRdTaskBlockerReason) {
            throw new Error('Verification failed: rd_tasks.blocker_reason column is missing!');
        }
        console.log('Verification passed: rd_tasks.blocker_reason exists.');

        const hasRunnerUserConfigsTable = await db.schema.hasTable('dsphere_cli_user_configs');
        if (!hasRunnerUserConfigsTable) {
            throw new Error('Verification failed: dsphere_cli_user_configs table is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs exists.');

        const hasRunnerConfigUserId = await db.schema.hasColumn('dsphere_cli_user_configs', 'user_id');
        if (!hasRunnerConfigUserId) {
            throw new Error('Verification failed: dsphere_cli_user_configs.user_id column is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs.user_id exists.');

        const hasRunnerConfigJobFolderPath = await db.schema.hasColumn('dsphere_cli_user_configs', 'job_folder_path');
        if (!hasRunnerConfigJobFolderPath) {
            throw new Error('Verification failed: dsphere_cli_user_configs.job_folder_path column is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs.job_folder_path exists.');

        const hasRunnerConfigUserRole = await db.schema.hasColumn('dsphere_cli_user_configs', 'user_role');
        if (!hasRunnerConfigUserRole) {
            throw new Error('Verification failed: dsphere_cli_user_configs.user_role column is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs.user_role exists.');

        const hasRunnerConfigSettingsJson = await db.schema.hasColumn('dsphere_cli_user_configs', 'runner_settings_json');
        if (!hasRunnerConfigSettingsJson) {
            throw new Error('Verification failed: dsphere_cli_user_configs.runner_settings_json column is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs.runner_settings_json exists.');

        const hasRunnerConfigHostOs = await db.schema.hasColumn('dsphere_cli_user_configs', 'host_os');
        if (!hasRunnerConfigHostOs) {
            throw new Error('Verification failed: dsphere_cli_user_configs.host_os column is missing!');
        }
        console.log('Verification passed: dsphere_cli_user_configs.host_os exists.');

        const hasRunnerLocalProjectsTable = await db.schema.hasTable('local_source_projects');
        if (!hasRunnerLocalProjectsTable) {
            throw new Error('Verification failed: local_source_projects table is missing!');
        }
        console.log('Verification passed: local_source_projects exists.');

        const hasRunnerLocalProjectCursorCliPath = await db.schema.hasColumn('local_source_projects', 'cursor_cli_path');
        if (!hasRunnerLocalProjectCursorCliPath) {
            throw new Error('Verification failed: local_source_projects.cursor_cli_path column is missing!');
        }
        console.log('Verification passed: local_source_projects.cursor_cli_path exists.');

        const hasRunnerLocalProjectRunnerAgentId = await db.schema.hasColumn('local_source_projects', 'runner_agent_id');
        if (!hasRunnerLocalProjectRunnerAgentId) {
            throw new Error('Verification failed: local_source_projects.runner_agent_id column is missing!');
        }
        console.log('Verification passed: local_source_projects.runner_agent_id exists.');

        const hasRunnerLocalProjectGitRepo = await db.schema.hasColumn('local_source_projects', 'git_repo');
        if (!hasRunnerLocalProjectGitRepo) {
            throw new Error('Verification failed: local_source_projects.git_repo column is missing!');
        }
        console.log('Verification passed: local_source_projects.git_repo exists.');

        const hasRunnerClientConfigsTable = await db.schema.hasTable('dsphere_cli_client_configs');
        if (!hasRunnerClientConfigsTable) {
            throw new Error('Verification failed: dsphere_cli_client_configs table is missing!');
        }
        console.log('Verification passed: dsphere_cli_client_configs exists.');

        const hasRunnerClientConfigsSystemType = await db.schema.hasColumn('dsphere_cli_client_configs', 'system_type');
        if (!hasRunnerClientConfigsSystemType) {
            throw new Error('Verification failed: dsphere_cli_client_configs.system_type column is missing!');
        }
        console.log('Verification passed: dsphere_cli_client_configs.system_type exists.');

        const hasRunnerClientConfigsRunnerFilePath = await db.schema.hasColumn('dsphere_cli_client_configs', 'runner_file_path');
        if (!hasRunnerClientConfigsRunnerFilePath) {
            throw new Error('Verification failed: dsphere_cli_client_configs.runner_file_path column is missing!');
        }
        console.log('Verification passed: dsphere_cli_client_configs.runner_file_path exists.');

        const hasVibeCodingUserConfigsTable = await db.schema.hasTable('vibe_coding_user_configs');
        if (!hasVibeCodingUserConfigsTable) {
            throw new Error('Verification failed: vibe_coding_user_configs table is missing!');
        }
        console.log('Verification passed: vibe_coding_user_configs exists.');

        const hasVibeCodingUserId = await db.schema.hasColumn('vibe_coding_user_configs', 'user_id');
        if (!hasVibeCodingUserId) {
            throw new Error('Verification failed: vibe_coding_user_configs.user_id column is missing!');
        }
        console.log('Verification passed: vibe_coding_user_configs.user_id exists.');

        const hasVibeCodingRulesJson = await db.schema.hasColumn('vibe_coding_user_configs', 'rules_json');
        if (!hasVibeCodingRulesJson) {
            throw new Error('Verification failed: vibe_coding_user_configs.rules_json column is missing!');
        }
        console.log('Verification passed: vibe_coding_user_configs.rules_json exists.');

        const hasVibeCodeAgentsTable = await db.schema.hasTable('vibe_code_agents');
        if (!hasVibeCodeAgentsTable) {
            throw new Error('Verification failed: vibe_code_agents table is missing!');
        }
        console.log('Verification passed: vibe_code_agents exists.');

        const hasVibeCodingGlobalRulesTable = await db.schema.hasTable('vibe_coding_global_rules');
        if (!hasVibeCodingGlobalRulesTable) {
            throw new Error('Verification failed: vibe_coding_global_rules table is missing!');
        }
        console.log('Verification passed: vibe_coding_global_rules exists.');

        const hasProjectDeliveryPhaseTable = await db.schema.hasTable('project_delivery_phase');
        if (!hasProjectDeliveryPhaseTable) {
            throw new Error('Verification failed: project_delivery_phase table is missing!');
        }
        console.log('Verification passed: project_delivery_phase exists.');

        const hasProjectDeliveryPhaseOutputsTable = await db.schema.hasTable('project_delivery_phase_outputs');
        if (!hasProjectDeliveryPhaseOutputsTable) {
            throw new Error('Verification failed: project_delivery_phase_outputs table is missing!');
        }
        console.log('Verification passed: project_delivery_phase_outputs exists.');

        const hasProjectDeliveryPhaseChecklistTable = await db.schema.hasTable('project_delivery_phase_checklist');
        if (!hasProjectDeliveryPhaseChecklistTable) {
            throw new Error('Verification failed: project_delivery_phase_checklist table is missing!');
        }
        console.log('Verification passed: project_delivery_phase_checklist exists.');

        const hasProjectDeliveryPhaseChecklistTemplatesTable = await db.schema.hasTable('project_delivery_phase_checklist_templates');
        if (!hasProjectDeliveryPhaseChecklistTemplatesTable) {
            throw new Error('Verification failed: project_delivery_phase_checklist_templates table is missing!');
        }
        console.log('Verification passed: project_delivery_phase_checklist_templates exists.');

        const hasRdTaskSavedViewsTable = await db.schema.hasTable('rd_task_saved_views');
        if (!hasRdTaskSavedViewsTable) {
            throw new Error('Verification failed: rd_task_saved_views table is missing!');
        }
        console.log('Verification passed: rd_task_saved_views exists.');

        const hasProjectDeliveryPhaseTransitionsTable = await db.schema.hasTable('project_delivery_phase_transitions');
        if (!hasProjectDeliveryPhaseTransitionsTable) {
            throw new Error('Verification failed: project_delivery_phase_transitions table is missing!');
        }
        console.log('Verification passed: project_delivery_phase_transitions exists.');

        const hasProjectDeliveryPhaseAttachmentsTable = await db.schema.hasTable('project_delivery_phase_attachments');
        if (!hasProjectDeliveryPhaseAttachmentsTable) {
            throw new Error('Verification failed: project_delivery_phase_attachments table is missing!');
        }
        console.log('Verification passed: project_delivery_phase_attachments exists.');

        const hasProductLinesTable = await db.schema.hasTable('product_lines');
        if (!hasProductLinesTable) {
            throw new Error('Verification failed: product_lines table is missing!');
        }
        console.log('Verification passed: product_lines exists.');

        const hasProductLinesAiCodingProperty = await db.schema.hasColumn('product_lines', 'ai_coding_property');
        if (!hasProductLinesAiCodingProperty) {
            throw new Error('Verification failed: product_lines.ai_coding_property column is missing!');
        }
        console.log('Verification passed: product_lines.ai_coding_property exists.');

        const hasProductLinesDatabaseMeta = await db.schema.hasColumn('product_lines', 'database_meta');
        if (!hasProductLinesDatabaseMeta) {
            throw new Error('Verification failed: product_lines.database_meta column is missing!');
        }
        console.log('Verification passed: product_lines.database_meta exists.');

        const hasProductLineApiNodesTable = await db.schema.hasTable('product_line_api_nodes');
        if (!hasProductLineApiNodesTable) {
            throw new Error('Verification failed: product_line_api_nodes table is missing!');
        }
        console.log('Verification passed: product_line_api_nodes exists.');

        const hasProductLineApiRequestsTable = await db.schema.hasTable('product_line_api_requests');
        if (!hasProductLineApiRequestsTable) {
            throw new Error('Verification failed: product_line_api_requests table is missing!');
        }
        console.log('Verification passed: product_line_api_requests exists.');

        const hasRunnerWebCliRelayJobs = await db.schema.hasTable('runner_web_cli_relay_jobs');
        if (!hasRunnerWebCliRelayJobs) {
            throw new Error('Verification failed: runner_web_cli_relay_jobs table is missing!');
        }
        console.log('Verification passed: runner_web_cli_relay_jobs exists.');

        const hasRunnerWebCliRelayRunningLog = await db.schema.hasColumn('runner_web_cli_relay_jobs', 'running_log');
        if (!hasRunnerWebCliRelayRunningLog) {
            throw new Error('Verification failed: runner_web_cli_relay_jobs.running_log column is missing!');
        }
        console.log('Verification passed: runner_web_cli_relay_jobs.running_log exists.');

        const hasLeaveEntitlementsTable = await db.schema.hasTable('leave_entitlements');
        if (hasLeaveEntitlementsTable) {
            const hasLeaveManualAdjustment = await db.schema.hasColumn('leave_entitlements', 'manual_adjustment_amount');
            if (!hasLeaveManualAdjustment) {
                throw new Error('Verification failed: leave_entitlements.manual_adjustment_amount column is missing!');
            }
            console.log('Verification passed: leave_entitlements.manual_adjustment_amount exists.');
        }

        if (await db.schema.hasTable('hrm_leave_requests')) {
            throw new Error('Verification failed: legacy hrm_leave_requests table should be dropped');
        }
        if (await db.schema.hasTable('hrm_leave_balances')) {
            throw new Error('Verification failed: legacy hrm_leave_balances table should be dropped');
        }
        if (await db.schema.hasTable('hrm_leave_policies')) {
            throw new Error('Verification failed: legacy hrm_leave_policies table should be dropped');
        }
        console.log('Verification passed: legacy HRM leave tables removed.');

        const hasCapEvaluationTemplates = await db.schema.hasTable('cap_evaluation_templates');
        if (!hasCapEvaluationTemplates) {
            throw new Error('Verification failed: cap_evaluation_templates table is missing!');
        }
        console.log('Verification passed: cap_evaluation_templates exists.');

        const nginxSeed = await db('cap_component_types').where({ code: 'nginx' }).first();
        if (!nginxSeed) {
            throw new Error('Verification failed: cap_component_types nginx seed row is missing!');
        }
        console.log('Verification passed: cap_component_types nginx seed exists.');

        const hasTicketsProjectId = await db.schema.hasColumn('tickets', 'project_id');
        if (!hasTicketsProjectId) {
            throw new Error('Verification failed: tickets.project_id column is missing (PRD 055 v1.1)!');
        }
        console.log('Verification passed: tickets.project_id exists.');

        const hasProjectsOwnerId = await db.schema.hasColumn('sales_project', 'owner_id');
        if (!hasProjectsOwnerId) {
            throw new Error('Verification failed: sales_project.owner_id column is missing (PRD 055 v1.1)!');
        }
        console.log('Verification passed: sales_project.owner_id exists.');

        expect(dbAvailable).toBe(true);
  }, 60000); // 60s timeout
});
