/**
 * HR module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as hrService from '../../modules/hr/hr.service.js';
import * as hrmEmployeeService from '../../modules/hrm/hrm.employee.service.js';
import { findEmployeeProfileById } from '../../modules/hrm/hrm.employee-profile-query.repository.js';
import * as hrmOrganizationService from '../../modules/hrm/hrm.organization.service.js';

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

function asString(value) {
  return value == null ? undefined : String(value);
}

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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

// ==================== Basic HR Employee ====================

export async function hr_list_employees(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'hr.list_employees');
  const employees = await hrService.listEmployees(tenantId);
  return { meta: {}, data: { employees } };
}

export async function hr_get_employee(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'hr.get_employee');
  const employeeId = parsePositiveInt(args.employeeId, 'employeeId', true);
  const employee = await hrService.getEmployeeById(employeeId, tenantId);
  return { meta: {}, data: { employee } };
}

export async function hr_create_employee(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'hr.create_employee');

  const employee = await hrService.createEmployee(
    {
      name: asString(args.name),
      email: asString(args.email),
      gender: asString(args.gender),
      phone: asString(args.phone),
      department: asString(args.department),
      position: asString(args.position),
      joinDate: asString(args.joinDate),
    },
    tenantId
  );
  return { meta: {}, data: { employee } };
}

export async function hr_update_employee(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'hr.update_employee');
  const employeeId = parsePositiveInt(args.employeeId, 'employeeId', true);

  const updateData = {};
  if (args.name !== undefined) updateData.name = asString(args.name);
  if (args.email !== undefined) updateData.email = asString(args.email);
  if (args.gender !== undefined) updateData.gender = asString(args.gender);
  if (args.phone !== undefined) updateData.phone = asString(args.phone);
  if (args.department !== undefined) updateData.department = asString(args.department);
  if (args.position !== undefined) updateData.position = asString(args.position);
  if (args.joinDate !== undefined) updateData.join_date = asString(args.joinDate);

  const employee = await hrService.updateEmployee(employeeId, updateData, tenantId);
  return { meta: {}, data: { employee } };
}

// ==================== HRM Employee Management ====================

export async function hrm_list_employees(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'hrm.list_employees');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };
  const employees = await hrmEmployeeService.listHrmEmployeeProfiles(ctxAuth, {}, tenantId);
  return { meta: {}, data: { employees } };
}

export async function hrm_get_employee(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'hrm.get_employee');
  const employeeId = parsePositiveInt(args.employeeId, 'employeeId', true);
  const employee = await findEmployeeProfileById(employeeId, tenantId);
  return { meta: {}, data: { employee } };
}

export async function hrm_create_employee(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'hrm.create_employee');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };

  const employee = await hrmEmployeeService.createHrmEmployeeProfile(
    ctxAuth,
    {
      userId: parsePositiveInt(args.userId, 'userId', true),
      employeeNo: asString(args.employeeNo),
      teamId: asNumber(args.teamId),
      orgId: asNumber(args.orgId),
      lineManagerUserId: asNumber(args.lineManagerUserId),
      birthDate: asString(args.birthDate),
      joinDate: asString(args.joinDate),
      probationEndDate: asString(args.probationEndDate),
      firstWorkingDate: asString(args.firstWorkingDate),
      lastWorkingDay: asString(args.lastWorkingDay),
      employmentStatus: asString(args.employmentStatus),
      gender: asString(args.gender),
      workLocation: asString(args.workLocation),
      phone: asString(args.phone),
      laborContract: asString(args.laborContract),
      personalEmail: asString(args.personalEmail),
      employmentType: asString(args.employmentType),
      chineseIdNumber: asString(args.chineseIdNumber),
      idExpiryDate: asString(args.idExpiryDate),
      homeAddress: asString(args.homeAddress),
    },
    {},
    tenantId
  );
  return { meta: {}, data: { employee } };
}

export async function hrm_update_employee(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'hrm.update_employee');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };
  const employeeId = parsePositiveInt(args.employeeId, 'employeeId', true);

  const payload = {};
  if (args.employeeNo !== undefined) payload.employeeNo = asString(args.employeeNo);
  if (args.teamId !== undefined) payload.teamId = asNumber(args.teamId);
  if (args.orgId !== undefined) payload.orgId = asNumber(args.orgId);
  if (args.lineManagerUserId !== undefined) payload.lineManagerUserId = asNumber(args.lineManagerUserId);
  if (args.birthDate !== undefined) payload.birthDate = asString(args.birthDate);
  if (args.joinDate !== undefined) payload.joinDate = asString(args.joinDate);
  if (args.probationEndDate !== undefined) payload.probationEndDate = asString(args.probationEndDate);
  if (args.firstWorkingDate !== undefined) payload.firstWorkingDate = asString(args.firstWorkingDate);
  if (args.lastWorkingDay !== undefined) payload.lastWorkingDay = asString(args.lastWorkingDay);
  if (args.employmentStatus !== undefined) payload.employmentStatus = asString(args.employmentStatus);
  if (args.gender !== undefined) payload.gender = asString(args.gender);
  if (args.workLocation !== undefined) payload.workLocation = asString(args.workLocation);
  if (args.phone !== undefined) payload.phone = asString(args.phone);
  if (args.laborContract !== undefined) payload.laborContract = asString(args.laborContract);
  if (args.personalEmail !== undefined) payload.personalEmail = asString(args.personalEmail);
  if (args.employmentType !== undefined) payload.employmentType = asString(args.employmentType);
  if (args.chineseIdNumber !== undefined) payload.chineseIdNumber = asString(args.chineseIdNumber);
  if (args.idExpiryDate !== undefined) payload.idExpiryDate = asString(args.idExpiryDate);
  if (args.homeAddress !== undefined) payload.homeAddress = asString(args.homeAddress);

  const employee = await hrmEmployeeService.updateHrmEmployeeProfile(
    ctxAuth,
    employeeId,
    payload,
    {},
    tenantId
  );
  return { meta: {}, data: { employee } };
}

// ==================== HRM Organization ====================

export async function hrm_list_organizations(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'READ', 'Forbidden: API_HR_READ required');
  const tenantId = requireSkillTenant(ctx, 'hrm.list_organizations');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };
  const organizations = await hrmOrganizationService.listHrmOrganizations(ctxAuth, {}, tenantId);
  return { meta: {}, data: { organizations } };
}

export async function hrm_create_organization(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'hrm.create_organization');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };

  const organization = await hrmOrganizationService.createHrmOrganization(
    ctxAuth,
    {
      code: asString(args.code),
      name: asString(args.name),
      parentOrgId: asNumber(args.parentOrgId),
      status: asString(args.status),
      managerUserId: asNumber(args.managerUserId),
      description: asString(args.description),
    },
    tenantId
  );
  return { meta: {}, data: { organization } };
}

export async function hrm_update_organization(args, ctx) {
  requirePermission(ctx.pageAccess, 'HR', 'EDIT', 'Forbidden: API_HR_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'hrm.update_organization');
  const ctxAuth = { userId: parsePositiveInt(ctx.userId, 'userId', true) };
  const orgId = parsePositiveInt(args.organizationId, 'organizationId', true);

  const payload = {};
  if (args.code !== undefined) payload.code = asString(args.code);
  if (args.name !== undefined) payload.name = asString(args.name);
  if (args.parentOrgId !== undefined) payload.parentOrgId = asNumber(args.parentOrgId);
  if (args.status !== undefined) payload.status = asString(args.status);
  if (args.managerUserId !== undefined) payload.managerUserId = asNumber(args.managerUserId);
  if (args.description !== undefined) payload.description = asString(args.description);

  const organization = await hrmOrganizationService.updateHrmOrganization(
    ctxAuth,
    orgId,
    payload,
    tenantId
  );
  return { meta: {}, data: { organization } };
}
