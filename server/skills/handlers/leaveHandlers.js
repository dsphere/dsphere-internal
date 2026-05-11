/**
 * Leave module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as leaveService from '../../modules/leave/leave.service.js';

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

function requireText(value, fieldName) {
  const text = String(value || '').trim();
  if (!text) {
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return text;
}

export async function leave_list_leave_types(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'leave.list_leave_types');
  const types = await leaveService.getAllLeaveTypes(tenantId);
  return { meta: {}, data: { leaveTypes: types } };
}

export async function leave_get_leave_type(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'leave.get_leave_type');
  const leaveTypeId = requireText(args.leaveTypeId, 'leaveTypeId');
  const leaveType = await leaveService.getLeaveTypeById(leaveTypeId, tenantId);
  return { meta: {}, data: { leaveType } };
}

export async function leave_create_leave_type(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.create_leave_type');

  const issuanceRules = args.issuance_rules && typeof args.issuance_rules === 'object'
    ? args.issuance_rules
    : {};

  const usageRules = args.usage_rules && typeof args.usage_rules === 'object'
    ? args.usage_rules
    : {};

  const leaveType = await leaveService.createLeaveType(
    {
      name: requireText(args.name, 'name'),
      paid_type: asString(args.paid_type) || 'FULL',
      paid_ratio: asNumber(args.paid_ratio),
      min_unit: asString(args.min_unit) || 'HALF_DAY',
      issuance_rules: issuanceRules,
      usage_rules: usageRules,
      status: asString(args.status) || 'ACTIVE',
      sort_order: asNumber(args.sort_order),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { leaveType } };
}

export async function leave_update_leave_type(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.update_leave_type');
  const leaveTypeId = requireText(args.leaveTypeId, 'leaveTypeId');

  const updateData = {};
  if (args.name !== undefined) updateData.name = asString(args.name);
  if (args.paid_type !== undefined) updateData.paid_type = asString(args.paid_type);
  if (args.paid_ratio !== undefined) updateData.paid_ratio = asNumber(args.paid_ratio);
  if (args.min_unit !== undefined) updateData.min_unit = asString(args.min_unit);
  if (args.issuance_rules !== undefined) updateData.issuance_rules = args.issuance_rules;
  if (args.usage_rules !== undefined) updateData.usage_rules = args.usage_rules;
  if (args.status !== undefined) updateData.status = asString(args.status);
  if (args.sort_order !== undefined) updateData.sort_order = asNumber(args.sort_order);

  const leaveType = await leaveService.updateLeaveType(
    leaveTypeId,
    updateData,
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { leaveType } };
}

export async function leave_update_leave_type_status(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.update_leave_type_status');
  const leaveTypeId = requireText(args.leaveTypeId, 'leaveTypeId');
  const status = requireText(args.status, 'status');

  const leaveType = await leaveService.updateLeaveTypeStatus(
    leaveTypeId,
    status,
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { leaveType } };
}

export async function leave_adjust_balance(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.adjust_balance');

  const entitlement = await leaveService.adjustLeaveBalance({
    tenantId,
    userId: parsePositiveInt(args.userId, 'userId', true),
    leaveTypeId: requireText(args.leaveTypeId, 'leaveTypeId'),
    amount: asNumber(args.amount),
    validFrom: asString(args.validFrom),
    validTo: asString(args.validTo),
    reason: asString(args.reason),
    operatorId: parsePositiveInt(ctx.userId, 'userId', true),
  });
  return { meta: {}, data: { entitlement } };
}

export async function leave_generate_balances(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.generate_balances');

  const result = await leaveService.generateLeaveBalances({
    year: asNumber(args.year),
    operatorId: parsePositiveInt(ctx.userId, 'userId', true),
    tenantId,
  });
  return { meta: {}, data: result };
}

export async function leave_import_balances(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.import_balances');

  if (!Array.isArray(args.rows)) {
    const err = new Error('rows must be an array');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const result = await leaveService.importLeaveBalances({
    tenantId,
    rows: args.rows,
    operatorId: parsePositiveInt(ctx.userId, 'userId', true),
  });
  return { meta: {}, data: result };
}

export async function leave_list_my_requests(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'leave.list_my_requests');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  const requests = await leaveService.getMyLeaveRequests(userId, tenantId);
  return { meta: {}, data: { requests } };
}

export async function leave_create_leave_request(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.create_leave_request');

  const request = await leaveService.createLeaveRequest({
    userId: parsePositiveInt(args.userId, 'userId', true),
    leaveTypeId: requireText(args.leaveTypeId, 'leaveTypeId'),
    startTime: requireText(args.startTime, 'startTime'),
    endTime: requireText(args.endTime, 'endTime'),
    durationHours: asNumber(args.durationHours),
    reason: asString(args.reason),
    attachments: args.attachments,
    operatorId: parsePositiveInt(ctx.userId, 'userId', true),
    tenantId,
  });
  return { meta: {}, data: { request } };
}

export async function leave_cancel_request(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.cancel_request');

  const request = await leaveService.cancelMyLeaveRequest({
    requestId: requireText(args.requestId, 'requestId'),
    userId: parsePositiveInt(ctx.userId, 'userId', true),
    reason: asString(args.reason),
    tenantId,
  });
  return { meta: {}, data: { request } };
}

export async function leave_approve_request(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.approve_request');

  const result = await leaveService.approveLeaveRequest({
    requestId: requireText(args.requestId, 'requestId'),
    comments: asString(args.comments),
    userId: parsePositiveInt(ctx.userId, 'userId', true),
    tenantId,
  });
  return { meta: {}, data: { result } };
}

export async function leave_reject_request(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'leave.reject_request');

  const result = await leaveService.rejectLeaveRequest({
    requestId: requireText(args.requestId, 'requestId'),
    comments: asString(args.comments),
    userId: parsePositiveInt(ctx.userId, 'userId', true),
    tenantId,
  });
  return { meta: {}, data: { result } };
}
