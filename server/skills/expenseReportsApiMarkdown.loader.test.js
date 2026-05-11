import {
  getExpenseReportsMarkdownSkillSchemas,
  getExpenseReportsMarkdownPlanningGuidance,
  getExpenseReportsMarkdownToolUsageHints,
  resetExpenseReportsMarkdownLoaderCacheForTests,
} from './expenseReportsApiMarkdown.loader.js';

describe('expenseReportsApiMarkdown.loader', () => {
  beforeEach(() => {
    resetExpenseReportsMarkdownLoaderCacheForTests();
  });

  test('loads enabled non-delete expense report skill schemas', () => {
    const schemas = getExpenseReportsMarkdownSkillSchemas();
    expect(schemas['expense_reports.list_reports']).toBeTruthy();
    expect(schemas['expense_reports.create_report']).toBeTruthy();
    expect(schemas['expense_reports.update_report']).toBeTruthy();
    expect(schemas['expense_reports.withdraw_report']).toBeTruthy();
    expect(schemas['expense_reports.submit_report']).toBeTruthy();
    expect(schemas['expense_reports.approve_report']).toBeTruthy();
    expect(schemas['expense_reports.reject_report']).toBeTruthy();
    expect(schemas['expense_reports.get_report_invoices']).toBeTruthy();
    expect(schemas['expense_reports.get_report_approval_actors']).toBeTruthy();
    expect(schemas['expense_reports.get_report_bank_account']).toBeTruthy();
    expect(schemas['expense_reports.generate_report_pdf']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getExpenseReportsMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toContain('list_reports');
  });

  test('loads tool usage hints from per-tool markdown', () => {
    const hints = getExpenseReportsMarkdownToolUsageHints();
    expect(String(hints['expense_reports.create_report'] || '').toLowerCase()).toContain('title');
  });
});
