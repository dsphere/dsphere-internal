import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as employeeLoanService from '../../modules/finance_employee_loans/employeeLoan.service.js';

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

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function asArray(value) {
  return Array.isArray(value) ? value : undefined;
}

function canReadOrEditLoan(pageAccess) {
  return (
    evaluatePermissionFromPageAccess(pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ') ||
    evaluatePermissionFromPageAccess(pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT')
  );
}

function requireLoanReadOrEdit(pageAccess, message) {
  if (!canReadOrEditLoan(pageAccess)) {
    const err = new Error(message || 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

export async function loans_writeoffs_list_advances(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.list_advances');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  const rows = await employeeLoanService.listAdvances(
    { status: asString(args.status), userId: asNumber(args.userId) },
    userId,
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { advances: rows } };
}

export async function loans_writeoffs_get_advance(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.get_advance');
  const row = await employeeLoanService.getAdvanceById(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_create_advance(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.create_advance');
  const row = await employeeLoanService.createAdvance(
    {
      amount: asNumber(args.amount),
      currency: asString(args.currency),
      purpose: asString(args.purpose),
      repaymentNote: asString(args.repaymentNote),
      invoiceFileIds: asArray(args.invoiceFileIds),
      counterpartyEntityId: asString(args.counterpartyEntityId),
      counterpartyAccountId: asString(args.counterpartyAccountId),
      payeeSnapshot: args.payeeSnapshot,
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_update_advance(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.update_advance');
  const row = await employeeLoanService.updateAdvance(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    {
      amount: asNumber(args.amount),
      currency: asString(args.currency),
      purpose: asString(args.purpose),
      repaymentNote: asString(args.repaymentNote),
      invoiceFileIds: asArray(args.invoiceFileIds),
      counterpartyEntityId: asString(args.counterpartyEntityId),
      counterpartyAccountId: asString(args.counterpartyAccountId),
      payeeSnapshot: args.payeeSnapshot,
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_submit_advance(args, ctx) {
  requireLoanReadOrEdit(ctx.pageAccess, 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.submit_advance');
  const row = await employeeLoanService.submitAdvance(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_withdraw_advance(args, ctx) {
  requireLoanReadOrEdit(ctx.pageAccess, 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.withdraw_advance');
  const row = await employeeLoanService.withdrawAdvance(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_approve_advance(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.approve_advance');
  const row = await employeeLoanService.approveAdvance(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_reject_advance(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.reject_advance');
  const row = await employeeLoanService.rejectAdvance(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    asString(args.reason),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_confirm_advance_paid(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.confirm_advance_paid');
  const row = await employeeLoanService.confirmPaid(
    parsePositiveInt(args.advanceId, 'advanceId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { advance: row } };
}

export async function loans_writeoffs_list_eligible_advances(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.list_eligible_advances');
  const rows = await employeeLoanService.listEligibleAdvancesForWriteoff(
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { advances: rows } };
}

export async function loans_writeoffs_list_writeoffs(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.list_writeoffs');
  const rows = await employeeLoanService.listWriteoffs(
    { status: asString(args.status) },
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { writeoffs: rows } };
}

export async function loans_writeoffs_get_writeoff(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.get_writeoff');
  const row = await employeeLoanService.getWriteoffById(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_create_writeoff(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.create_writeoff');
  const row = await employeeLoanService.createWriteoff(
    {
      totalAmount: asNumber(args.totalAmount),
      description: asString(args.description),
      invoiceAttachmentRefs: asArray(args.invoiceAttachmentRefs),
      invoiceAiSnapshot: args.invoiceAiSnapshot,
      allocations: asArray(args.allocations),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_update_writeoff(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.update_writeoff');
  const row = await employeeLoanService.updateWriteoff(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    {
      totalAmount: asNumber(args.totalAmount),
      description: asString(args.description),
      invoiceAttachmentRefs: asArray(args.invoiceAttachmentRefs),
      invoiceAiSnapshot: args.invoiceAiSnapshot,
      allocations: asArray(args.allocations),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    asString(ctx.userRole),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_submit_writeoff(args, ctx) {
  requireLoanReadOrEdit(ctx.pageAccess, 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.submit_writeoff');
  const row = await employeeLoanService.submitWriteoff(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_withdraw_writeoff(args, ctx) {
  requireLoanReadOrEdit(ctx.pageAccess, 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.withdraw_writeoff');
  const row = await employeeLoanService.withdrawWriteoff(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_approve_writeoff(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.approve_writeoff');
  const row = await employeeLoanService.approveWriteoff(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_reject_writeoff(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'EDIT', 'Forbidden: API_EXPENSE_CLAIM_EDIT or API_APPROVAL_CENTER_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'loans_writeoffs.reject_writeoff');
  const row = await employeeLoanService.rejectWriteoff(
    parsePositiveInt(args.writeoffId, 'writeoffId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    asString(args.reason),
    tenantId
  );
  return { meta: {}, data: { writeoff: row } };
}

export async function loans_writeoffs_generate_advance_pdf(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  requireSkillTenant(ctx, 'loans_writeoffs.generate_advance_pdf');
  const advanceId = parsePositiveInt(args.advanceId, 'advanceId', true);
  return {
    meta: {},
    data: {
      advanceId: String(advanceId),
      method: 'GET',
      path: `/api/finance/employee-loans/advances/${advanceId}/pdf`,
      note: 'This endpoint returns binary PDF content and should be downloaded directly.',
    },
  };
}

export async function loans_writeoffs_generate_writeoff_pdf(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'APPROVAL_CENTER'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_APPROVAL_CENTER_READ required');
  requireSkillTenant(ctx, 'loans_writeoffs.generate_writeoff_pdf');
  const writeoffId = parsePositiveInt(args.writeoffId, 'writeoffId', true);
  return {
    meta: {},
    data: {
      writeoffId: String(writeoffId),
      method: 'GET',
      path: `/api/finance/employee-loans/writeoffs/${writeoffId}/pdf`,
      note: 'This endpoint returns binary PDF content and should be downloaded directly.',
    },
  };
}
