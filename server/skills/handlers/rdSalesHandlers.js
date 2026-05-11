/**
 * RD projects/tasks, desktop runner RDTASK queue, and customer follow-ups (Skills).
 * ctx: { userId, userName, source, pageAccess }
 * Permission: same API_* keys as HTTP routes (evaluatePermissionFromPageAccess).
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import * as rdProjectService from '../../modules/rd_projects/rdProject.service.js';
import * as iterationService from '../../modules/rd_projects/productIteration.service.js';
import * as customerService from '../../modules/customers/customer.service.js';
import customerMarketingDocService from '../../modules/customers/customerMarketingDoc.service.js';
import * as customerDeployLogService from '../../modules/customers/customerDeployLog.service.js';
import * as desktopRunnerService from '../../modules/dsphere_cli/http/dspherecli.service.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const IP_SKILL = 'ai_skill';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function isFullRdScope(pageAccess) {
  return evaluatePermissionFromPageAccess(pageAccess, 'RD_PROJECTS', 'EDIT');
}

function requireRdRead(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'RD_PROJECTS', 'READ')) {
    const err = new Error('Forbidden: API_RD_PROJECTS_READ required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function requireRdEdit(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'RD_PROJECTS', 'EDIT')) {
    const err = new Error('Forbidden: API_RD_PROJECTS_EDIT required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function requireCustomersRead(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'CUSTOMERS', 'READ')) {
    const err = new Error('Forbidden: API_CUSTOMERS_READ required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function requireCustomersEdit(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'CUSTOMERS', 'EDIT')) {
    const err = new Error('Forbidden: API_CUSTOMERS_EDIT required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

/** QA Technical Center runner job — align with /api/qa gate (QA or PRODUCT_ROADMAP, EDIT). */
function requireRunnerDispatch(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, ['QA', 'PRODUCT_ROADMAP'], 'EDIT')) {
    const err = new Error('Forbidden: API_QA_EDIT or API_PRODUCT_ROADMAP_EDIT required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function requirePositiveIntArg(value, fieldName) {
  const parsed = Number.parseInt(String(value || '').trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const err = new Error(`${fieldName} must be a positive integer`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return String(parsed);
}

function throwMappedCustomerSkillError(error) {
  if (error?.code) throw error;
  const message = String(error?.message || 'Skill execution failed');
  const err = new Error(message);
  if (error?.statusCode === 404 || /not found/i.test(message)) {
    err.code = 'NOT_FOUND';
  } else if (error?.statusCode === 403 || /forbidden|tenant/i.test(message)) {
    err.code = 'FORBIDDEN';
  } else if (error?.statusCode === 400 || /required|invalid/i.test(message)) {
    err.code = 'INVALID_ARGUMENT';
  } else {
    err.code = 'INTERNAL_ERROR';
  }
  throw err;
}

export async function rd_projects_list_projects(args, ctx) {
  requireRdRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.list_projects');
  const userId = ctx.userId;
  const isFullAccess = isFullRdScope(ctx.pageAccess);
  const limit = Math.min(100, Math.max(1, parseInt(args.limit, 10) || 30));
  const projects = await rdProjectService.getProjects(userId, isFullAccess, tenantId);
  const slice = (projects || []).slice(0, limit);
  return {
    meta: {},
    data: slice.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      priority: p.priority,
      progress: p.progress,
    })),
  };
}

export async function rd_projects_list_tasks(args, ctx) {
  requireRdRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.list_tasks');
  const userId = ctx.userId;
  const isFullAccess = isFullRdScope(ctx.pageAccess);
  const projectId = args.projectId != null ? String(args.projectId).trim() : '';
  const search = args.q != null ? String(args.q).trim() : null;
  const page = Math.max(1, parseInt(args.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(args.limit, 10) || 30));
  const filters = {};
  if (args.status && args.status !== 'all') filters.status = args.status;
  if (args.priority && args.priority !== 'all') filters.priority = args.priority;
  const result = await rdProjectService.getTasks(
    userId,
    isFullAccess,
    projectId || null,
    search || null,
    page,
    limit,
    filters,
    {},
    tenantId
  );
  const rows = (result.data || []).map((t) => ({
    id: t.id,
    taskNo: t.taskNo,
    title: t.title,
    status: t.status,
    priority: t.priority,
    projectId: t.projectId,
    assignedToName: t.assignedToName,
  }));
  return {
    meta: { pagination: result.pagination },
    data: { tasks: rows, pagination: result.pagination },
  };
}

export async function rd_projects_get_task(args, ctx) {
  requireRdRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.get_task');
  const userId = ctx.userId;
  const isFullAccess = isFullRdScope(ctx.pageAccess);
  const taskId = String(args.taskId || '').trim();
  if (!taskId) {
    const err = new Error('taskId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const task = await rdProjectService.getTaskById(userId, isFullAccess, taskId, tenantId);
  return { meta: {}, data: task };
}

export async function rd_projects_create_task(args, ctx) {
  requireRdEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.create_task');
  const userId = ctx.userId;
  const isFullAccess = isFullRdScope(ctx.pageAccess);
  const userName = ctx.userName || 'AI Assistant';
  const projectId = args.projectId != null ? String(args.projectId).trim() : '';
  if (projectId) {
    const ok = await rdProjectService.checkProjectAccess(projectId, userId, isFullAccess, tenantId);
    if (!ok) {
      const err = new Error('Forbidden: no access to this R&D project');
      err.code = 'FORBIDDEN';
      throw err;
    }
  }
  const title = String(args.title || '').trim();
  if (!title) {
    const err = new Error('title is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const body = {
    projectId: projectId || null,
    title,
    description: args.description != null ? String(args.description) : '',
    expectation: args.expectation != null ? String(args.expectation) : undefined,
    status: args.status || 'Open',
    priority: args.priority || 'Medium',
    category: args.category || 'Dev Task',
    assignedTo: args.assignedTo != null ? args.assignedTo : undefined,
    dueDate: args.dueDate != null ? args.dueDate : undefined,
    customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
    productLineId: args.productLineId != null ? args.productLineId : undefined,
    iterationId: args.iterationId != null ? args.iterationId : undefined,
    prdLink: args.prdLink != null ? String(args.prdLink) : undefined,
    productModule: args.productModule != null ? String(args.productModule) : undefined,
    productPage: args.productPage != null ? String(args.productPage) : undefined,
    followerIds: Array.isArray(args.followerIds) ? args.followerIds : undefined,
  };
  const task = await rdProjectService.createTask(userId, isFullAccess, userName, IP_SKILL, body, tenantId);
  return { meta: {}, data: task };
}

export async function rd_projects_update_task(args, ctx) {
  requireRdEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.update_task');
  const userId = ctx.userId;
  const taskId = String(args.taskId || '').trim();
  if (!taskId) {
    const err = new Error('taskId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const body = {
    title: args.title != null ? String(args.title) : undefined,
    description: args.description != null ? String(args.description) : undefined,
    expectation: args.expectation != null ? String(args.expectation) : undefined,
    status: args.status != null ? String(args.status) : undefined,
    priority: args.priority != null ? String(args.priority) : undefined,
    assignedTo: args.assignedTo != null ? args.assignedTo : undefined,
    dueDate: args.dueDate != null ? args.dueDate : undefined,
    category: args.category != null ? String(args.category) : undefined,
    customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
    prdLink: args.prdLink != null ? String(args.prdLink) : undefined,
    productModule: args.productModule != null ? String(args.productModule) : undefined,
    productPage: args.productPage != null ? String(args.productPage) : undefined,
    productLineId: args.productLineId != null ? args.productLineId : undefined,
    productRequirementId: args.productRequirementId != null ? args.productRequirementId : undefined,
    iterationId: args.iterationId != null ? args.iterationId : undefined,
    followerIds: Array.isArray(args.followerIds) ? args.followerIds : undefined,
    blockedByTaskId: args.blockedByTaskId != null ? String(args.blockedByTaskId) : undefined,
    blockerReason: args.blockerReason != null ? String(args.blockerReason) : undefined,
    qaModuleId: args.qaModuleId != null ? String(args.qaModuleId) : undefined,
    qaResourceMenuRef: args.qaResourceMenuRef && typeof args.qaResourceMenuRef === 'object' ? args.qaResourceMenuRef : undefined,
    severity: args.severity != null ? String(args.severity) : undefined,
    envServerAddress: args.envServerAddress != null ? String(args.envServerAddress) : undefined,
    envBackendBranch: args.envBackendBranch != null ? String(args.envBackendBranch) : undefined,
    envFrontendBranch: args.envFrontendBranch != null ? String(args.envFrontendBranch) : undefined,
    envUserAccount: args.envUserAccount != null ? String(args.envUserAccount) : undefined,
    envUserPassword: args.envUserPassword != null ? String(args.envUserPassword) : undefined,
    cursorBranch: args.cursorBranch != null ? String(args.cursorBranch) : undefined,
    aiWorkflowProgress: args.aiWorkflowProgress != null ? String(args.aiWorkflowProgress) : undefined,
  };
  const task = await rdProjectService.updateTask(
    userId,
    ctx.userName || 'AI Assistant',
    IP_SKILL,
    taskId,
    body,
    tenantId
  );
  return { meta: {}, data: task };
}

function toCsvIfArray(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean).join(',');
  return value != null ? String(value) : undefined;
}

export async function rd_projects_list_iterations(args, ctx) {
  requireRdRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.list_iterations');
  const hasPage = args.page != null && String(args.page).trim() !== '';
  const hasLimit = args.limit != null && String(args.limit).trim() !== '';

  if (hasPage || hasLimit) {
    const result = await iterationService.getIterationsPaged(
      {
        page: args.page,
        limit: args.limit,
        q: args.q != null ? String(args.q).trim() : undefined,
        status: toCsvIfArray(args.status),
        statuses: toCsvIfArray(args.statuses),
        productLineIds: toCsvIfArray(args.productLineIds),
        versions: toCsvIfArray(args.versions),
        ownerKeys: toCsvIfArray(args.ownerKeys),
        customerIds: toCsvIfArray(args.customerIds),
        sortField: args.sortField != null ? String(args.sortField) : undefined,
        sortDir: args.sortDir != null ? String(args.sortDir) : undefined,
      },
      tenantId
    );
    return { meta: { pagination: result.pagination }, data: result };
  }

  const iterations = await iterationService.getAllIterations(tenantId);
  const limit = Math.min(100, Math.max(1, parseInt(args.limit, 10) || 30));
  return { meta: {}, data: { iterations: (iterations || []).slice(0, limit) } };
}

export async function rd_projects_get_iteration(args, ctx) {
  requireRdRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.get_iteration');
  const iterationId = String(args.iterationId || '').trim();
  if (!iterationId) {
    const err = new Error('iterationId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const iteration = await iterationService.getIterationById(iterationId, tenantId);
  if (!iteration) {
    const err = new Error('Iteration not found');
    err.code = 'NOT_FOUND';
    throw err;
  }
  return { meta: {}, data: { iteration } };
}

export async function rd_projects_create_iteration(args, ctx) {
  requireRdEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.create_iteration');
  const name = String(args.name || '').trim();
  if (!name) {
    const err = new Error('name is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  if (args.version != null && String(args.version).trim() !== '') {
    const err = new Error('version is not allowed when creating iteration');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const payload = {
    projectId: args.projectId != null ? String(args.projectId).trim() : undefined,
    name,
    productLineIds: Array.isArray(args.productLineIds) ? args.productLineIds : [],
    requirementIds: Array.isArray(args.requirementIds) ? args.requirementIds : [],
    priority: args.priority != null ? String(args.priority) : undefined,
    status: args.status != null ? String(args.status) : undefined,
    customerIds: Array.isArray(args.customerIds) ? args.customerIds : [],
    customerNames: Array.isArray(args.customerNames) ? args.customerNames : [],
    customerRequirements: args.customerRequirements != null ? String(args.customerRequirements) : undefined,
    startDate: args.startDate != null ? String(args.startDate) : undefined,
    endDate: args.endDate != null ? String(args.endDate) : undefined,
    memberIds: Array.isArray(args.memberIds) ? args.memberIds : [],
    memberNames: Array.isArray(args.memberNames) ? args.memberNames : [],
    ownerId: args.ownerId != null ? String(args.ownerId) : undefined,
    ownerName: args.ownerName != null ? String(args.ownerName) : undefined,
    goalDescription: args.goalDescription != null ? String(args.goalDescription) : undefined,
    bugfixOnly: Boolean(args.bugfixOnly),
  };

  const iteration = await iterationService.createIteration(
    payload,
    ctx.userId,
    ctx.userName || 'AI Assistant',
    tenantId
  );
  return { meta: {}, data: { iteration } };
}

export async function rd_projects_update_iteration(args, ctx) {
  requireRdEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'rd_projects.update_iteration');
  const iterationId = String(args.iterationId || '').trim();
  if (!iterationId) {
    const err = new Error('iterationId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const existing = await iterationService.getIterationById(iterationId, tenantId);
  if (!existing) {
    const err = new Error('Iteration not found');
    err.code = 'NOT_FOUND';
    throw err;
  }

  if (args.version != null && String(args.version).trim() !== '') {
    const nextVersion = String(args.version).trim();
    if (!iterationService.validateVersionFormat(nextVersion)) {
      const err = new Error('version must be in x.y.z format (e.g. 2.4.0)');
      err.code = 'INVALID_ARGUMENT';
      throw err;
    }
    const lineIds = Array.isArray(args.productLineIds) && args.productLineIds.length > 0
      ? args.productLineIds
      : (existing.productLineIds || []);
    if (lineIds.length > 0 && nextVersion !== (existing.version || null)) {
      const conflict = await iterationService.checkVersionUniqueness(nextVersion, lineIds, iterationId, tenantId);
      if (conflict) {
        const err = new Error(`version ${nextVersion} conflicts with existing iteration`);
        err.code = 'CONFLICT';
        err.details = conflict;
        throw err;
      }
    }
  }

  const payload = {
    name: args.name != null ? String(args.name) : existing.name,
    productLineIds: Array.isArray(args.productLineIds) ? args.productLineIds : (existing.productLineIds || []),
    requirementIds: Array.isArray(args.requirementIds) ? args.requirementIds : (existing.requirementIds || []),
    priority: args.priority != null ? String(args.priority) : existing.priority,
    status: args.status != null ? String(args.status) : existing.status,
    version: args.version != null ? String(args.version).trim() || null : existing.version,
    bugfixOnly: args.bugfixOnly != null ? Boolean(args.bugfixOnly) : Boolean(existing.bugfixOnly),
    customerIds: Array.isArray(args.customerIds) ? args.customerIds : (existing.customerIds || []),
    customerNames: Array.isArray(args.customerNames) ? args.customerNames : (existing.customerNames || []),
    customerRequirements: args.customerRequirements != null
      ? String(args.customerRequirements)
      : existing.customerRequirements,
    startDate: args.startDate != null ? String(args.startDate) : existing.startDate,
    endDate: args.endDate != null ? String(args.endDate) : existing.endDate,
    memberIds: Array.isArray(args.memberIds) ? args.memberIds : (existing.memberIds || []),
    memberNames: Array.isArray(args.memberNames) ? args.memberNames : (existing.memberNames || []),
    ownerId: args.ownerId != null ? String(args.ownerId) : existing.ownerId,
    ownerName: args.ownerName != null ? String(args.ownerName) : existing.ownerName,
    goalDescription: args.goalDescription != null ? String(args.goalDescription) : existing.goalDescription,
  };

  const iteration = await iterationService.updateIteration(iterationId, payload, ctx.userId, tenantId);
  return { meta: {}, data: { iteration } };
}

export async function runner_dispatch_rdtask_job(args, ctx) {
  requireRunnerDispatch(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'runner.dispatch_rdtask_job');
  const userId = ctx.userId;
  const title = String(args.title || '').trim();
  if (!title) {
    const err = new Error('title is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const payload = {
    id: args.id != null ? String(args.id).trim() : undefined,
    title,
    description: args.description != null ? String(args.description) : undefined,
    expectation: args.expectation != null ? String(args.expectation) : undefined,
    taskCategory: args.taskCategory != null ? String(args.taskCategory) : undefined,
    rdtaskStatus: args.rdtaskStatus != null ? String(args.rdtaskStatus) : undefined,
    priority: args.priority != null ? String(args.priority) : undefined,
    productLine: args.productLine && typeof args.productLine === 'object' ? args.productLine : undefined,
    requirements: Array.isArray(args.requirements) ? args.requirements : undefined,
    acceptanceCriteria: Array.isArray(args.acceptanceCriteria) ? args.acceptanceCriteria : undefined,
    constraints: Array.isArray(args.constraints) ? args.constraints : undefined,
    aiCodingInstruction: args.aiCodingInstruction != null ? String(args.aiCodingInstruction) : undefined,
  };
  const result = await desktopRunnerService.createRunnerRdtaskJob(payload, userId, tenantId);
  return { meta: {}, data: result };
}

export async function customers_list_follow_ups(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.list_follow_ups');
  const customerId = String(args.customerId || '').trim();
  if (!customerId) {
    const err = new Error('customerId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const rows = await customerService.getCustomerFollowUps(customerId, tenantId);
  const data = (rows || []).map((f) => ({
    id: String(f.id),
    customerId: String(f.customer_id),
    type: f.type || 'Update',
    description: f.description || '',
    createdBy: f.created_by || '',
    createdAt: f.created_at,
    updatedAt: f.updated_at,
  }));
  return { meta: {}, data };
}

export async function customers_list_customers(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.list_customers');
  const page = Math.max(1, parseInt(args.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(args.limit, 10) || 20));
  const result = await customerService.getCustomerList({
    userRole: String(ctx.userRole || ''),
    userName: String(ctx.userName || ''),
    page,
    limit,
    search: args.search != null ? String(args.search) : '',
    status: args.status != null ? String(args.status) : undefined,
    sortBy: args.sortBy != null ? String(args.sortBy) : 'updated_at',
    sortDir: args.sortDir != null ? String(args.sortDir) : 'desc',
    tenantId,
  });
  return { meta: { pagination: result.pagination }, data: result };
}

export async function customers_get_customer(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_customer');
  const customerId = String(args.customerId || '').trim();
  if (!customerId) {
    const err = new Error('customerId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const customer = await customerService.getCustomerById(
    customerId,
    String(ctx.userRole || ''),
    String(ctx.userName || ''),
    tenantId
  );
  return { meta: {}, data: { customer } };
}

export async function customers_create_customer(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.create_customer');
  const companyName = String(args.companyName || '').trim();
  if (!companyName) {
    const err = new Error('companyName is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const customer = await customerService.createCustomer(
    {
      companyName,
      shortName: args.shortName != null ? String(args.shortName) : undefined,
      industry: args.industry != null ? String(args.industry) : undefined,
      region: args.region != null ? String(args.region) : undefined,
      country: args.country != null ? String(args.country) : undefined,
      city: args.city != null ? String(args.city) : undefined,
      status: args.status != null ? String(args.status) : 'Prospect',
      salesChannel: args.salesChannel != null ? String(args.salesChannel) : undefined,
      agencyId: args.agencyId != null ? String(args.agencyId) : undefined,
      employeeCount: args.employeeCount != null ? args.employeeCount : undefined,
      phoneNumber: args.phoneNumber != null ? String(args.phoneNumber) : undefined,
      taxId: args.taxId != null ? String(args.taxId) : undefined,
      website: args.website != null ? String(args.website) : undefined,
      supplierPlatform: args.supplierPlatform != null ? String(args.supplierPlatform) : undefined,
      productLineId: args.productLineId != null ? String(args.productLineId) : undefined,
      followingSalesMember: args.followingSalesMember != null ? String(args.followingSalesMember) : undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      importBackground: args.importBackground != null ? String(args.importBackground) : undefined,
      addresses: Array.isArray(args.addresses) ? args.addresses : undefined,
      logo: args.logo != null ? String(args.logo) : undefined,
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { customer } };
}

export async function customers_update_customer(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.update_customer');
  const customerId = String(args.customerId || '').trim();
  if (!customerId) {
    const err = new Error('customerId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const customer = await customerService.updateCustomer(
    customerId,
    {
      companyName: args.companyName != null ? String(args.companyName) : undefined,
      shortName: args.shortName != null ? String(args.shortName) : undefined,
      industry: args.industry != null ? String(args.industry) : undefined,
      region: args.region != null ? String(args.region) : undefined,
      country: args.country != null ? String(args.country) : undefined,
      city: args.city != null ? String(args.city) : undefined,
      status: args.status != null ? String(args.status) : undefined,
      salesChannel: args.salesChannel != null ? String(args.salesChannel) : undefined,
      agencyId: args.agencyId != null ? String(args.agencyId) : undefined,
      employeeCount: args.employeeCount != null ? args.employeeCount : undefined,
      phoneNumber: args.phoneNumber != null ? String(args.phoneNumber) : undefined,
      taxId: args.taxId != null ? String(args.taxId) : undefined,
      website: args.website != null ? String(args.website) : undefined,
      supplierPlatform: args.supplierPlatform != null ? String(args.supplierPlatform) : undefined,
      productLineId: args.productLineId != null ? String(args.productLineId) : undefined,
      followingSalesMember: args.followingSalesMember != null ? String(args.followingSalesMember) : undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      importBackground: args.importBackground != null ? String(args.importBackground) : undefined,
      logo: args.logo != null ? String(args.logo) : undefined,
    },
    String(ctx.userName || 'AI Assistant'),
    String(ctx.userRole || ''),
    true,
    tenantId
  );
  return { meta: {}, data: { customer } };
}

export async function customers_create_follow_up(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.create_follow_up');
  const customerId = String(args.customerId || '').trim();
  const description = args.description != null ? String(args.description).trim() : '';
  if (!customerId || !description) {
    const err = new Error('customerId and description are required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const userName = ctx.userName || 'AI Assistant';
  const type = args.type != null ? String(args.type).trim() : 'Update';
  const followUp = await customerService.createCustomerFollowUp(customerId, { description, type }, userName, tenantId);
  return {
    meta: {},
    data: {
      id: String(followUp.id),
      customerId: String(followUp.customer_id),
      type: followUp.type || 'Update',
      description: followUp.description || '',
      createdAt: followUp.created_at,
    },
  };
}

export async function customers_update_follow_up(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.update_follow_up');
  const customerId = String(args.customerId || '').trim();
  const followUpId = String(args.followUpId || '').trim();
  const description = args.description != null ? String(args.description).trim() : '';
  if (!customerId || !followUpId || !description) {
    const err = new Error('customerId, followUpId and description are required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const followUp = await customerService.updateCustomerFollowUp(
    customerId,
    followUpId,
    {
      description,
      type: args.type != null ? String(args.type).trim() : 'Update',
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return {
    meta: {},
    data: {
      id: String(followUp.id),
      customerId: String(followUp.customer_id),
      type: followUp.type || 'Update',
      description: followUp.description || '',
      updatedAt: followUp.updated_at,
    },
  };
}

export async function customers_get_customer_directory(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_customer_directory');
  const ids = args.ids != null
    ? String(args.ids)
      .trim()
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => requirePositiveIntArg(id, 'ids item'))
    : [];
  try {
    const rows = await customerService.getCustomerDirectory({
      ids,
      userRole: String(ctx.userRole || ''),
      userName: String(ctx.userName || ''),
      restrictToOwnFollowingSales: false,
      tenantId,
    });
    return { meta: {}, data: rows };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_batch_create_customers(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.batch_create_customers');
  const customers = Array.isArray(args.customers) ? args.customers : [];
  if (customers.length < 1) {
    const err = new Error('customers is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const created = await customerService.batchCreateCustomers(
    customers,
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return {
    meta: {},
    data: {
      count: created.length,
      ids: created.map((item) => String(item.id)),
    },
  };
}

export async function customers_get_customer_interactions(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_customer_interactions');
  const customerId = requirePositiveIntArg(args.customerId, 'customerId');
  try {
    const interactions = await customerService.getCustomerInteractions(customerId, tenantId);
    const rows = (interactions || []).map((row) => ({
      id: String(row.id),
      customerId: String(row.customer_id),
      type: row.type || '',
      summary: row.summary || '',
      details: row.details || '',
      sentiment: row.sentiment || '',
      date: row.date,
    }));
    return { meta: {}, data: rows };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_get_customer_contacts(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_customer_contacts');
  const customerId = requirePositiveIntArg(args.customerId, 'customerId');
  try {
    const contacts = await customerService.getCustomerContacts(customerId, tenantId);
    const rows = (contacts || []).map((row) => ({
      id: String(row.id),
      customerId: String(row.customer_id),
      name: row.name || '',
      role: row.role || '',
      email: row.email || '',
      phone: row.phone || '',
      gender: row.gender || '',
      followingMember: row.following_member || null,
    }));
    return { meta: {}, data: rows };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_add_customer_contact(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.add_customer_contact');
  const customerId = requirePositiveIntArg(args.customerId, 'customerId');
  const name = String(args.name || '').trim();
  if (!customerId || !name) {
    const err = new Error('customerId and name are required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  try {
    const contact = await customerService.addContact(
      customerId,
      {
        name,
        gender: args.gender != null ? String(args.gender) : undefined,
        role: args.role != null ? String(args.role) : undefined,
        email: args.email != null ? String(args.email) : undefined,
        phone: args.phone != null ? String(args.phone) : undefined,
        followingMember: args.followingMember != null ? String(args.followingMember) : undefined,
        communicationChannel: args.communicationChannel != null ? String(args.communicationChannel) : undefined,
      },
      String(ctx.userName || 'AI Assistant'),
      String(ctx.userRole || ''),
      true,
      tenantId
    );
    return {
      meta: {},
      data: {
        id: String(contact.id),
        customerId: String(contact.customer_id),
        name: contact.name || '',
        role: contact.role || '',
        email: contact.email || '',
        phone: contact.phone || '',
        gender: contact.gender || '',
      },
    };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_get_marketing_docs(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_marketing_docs');
  const customerId = args.customerId != null ? requirePositiveIntArg(args.customerId, 'customerId') : '';
  try {
    const rows = customerId
      ? await customerMarketingDocService.getDocuments(customerId, tenantId)
      : await customerMarketingDocService.getAllDocuments(tenantId);
    return { meta: {}, data: rows };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_get_marketing_doc_by_id(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_marketing_doc_by_id');
  const documentId = requirePositiveIntArg(args.documentId, 'documentId');
  try {
    const document = await customerMarketingDocService.getDocumentById(documentId, tenantId);
    return { meta: {}, data: { document } };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_create_marketing_doc_url(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.create_marketing_doc_url');
  const name = String(args.name || '').trim();
  const type = String(args.type || '').trim();
  const url = String(args.url || '').trim();
  if (!name || !type || !url) {
    const err = new Error('name, type and url are required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  try {
    const document = await customerMarketingDocService.createUrlDocument(
      {
        name,
        type,
        url,
        comments: args.comments != null ? String(args.comments) : undefined,
        customerId: args.customerId != null ? requirePositiveIntArg(args.customerId, 'customerId') : undefined,
        uploadedBy: String(ctx.userName || 'AI Assistant'),
      },
      tenantId
    );
    return { meta: {}, data: { document } };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_update_marketing_doc(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.update_marketing_doc');
  const documentId = requirePositiveIntArg(args.documentId, 'documentId');
  try {
    const document = await customerMarketingDocService.updateDocument(
      documentId,
      {
        name: args.name != null ? String(args.name) : undefined,
        type: args.type != null ? String(args.type) : undefined,
        comments: args.comments != null ? String(args.comments) : undefined,
      },
      tenantId
    );
    return { meta: {}, data: { document } };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_get_customer_deploy_logs(args, ctx) {
  requireCustomersRead(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.get_customer_deploy_logs');
  const customerId = requirePositiveIntArg(args.customerId, 'customerId');
  try {
    const logs = await customerDeployLogService.getDeployLogs(customerId, tenantId);
    return { meta: {}, data: logs };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_create_customer_deploy_log(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.create_customer_deploy_log');
  const customerId = requirePositiveIntArg(args.customerId, 'customerId');
  const title = String(args.title || '').trim();
  if (!title) {
    const err = new Error('title is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  try {
    const log = await customerDeployLogService.createDeployLog(
      customerId,
      {
        title,
        content: args.content != null ? String(args.content) : undefined,
        environment: args.environment != null ? String(args.environment) : undefined,
        version: args.version != null ? String(args.version) : undefined,
        deployDate: args.deployDate != null ? String(args.deployDate) : undefined,
        status: args.status != null ? String(args.status) : undefined,
      },
      ctx.userId,
      tenantId
    );
    return { meta: {}, data: { log } };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}

export async function customers_update_customer_deploy_log(args, ctx) {
  requireCustomersEdit(ctx.pageAccess);
  const tenantId = requireSkillTenant(ctx, 'customers.update_customer_deploy_log');
  const logId = requirePositiveIntArg(args.logId, 'logId');
  try {
    const log = await customerDeployLogService.updateDeployLog(
      logId,
      {
        title: args.title != null ? String(args.title) : undefined,
        content: args.content != null ? String(args.content) : undefined,
        environment: args.environment != null ? String(args.environment) : undefined,
        version: args.version != null ? String(args.version) : undefined,
        deployDate: args.deployDate != null ? String(args.deployDate) : undefined,
        status: args.status != null ? String(args.status) : undefined,
      },
      tenantId
    );
    return { meta: {}, data: { log } };
  } catch (error) {
    throwMappedCustomerSkillError(error);
  }
}
