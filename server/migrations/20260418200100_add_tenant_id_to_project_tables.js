/**
 * Phase 2 batch B — Add tenant_id to project/delivery tables:
 * sales_project, project_events, project_checklists, project_delivery_phases,
 * project_delivery_function_lists, project_documents, project_schedule_events,
 * project_feishu_groups, poc_trials, meeting_minutes, business_plan_records,
 * deployment_histories, deployment_resources, deployment_checklists,
 * license_resource_versions, iteration_deployments
 */

const PROJECT_TABLES = [
    'sales_project',
    'project_events',
    'project_checklists',
    'project_delivery_phases',
    'project_delivery_function_lists',
    'project_documents',
    'project_schedule_events',
    'project_feishu_groups',
    'poc_trials',
    'meeting_minutes',
    'business_plan_records',
    'deployment_histories',
    'deployment_resources',
    'deployment_checklists',
    'license_resource_versions',
    'iteration_deployments',
];

export const up = async function up(knex) {
    for (const tableName of PROJECT_TABLES) {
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
    for (const tableName of PROJECT_TABLES) {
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
