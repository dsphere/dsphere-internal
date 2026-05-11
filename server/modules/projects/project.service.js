import prisma from '../../utils/prisma.js';
import pool from '../../db.js';
import { logAction } from '../../auditService.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';
import { findProjectIdsWhereUserIsMember } from './projectAccess.js';

const unmapStatus = (status) => {
  const statusMap = {
    'In_Progress': 'In Progress',
    'On_Hold': 'On Hold',
    'Planning': 'Planning',
    'Completed': 'Completed'
  };
  return statusMap[status] || status;
};

const unmapSalesPhase = (phase) => {
  const map = {
    'Initiating': 'Initiating',
    'Initiated': 'Initiated',
    'Quoting': 'Quoting',
    'Contracted': 'Contracted',
    'Cancelled': 'Cancelled'
  };
  return map[phase] || phase;
};

const unmapDeliveryStatus = (ds) => {
  const map = {
    'Not_Started': 'Not Started',
    'Delivering': 'Delivering',
    'Completed': 'Completed',
    'On_Hold': 'On Hold'
  };
  return map[ds] || ds;
};

const STAGE_CHECKLIST_GATE = new Set([
  'Sending_Quotes',
  'Finalization_Order',
  'Signing_Contract',
  'Closed'
]);
const STAGE_GATE_MISSING_FIELDS = {
  requirements: 'requirementsDescription',
  productLines: 'productLineIds',
  productFeatures: 'productFeatureIds',
  expectedDeliveryDate: 'expectedDeliveryDate'
};
const STAKEHOLDER_ROLE_MATCHERS = [
  { key: 'economic_buyer', label: 'Economic Buyer', matchers: ['economic', 'buyer', 'budget', 'ceo', 'cfo', 'vp'] },
  { key: 'technical_buyer', label: 'Technical Buyer', matchers: ['technical', 'cto', 'architect', 'it', 'engineer'] },
  { key: 'champion', label: 'Champion', matchers: ['champion', 'owner', 'manager', 'lead'] },
  { key: 'legal_procurement', label: 'Legal/Procurement', matchers: ['legal', 'procurement', 'compliance', 'finance', 'contract'] }
];

const normalizeJsonArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const toStartOfDay = (date) => {
  if (!date) return null;
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

const toDateOnly = (date) => {
  if (!date) return null;
  return new Date(date).toISOString().split('T')[0];
};
const DAY_MS = 1000 * 60 * 60 * 24;

const computeChecklistCompletion = (checklist) => {
  if (!checklist) return 0;
  let score = 0;
  if ((checklist.requirements_description || '').trim().length > 0) score += 25;
  if (normalizeJsonArray(checklist.product_line_ids).length > 0) score += 25;
  if (normalizeJsonArray(checklist.product_feature_ids).length > 0) score += 25;
  if (checklist.expected_delivery_date) score += 25;
  return score;
};

const normalizeStageGateMode = (rawMode) => {
  const mode = (rawMode || 'warning').toString().toLowerCase().trim();
  if (mode === 'off' || mode === 'disabled' || mode === 'none') return 'off';
  if (mode === 'hard_stop' || mode === 'hard-stop' || mode === 'hardstop' || mode === 'block') return 'hard_stop';
  return 'warning';
};

const getStageGateMinScore = () => {
  const parsed = Number.parseInt(process.env.PROJECT_STAGE_GATE_MIN_SCORE || '', 10);
  if (Number.isNaN(parsed)) return 60;
  return Math.max(0, Math.min(100, parsed));
};

const getChecklistMissingFields = (checklist) => {
  if (!checklist) {
    return Object.values(STAGE_GATE_MISSING_FIELDS);
  }
  const missing = [];
  if (!(checklist.requirements_description || '').trim()) missing.push(STAGE_GATE_MISSING_FIELDS.requirements);
  if (normalizeJsonArray(checklist.product_line_ids).length === 0) missing.push(STAGE_GATE_MISSING_FIELDS.productLines);
  if (normalizeJsonArray(checklist.product_feature_ids).length === 0) missing.push(STAGE_GATE_MISSING_FIELDS.productFeatures);
  if (!checklist.expected_delivery_date) missing.push(STAGE_GATE_MISSING_FIELDS.expectedDeliveryDate);
  return missing;
};

const computeStakeholderCoverage = (contacts) => {
  const rolePool = (contacts || [])
    .map((contact) => (contact.role || '').toString().toLowerCase())
    .filter(Boolean);
  const covered = STAKEHOLDER_ROLE_MATCHERS.filter((group) =>
    rolePool.some((roleText) => group.matchers.some((token) => roleText.includes(token)))
  );
  const coveragePct = Math.round((covered.length / STAKEHOLDER_ROLE_MATCHERS.length) * 100);
  const coveredLabels = covered.map((group) => group.label);
  const missingStakeholderRoles = STAKEHOLDER_ROLE_MATCHERS
    .filter((group) => !coveredLabels.includes(group.label))
    .map((group) => group.label);
  return { coveragePct, coveredLabels, missingStakeholderRoles };
};

const formatProject = (project) => {
  const today = toStartOfDay(new Date());
  const updatedAt = project.updated_at ? new Date(project.updated_at) : null;
  const staleDays = updatedAt
    ? Math.max(0, Math.floor((today.getTime() - toStartOfDay(updatedAt).getTime()) / (1000 * 60 * 60 * 24)))
    : null;

  const pendingTodoDates = (project.todos || [])
    .map((todo) => toStartOfDay(todo.due_date))
    .filter(Boolean);
  const blockerTodos = (project.todos || []).filter((todo) => !!todo.is_important);
  const scheduleDates = (project.project_schedule_events || [])
    .map((event) => toStartOfDay(event.start_date))
    .filter(Boolean);

  const actionCandidates = [...pendingTodoDates, ...scheduleDates].sort((a, b) => a.getTime() - b.getTime());
  const nextActionDateObj = actionCandidates.length > 0 ? actionCandidates[0] : null;
  const overduePendingTodos = pendingTodoDates.filter((date) => date.getTime() < today.getTime()).length;
  const nextActionOverdue = overduePendingTodos > 0 || (nextActionDateObj ? nextActionDateObj.getTime() < today.getTime() : false);
  const blockerCount = blockerTodos.length + overduePendingTodos;
  const blockerAgingDays = pendingTodoDates
    .map((date) => Math.max(0, Math.floor((today.getTime() - date.getTime()) / DAY_MS)))
    .filter((days) => days > 0);
  const blockerAgingBuckets = {
    medium: blockerAgingDays.filter((days) => days >= 3 && days < 7).length,
    high: blockerAgingDays.filter((days) => days >= 7 && days < 14).length,
    critical: blockerAgingDays.filter((days) => days >= 14).length
  };
  const oldestBlockerDays = blockerAgingDays.length > 0 ? Math.max(...blockerAgingDays) : 0;

  const latestStage = project.business_plan_records?.[0]?.stage || null;
  const checklist = project.project_checklists?.[0] || null;
  const checklistCompletion = computeChecklistCompletion(checklist);
  const stageGateMode = normalizeStageGateMode(process.env.PROJECT_STAGE_GATE_MODE);
  const stageGateThreshold = getStageGateMinScore();
  const isStageGated = !!(latestStage && STAGE_CHECKLIST_GATE.has(latestStage));
  const stageChecklistWarning = !!(isStageGated && stageGateMode !== 'off' && checklistCompletion < stageGateThreshold);
  const stageGateMissingFields = isStageGated ? getChecklistMissingFields(checklist) : [];
  const stakeholderCoverage = computeStakeholderCoverage(project.customers?.contacts || []);

  const pendingTodoCount = project._count?.todos || 0;
  const healthPenalty =
    Math.min(45, (staleDays || 0) * 1.5) +
    Math.min(20, pendingTodoCount * 4) +
    Math.min(24, overduePendingTodos * 12) +
    Math.min(20, (100 - checklistCompletion) * 0.2);
  const healthScore = Math.max(0, Math.min(100, Math.round(100 - healthPenalty)));
  const forecastSlippageDays = Math.max(0, overduePendingTodos * 2 + Math.max(0, (staleDays || 0) - 7));
  const forecastRisk = forecastSlippageDays > 7 ? 'High' : forecastSlippageDays > 2 ? 'Medium' : 'Low';
  const winProbability = Math.max(
    1,
    Math.min(
      99,
      Math.round(
        healthScore * 0.55 +
        stakeholderCoverage.coveragePct * 0.3 +
        Math.max(0, 100 - forecastSlippageDays * 6) * 0.15 -
        Math.min(20, blockerCount * 5)
      )
    )
  );

  const healthScoreReasons = [];
  const linkWarnings = [];
  if ((staleDays || 0) >= 7) healthScoreReasons.push(`Stale ${staleDays}d`);
  if (pendingTodoCount > 0) healthScoreReasons.push(`${pendingTodoCount} pending actions`);
  if (overduePendingTodos > 0) healthScoreReasons.push(`${overduePendingTodos} overdue actions`);
  if (oldestBlockerDays >= 7) healthScoreReasons.push(`Oldest blocker ${oldestBlockerDays}d`);
  if (stageChecklistWarning) healthScoreReasons.push('Checklist not ready for current stage');
  if (stakeholderCoverage.missingStakeholderRoles.length > 0) {
    healthScoreReasons.push(`Missing stakeholder roles: ${stakeholderCoverage.missingStakeholderRoles.join(', ')}`);
  }
  if (blockerCount > 0) healthScoreReasons.push(`${blockerCount} blockers`);
  if (!checklist) linkWarnings.push('missing_checklist_link');
  if (!nextActionDateObj) linkWarnings.push('missing_next_action_link');
  if (stakeholderCoverage.missingStakeholderRoles.length > 0) linkWarnings.push('missing_stakeholder_links');

  const productLineIdsFromProject = normalizeJsonArray(project.product_line_ids).map(String);
  const productLineIdsFromChecklist = checklist ? normalizeJsonArray(checklist.product_line_ids).map(String) : [];
  const mergedProductLineIds = [...new Set([...productLineIdsFromProject, ...productLineIdsFromChecklist])];

  return {
    id: project.id.toString(),
    customerId: project.customer_id.toString(),
    ownerId: project.owner_id != null ? String(project.owner_id) : undefined,
    createdAt: project.created_at ? project.created_at.toISOString() : undefined,
    customerName: project.customers?.company_name,
    customerShortName: project.customers?.short_name,
    name: project.name,
    description: project.description,
    startDate: project.start_date ? project.start_date.toISOString().split('T')[0] : '',
    endDate: project.end_date ? project.end_date.toISOString().split('T')[0] : '',
    status: unmapStatus(project.status),
    salesPhase: unmapSalesPhase(project.sales_phase),
    deliveryStatus: unmapDeliveryStatus(project.delivery_status),
    members: project.members || [],
    productLineIds: mergedProductLineIds,
    updatedAt: project.updated_at,
    unfinishedTaskCount: pendingTodoCount,
    staleDays,
    nextActionDate: toDateOnly(nextActionDateObj),
    nextActionOverdue,
    stageChecklistWarning,
    stageGateMode,
    stageGateThreshold,
    stageGateScore: checklistCompletion,
    stageGateMissingFields,
    healthScore,
    healthScoreReasons,
    winProbability,
    blockerCount,
    blockerAgingBuckets,
    oldestBlockerDays,
    stakeholderCoveragePct: stakeholderCoverage.coveragePct,
    coveredStakeholderRoles: stakeholderCoverage.coveredLabels,
    missingStakeholderRoles: stakeholderCoverage.missingStakeholderRoles,
    forecastSlippageDays,
    forecastRisk,
    linkWarnings
  };
};

const formatEvent = (event) => {
  const tags = (event.project_event_tag_links || []).map(link => ({
    id: link.project_event_tags.id,
    name: link.project_event_tags.name
  }));
  return {
    id: event.id.toString(),
    projectId: event.project_id.toString(),
    type: event.type,
    description: event.description,
    createdBy: event.created_by,
    createdAt: event.created_at,
    tags
  };
};

export const getProjects = async (accessCtx, tenantId = null) => {
  const listWhere = await buildProjectListWhere(accessCtx, tenantId);
  const projects = await prisma.projects.findMany({
    where: listWhere || undefined,
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true,
          contacts: {
            select: {
              role: true
            }
          }
        }
      },
      _count: {
        select: {
          todos: {
            where: { status: 'Pending' }
          }
        }
      },
      todos: {
        where: { status: 'Pending' },
        select: { due_date: true, is_important: true }
      },
      project_schedule_events: {
        select: { start_date: true }
      },
      project_checklists: {
        select: {
          requirements_description: true,
          product_line_ids: true,
          product_feature_ids: true,
          expected_delivery_date: true
        },
        take: 1,
        orderBy: { updated_at: 'desc' }
      },
      business_plan_records: {
        select: { stage: true, date: true, created_at: true },
        take: 1,
        orderBy: [{ date: 'desc' }, { created_at: 'desc' }]
      }
    },
    orderBy: {
      updated_at: 'desc'
    }
  });

  return projects.map(formatProject);
};

export const getProjectsBasic = async (accessCtx, idsCsv = '', tenantId = null) => {
  const requested = String(idsCsv || '')
    .split(',')
    .map((id) => parseInt(String(id).trim(), 10))
    .filter((id) => !Number.isNaN(id));

  const listWhere = await buildProjectListWhere(accessCtx, tenantId);
  if (listWhere?.id?.in && listWhere.id.in.length === 0) return [];

  let idFilter = listWhere?.id?.in;
  if (listWhere === undefined) {
    idFilter = undefined;
  }

  if (requested.length > 0) {
    if (idFilter === undefined) {
      idFilter = requested;
    } else {
      const req = new Set(requested);
      idFilter = idFilter.filter((id) => req.has(id));
    }
  }

  if (idFilter && idFilter.length === 0) return [];

  const where = idFilter ? { id: { in: idFilter } } : undefined;
  const projects = await prisma.projects.findMany({
    where,
    select: {
      id: true,
      name: true
    },
    orderBy: { updated_at: 'desc' }
  });

  return projects.map((project) => ({
    id: String(project.id),
    name: project.name || ''
  }));
};

export const getMyActiveProjectCount = async (accessCtx, tenantId = null) => {
  const isActiveProject = (project) => {
    if (project.sales_phase === 'Cancelled') return false;
    if (project.delivery_status === 'Completed') return false;
    return true;
  };

  const listWhere = await buildProjectListWhere(accessCtx, tenantId);
  if (listWhere?.id?.in && listWhere.id.in.length === 0) return 0;

  const projects = await prisma.projects.findMany({
    where: listWhere || undefined,
    select: {
      sales_phase: true,
      delivery_status: true,
    },
  });

  return projects.reduce((count, project) => count + (isActiveProject(project) ? 1 : 0), 0);
};

export const getProjectsByCustomer = async (accessCtx, customerId, tenantId = null) => {
  const listWhere = await buildProjectListWhere(accessCtx, tenantId);
  if (listWhere?.id?.in && listWhere.id.in.length === 0) {
    return [];
  }
  const projects = await prisma.projects.findMany({
    where: {
      customer_id: parseInt(customerId),
      ...(listWhere || {}),
    },
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true,
          contacts: {
            select: {
              role: true
            }
          }
        }
      },
      _count: {
        select: {
          todos: {
            where: { status: 'Pending' }
          }
        }
      },
      todos: {
        where: { status: 'Pending' },
        select: { due_date: true, is_important: true }
      },
      project_schedule_events: {
        select: { start_date: true }
      },
      project_checklists: {
        select: {
          requirements_description: true,
          product_line_ids: true,
          product_feature_ids: true,
          expected_delivery_date: true
        },
        take: 1,
        orderBy: { updated_at: 'desc' }
      },
      business_plan_records: {
        select: { stage: true, date: true, created_at: true },
        take: 1,
        orderBy: [{ date: 'desc' }, { created_at: 'desc' }]
      }
    },
    orderBy: {
      updated_at: 'desc'
    }
  });

  return projects.map(formatProject);
};

export const getRelatedProjectCustomers = async (accessCtx, tenantId = null) => {
  const listWhere = await buildProjectListWhere(accessCtx, tenantId);
  if (listWhere?.id?.in && listWhere.id.in.length === 0) {
    return [];
  }
  const projectCustomerRows = await prisma.projects.findMany({
    where: listWhere || undefined,
    distinct: ['customer_id'],
    select: {
      customer_id: true
    }
  });

  const customerIds = projectCustomerRows
    .map((row) => Number(row.customer_id))
    .filter((id) => Number.isFinite(id));

  if (customerIds.length === 0) {
    return [];
  }

  const customers = await prisma.customers.findMany({
    where: {
      id: { in: customerIds }
    },
    select: {
      id: true,
      company_name: true,
      short_name: true,
      logo: true,
      industry: true,
      region: true,
      city: true,
      website: true,
      following_sales_member: true,
      tags: true
    },
    orderBy: {
      company_name: 'asc'
    }
  });

  return customers.map((customer) => ({
    id: String(customer.id),
    companyName: customer.company_name || '',
    shortName: customer.short_name || '',
    logo: customer.logo || '',
    industry: customer.industry || '',
    region: customer.region || '',
    city: customer.city || '',
    website: customer.website || '',
    followingSalesMember: customer.following_sales_member || '',
    tags: Array.isArray(customer.tags) ? customer.tags : []
  }));
};

export const getProjectEvents = async (projectId, filters = {}, tenantId = null) => {
  if (!(await assertSalesProjectInTenant(projectId, tenantId))) {
    return [];
  }

  const pid = parseInt(projectId);
  const eventsWhere = Object.assign(
    { project_id: pid, tenant_id: tenantId },
    filters.tagIds && filters.tagIds.length > 0 ? { project_event_tag_links: { some: { tag_id: { in: filters.tagIds.map(Number) } } } } : {},
    filters.createdBy && filters.createdBy.length > 0 ? { created_by: { in: filters.createdBy } } : {},
    filters.startDate || filters.endDate ? {
      created_at: Object.assign(
        {},
        filters.startDate ? { gte: new Date(filters.startDate) } : {},
        filters.endDate ? { lte: new Date(filters.endDate + 'T23:59:59.999Z') } : {}
      )
    } : {}
  );

  const events = await prisma.project_events.findMany({
    where: { tenant_id: tenantId, ...eventsWhere },
    include: {
      project_event_tag_links: {
        include: { project_event_tags: true }
      }
    },
    orderBy: { created_at: 'desc' }
  });

  return events.map(formatEvent);
};

export const createProjectEvent = async (projectId, data, userName, tenantId = null) => {
  if (!(await assertSalesProjectInTenant(projectId, tenantId))) {
    throw new Error('Project not found');
  }
  const { description, type, tagIds } = data;

  const event = await prisma.$transaction(async (tx) => {
    const newEvent = await tx.project_events.create({
      data: {
        project_id: parseInt(projectId),
        tenant_id: tenantId,
        type: type || 'Update',
        description,
        created_by: userName,
        ...(tagIds && tagIds.length > 0 ? {
          project_event_tag_links: {
            create: tagIds.map(tagId => ({ tag_id: Number(tagId) }))
          }
        } : {})
      },
      include: {
        project_event_tag_links: {
          include: { project_event_tags: true }
        }
      }
    });

    await tx.projects.update({
      where: { id: parseInt(projectId), tenant_id: tenantId },
      data: { updated_at: new Date() }
    });

    if (tagIds && tagIds.length > 0) {
      await Promise.all(tagIds.map(tagId =>
        tx.project_event_tags.update({
          where: { id: Number(tagId) },
          data: { usage_count: { increment: 1 } }
        })
      ));
    }

    return newEvent;
  });

  await setProjectEventTenantId(event.id, tenantId);

  return formatEvent(event);
};

export const updateProjectEvent = async (eventId, data, userName, tenantId = null) => {
  const existingEvt = await prisma.project_events.findFirst({
    where: { id: parseInt(eventId, 10), tenant_id: tenantId },
    select: { project_id: true }
  });
  if (!existingEvt || !(await assertSalesProjectInTenant(existingEvt.project_id, tenantId))) {
    throw new Error('Event not found');
  }
  const { description, type, tagIds } = data;
  const id = parseInt(eventId);

  const event = await prisma.$transaction(async (tx) => {
    if (tagIds !== undefined) {
      const oldLinks = await tx.project_event_tag_links.findMany({ where: { event_id: id, tenant_id: tenantId } });
      const oldTagIds = oldLinks.map(l => l.tag_id);
      const newTagIds = (tagIds || []).map(Number);
      const removed = oldTagIds.filter(t => !newTagIds.includes(t));
      const added = newTagIds.filter(t => !oldTagIds.includes(t));

      if (removed.length > 0) {
        await tx.project_event_tag_links.deleteMany({
          where: { event_id: id, tag_id: { in: removed }, tenant_id: tenantId }
        });
        await Promise.all(removed.map(tagId =>
          tx.project_event_tags.update({
            where: { id: tagId },
            data: { usage_count: { decrement: 1 } }
          })
        ));
      }
      if (added.length > 0) {
        await tx.project_event_tag_links.createMany({
          data: added.map(tagId => ({ event_id: id, tag_id: tagId, tenant_id: tenantId }))
        });
        await Promise.all(added.map(tagId =>
          tx.project_event_tags.update({
            where: { id: tagId },
            data: { usage_count: { increment: 1 } }
          })
        ));
      }
    }

    const updated = await tx.project_events.update({
      where: { id, tenant_id: tenantId },
      data: { description, type },
      include: {
        project_event_tag_links: {
          include: { project_event_tags: true }
        }
      }
    });
    return updated;
  });

  return formatEvent(event);
};

export const deleteProjectEvent = async (eventId, tenantId = null) => {
  const existingEvt = await prisma.project_events.findFirst({
    where: { id: parseInt(eventId, 10), tenant_id: tenantId },
    select: { project_id: true }
  });
  if (!existingEvt || !(await assertSalesProjectInTenant(existingEvt.project_id, tenantId))) {
    throw new Error('Event not found');
  }
  await prisma.project_events.delete({
    where: { id: parseInt(eventId), tenant_id: tenantId }
  });

  return { message: 'Event deleted successfully' };
};

const mapStatus = (status) => {
  const allowedStatus = {
    'Planning': 'Planning',
    'In Progress': 'In_Progress',
    'Completed': 'Completed',
    'On Hold': 'On_Hold'
  };
  return allowedStatus[status] || 'Planning';
};

const mapSalesPhase = (phase) => {
  const allowed = {
    'Initiating': 'Initiating',
    'Initiated': 'Initiated',
    'Quoting': 'Quoting',
    'Contracted': 'Contracted',
    'Cancelled': 'Cancelled'
  };
  return allowed[phase] || 'Initiating';
};

const mapDeliveryStatus = (ds) => {
  const allowed = {
    'Not Started': 'Not_Started',
    'Delivering': 'Delivering',
    'Completed': 'Completed',
    'On Hold': 'On_Hold'
  };
  return allowed[ds] || 'Not_Started';
};

const parseMemberUserIds = (rawMembers) => {
  if (!rawMembers) return [];
  let arr = rawMembers;
  if (typeof rawMembers === 'string') {
    try {
      arr = JSON.parse(rawMembers);
    } catch {
      arr = [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map((item) => parseInt(item, 10)).filter(Number.isFinite))];
};

/** Ensure creator can access the project they create (`projects.members`). */
const mergeMembersWithCreator = (members, actorUserId) => {
  let arr = [];
  if (Array.isArray(members)) arr = [...members];
  else if (typeof members === 'string') {
    try {
      const p = JSON.parse(members);
      arr = Array.isArray(p) ? [...p] : [];
    } catch {
      arr = [];
    }
  }
  const uid = parseInt(String(actorUserId), 10);
  if (!Number.isFinite(uid)) return arr;
  const asString = new Set(arr.map((x) => String(x)));
  if (!asString.has(String(uid))) arr.push(uid);
  return arr;
};

/**
 * @param {{ fullScope: boolean, userId: number|null }} accessCtx
 * @returns {Promise<object|undefined>} Prisma where fragment; `undefined` = no extra filter.
 */
const projectsWhereForListAccess = async (accessCtx) => {
  if (accessCtx.fullScope) return undefined;
  const userId = accessCtx.userId;
  if (userId == null) return { id: { in: [] } };
  const ids = await findProjectIdsWhereUserIsMember(userId);
  if (ids.length === 0) return { id: { in: [] } };
  return { id: { in: ids } };
};

/** DB column exists (migration); Prisma model may lag — use raw SQL for tenant filter. */
const setSalesProjectTenantId = async (projectId, tenantId) => {
  if (!tenantId) return;
  await pool.execute('UPDATE `sales_project` SET `tenant_id` = ? WHERE `id` = ?', [tenantId, projectId]);
};

const setProjectEventTenantId = async (eventId, tenantId) => {
  if (!tenantId) return;
  await pool.execute('UPDATE `project_events` SET `tenant_id` = ? WHERE `id` = ?', [tenantId, eventId]);
};

/**
 * Merge access control with optional tenant scope on `sales_project`.
 * @param {{ fullScope: boolean, userId: number|null }} accessCtx
 * @param {string|null} tenantId
 */
const buildProjectListWhere = async (accessCtx, tenantId = null) => {
  requireTenantId(tenantId, 'buildProjectListWhere');
  const scopeWhere = await projectsWhereForListAccess(accessCtx);
  if (scopeWhere?.id?.in && scopeWhere.id.in.length === 0) {
    return { id: { in: [] } };
  }
  const memberIds = scopeWhere?.id?.in ?? null;
  const { whereClause, params } = tenantWhere(tenantId);
  const [rows] = await pool.execute(
    `SELECT id FROM sales_project WHERE ${whereClause}`,
    params
  );
  const tenantSet = new Set(rows.map((r) => r.id));
  if (memberIds === null) {
    return tenantSet.size === 0 ? { id: { in: [] } } : { id: { in: [...tenantSet] } };
  }
  const filtered = memberIds.filter((id) => tenantSet.has(id));
  return { id: { in: filtered } };
};

const assertSalesProjectInTenant = async (projectId, tenantId = null) => {
  requireTenantId(tenantId, 'assertSalesProjectInTenant');
  const pid = parseInt(String(projectId), 10);
  const { whereClause, params } = tenantWhere(tenantId);
  const [rows] = await pool.execute(
    `SELECT id FROM sales_project WHERE id = ? AND (${whereClause})`,
    [pid, ...params]
  );
  return rows.length > 0;
};

const isAutomationImportEnabled = () => process.env.NODE_ENV !== 'test';

const triggerProjectGroupCreationAsync = (projectId, opts = {}, tenantId = null) => {
  if (!isAutomationImportEnabled()) return;
  import('../feishu/feishu.project-automation.service.js')
    .then((mod) => mod.triggerProjectGroupCreation(projectId, opts, tenantId))
    .catch((err) => console.error('[PROJECT] 飞书项目进行中自动建群失败:', err));
};

const notifyProjectCompleteAsync = (projectId, tenantId = null) => {
  if (!isAutomationImportEnabled()) return;
  import('../feishu/feishu.project-automation.service.js')
    .then((mod) => mod.notifyProjectComplete(projectId, tenantId))
    .catch((err) => console.error('[PROJECT] 飞书项目完成通知失败:', err));
};

const parseOptionalOwnerId = (raw) => {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) ? n : null;
};

export const createProject = async (data, userName, tenantId = null) => {
  const {
    customerId,
    name,
    description,
    startDate,
    endDate,
    status,
    salesPhase,
    deliveryStatus,
    members,
    productLineIds,
    ownerId,
    actorUserId,
  } = data;

  const mergedMembers = mergeMembersWithCreator(members, actorUserId);
  const ownerIdParsed = parseOptionalOwnerId(ownerId);

  const project = await prisma.projects.create({
    data: {
      customer_id: parseInt(customerId),
      name,
      description,
      start_date: startDate ? new Date(startDate) : null,
      end_date: endDate ? new Date(endDate) : null,
      status: mapStatus(status),
      sales_phase: mapSalesPhase(salesPhase),
      delivery_status: mapDeliveryStatus(deliveryStatus),
      members: mergedMembers,
      product_line_ids: productLineIds || [],
      ...(ownerIdParsed !== undefined ? { owner_id: ownerIdParsed } : {})
    },
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true,
          contacts: {
            select: {
              role: true
            }
          }
        }
      },
      _count: {
        select: {
          todos: {
            where: { status: 'Pending' }
          }
        }
      },
      todos: {
        where: { status: 'Pending' },
        select: { due_date: true, is_important: true }
      },
      project_schedule_events: {
        select: { start_date: true }
      },
      project_checklists: {
        select: {
          requirements_description: true,
          product_line_ids: true,
          product_feature_ids: true,
          expected_delivery_date: true
        },
        take: 1,
        orderBy: { updated_at: 'desc' }
      },
      business_plan_records: {
        select: { stage: true, date: true, created_at: true },
        take: 1,
        orderBy: [{ date: 'desc' }, { created_at: 'desc' }]
      }
    }
  });

  logAction('0', userName, 'CREATE', 'Project', project.id.toString(), `Created project: ${name}`, null, tenantId);

  if (project.status === 'In_Progress') {
    triggerProjectGroupCreationAsync(project.id, {
      projectName: project.name,
      memberUserIds: parseMemberUserIds(project.members),
    }, tenantId);
  }

  await setSalesProjectTenantId(project.id, tenantId);

  return formatProject(project);
};

export const updateProject = async (id, data, userName, tenantId = null) => {
  const projectId = parseInt(id);
  if (!(await assertSalesProjectInTenant(projectId, tenantId))) {
    throw new Error('Project not found');
  }
  const {
    customerId,
    name,
    description,
    startDate,
    endDate,
    status,
    salesPhase,
    deliveryStatus,
    members,
    productLineIds,
    ownerId
  } = data;

  const oldProject = (deliveryStatus || status)
    ? await prisma.projects.findUnique({
      where: { id: projectId, tenant_id: tenantId },
      select: { delivery_status: true, status: true, name: true, members: true }
    })
    : null;

  const updateData = {
    customer_id: parseInt(customerId),
    name,
    description,
    start_date: startDate ? new Date(startDate) : null,
    end_date: endDate ? new Date(endDate) : null,
    members: members || [],
    product_line_ids: productLineIds || []
  };

  if (Object.prototype.hasOwnProperty.call(data, 'ownerId')) {
    updateData.owner_id = parseOptionalOwnerId(ownerId);
  }

  if (status) {
    updateData.status = mapStatus(status);
  }
  if (salesPhase) {
    updateData.sales_phase = mapSalesPhase(salesPhase);
  }
  if (deliveryStatus) {
    updateData.delivery_status = mapDeliveryStatus(deliveryStatus);
  }

  const project = await prisma.projects.update({
    where: { id: projectId },
    data: updateData,
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true,
          contacts: {
            select: {
              role: true
            }
          }
        }
      },
      _count: {
        select: { todos: { where: { status: 'Pending' } } }
      },
      todos: {
        where: { status: 'Pending' },
        select: { due_date: true, is_important: true }
      },
      project_schedule_events: {
        select: { start_date: true }
      },
      project_checklists: {
        select: {
          requirements_description: true,
          product_line_ids: true,
          product_feature_ids: true,
          expected_delivery_date: true
        },
        take: 1,
        orderBy: { updated_at: 'desc' }
      },
      business_plan_records: {
        select: { stage: true, date: true, created_at: true },
        take: 1,
        orderBy: [{ date: 'desc' }, { created_at: 'desc' }]
      }
    }
  });

  logAction('0', userName, 'UPDATE', 'Project', id, `Updated project: ${name}`, null, tenantId);

  const nextStatus = status ? mapStatus(status) : oldProject?.status || null;
  if (nextStatus === 'In_Progress' && oldProject?.status !== 'In_Progress') {
    triggerProjectGroupCreationAsync(projectId, {
      projectName: project.name || oldProject?.name || `项目-${projectId}`,
      memberUserIds: parseMemberUserIds(Array.isArray(members) ? members : oldProject?.members),
    }, tenantId);
  }

  if (deliveryStatus && mapDeliveryStatus(deliveryStatus) === 'Completed' && oldProject?.delivery_status !== 'Completed') {
    notifyProjectCompleteAsync(projectId, tenantId);
  }

  return formatProject(project);
};

export const deleteProject = async (id, userName, tenantId = null) => {
  const projectId = parseInt(id);

  if (!(await assertSalesProjectInTenant(projectId, tenantId))) {
    throw new Error('Project not found');
  }

  // Check for linked quotes
  const linkedQuote = await prisma.quotes.findFirst({
    where: { project_id: projectId, tenant_id: tenantId }
  });

  if (linkedQuote) {
    throw new Error('Cannot delete project that is linked to a quote');
  }

  const project = await prisma.projects.findUnique({
    where: { id: projectId, tenant_id: tenantId }
  });

  if (!project) {
    throw new Error('Project not found');
  }

  await prisma.projects.delete({
    where: { id: projectId, tenant_id: tenantId }
  });

  logAction('0', userName, 'DELETE', 'Project', id, `Deleted project: ${project.name}`, null, tenantId);

  return { message: 'Project deleted successfully' };
};

// ==================== Project Event Tags ====================

export const listProjectEventTags = async (tenantId) => {
  const tags = await prisma.project_event_tags.findMany({
    where: { tenant_id: tenantId },
    orderBy: [{ usage_count: 'desc' }, { name: 'asc' }]
  });
  return tags.map(tag => ({
    id: tag.id,
    name: tag.name,
    usageCount: tag.usage_count || 0,
    createdAt: tag.created_at,
    updatedAt: tag.updated_at
  }));
};

export const createProjectEventTag = async (data) => {
  const tag = await prisma.project_event_tags.create({
    data: { name: data.name }
  });
  return { id: tag.id, name: tag.name, usageCount: 0 };
};

export const updateProjectEventTag = async (id, data) => {
  const tag = await prisma.project_event_tags.update({
    where: { id: parseInt(id) },
    data: { name: data.name, updated_at: new Date() }
  });
  return { id: tag.id, name: tag.name, usageCount: tag.usage_count || 0 };
};

export const deleteProjectEventTag = async (id) => {
  await prisma.project_event_tags.delete({
    where: { id: parseInt(id) }
  });
  return { message: 'Tag deleted successfully' };
};
