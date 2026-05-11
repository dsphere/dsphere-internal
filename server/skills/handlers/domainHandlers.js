import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as salesProjectService from '../../modules/projects/project.service.js';
import * as productRoadmapService from '../../modules/product_roadmaps/productRoadmap.service.js';
import requirementService from '../../modules/requirements/requirement.service.js';
import * as prdDocumentService from '../../modules/requirements/prdDocument.service.js';
import * as qaService from '../../modules/qa/qa.service.js';
import * as knowledgeService from '../../modules/knowledge/customerqa.service.js';
import * as recruitmentCandidateService from '../../modules/recruitment/services/candidate.service.js';
import * as memberService from '../../modules/members/member.service.js';
import * as settingsService from '../../modules/settings/settings.service.js';
import * as costService from '../../modules/costs/cost.service.js';
import * as todoService from '../../modules/todos/todo.service.js';
import * as runnerService from '../../modules/dsphere_cli/http/dspherecli.service.js';

const IP_SKILL = 'ai_skill';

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

function requireText(value, fieldName) {
  const text = String(value || '').trim();
  if (!text) {
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return text;
}

function parseJsonArrayField(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeRequirementRow(requirement) {
  if (!requirement || typeof requirement !== 'object') return requirement;
  return {
    ...requirement,
    projectIds: parseJsonArrayField(requirement.project_ids),
    ticketIds: parseJsonArrayField(requirement.ticket_ids),
    customerIds: parseJsonArrayField(requirement.customer_ids),
    productLineIds: parseJsonArrayField(requirement.product_line_ids),
    iterationIds: parseJsonArrayField(requirement.iteration_ids),
    featureIds: parseJsonArrayField(requirement.feature_ids),
    expectedDeliveryDate: requirement.expected_delivery_date ?? requirement.expectedDeliveryDate ?? null,
    productManagerId: requirement.product_manager_id != null ? String(requirement.product_manager_id) : (requirement.productManagerId ?? null),
    requirementField: requirement.requirement_field ?? requirement.requirementField ?? null,
    projectRequirementId: requirement.project_requirement_id ?? requirement.projectRequirementId ?? null,
    prdId: requirement.prd_id ?? requirement.prdId ?? null,
    prdLink: requirement.prd_link ?? requirement.prdLink ?? null,
    prdStatus: requirement.prd_status ?? requirement.prdStatus ?? null,
    createdBy: requirement.created_by ?? requirement.createdBy ?? null,
    updatedBy: requirement.updated_by ?? requirement.updatedBy ?? null,
    createdAt: requirement.created_at ?? requirement.createdAt ?? null,
    updatedAt: requirement.updated_at ?? requirement.updatedAt ?? null,
  };
}

function normalizePrdPagination(page, limit) {
  const p = Number.parseInt(String(page || ''), 10);
  const l = Number.parseInt(String(limit || ''), 10);
  if (!Number.isFinite(p) || !Number.isFinite(l)) return null;
  const allowed = new Set([10, 20, 50, 100]);
  if (p < 1 || p > 10000 || !allowed.has(l)) return null;
  return { page: p, limit: l };
}

function buildKnowledgeActorCtx(ctx) {
  return {
    id: parsePositiveInt(ctx?.userId, 'userId', true),
    role: String(ctx?.userRole || '').trim(),
    roles: Array.isArray(ctx?.userRoles) ? ctx.userRoles : [],
    pageAccess: Array.isArray(ctx?.pageAccess) ? ctx.pageAccess : [],
  };
}

function buildSalesProjectAccessCtx(ctx) {
  return {
    userId: parsePositiveInt(ctx?.userId, 'userId', true),
    fullScope: evaluatePermissionFromPageAccess(ctx?.pageAccess, 'PROJECTS', 'EDIT'),
  };
}

function buildRecruitmentUser(ctx) {
  return {
    id: parsePositiveInt(ctx?.userId, 'userId', true),
    name: String(ctx?.userName || 'AI Assistant'),
    ip: IP_SKILL,
  };
}

export async function sales_projects_list_projects(args, ctx) {
  requirePermission(ctx.pageAccess, 'PROJECTS', 'READ', 'Forbidden: API_PROJECTS_READ required');
  const tenantId = requireSkillTenant(ctx, 'sales_projects.list_projects');
  const accessCtx = buildSalesProjectAccessCtx(ctx);
  const customerId = parsePositiveInt(args.customerId, 'customerId', false);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(args.limit || '30'), 10) || 30));
  const projects = customerId
    ? await salesProjectService.getProjectsByCustomer(accessCtx, customerId, tenantId)
    : await salesProjectService.getProjects(accessCtx, tenantId);
  return {
    meta: {},
    data: {
      projects: (projects || []).slice(0, limit).map((item) => ({
        id: String(item.id),
        customerId: item.customerId != null ? String(item.customerId) : null,
        name: item.name || '',
        status: item.status || '',
        salesPhase: item.salesPhase || '',
        deliveryStatus: item.deliveryStatus || '',
        ownerId: item.ownerId || null,
        ownerName: item.ownerName || null,
      })),
    },
  };
}

export async function sales_projects_create_project(args, ctx) {
  requirePermission(ctx.pageAccess, 'PROJECTS', 'EDIT', 'Forbidden: API_PROJECTS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'sales_projects.create_project');
  const project = await salesProjectService.createProject(
    {
      customerId: parsePositiveInt(args.customerId, 'customerId', true),
      name: requireText(args.name, 'name'),
      description: asString(args.description) || '',
      startDate: asString(args.startDate),
      endDate: asString(args.endDate),
      status: asString(args.status) || 'Planning',
      salesPhase: asString(args.salesPhase) || 'Initiating',
      deliveryStatus: asString(args.deliveryStatus) || 'Not Started',
      members: Array.isArray(args.members) ? args.members : undefined,
      productLineIds: Array.isArray(args.productLineIds) ? args.productLineIds : undefined,
      ownerId: args.ownerId != null ? args.ownerId : undefined,
      actorUserId: parsePositiveInt(ctx.userId, 'userId', true),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { project } };
}

export async function sales_projects_update_project(args, ctx) {
  requirePermission(ctx.pageAccess, 'PROJECTS', 'EDIT', 'Forbidden: API_PROJECTS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'sales_projects.update_project');
  const projectId = parsePositiveInt(args.projectId, 'projectId', true);
  const project = await salesProjectService.updateProject(
    projectId,
    {
      customerId: parsePositiveInt(args.customerId, 'customerId', true),
      name: asString(args.name),
      description: asString(args.description),
      startDate: asString(args.startDate),
      endDate: asString(args.endDate),
      status: asString(args.status),
      salesPhase: asString(args.salesPhase),
      deliveryStatus: asString(args.deliveryStatus),
      members: Array.isArray(args.members) ? args.members : undefined,
      productLineIds: Array.isArray(args.productLineIds) ? args.productLineIds : undefined,
      ownerId: args.ownerId,
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { project } };
}

export async function product_roadmap_list_roadmaps(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.list_roadmaps');
  const roadmaps = await productRoadmapService.getRoadmaps(asString(args.status) || 'All', tenantId);
  return { meta: {}, data: { roadmaps } };
}

export async function product_roadmap_get_roadmap(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.get_roadmap');
  const roadmapId = requireText(args.roadmapId, 'roadmapId');
  const roadmap = await productRoadmapService.getRoadmapById(roadmapId, tenantId);
  return { meta: {}, data: { roadmap } };
}

export async function product_roadmap_list_features(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.list_features');
  const roadmapId = requireText(args.roadmapId, 'roadmapId');
  const features = await productRoadmapService.getFeatures(roadmapId, tenantId);
  return { meta: {}, data: { features } };
}

export async function product_roadmap_create_roadmap(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.create_roadmap');
  const roadmap = await productRoadmapService.createRoadmap(
    {
      name: requireText(args.name, 'name'),
      version: asString(args.version),
      productLineId: asString(args.productLineId),
      description: asString(args.description),
      status: asString(args.status) || 'Planned',
      priority: asString(args.priority) || 'Medium',
      startDate: asString(args.startDate),
      endDate: asString(args.endDate),
      ownerId: asString(args.ownerId),
      engineerOwnerId: asString(args.engineerOwnerId),
      projectOwnerId: asString(args.projectOwnerId),
      tags: Array.isArray(args.tags) ? args.tags : [],
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { roadmap } };
}

export async function product_roadmap_update_roadmap(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.update_roadmap');
  const roadmapId = requireText(args.roadmapId, 'roadmapId');
  const roadmap = await productRoadmapService.updateRoadmap(
    roadmapId,
    {
      name: asString(args.name),
      version: asString(args.version),
      productLineId: asString(args.productLineId),
      description: asString(args.description),
      status: asString(args.status),
      priority: asString(args.priority),
      startDate: asString(args.startDate),
      endDate: asString(args.endDate),
      ownerId: asString(args.ownerId),
      engineerOwnerId: asString(args.engineerOwnerId),
      projectOwnerId: asString(args.projectOwnerId),
      tags: Array.isArray(args.tags) ? args.tags : undefined,
    },
    tenantId
  );
  return { meta: {}, data: { roadmap } };
}

export async function product_roadmap_create_feature(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.create_feature');
  const roadmapId = requireText(args.roadmapId, 'roadmapId');
  const feature = await productRoadmapService.createFeature(
    roadmapId,
    {
      requirementId: asString(args.requirementId),
      name: requireText(args.name, 'name'),
      description: asString(args.description),
      status: asString(args.status) || 'Planned',
      priority: asString(args.priority) || 'Medium',
      targetDate: asString(args.targetDate),
    },
    tenantId
  );
  return { meta: {}, data: { feature } };
}

export async function product_roadmap_update_feature(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.update_feature');
  const featureId = requireText(args.featureId, 'featureId');
  const feature = await productRoadmapService.updateFeature(
    featureId,
    {
      name: asString(args.name),
      description: asString(args.description),
      status: asString(args.status),
      priority: asString(args.priority),
      targetDate: asString(args.targetDate),
    },
    tenantId
  );
  return { meta: {}, data: { feature } };
}

export async function product_roadmap_list_requirements(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.list_requirements');
  const result = await requirementService.getRequirements(
    {
      source: asString(args.source),
      status: asString(args.status),
      statuses: asString(args.statuses),
      priority: asString(args.priority),
      search: asString(args.search),
      customerId: asString(args.customerId),
      page: args.page,
      limit: args.limit,
      ids: asString(args.ids),
      productLineId: asString(args.productLineId),
      productManagerId: asString(args.productManagerId),
      productManagerName: asString(args.productManagerName),
      featureNames: asString(args.featureNames),
      sortBy: asString(args.sortBy),
      sortOrder: asString(args.sortOrder),
    },
    tenantId
  );

  if (Array.isArray(result)) {
    return { meta: {}, data: { requirements: result.map(normalizeRequirementRow) } };
  }
  return {
    meta: { pagination: result?.pagination || null },
    data: {
      requirements: (result?.data || []).map(normalizeRequirementRow),
      pagination: result?.pagination || null,
    },
  };
}

export async function product_roadmap_get_requirement(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.get_requirement');
  const requirementId = requireText(args.requirementId, 'requirementId');
  const requirement = await requirementService.getRequirementById(requirementId, tenantId);
  return { meta: {}, data: { requirement: normalizeRequirementRow(requirement) } };
}

export async function product_roadmap_create_requirement(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.create_requirement');
  const requirement = await requirementService.createRequirement(
    {
      title: requireText(args.title, 'title'),
      description: asString(args.description),
      priority: asString(args.priority) || 'Medium',
      status: asString(args.status) || 'Pending',
      source: asString(args.source) || 'Internal',
      expectedDeliveryDate: asString(args.expectedDeliveryDate),
      productManagerId: asString(args.productManagerId),
      requirementField: asString(args.requirementField),
      projectRequirementId: asString(args.projectRequirementId),
      prdId: asString(args.prdId),
      projectIds: Array.isArray(args.projectIds) ? args.projectIds : [],
      ticketIds: Array.isArray(args.ticketIds) ? args.ticketIds : [],
      customerIds: Array.isArray(args.customerIds) ? args.customerIds : [],
      productLineIds: Array.isArray(args.productLineIds) ? args.productLineIds : [],
      iterationIds: Array.isArray(args.iterationIds) ? args.iterationIds : [],
      featureIds: Array.isArray(args.featureIds) ? args.featureIds : [],
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { requirement: normalizeRequirementRow(requirement) } };
}

export async function product_roadmap_update_requirement(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.update_requirement');
  const requirementId = requireText(args.requirementId, 'requirementId');
  const requirement = await requirementService.updateRequirement(
    requirementId,
    {
      title: args.title !== undefined ? asString(args.title) : undefined,
      description: args.description !== undefined ? asString(args.description) : undefined,
      priority: args.priority !== undefined ? asString(args.priority) : undefined,
      status: args.status !== undefined ? asString(args.status) : undefined,
      source: args.source !== undefined ? asString(args.source) : undefined,
      expectedDeliveryDate: args.expectedDeliveryDate !== undefined ? asString(args.expectedDeliveryDate) : undefined,
      productManagerId: args.productManagerId !== undefined ? asString(args.productManagerId) : undefined,
      requirementField: args.requirementField !== undefined ? asString(args.requirementField) : undefined,
      projectRequirementId: args.projectRequirementId !== undefined ? asString(args.projectRequirementId) : undefined,
      prdId: args.prdId !== undefined ? asString(args.prdId) : undefined,
      projectIds: args.projectIds !== undefined ? (Array.isArray(args.projectIds) ? args.projectIds : []) : undefined,
      ticketIds: args.ticketIds !== undefined ? (Array.isArray(args.ticketIds) ? args.ticketIds : []) : undefined,
      customerIds: args.customerIds !== undefined ? (Array.isArray(args.customerIds) ? args.customerIds : []) : undefined,
      productLineIds: args.productLineIds !== undefined ? (Array.isArray(args.productLineIds) ? args.productLineIds : []) : undefined,
      iterationIds: args.iterationIds !== undefined ? (Array.isArray(args.iterationIds) ? args.iterationIds : []) : undefined,
      featureIds: args.featureIds !== undefined ? (Array.isArray(args.featureIds) ? args.featureIds : []) : undefined,
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { requirement: normalizeRequirementRow(requirement) } };
}

export async function product_roadmap_list_prds(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.list_prds');
  const pagination = normalizePrdPagination(args.page, args.limit);
  if (pagination) {
    const result = await prdDocumentService.getAllPRDDocumentsPaginated(
      {
        page: pagination.page,
        limit: pagination.limit,
        q: asString(args.q) || '',
      },
      tenantId
    );
    return {
      meta: { pagination: result?.pagination || null },
      data: {
        prds: result?.data || [],
        pagination: result?.pagination || null,
      },
    };
  }

  const documents = await prdDocumentService.getAllPRDDocuments(tenantId);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(args.limit || '30'), 10) || 30));
  return { meta: {}, data: { prds: (documents || []).slice(0, limit) } };
}

export async function product_roadmap_get_prd(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'READ', 'Forbidden: API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.get_prd');
  const prdId = requireText(args.prdId, 'prdId');
  const prd = await prdDocumentService.getPRDDocumentById(prdId, tenantId);
  return { meta: {}, data: { prd } };
}

export async function product_roadmap_create_prd(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.create_prd');
  const prd = await prdDocumentService.createPRDDocument(
    {
      name: requireText(args.name, 'name'),
      file_path: asString(args.filePath),
      content: asString(args.content),
      version: asString(args.version),
      owner_id: asString(args.ownerId),
      risk_evaluation: asString(args.riskEvaluation),
      status: asString(args.status) || 'Draft',
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { prd } };
}

export async function product_roadmap_update_prd(args, ctx) {
  requirePermission(ctx.pageAccess, 'PRODUCT_ROADMAP', 'EDIT', 'Forbidden: API_PRODUCT_ROADMAP_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'product_roadmap.update_prd');
  const prdId = requireText(args.prdId, 'prdId');
  const prd = await prdDocumentService.updatePRDDocument(
    prdId,
    {
      name: asString(args.name),
      file_path: asString(args.filePath),
      content: asString(args.content),
      version: asString(args.version),
      owner_id: asString(args.ownerId),
      risk_evaluation: asString(args.riskEvaluation),
      status: asString(args.status),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { prd } };
}

export async function qa_list_test_cases(args, ctx) {
  requirePermission(ctx.pageAccess, 'QA', 'READ', 'Forbidden: API_QA_READ required');
  const tenantId = requireSkillTenant(ctx, 'qa.list_test_cases');
  const result = await qaService.getTestCases(
    {
      search: asString(args.search),
      status: asString(args.status),
      priority: asString(args.priority),
      productLineId: asString(args.productLineId),
      productPage: asString(args.productPage),
      featureName: asString(args.featureName),
      moduleDomain: asString(args.moduleDomain),
      moduleNodeUid: asString(args.moduleNodeUid),
      moduleNodePath: asString(args.moduleNodePath),
      page: args.page,
      limit: args.limit,
    },
    tenantId
  );
  return {
    meta: { pagination: result?.pagination || null },
    data: result?.data ? result : { cases: result || [] },
  };
}

export async function qa_get_test_case(args, ctx) {
  requirePermission(ctx.pageAccess, 'QA', 'READ', 'Forbidden: API_QA_READ required');
  const tenantId = requireSkillTenant(ctx, 'qa.get_test_case');
  const testCase = await qaService.getTestCaseById(requireText(args.testCaseId, 'testCaseId'), tenantId);
  return { meta: {}, data: { testCase } };
}

export async function qa_get_dashboard(args, ctx) {
  requirePermission(ctx.pageAccess, 'QA', 'READ', 'Forbidden: API_QA_READ required');
  const tenantId = requireSkillTenant(ctx, 'qa.get_dashboard');
  const dashboard = await qaService.getDashboard(tenantId);
  return { meta: {}, data: { dashboard } };
}

export async function qa_create_test_case(args, ctx) {
  requirePermission(ctx.pageAccess, 'QA', 'EDIT', 'Forbidden: API_QA_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'qa.create_test_case');
  const testCase = await qaService.createTestCase(
    {
      ...args,
      title: requireText(args.title, 'title'),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { testCase } };
}

export async function qa_update_test_case(args, ctx) {
  requirePermission(ctx.pageAccess, 'QA', 'EDIT', 'Forbidden: API_QA_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'qa.update_test_case');
  const testCase = await qaService.updateTestCase(
    requireText(args.testCaseId, 'testCaseId'),
    { ...args },
    tenantId
  );
  return { meta: {}, data: { testCase } };
}

export async function knowledge_list_entries(args, ctx) {
  requirePermission(ctx.pageAccess, 'KNOWLEDGE', 'READ', 'Forbidden: API_KNOWLEDGE_READ required');
  const tenantId = requireSkillTenant(ctx, 'knowledge.list_entries');
  const result = await knowledgeService.listEntries(
    buildKnowledgeActorCtx(ctx),
    {
      categoryId: args.categoryId,
      status: args.status,
      authorId: args.authorId,
      customerId: args.customerId,
      tags: Array.isArray(args.tags) ? args.tags : args.tags ? [String(args.tags)] : undefined,
      search: args.search,
      page: args.page,
      limit: args.limit,
    },
    tenantId
  );
  return { meta: { pagination: result.pagination }, data: result };
}

export async function knowledge_get_entry(args, ctx) {
  requirePermission(ctx.pageAccess, 'KNOWLEDGE', 'READ', 'Forbidden: API_KNOWLEDGE_READ required');
  const tenantId = requireSkillTenant(ctx, 'knowledge.get_entry');
  const entry = await knowledgeService.getEntry(
    buildKnowledgeActorCtx(ctx),
    requireText(args.entryId, 'entryId'),
    tenantId
  );
  return { meta: {}, data: { entry } };
}

export async function knowledge_create_entry(args, ctx) {
  requirePermission(ctx.pageAccess, 'KNOWLEDGE', 'EDIT', 'Forbidden: API_KNOWLEDGE_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'knowledge.create_entry');
  const entry = await knowledgeService.createEntry(
    buildKnowledgeActorCtx(ctx),
    {
      title: requireText(args.title, 'title'),
      problemDescription: asString(args.problemDescription) || '',
      solution: asString(args.solution) || '',
      categoryId: asString(args.categoryId),
      productModule: asString(args.productModule),
      severity: asString(args.severity),
      status: asString(args.status),
      customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      tagIds: Array.isArray(args.tagIds) ? args.tagIds : undefined,
    },
    [],
    tenantId
  );
  return { meta: {}, data: { entry } };
}

export async function knowledge_update_entry(args, ctx) {
  requirePermission(ctx.pageAccess, 'KNOWLEDGE', 'EDIT', 'Forbidden: API_KNOWLEDGE_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'knowledge.update_entry');
  const entry = await knowledgeService.updateEntry(
    buildKnowledgeActorCtx(ctx),
    requireText(args.entryId, 'entryId'),
    {
      title: asString(args.title),
      problemDescription: asString(args.problemDescription),
      solution: asString(args.solution),
      categoryId: asString(args.categoryId),
      productModule: asString(args.productModule),
      severity: asString(args.severity),
      status: asString(args.status),
      customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      tagIds: Array.isArray(args.tagIds) ? args.tagIds : undefined,
      changeReason: asString(args.changeReason),
    },
    [],
    tenantId
  );
  return { meta: {}, data: { entry } };
}

export async function recruitment_list_candidates(args, ctx) {
  requirePermission(ctx.pageAccess, 'RECRUITMENT', 'READ', 'Forbidden: API_RECRUITMENT_READ required');
  const tenantId = requireSkillTenant(ctx, 'recruitment.list_candidates');
  const page = Math.max(1, Number.parseInt(String(args.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(args.limit || '20'), 10) || 20));
  const result = await recruitmentCandidateService.getCandidates(
    {
      jobId: args.jobId,
      status: args.status,
      hasPhone: args.hasPhone,
      gender: args.gender,
      jobChangeFrequency: args.jobChangeFrequency,
      salaryLevel: args.salaryLevel,
      educationMajor: args.educationMajor,
      offerStatus: args.offerStatus,
      overdueFollowup: args.overdueFollowup,
      ownerId: args.ownerId,
      staleStageDays: args.staleStageDays,
      name: args.name,
      search: args.search,
      skills: args.skills,
      minScore: args.minScore,
      college: args.college,
    },
    page,
    limit,
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: { pagination: result.pagination }, data: result };
}

export async function recruitment_get_candidate(args, ctx) {
  requirePermission(ctx.pageAccess, 'RECRUITMENT', 'READ', 'Forbidden: API_RECRUITMENT_READ required');
  const tenantId = requireSkillTenant(ctx, 'recruitment.get_candidate');
  const candidate = await recruitmentCandidateService.getCandidateById(
    parsePositiveInt(args.candidateId, 'candidateId', true),
    tenantId
  );
  return { meta: {}, data: { candidate } };
}

export async function recruitment_create_candidate(args, ctx) {
  requirePermission(ctx.pageAccess, 'RECRUITMENT', 'EDIT', 'Forbidden: API_RECRUITMENT_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'recruitment.create_candidate');
  const candidate = await recruitmentCandidateService.createCandidate(
    {
      ...args,
      name: requireText(args.name, 'name'),
    },
    buildRecruitmentUser(ctx),
    tenantId
  );
  return { meta: {}, data: { candidate } };
}

export async function recruitment_update_candidate(args, ctx) {
  requirePermission(ctx.pageAccess, 'RECRUITMENT', 'EDIT', 'Forbidden: API_RECRUITMENT_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'recruitment.update_candidate');
  const candidate = await recruitmentCandidateService.updateCandidate(
    parsePositiveInt(args.candidateId, 'candidateId', true),
    { ...args },
    buildRecruitmentUser(ctx),
    tenantId
  );
  return { meta: {}, data: { candidate } };
}

export async function members_list_members(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'READ', 'Forbidden: API_MEMBERS_READ required');
  const tenantId = requireSkillTenant(ctx, 'members.list_members');
  console.log(`[members_list_members] tenantId from ctx: ${JSON.stringify(ctx?.tenantId)}, resolved tenantId: ${tenantId}, userId: ${ctx?.userId}`);
  const members = await memberService.getAllMembers(tenantId);
  console.log(`[members_list_members] query returned ${members?.length || 0} members for tenantId=${tenantId}`);
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(args.limit || '100'), 10) || 100));
  return { meta: {}, data: { members: (members || []).slice(0, limit) } };
}

export async function members_create_member(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'EDIT', 'Forbidden: API_MEMBERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'members.create_member');
  const member = await memberService.createMember(
    {
      ...args,
      name: requireText(args.name, 'name'),
      email: requireText(args.email, 'email'),
      roles: Array.isArray(args.roles) ? args.roles : undefined,
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { member } };
}

export async function members_update_member(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'EDIT', 'Forbidden: API_MEMBERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'members.update_member');
  const member = await memberService.updateMember(
    parsePositiveInt(args.memberId, 'memberId', true),
    {
      ...args,
      roles: Array.isArray(args.roles) ? args.roles : undefined,
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { member } };
}

export async function tenant_settings_get_settings(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'tenant_settings.get_settings');
  const settings = await settingsService.getSystemSettings(tenantId);
  const bankAccounts = await settingsService.getCompanyBankAccounts(tenantId);
  return { meta: {}, data: { settings, bankAccounts } };
}

export async function tenant_settings_update_settings(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'EDIT', 'Forbidden: API_SETTINGS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'tenant_settings.update_settings');
  const result = await settingsService.saveSystemSettings(
    args.settings && typeof args.settings === 'object' ? args.settings : {},
    String(ctx.userName || 'AI Assistant'),
    true,
    tenantId
  );
  return { meta: {}, data: result };
}

export async function tenant_settings_create_bank_account(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'EDIT', 'Forbidden: API_SETTINGS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'tenant_settings.create_bank_account');
  const bankAccount = await settingsService.createCompanyBankAccount(
    {
      taxNumber: asString(args.taxNumber),
      accountNumber: requireText(args.accountNumber, 'accountNumber'),
      bankName: requireText(args.bankName, 'bankName'),
      bankAddress: asString(args.bankAddress),
      contactPhone: asString(args.contactPhone),
      contactAddress: asString(args.contactAddress),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { bankAccount } };
}

export async function tenant_settings_update_bank_account(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'EDIT', 'Forbidden: API_SETTINGS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'tenant_settings.update_bank_account');
  const bankAccount = await settingsService.updateCompanyBankAccount(
    parsePositiveInt(args.bankAccountId, 'bankAccountId', true),
    {
      taxNumber: asString(args.taxNumber),
      accountNumber: requireText(args.accountNumber, 'accountNumber'),
      bankName: requireText(args.bankName, 'bankName'),
      bankAddress: asString(args.bankAddress),
      contactPhone: asString(args.contactPhone),
      contactAddress: asString(args.contactAddress),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { bankAccount } };
}

export async function cloud_billing_get_credentials(args, ctx) {
  requirePermission(ctx.pageAccess, 'COSTS', 'READ', 'Forbidden: API_COSTS_READ required');
  const tenantId = requireSkillTenant(ctx, 'cloud_billing.get_credentials');
  const customerId = parsePositiveInt(args.customerId, 'customerId', true);
  const credentials = await costService.getCredentials(customerId, tenantId);
  return { meta: {}, data: { credentials } };
}

export async function cloud_billing_get_cost_analytics(args, ctx) {
  requirePermission(ctx.pageAccess, 'COSTS', 'READ', 'Forbidden: API_COSTS_READ required');
  const tenantId = requireSkillTenant(ctx, 'cloud_billing.get_cost_analytics');
  const customerId = parsePositiveInt(args.customerId, 'customerId', true);
  const analytics = await costService.getCostAnalytics(
    customerId,
    {
      period: asString(args.period),
      service: asString(args.service),
    },
    tenantId
  );
  return { meta: {}, data: { analytics } };
}

export async function cloud_billing_save_credential(args, ctx) {
  requirePermission(ctx.pageAccess, 'COSTS', 'EDIT', 'Forbidden: API_COSTS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'cloud_billing.save_credential');
  const customerId = parsePositiveInt(args.customerId, 'customerId', true);
  const result = await costService.saveCredential(
    customerId,
    {
      provider: requireText(args.provider, 'provider'),
      accessKeyId: requireText(args.accessKeyId, 'accessKeyId'),
      accessKeySecret: requireText(args.accessKeySecret, 'accessKeySecret'),
      region: asString(args.region),
      remark: asString(args.remark),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: result };
}

export async function tasks_list_todos(args, ctx) {
  requirePermission(ctx.pageAccess, 'TASKS', 'READ', 'Forbidden: API_TASKS_READ required');
  const tenantId = requireSkillTenant(ctx, 'tasks.list_todos');
  const todos = await todoService.getTodos(args.projectId || null, args.assignedTo || null, tenantId);
  return { meta: {}, data: { todos } };
}

export async function tasks_get_summary(args, ctx) {
  requirePermission(ctx.pageAccess, 'TASKS', 'READ', 'Forbidden: API_TASKS_READ required');
  const tenantId = requireSkillTenant(ctx, 'tasks.get_summary');
  const summary = await todoService.getTodoSummary(args.assignedTo || ctx.userId, args.todayDate || null, tenantId);
  return { meta: {}, data: { summary } };
}

export async function tasks_create_todo(args, ctx) {
  requirePermission(ctx.pageAccess, 'TASKS', 'EDIT', 'Forbidden: API_TASKS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'tasks.create_todo');
  const todo = await todoService.createTodo(
    {
      title: requireText(args.title, 'title'),
      description: asString(args.description) || '',
      isImportant: Boolean(args.isImportant),
      dueDate: asString(args.dueDate),
      projectId: asString(args.projectId),
      assignedTo: asString(args.assignedTo),
      customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
      linkedRDTaskId: asString(args.linkedRDTaskId),
      linkedRDTaskTitle: asString(args.linkedRDTaskTitle),
      linkedRDTaskCategory: asString(args.linkedRDTaskCategory),
      linkedRDProjectId: asString(args.linkedRDProjectId),
      linkedRDProjectName: asString(args.linkedRDProjectName),
    },
    String(ctx.userName || 'AI Assistant'),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { todo } };
}

export async function tasks_update_todo(args, ctx) {
  requirePermission(ctx.pageAccess, 'TASKS', 'EDIT', 'Forbidden: API_TASKS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'tasks.update_todo');
  const todo = await todoService.updateTodo(
    parsePositiveInt(args.todoId, 'todoId', true),
    {
      title: asString(args.title),
      description: asString(args.description),
      status: asString(args.status),
      isImportant: args.isImportant,
      dueDate: asString(args.dueDate),
      assignedTo: asString(args.assignedTo),
      customerIds: Array.isArray(args.customerIds) ? args.customerIds : undefined,
      linkedRDTaskId: asString(args.linkedRDTaskId),
      linkedRDTaskTitle: asString(args.linkedRDTaskTitle),
      linkedRDTaskCategory: asString(args.linkedRDTaskCategory),
      linkedRDProjectId: asString(args.linkedRDProjectId),
      linkedRDProjectName: asString(args.linkedRDProjectName),
    },
    String(ctx.userName || 'AI Assistant'),
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { todo } };
}

export async function technical_center_runner_list_agents(args, ctx) {
  requirePermission(ctx.pageAccess, ['QA', 'PRODUCT_ROADMAP'], 'READ', 'Forbidden: API_QA_READ or API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'technical_center_runner.list_agents');
  const agents = await runnerService.listRunnerAgents(tenantId);
  return { meta: {}, data: { agents } };
}

export async function technical_center_runner_get_agent_status(args, ctx) {
  requirePermission(ctx.pageAccess, ['QA', 'PRODUCT_ROADMAP'], 'READ', 'Forbidden: API_QA_READ or API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'technical_center_runner.get_agent_status');
  const status = await runnerService.getRunnerAgentStatus(tenantId);
  return { meta: {}, data: { status } };
}

export async function technical_center_runner_get_channels_health(args, ctx) {
  requirePermission(ctx.pageAccess, ['QA', 'PRODUCT_ROADMAP'], 'READ', 'Forbidden: API_QA_READ or API_PRODUCT_ROADMAP_READ required');
  const tenantId = requireSkillTenant(ctx, 'technical_center_runner.get_channels_health');
  const health = await runnerService.getRunnerChannelsHealth(parsePositiveInt(ctx.userId, 'userId', true), tenantId);
  return { meta: {}, data: { health } };
}
