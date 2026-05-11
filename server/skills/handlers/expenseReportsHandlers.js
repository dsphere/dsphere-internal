import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as expenseReportService from '../../modules/expense_reports/expenseReport.service.js';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function requirePermission(pageAccess, moduleOrModules, verb, message) {
  if (!evaluatePermissionFromPageAccess(pageAccess, moduleOrModules, verb)) {
    const err = new Error(message || `Forbidden: ${String(verb || 'READ').toUpperCase()} permission required`);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function parsePositiveInt(value, fieldName, required = false) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (!required) return null;
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const err = new Error(`${fieldName} must be a positive integer`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return parsed;
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : undefined;
}

function getUserRoles(ctx) {
  if (Array.isArray(ctx?.userRoles) && ctx.userRoles.length > 0) {
    return ctx.userRoles;
  }
  if (ctx?.userRole != null && String(ctx.userRole).trim()) {
    return [String(ctx.userRole).trim()];
  }
  return [];
}

function getExpenseScopeOverride(ctx) {
  return evaluatePermissionFromPageAccess(ctx?.pageAccess, 'EXPENSE_CLAIM', 'EDIT');
}

export async function expense_reports_list_reports(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.list_reports');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);
  const userRoles = getUserRoles(ctx);

  const result = await expenseReportService.getReports(
    userId,
    userRoles,
    {
      page: args.page,
      limit: args.limit,
      search: asString(args.search),
      tab: asString(args.tab),
      expenseScopeOverride: getExpenseScopeOverride(ctx),
    },
    tenantId
  );
  return { meta: { pagination: result?.pagination || null }, data: result };
}

export async function expense_reports_create_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.create_report');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  const report = await expenseReportService.createReport(
    userId,
    String(ctx.userName || 'AI Assistant'),
    {
      title: asString(args.title),
      description: asString(args.description),
      claimIds: asArray(args.claimIds),
      invoiceIds: asArray(args.invoiceIds),
    },
    tenantId
  );
  return { meta: {}, data: { report } };
}

export async function expense_reports_update_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.update_report');

  const report = await expenseReportService.updateReport(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    {
      title: asString(args.title),
      description: asString(args.description),
    },
    tenantId
  );
  return { meta: {}, data: { report } };
}

export async function expense_reports_withdraw_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.withdraw_report');

  const result = await expenseReportService.withdrawReport(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { result } };
}

export async function expense_reports_submit_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.submit_report');

  const result = await expenseReportService.submitReport(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { result } };
}

export async function expense_reports_approve_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.approve_report');
  const userRoles = getUserRoles(ctx);

  const result = await expenseReportService.approveReport(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    userRoles,
    String(ctx.userName || 'AI Assistant'),
    getExpenseScopeOverride(ctx),
    tenantId
  );
  return { meta: {}, data: { result } };
}

export async function expense_reports_reject_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.reject_report');

  const result = await expenseReportService.rejectReport(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(args.reason),
    tenantId
  );
  return { meta: {}, data: { result } };
}

export async function expense_reports_get_report_invoices(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.get_report_invoices');
  const userRoles = getUserRoles(ctx);

  const invoices = await expenseReportService.getReportInvoices(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    userRoles,
    getExpenseScopeOverride(ctx),
    tenantId
  );
  return { meta: {}, data: { invoices } };
}

export async function expense_reports_get_report_approval_actors(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.get_report_approval_actors');
  const userRoles = getUserRoles(ctx);

  const actors = await expenseReportService.getReportApprovalActors(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    userRoles,
    getExpenseScopeOverride(ctx),
    tenantId
  );
  return { meta: {}, data: { actors } };
}

export async function expense_reports_get_report_bank_account(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ required');
  const tenantId = requireSkillTenant(ctx, 'expense_reports.get_report_bank_account');
  const userRoles = getUserRoles(ctx);

  const bankAccount = await expenseReportService.getReportBankAccount(
    parsePositiveInt(args.reportId, 'reportId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    userRoles,
    getExpenseScopeOverride(ctx),
    tenantId
  );
  return { meta: {}, data: { bankAccount } };
}

export async function expense_reports_generate_report_pdf(args, ctx) {
  requirePermission(ctx.pageAccess, 'EXPENSE_CLAIM', 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ required');
  requireSkillTenant(ctx, 'expense_reports.generate_report_pdf');
  const reportId = parsePositiveInt(args.reportId, 'reportId', true);

  return {
    meta: {},
    data: {
      reportId: String(reportId),
      method: 'GET',
      path: `/api/expense-reports/${reportId}/pdf`,
      note: 'This endpoint returns binary PDF content and should be downloaded directly.',
    },
  };
}
