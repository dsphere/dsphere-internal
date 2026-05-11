/**
 * Phase 2 batch F — Add tenant_id to HR / Finance tables:
 * expense_reports, expense_claims, expense_limits, employee_loans,
 * hr_okr_objectives, hr_okr_key_results, hrm_positions, hrm_departments,
 * leave_requests, leave_entitlements, leave_audit_logs,
 * recruitment_jobs, recruitment_candidates, candidate_evaluations,
 * interviews, employee_labor_contracts, hr_asset_reports,
 * crew_duties, approval_instances, approval_tasks, approval_task_actions,
 * orders, quotes, quotations, invoices, price_rules
 */

const HR_FINANCE_TABLES = [
    'expense_reports',
    'expense_claims',
    'expense_limits',
    'employee_loans',
    'hr_okr_objectives',
    'hr_okr_key_results',
    'hrm_positions',
    'hrm_departments',
    'leave_requests',
    'leave_entitlements',
    'leave_audit_logs',
    'recruitment_jobs',
    'recruitment_candidates',
    'candidate_evaluations',
    'interviews',
    'employee_labor_contracts',
    'hr_asset_reports',
    'crew_duties',
    'approval_instances',
    'approval_tasks',
    'approval_task_actions',
    'approval_flow_definitions',
    'orders',
    'quotes',
    'quotations',
    'invoices',
    'price_rules',
];

export const up = async function up(knex) {
    for (const tableName of HR_FINANCE_TABLES) {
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
    for (const tableName of HR_FINANCE_TABLES) {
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
