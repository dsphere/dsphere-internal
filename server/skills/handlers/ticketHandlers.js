/**
 * Ticket Read skill handlers（规范见 document-prd/modules/tickets/api.md）。
 * ctx: { userId, userName, source, requestId }
 */
import * as ticketService from '../../modules/tickets/ticket.service.js';
import prisma from '../../utils/prisma.js';
import { normalizeStatus, denormalizeStatus } from '../../utils/enumNormalizer.js';
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const OWNERSHIP = ['assigned', 'created', 'watching', 'involved', 'all'];
const SORT_BY = ['updatedAt', 'createdAt', 'priority', 'status', 'sla'];
const SLA_TYPES = ['first_response', 'resolution'];

async function getWatchedTicketIds(userId, tenantId) {
  const uid = parseInt(userId, 10);
  if (Number.isNaN(uid)) return [];
  const rows = await prisma.ticket_watchers.findMany({
    where: { user_id: uid, tenant_id: tenantId },
    select: { ticket_id: true },
  });
  return rows.map((r) => r.ticket_id);
}

function requireTicketsRead(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'TICKETS', 'READ')) {
    const err = new Error('Forbidden: API_TICKETS_READ required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function requireTicketsEdit(pageAccess) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'TICKETS', 'EDIT')) {
    const err = new Error('Forbidden: API_TICKETS_EDIT required');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function parseTimeRange(args, now = new Date()) {
  const tr = args?.timeRange || {};
  const preset = tr.preset || 'any';
  const field = tr.field || 'updatedAt';
  const col = { createdAt: 'created_at', updatedAt: 'updated_at', resolvedAt: 'resolved_at', closedAt: 'closed_at' }[field] || 'updated_at';
  let from = null;
  let to = null;
  if (preset === 'last_7_days') {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    from = d;
    to = new Date(now);
  } else if (preset === 'this_week') {
    const d = new Date(now);
    const day = d.getDay();
    const monday = new Date(d);
    monday.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
    monday.setHours(0, 0, 0, 0);
    from = monday;
    to = new Date(now);
  } else if (preset === 'this_month') {
    const d = new Date(now);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    from = d;
    to = new Date(now);
  } else if (preset === 'custom' && tr.from && tr.to) {
    from = new Date(tr.from);
    to = new Date(tr.to);
  }
  return { from, to, col };
}

export async function list_my_tickets(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.list_my_tickets');
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });

  const ownership = args.ownership || 'assigned';
  if (!OWNERSHIP.includes(ownership)) throw Object.assign(new Error('Invalid ownership'), { code: 'INVALID_ARGUMENT', details: { field: 'ownership' } });

  const page = Math.max(1, parseInt(args.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(args.pageSize, 10) || 20));
  const sortBy = SORT_BY.includes(args.sort?.by) ? args.sort.by : 'updatedAt';
  const sortDir = args.sort?.dir === 'asc' ? 'asc' : 'desc';

  const assigneeIds = (ownership === 'assigned' || ownership === 'involved') ? [userId] : [];
  const createdByIds = (ownership === 'created' || ownership === 'involved') ? [userId] : [];

  const filters = args.filters || {};
  const statuses = Array.isArray(filters.statuses) ? filters.statuses : [];
  const priorities = Array.isArray(filters.priorities) ? filters.priorities : [];
  const baseQuery = { page: 1, pageSize: 500, sortBy, sortDir, statuses, priorities, customerId: filters.customerId, q: filters.q };

  let result;
  if (ownership === 'watching') {
    const watchIds = await getWatchedTicketIds(userId, tenantId);
    if (watchIds.length === 0) {
      result = { data: [], pagination: { page, pageSize, total: 0, totalPages: 0 } };
    } else {
      result = await ticketService.getTicketsV2({ ...baseQuery, ticketIds: watchIds, page, pageSize: Math.min(200, Math.max(1, pageSize)) }, tenantId);
    }
  } else if (ownership === 'involved') {
    const watchIds = await getWatchedTicketIds(userId, tenantId);
    const [r1, r2, r3] = await Promise.all([
      ticketService.getTicketsV2({ ...baseQuery, assigneeIds: [userId], createdByIds: [] }, tenantId),
      ticketService.getTicketsV2({ ...baseQuery, assigneeIds: [], createdByIds: [userId] }, tenantId),
      watchIds.length ? ticketService.getTicketsV2({ ...baseQuery, ticketIds: watchIds }, tenantId) : { data: [] },
    ]);
    const seen = new Set();
    const merged = [];
    [...r1.data, ...r2.data, ...(r3.data || [])].forEach((t) => {
      if (seen.has(t.id)) return;
      seen.add(t.id);
      merged.push(t);
    });
    merged.sort((a, b) => {
      const av = a[sortBy === 'updatedAt' ? 'updatedAt' : sortBy === 'createdAt' ? 'createdAt' : sortBy];
      const bv = b[sortBy === 'updatedAt' ? 'updatedAt' : sortBy === 'createdAt' ? 'createdAt' : sortBy];
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return sortDir === 'asc' ? new Date(av) - new Date(bv) : new Date(bv) - new Date(av);
    });
    const total = merged.length;
    const start = (page - 1) * pageSize;
    result = { data: merged.slice(start, start + pageSize), pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
  } else {
    const query = {
      assigneeIds,
      createdByIds,
      page,
      pageSize,
      sortBy,
      sortDir,
      statuses,
      priorities,
      customerId: filters.customerId || undefined,
      q: filters.q || undefined,
    };
    result = await ticketService.getTicketsV2(query, tenantId);
  }

  const { from, to, col } = parseTimeRange(args);
  if (from && to && result.data.length) {
    const key = col === 'created_at' ? 'createdAt' : col === 'updated_at' ? 'updatedAt' : col;
    const filtered = result.data.filter((t) => {
      const v = t[key];
      if (!v) return true;
      const ts = new Date(v).getTime();
      return ts >= from.getTime() && ts <= to.getTime();
    });
    const start = (page - 1) * pageSize;
    const paginated = filtered.slice(start, start + pageSize);
    return {
      meta: { scope: { ownership }, pagination: { page, pageSize, total: filtered.length, totalPages: Math.ceil(filtered.length / pageSize) || 1 } },
      data: { tickets: paginated },
    };
  }

  return {
    meta: { scope: { ownership }, pagination: result.pagination },
    data: { tickets: result.data },
  };
}

export async function get_my_ticket_summary(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.get_my_ticket_summary');
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });

  const ownership = args.ownership || 'assigned';
  if (!OWNERSHIP.includes(ownership)) throw Object.assign(new Error('Invalid ownership'), { code: 'INVALID_ARGUMENT', details: { field: 'ownership' } });

  const { from, to, col } = parseTimeRange(args);
  const uid = parseInt(userId, 10);
  if (Number.isNaN(uid)) return { meta: { scope: { ownership } }, data: { totals: { all: 0, notClosed: 0, overdue: 0, dueSoon: 0 }, byStatus: [], byPriority: [], byCustomer: [], recent: { created: 0, resolved: 0, closed: 0 } } };

  let where = {};
  if (ownership === 'involved') {
    const watchIds = await getWatchedTicketIds(userId, tenantId);
    where = {
      OR: [
        { assigned_to: uid },
        { created_by: uid },
        ...(watchIds.length ? [{ id: { in: watchIds } }] : []),
      ],
    };
  } else if (ownership === 'watching') {
    const watchIds = await getWatchedTicketIds(userId, tenantId);
    where = watchIds.length ? { id: { in: watchIds } } : { id: -1 };
  } else if (ownership === 'assigned') {
    where = { assigned_to: uid };
  } else if (ownership === 'created') {
    where = { created_by: uid };
  } else {
    where = {};
  }
  if (from && to) {
    where[col] = { gte: from, lte: to };
  }

  const tickets = await prisma.tickets.findMany({
    where: { ...where, tenant_id: tenantId },
    select: { id: true, status: true, priority: true, customer_id: true, created_at: true, resolved_at: true, closed_at: true, resolution_due_at: true },
  });

  const notClosed = tickets.filter((t) => normalizeStatus(t.status) !== 'Closed').length;
  const now = new Date();
  const slaWindow = Math.min(720, Math.max(1, parseInt(args.slaWindowHours, 10) || 48));
  const dueSoonEnd = new Date(now.getTime() + slaWindow * 60 * 60 * 1000);
  let overdue = 0;
  let dueSoon = 0;
  tickets.forEach((t) => {
    if (normalizeStatus(t.status) === 'Closed') return;
    const due = t.resolution_due_at ? new Date(t.resolution_due_at) : null;
    if (!due) return;
    if (due < now) overdue++;
    else if (due <= dueSoonEnd) dueSoon++;
  });

  const byStatus = [];
  const statusCounts = {};
  tickets.forEach((t) => {
    const s = t.status || 'Open';
    statusCounts[s] = (statusCounts[s] || 0) + 1;
  });
  Object.entries(statusCounts).forEach(([status, count]) => byStatus.push({ status, count }));

  const byPriority = [];
  const prioCounts = {};
  tickets.forEach((t) => {
    const p = t.priority || 'Medium';
    prioCounts[p] = (prioCounts[p] || 0) + 1;
  });
  Object.entries(prioCounts).forEach(([priority, count]) => byPriority.push({ priority, count }));

  const byCustomer = [];
  const custCounts = {};
  tickets.forEach((t) => {
    const c = String(t.customer_id || '');
    if (!custCounts[c]) custCounts[c] = { customerId: c, customerName: '', count: 0 };
    custCounts[c].count++;
  });
  const custIds = Object.keys(custCounts).filter(Boolean).map((id) => parseInt(id, 10)).filter((n) => !Number.isNaN(n));
  const customers = custIds.length ? await prisma.customers.findMany({ where: { id: { in: custIds }, tenant_id: tenantId }, select: { id: true, company_name: true } }) : [];
  const custMap = Object.fromEntries(customers.map((c) => [String(c.id), c.company_name || '']));
  Object.entries(custCounts).forEach(([customerId, v]) => {
    byCustomer.push({ customerId, customerName: custMap[customerId] || '', count: v.count });
  });

  const recent = { created: 0, resolved: 0, closed: 0 };
  tickets.forEach((t) => {
    if (t.created_at) recent.created++;
    if (t.resolved_at) recent.resolved++;
    if (t.closed_at) recent.closed++;
  });

  return {
    meta: { scope: { ownership, timeRange: args.timeRange } },
    data: {
      totals: { all: tickets.length, notClosed, overdue, dueSoon },
      byStatus,
      byPriority,
      byCustomer,
      recent,
    },
  };
}

function isUserInvolved(ticket, userId) {
  if (!ticket || !userId) return false;
  if (ticket.assignedTo === String(userId)) return true;
  if (ticket.createdBy === String(userId)) return true;
  if (Array.isArray(ticket.watcherIds) && ticket.watcherIds.includes(String(userId))) return true;
  return false;
}

export async function search_tickets(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });
  const q = typeof args.query === 'string' ? args.query.trim() : '';
  if (!q) throw Object.assign(new Error('query is required'), { code: 'INVALID_ARGUMENT', details: { field: 'query' } });
  const listArgs = { ...args, filters: { ...(args.filters || {}), q } };
  return list_my_tickets(listArgs, ctx);
}

export async function get_ticket_detail(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.get_ticket_detail');
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });
  const ticketId = args.ticketId;
  if (!ticketId || !String(ticketId).trim()) throw Object.assign(new Error('ticketId is required'), { code: 'INVALID_ARGUMENT', details: { field: 'ticketId' } });
  const tid = parseInt(String(ticketId).trim(), 10);
  if (Number.isNaN(tid)) throw Object.assign(new Error('ticketId must be numeric'), { code: 'INVALID_ARGUMENT', details: { field: 'ticketId' } });
  const ticket = await ticketService.getTicketById(tid, tenantId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { code: 'NOT_FOUND', details: { ticketId: String(ticketId) } });
  if (!isUserInvolved(ticket, userId)) throw Object.assign(new Error('You do not have permission to view this ticket'), { code: 'FORBIDDEN', details: { ticketId: String(ticketId) } });
  return { meta: { scope: {} }, data: { ticket } };
}

export async function get_ticket_activity(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.get_ticket_activity');
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });
  const ticketId = args.ticketId;
  if (!ticketId || !String(ticketId).trim()) throw Object.assign(new Error('ticketId is required'), { code: 'INVALID_ARGUMENT', details: { field: 'ticketId' } });
  const tid = parseInt(String(ticketId).trim(), 10);
  if (Number.isNaN(tid)) throw Object.assign(new Error('ticketId must be numeric'), { code: 'INVALID_ARGUMENT', details: { field: 'ticketId' } });
  const ticket = await ticketService.getTicketById(tid, tenantId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { code: 'NOT_FOUND', details: { ticketId: String(ticketId) } });
  if (!isUserInvolved(ticket, userId)) throw Object.assign(new Error('You do not have permission to view this ticket'), { code: 'FORBIDDEN', details: { ticketId: String(ticketId) } });
  const include = Array.isArray(args.include) ? args.include : ['events', 'comments'];
  const limit = Math.min(200, Math.max(1, parseInt(args.limit, 10) || 50));
  let events = [];
  let comments = [];
  if (include.includes('events')) {
    const raw = await ticketService.getTicketEvents(tid, tenantId);
    events = raw.slice(0, limit).map((e) => ({ id: e.id, eventType: e.type, actorId: e.actorId, createdAt: e.at, payload: e.payload }));
  }
  if (include.includes('comments')) {
    const raw = await ticketService.getComments(tid, tenantId);
    comments = raw.slice(0, limit).map((c) => ({ id: c.id, userId: c.userId, content: c.content, createdAt: c.createdAt }));
  }
  return { meta: { scope: { ticketId: String(ticketId) } }, data: { events, comments } };
}

export async function list_my_sla_risks(args, ctx) {
  requireTicketsRead(ctx.pageAccess);
  const userId = ctx.userId;
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.list_my_sla_risks');
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });
  const ownership = args.ownership || 'assigned';
  if (ownership !== 'assigned' && ownership !== 'involved') throw Object.assign(new Error('ownership must be assigned or involved'), { code: 'INVALID_ARGUMENT', details: { field: 'ownership' } });
  const slaType = args.slaType || 'resolution';
  if (!SLA_TYPES.includes(slaType)) throw Object.assign(new Error('Invalid slaType'), { code: 'INVALID_ARGUMENT', details: { field: 'slaType' } });
  const windowHours = Math.min(720, Math.max(1, parseInt(args.windowHours, 10) || 48));
  const includeOverdue = args.includeOverdue !== false;
  const page = Math.max(1, parseInt(args.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(args.pageSize, 10) || 50));
  const uid = parseInt(userId, 10);
  if (Number.isNaN(uid)) return { meta: { scope: { ownership, slaType } }, data: { overdue: [], dueSoon: [] } };
  const dueCol = slaType === 'first_response' ? 'first_response_due_at' : 'resolution_due_at';
  let where = {};
  if (ownership === 'involved') {
    const watchIds = await getWatchedTicketIds(userId, tenantId);
    where = {
      OR: [
        { assigned_to: uid },
        { created_by: uid },
        ...(watchIds.length ? [{ id: { in: watchIds } }] : []),
      ],
    };
  } else {
    where = { assigned_to: uid };
  }
  where[dueCol] = { not: null };
  const tickets = await prisma.tickets.findMany({
    where: { ...where, tenant_id: tenantId },
    select: { id: true, title: true, status: true, priority: true, resolution_due_at: true, first_response_due_at: true },
  });
  const now = new Date();
  const dueSoonEnd = new Date(now.getTime() + windowHours * 60 * 60 * 1000);
  const overdue = [];
  const dueSoon = [];
  for (const t of tickets) {
    if (normalizeStatus(t.status) === 'Closed') continue;
    const due = t[dueCol] ? new Date(t[dueCol]) : null;
    if (!due) continue;
    if (due < now) {
      if (includeOverdue) overdue.push({ id: String(t.id), title: t.title, dueAt: t[dueCol], status: denormalizeStatus(t.status), priority: t.priority });
    } else if (due <= dueSoonEnd) {
      dueSoon.push({ id: String(t.id), title: t.title, dueAt: t[dueCol], status: denormalizeStatus(t.status), priority: t.priority });
    }
  }
  const combined = [
    ...overdue.map((o) => ({ ...o, _kind: 'overdue' })),
    ...dueSoon.map((d) => ({ ...d, _kind: 'dueSoon' })),
  ].sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  const total = combined.length;
  const start = (page - 1) * pageSize;
  const pageSlice = combined.slice(start, start + pageSize);
  const paginatedOverdue = pageSlice.filter((x) => x._kind === 'overdue').map(({ _kind, ...x }) => x);
  const paginatedDueSoon = pageSlice.filter((x) => x._kind === 'dueSoon').map(({ _kind, ...x }) => x);
  return {
    meta: { scope: { ownership, slaType, windowHours }, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } },
    data: { overdue: paginatedOverdue, dueSoon: paginatedDueSoon },
  };
}

export async function create_ticket(args, ctx) {
  requireTicketsEdit(ctx.pageAccess);
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.create_ticket');
  const userId = String(ctx.userId || '').trim();
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });

  const title = String(args.title || '').trim();
  const customerId = String(args.customerId || '').trim();
  if (!title || !customerId) {
    throw Object.assign(new Error('title and customerId are required'), {
      code: 'INVALID_ARGUMENT',
      details: { fields: ['title', 'customerId'] },
    });
  }

  const ticket = await ticketService.createTicket(
    Number.parseInt(userId, 10),
    ctx.userName || 'AI Assistant',
    'ai_skill',
    {
      customerId,
      title,
      description: args.description != null ? String(args.description) : '',
      status: args.status != null ? String(args.status) : 'Open',
      priority: args.priority != null ? String(args.priority) : 'Medium',
      category: args.category != null ? String(args.category) : undefined,
      assignedTo: args.assignedTo != null ? Number.parseInt(String(args.assignedTo), 10) : undefined,
      impact: args.impact != null ? String(args.impact) : undefined,
      urgency: args.urgency != null ? String(args.urgency) : undefined,
      environment: args.environment != null ? String(args.environment) : undefined,
      productModule: args.productModule != null ? String(args.productModule) : undefined,
    },
    tenantId
  );
  return { meta: {}, data: { ticket } };
}

export async function add_ticket_comment(args, ctx) {
  requireTicketsEdit(ctx.pageAccess);
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.add_ticket_comment');
  const userId = String(ctx.userId || '').trim();
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });

  const ticketId = String(args.ticketId || '').trim();
  const content = String(args.content || '').trim();
  if (!ticketId || !content) {
    throw Object.assign(new Error('ticketId and content are required'), {
      code: 'INVALID_ARGUMENT',
      details: { fields: ['ticketId', 'content'] },
    });
  }
  const ticket = await ticketService.getTicketById(Number.parseInt(ticketId, 10), tenantId);
  if (!ticket) {
    throw Object.assign(new Error('Ticket not found'), { code: 'NOT_FOUND' });
  }
  if (!isUserInvolved(ticket, userId)) {
    throw Object.assign(new Error('You do not have permission to comment on this ticket'), { code: 'FORBIDDEN' });
  }
  const comment = await ticketService.createComment(ticketId, userId, content, tenantId);
  return { meta: {}, data: { comment } };
}

export async function update_ticket(args, ctx) {
  requireTicketsEdit(ctx.pageAccess);
  const tenantId = requireTenantId(ctx.tenantId, 'skills.tickets.update_ticket');
  const userId = String(ctx.userId || '').trim();
  if (!userId) throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' });

  const ticketId = String(args.ticketId || '').trim();
  if (!ticketId) {
    throw Object.assign(new Error('ticketId is required'), {
      code: 'INVALID_ARGUMENT',
      details: { field: 'ticketId' },
    });
  }
  const ticket = await ticketService.getTicketById(Number.parseInt(ticketId, 10), tenantId);
  if (!ticket) {
    throw Object.assign(new Error('Ticket not found'), { code: 'NOT_FOUND' });
  }
  const updated = await ticketService.updateTicket(
    ticketId,
    Number.parseInt(userId, 10),
    ctx.userName || 'AI Assistant',
    'ai_skill',
    {
      customerId: String(args.customerId || ticket.customerId || '').trim(),
      title: args.title != null ? String(args.title) : ticket.title,
      description: args.description != null ? String(args.description) : ticket.description,
      status: args.status != null ? String(args.status) : ticket.status,
      priority: args.priority != null ? String(args.priority) : ticket.priority,
      category: args.category != null ? String(args.category) : ticket.category,
      affectRange: args.affectRange != null ? String(args.affectRange) : ticket.affectRange,
      assignedTo: args.assignedTo != null ? String(args.assignedTo) : ticket.assignedTo,
      impact: args.impact != null ? String(args.impact) : ticket.impact,
      urgency: args.urgency != null ? String(args.urgency) : ticket.urgency,
      environment: args.environment != null ? String(args.environment) : ticket.environment,
      productModule: args.productModule != null ? String(args.productModule) : ticket.productModule,
      rootCause: args.rootCause != null ? String(args.rootCause) : ticket.rootCause,
      resolutionSummary: args.resolutionSummary != null ? String(args.resolutionSummary) : ticket.resolutionSummary,
      projectId: args.projectId != null ? String(args.projectId) : ticket.projectId,
      reason: args.reason != null ? String(args.reason) : undefined,
      pauseReason: args.pauseReason != null ? String(args.pauseReason) : undefined,
    },
    tenantId
  );
  return { meta: {}, data: { ticket: updated } };
}
