/**
 * Phase 2 batch C — Add tenant_id to R&D tables:
 * rd_projects, rd_tasks, rd_task_agent_assignees, rd_iterations,
 * product_roadmaps, product_requirements, requirements,
 * product_lines, rd_task_followups, rd_task_activity_buffer,
 * rd_task_saved_views, rd_code_reviews, rd_project_weekly_reports,
 * product_roadmap_attachments, product_features, product_iterations,
 * project_requirements
 */

const RD_TABLES = [
    'rd_projects',
    'rd_tasks',
    'rd_task_agent_assignees',
    'rd_iterations',
    'product_roadmaps',
    'product_requirements',
    'requirements',
    'rd_task_followups',
    'rd_task_activity_buffer',
    'rd_task_saved_views',
    'rd_code_reviews',
    'rd_project_weekly_reports',
    'product_roadmap_attachments',
    'product_features',
    'product_iterations',
    'project_requirements',
    'product_line_api_nodes',
    'iteration_feishu_groups',
    'feishu_group_members',
];

// Tables that do not have a generic `id` column — use their actual first column for placement.
const AFTER_OVERRIDE = {
    'rd_task_agent_assignees': 'task_id',
};

export const up = async function up(knex) {
    for (const tableName of RD_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (hasCol) continue;

        const afterCol = AFTER_OVERRIDE[tableName] || 'id';
        const hasAfterCol = await knex.schema.hasColumn(tableName, afterCol);

        await knex.schema.alterTable(tableName, (table) => {
            const col = table.string('tenant_id', 36).nullable();
            if (hasAfterCol) col.after(afterCol);
            table.index(['tenant_id'], `idx_${tableName}_tenant_id`);
        });
    }
};

export const down = async function down(knex) {
    for (const tableName of RD_TABLES) {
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
