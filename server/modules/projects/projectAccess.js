/**
 * Sales project row-level access: `projects.members` JSON (user ids) plus optional
 * `PAGE_SALES_PROJECTS_VIEW_ALL` for full list scope (see `hasSalesProjectsFullScopeAccess` in authz).
 */

import prisma from '../../utils/prisma.js';
import { hasSalesProjectsFullScopeAccess } from '../../config/authz.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export function parseUserIdFromReq(req) {
  const raw = req.headers['x-user-id'];
  const n = parseInt(String(raw ?? '').trim(), 10);
  return Number.isFinite(n) ? n : null;
}

export function buildSalesProjectsListAccessCtx(req) {
  return {
    fullScope: hasSalesProjectsFullScopeAccess(req),
    userId: parseUserIdFromReq(req),
  };
}

export function normalizeMemberIds(members) {
  if (members == null) return [];
  let arr = members;
  if (typeof members === 'string') {
    try {
      arr = JSON.parse(members);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr.map((x) => String(x).trim()).filter(Boolean);
}

export function userInvolvedInProjectMembers(members, userId) {
  if (userId == null) return false;
  const uid = String(userId);
  return normalizeMemberIds(members).some((m) => m === uid);
}

/**
 * Project ids where `members` contains the user (numeric or string form in JSON).
 * @param {number|string|null|undefined} userId
 * @returns {Promise<number[]>}
 */
export async function findProjectIdsWhereUserIsMember(userId) {
  const uid = parseInt(String(userId), 10);
  if (!Number.isFinite(uid)) return [];
  const rows = await prisma.$queryRaw`
    SELECT id FROM sales_project
    WHERE JSON_CONTAINS(COALESCE(members, JSON_ARRAY()), CAST(${uid} AS JSON), '$')
       OR JSON_CONTAINS(COALESCE(members, JSON_ARRAY()), JSON_QUOTE(${String(uid)}), '$')
  `;
  return rows.map((r) => Number(r.id));
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string|number} projectId
 * @returns {Promise<boolean>}
 */
export async function requireSalesProjectAccessOr404(req, res, projectId) {
  const pid = parseInt(String(projectId), 10);
  if (!Number.isFinite(pid)) {
    res.status(404).json({ error: 'Project not found' });
    return false;
  }
  if (hasSalesProjectsFullScopeAccess(req)) return true;
  const userId = parseUserIdFromReq(req);
  if (userId == null) {
    res.status(404).json({ error: 'Project not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const project = await prisma.projects.findUnique({
    where: { id: pid, tenant_id: tenantId },
    select: { id: true, members: true },
  });
  if (!project || !userInvolvedInProjectMembers(project.members, userId)) {
    res.status(404).json({ error: 'Project not found' });
    return false;
  }
  return true;
}

/**
 * Routes under `/:id/events/:eventId` — ensure event belongs to project in URL, then membership.
 */
export async function requireProjectEventBelongsToProject(req, res, projectId, eventId) {
  const pid = parseInt(String(projectId), 10);
  const eid = parseInt(String(eventId), 10);
  if (!Number.isFinite(pid) || !Number.isFinite(eid)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const ev = await prisma.project_events.findUnique({
    where: { id: eid, tenant_id: tenantId },
    select: { project_id: true },
  });
  if (!ev || ev.project_id !== pid) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, pid);
}

export async function guardPocTrialById(req, res, trialId) {
  const id = parseInt(String(trialId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.poc_trials.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

export async function guardScheduleEventById(req, res, eventId) {
  const id = parseInt(String(eventId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_schedule_events.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

export async function guardMeetingMinutesById(req, res, minutesId) {
  const id = parseInt(String(minutesId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.meeting_minutes.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

export async function guardBusinessPlanRecordById(req, res, recordId) {
  const id = parseInt(String(recordId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.business_plan_records.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

export async function guardProjectDocumentById(req, res, documentId) {
  const id = parseInt(String(documentId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_documents.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

export async function guardProjectRequirementById(req, res, requirementId) {
  const id = String(requirementId ?? '').trim();
  if (!id) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_requirements.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

/** `PUT /:projectId/requirements/:id` — membership + requirement belongs to URL project. */
export async function guardProjectRequirementInProject(req, res, projectIdFromRoute, requirementId) {
  const pid = parseInt(String(projectIdFromRoute), 10);
  const id = String(requirementId ?? '').trim();
  if (!Number.isFinite(pid) || !id) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  if (!(await requireSalesProjectAccessOr404(req, res, pid))) return false;
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_requirements.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row || Number(row.project_id) !== pid) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return true;
}

export async function guardProjectDeliveryFunctionListById(req, res, listId) {
  const id = parseInt(String(listId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_delivery_function_lists.findUnique({ where: { id, tenant_id: tenantId }, select: { project_id: true } });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return requireSalesProjectAccessOr404(req, res, row.project_id);
}

/**
 * Mutations under `/:projectId/delivery-function-lists/:id` — URL project must match row.
 */
export async function guardProjectDeliveryFunctionListForRoute(req, res, projectIdFromRoute, listId) {
  const pid = parseInt(String(projectIdFromRoute), 10);
  const lid = parseInt(String(listId), 10);
  if (!Number.isFinite(pid) || !Number.isFinite(lid)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  if (!(await requireSalesProjectAccessOr404(req, res, pid))) return false;
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.project_delivery_function_lists.findUnique({ where: { id: lid, tenant_id: tenantId }, select: { project_id: true } });
  if (!row || row.project_id !== pid) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return true;
}

/**
 * Scoped users: deployment rows linked to a sales project require membership; unlinked rows stay visible.
 * @param {import('express').Request} req
 * @param {Array<{ salesProjectId?: string, sales_project_id?: number|null }>} records
 */
export async function filterDeploymentHistoriesForRequest(req, records) {
  if (hasSalesProjectsFullScopeAccess(req)) return records;
  const userId = parseUserIdFromReq(req);
  if (userId == null) return [];
  const allowed = new Set(await findProjectIdsWhereUserIsMember(userId));
  return records.filter((r) => {
    const raw = r.salesProjectId ?? r.sales_project_id;
    if (raw === undefined || raw === null || raw === '') return true;
    const pid = parseInt(String(raw), 10);
    if (!Number.isFinite(pid)) return true;
    return allowed.has(pid);
  });
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string|number} deploymentHistoryId
 */
export async function guardDeploymentHistoryById(req, res, deploymentHistoryId) {
  const id = parseInt(String(deploymentHistoryId), 10);
  if (!Number.isFinite(id)) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  const tenantId = tenantIdFromReq(req);
  const row = await prisma.deployment_histories.findUnique({
    where: { id, tenant_id: tenantId },
    select: { sales_project_id: true },
  });
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  if (row.sales_project_id == null) return true;
  return requireSalesProjectAccessOr404(req, res, row.sales_project_id);
}
