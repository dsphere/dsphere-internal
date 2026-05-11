/**
 * Migration: Add expense query indexes
 * Date: 2026-02-16
 * Description:
 * - Add compound indexes for expense claims list queries
 * - Add compound indexes for expense report approval/list queries
 */

const hasIndex = async (knex, tableName, indexName) => {
  try {
    const result = await knex.raw('SHOW INDEX FROM ?? WHERE Key_name = ?', [tableName, indexName]);
    const rows = Array.isArray(result) ? result[0] : result;
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
};

export const up = async function (knex) {
  const hasExpenseClaims = await knex.schema.hasTable('expense_claims');
  if (hasExpenseClaims) {
    if (!(await hasIndex(knex, 'expense_claims', 'idx_expense_claims_user_report_status_created'))) {
      await knex.schema.alterTable('expense_claims', (table) => {
        table.index(['user_id', 'report_id', 'status', 'created_at'], 'idx_expense_claims_user_report_status_created');
      });
    }
    if (!(await hasIndex(knex, 'expense_claims', 'idx_expense_claims_status_created'))) {
      await knex.schema.alterTable('expense_claims', (table) => {
        table.index(['status', 'created_at'], 'idx_expense_claims_status_created');
      });
    }
  }

  const hasExpenseReports = await knex.schema.hasTable('expense_reports');
  if (hasExpenseReports) {
    if (!(await hasIndex(knex, 'expense_reports', 'idx_expense_reports_user_created'))) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.index(['user_id', 'created_at'], 'idx_expense_reports_user_created');
      });
    }
    if (!(await hasIndex(knex, 'expense_reports', 'idx_expense_reports_approver_stage_status_created'))) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.index(['current_approver_id', 'approval_stage', 'status', 'created_at'], 'idx_expense_reports_approver_stage_status_created');
      });
    }
    if (!(await hasIndex(knex, 'expense_reports', 'idx_expense_reports_status_created'))) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.index(['status', 'created_at'], 'idx_expense_reports_status_created');
      });
    }
  }
};

export const down = async function (knex) {
  const hasExpenseClaims = await knex.schema.hasTable('expense_claims');
  if (hasExpenseClaims) {
    if (await hasIndex(knex, 'expense_claims', 'idx_expense_claims_user_report_status_created')) {
      await knex.schema.alterTable('expense_claims', (table) => {
        table.dropIndex(['user_id', 'report_id', 'status', 'created_at'], 'idx_expense_claims_user_report_status_created');
      });
    }
    if (await hasIndex(knex, 'expense_claims', 'idx_expense_claims_status_created')) {
      await knex.schema.alterTable('expense_claims', (table) => {
        table.dropIndex(['status', 'created_at'], 'idx_expense_claims_status_created');
      });
    }
  }

  const hasExpenseReports = await knex.schema.hasTable('expense_reports');
  if (hasExpenseReports) {
    if (await hasIndex(knex, 'expense_reports', 'idx_expense_reports_user_created')) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.dropIndex(['user_id', 'created_at'], 'idx_expense_reports_user_created');
      });
    }
    if (await hasIndex(knex, 'expense_reports', 'idx_expense_reports_approver_stage_status_created')) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.dropIndex(['current_approver_id', 'approval_stage', 'status', 'created_at'], 'idx_expense_reports_approver_stage_status_created');
      });
    }
    if (await hasIndex(knex, 'expense_reports', 'idx_expense_reports_status_created')) {
      await knex.schema.alterTable('expense_reports', (table) => {
        table.dropIndex(['status', 'created_at'], 'idx_expense_reports_status_created');
      });
    }
  }
};
