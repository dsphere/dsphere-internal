import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { normalizeStatus, denormalizeStatus, TICKETS_STATUS_PRISMA } from '../../utils/enumNormalizer.js';
import { notifyTicketAssignment, notifyTicketWatchers } from './ticket.notifications.js';
import feishuGroupService from '../feishu/feishu.group.service.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

/** Prisma `where` merge for `tickets`. */
const scopeTicketsWhere = (where, tenantId) => ({
    ...where,
    tenant_id: requireTenantId(tenantId, 'scopeTicketsWhere')
});

const PRIORITY_ORDER = {
    'Urgent': 1,
    'High': 2,
    'Medium': 3,
    'Low': 4
};

const normalizeAffectRangeForStore = (affectRangeInput, fallbackCustomerId) => {
    if (affectRangeInput === 'ALL_CUSTOMERS') return 'ALL_CUSTOMERS';

    const fallback = String(fallbackCustomerId || '').trim();
    let values = [];

    if (Array.isArray(affectRangeInput)) {
        values = affectRangeInput;
    } else if (typeof affectRangeInput === 'string') {
        values = affectRangeInput.includes(',') ? affectRangeInput.split(',') : [affectRangeInput];
    }

    const normalized = Array.from(new Set(values.map((value) => String(value || '').trim()).filter(Boolean)));
    if (normalized.length === 0) return fallback || null;
    return normalized.join(',');
};

const mapAffectRangeFromStore = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return undefined;
    if (raw === 'ALL_CUSTOMERS') return 'ALL_CUSTOMERS';
    return raw.split(',').map((id) => id.trim()).filter(Boolean);
};

/**
 * PRD 055 v1.1: optional sales `projects.id` on ticket; must match ticket customer.
 * @param {unknown} projectIdInput — omit / null / '' → null; otherwise numeric id
 * @param {number} customerIdNum
 * @returns {Promise<number|null>}
 */
export const resolveSalesProjectIdForTicket = async (projectIdInput, customerIdNum) => {
    if (projectIdInput === undefined || projectIdInput === null || projectIdInput === '') {
        return null;
    }
    const pid = typeof projectIdInput === 'number' ? projectIdInput : parseInt(String(projectIdInput), 10);
    if (!Number.isFinite(pid) || pid <= 0) {
        throw new Error('Invalid projectId');
    }
    const project = await prisma.projects.findUnique({
        where: { id: pid },
        select: { id: true, customer_id: true },
    });
    if (!project) {
        throw new Error('Project not found');
    }
    if (project.customer_id !== customerIdNum) {
        throw new Error('projectId must belong to the same customer as the ticket');
    }
    return pid;
};

const ticketListInclude = {
    customers: { select: { company_name: true, short_name: true } },
    users_tickets_assigned_toTousers: { select: { name: true } },
    users_tickets_created_byTousers: { select: { name: true } },
    projects: { select: { id: true, name: true } },
};

const mapTicket = (ticket) => ({
    id: ticket.id.toString(),
    customerId: ticket.customer_id.toString(),
    customerName: ticket.customers?.company_name,
    customerShortName: ticket.customers?.short_name,
    title: ticket.title,
    description: ticket.description,
    status: denormalizeStatus(ticket.status),
    priority: ticket.priority,
    category: ticket.category,
    affectRange: mapAffectRangeFromStore(ticket.affect_range),
    assignedTo: ticket.assigned_to ? ticket.assigned_to.toString() : undefined,
    assignedToName: ticket.users_tickets_assigned_toTousers?.name,
    createdBy: ticket.created_by ? ticket.created_by.toString() : undefined,
    createdByName: ticket.users_tickets_created_byTousers?.name,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    resolvedAt: ticket.resolved_at,
    closedAt: ticket.closed_at,
    impact: ticket.impact || undefined,
    urgency: ticket.urgency || undefined,
    environment: ticket.environment || undefined,
    productModule: ticket.product_module || undefined,
    rootCause: ticket.root_cause || undefined,
    resolutionSummary: ticket.resolution_summary || undefined,
    pendingCustomerSince: ticket.pending_customer_since || undefined,
    firstRespondedAt: ticket.first_responded_at || undefined,
    firstResponseDueAt: ticket.first_response_due_at || undefined,
    resolutionDueAt: ticket.resolution_due_at || undefined,
    reopenedCount: ticket.reopened_count ?? 0,
    createdVia: ticket.created_via || undefined,
    projectId: ticket.project_id != null ? String(ticket.project_id) : undefined,
    projectName: ticket.projects?.name || undefined,
    watcherIds: Array.isArray(ticket.ticket_watchers)
        ? ticket.ticket_watchers.map((w) => w.user_id.toString())
        : undefined
});

const createTicketEvent = async (ticketId, eventType, actorId = null, payload = null, tenantId = null) => {
    if (!prisma.ticket_events?.create) {
        return;
    }
    await prisma.ticket_events.create({
        data: {
            ticket_id: parseInt(ticketId),
            tenant_id: tenantId,
            event_type: eventType,
            actor_id: actorId ? parseInt(actorId) : null,
            payload
        }
    });
};

export const getTickets = async (customerId = null, tenantId = null) => {
    const where = {};
    if (customerId) {
        where.customer_id = parseInt(customerId);
    }

    const tickets = await prisma.tickets.findMany({
        where: scopeTicketsWhere(where, tenantId),
        include: ticketListInclude,
        orderBy: { created_at: 'desc' } // Secondary sort
    });

    // Sort by priority in memory
    return tickets.sort((a, b) => {
        const pA = PRIORITY_ORDER[a.priority] || 99;
        const pB = PRIORITY_ORDER[b.priority] || 99;
        if (pA !== pB) return pA - pB;
        return b.created_at - a.created_at;
    }).map(mapTicket);
};

export const getTicketsPaged = async (
    {
        customerId = null,
        page = 1,
        pageSize = 20,
        sortBy = 'updatedAt',
        sortDir = 'desc'
    } = {},
    tenantId = null
) => getTicketsV2({
    customerId: customerId ? String(customerId) : undefined,
    page,
    pageSize,
    sortBy,
    sortDir
}, tenantId);

export const getOpenTicketCount = async (userId, tenantId = null) => {
    const assignedUserId = parseInt(userId, 10);
    if (!Number.isFinite(assignedUserId) || assignedUserId <= 0) {
        return 0;
    }
    return prisma.tickets.count({
        where: scopeTicketsWhere({
            assigned_to: assignedUserId,
            status: { not: normalizeStatus('Closed') }
        }, tenantId)
    });
};

export const getStarredTicketIds = async (userId, tenantId = null) => {
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(uid) || uid <= 0) return [];
    const tid = requireTenantId(tenantId, 'getStarredTicketIds');
    const rows = await prisma.$queryRaw`
        SELECT entity_id
        FROM user_starred_entities
        WHERE user_id = ${uid} AND entity_type = 'ticket' AND tenant_id = ${tid}
        ORDER BY created_at DESC
    `;
    return Array.isArray(rows) ? rows.map((row) => String(row.entity_id || '').trim()).filter(Boolean) : [];
};

export const setTicketStarred = async (userId, ticketId, starred, tenantId = null) => {
    const uid = parseInt(userId, 10);
    const tid = parseInt(ticketId, 10);
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Unauthorized');
    if (!Number.isFinite(tid) || tid <= 0) throw new Error('Invalid ticket id');

    const exists = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: tid }, tenantId),
        select: { id: true }
    });
    if (!exists) throw new Error('Ticket not found');

    const tTenant = requireTenantId(tenantId, 'setTicketStarred');
    if (starred) {
        await prisma.$executeRaw`
            INSERT IGNORE INTO user_starred_entities (tenant_id, user_id, entity_type, entity_id)
            VALUES (${tTenant}, ${uid}, 'ticket', ${String(tid)})
        `;
    } else {
        await prisma.$executeRaw`
            DELETE FROM user_starred_entities
            WHERE tenant_id = ${tTenant} AND user_id = ${uid} AND entity_type = 'ticket' AND entity_id = ${String(tid)}
        `;
    }

    return { ticketId: String(tid), starred: Boolean(starred) };
};

/**
 * Shared Prisma where for ticket list v2, dashboard stats, and scoped linked RD tasks.
 * @param {object} query
 */
const buildTicketsV2Where = (query = {}, tenantId = null) => {
    const {
        customerId,
        customerIds = [],
        projectId,
        q,
        statuses = [],
        priorities = [],
        assigneeIds = [],
        createdByIds = [],
        ticketIds = []
    } = query;

    const where = {};
    const parsedMultiCustomer = (Array.isArray(customerIds) ? customerIds : [])
        .map((id) => parseInt(String(id).trim(), 10))
        .filter((n) => Number.isFinite(n));
    if (parsedMultiCustomer.length > 0) {
        where.customer_id = { in: Array.from(new Set(parsedMultiCustomer)) };
    } else if (customerId) {
        const cid = parseInt(String(customerId).trim(), 10);
        if (Number.isFinite(cid)) where.customer_id = cid;
    }
    if (q) {
        where.OR = [
            { title: { contains: q } },
            { description: { contains: q } },
            { category: { contains: q } }
        ];
    }
    if (statuses.length > 0) {
        const validStatuses = statuses.map(s => normalizeStatus(s)).filter(s => TICKETS_STATUS_PRISMA.has(s));
        if (validStatuses.length > 0) where.status = { in: validStatuses };
    }
    if (priorities.length > 0) where.priority = { in: priorities };
    if (assigneeIds.length > 0) where.assigned_to = { in: assigneeIds.map(id => parseInt(id)) };
    if (createdByIds.length > 0) where.created_by = { in: createdByIds.map(id => parseInt(id)) };
    if (Array.isArray(ticketIds) && ticketIds.length > 0) {
        const parsedIds = ticketIds
            .map((id) => parseInt(id, 10))
            .filter((n) => !Number.isNaN(n));
        const capped = parsedIds.slice(0, 150);
        if (capped.length > 0) where.id = { in: capped };
    }
    if (projectId != null && String(projectId).trim() !== '') {
        const pid = parseInt(String(projectId).trim(), 10);
        if (Number.isFinite(pid)) where.project_id = pid;
    }
    return scopeTicketsWhere(where, tenantId);
};

const parseLinkedTaskIdsFromJson = (raw) => {
    if (raw == null) return [];
    try {
        const arr = Array.isArray(raw) ? raw : JSON.parse(raw);
        if (!Array.isArray(arr)) return [];
        return arr.map((id) => String(id || '').trim()).filter(Boolean);
    } catch {
        return [];
    }
};

const parseRdTaskTicketIds = (raw) => {
    if (raw == null) return [];
    try {
        const arr = Array.isArray(raw) ? raw : JSON.parse(raw);
        if (!Array.isArray(arr)) return [];
        return arr.map((id) => String(id || '').trim()).filter(Boolean);
    } catch {
        return [];
    }
};

/** SLA buckets aligned with client TicketList getSlaState / isDueToday. */
const accumulateTicketDashboardSla = (rows, nowMs = Date.now()) => {
    let dueToday = 0;
    let atRisk = 0;
    let breached = 0;
    const isDueTodayFn = (dueAtMs) => {
        if (!dueAtMs) return false;
        const dueDate = new Date(dueAtMs);
        const now = new Date(nowMs);
        return (
            dueDate.getFullYear() === now.getFullYear() &&
            dueDate.getMonth() === now.getMonth() &&
            dueDate.getDate() === now.getDate() &&
            dueAtMs >= nowMs
        );
    };
    for (const row of rows) {
        const resolutionDue = row.resolution_due_at ? new Date(row.resolution_due_at).getTime() : null;
        const firstResponseDue = row.first_response_due_at ? new Date(row.first_response_due_at).getTime() : null;
        const targetDue = resolutionDue || firstResponseDue;
        if (!targetDue || Number.isNaN(targetDue)) continue;

        const statusLabel = denormalizeStatus(String(row.status || ''));
        const isClosedLike = statusLabel === 'Closed' || statusLabel === 'Resolved';
        if (isClosedLike) continue;

        const diffMs = targetDue - nowMs;
        let state;
        if (diffMs < 0) state = 'breached';
        else if (Math.ceil(diffMs / (1000 * 60 * 60)) <= 24) state = 'at_risk';
        else state = 'on_track';

        if (state === 'breached') breached += 1;
        if (state === 'at_risk') atRisk += 1;
        if (isDueTodayFn(targetDue) && state !== 'breached') dueToday += 1;
    }
    return { dueToday, atRisk, breached };
};

/**
 * Aggregated ticket metrics for dashboard (not limited by list page size).
 */
export const getTicketsDashboardStats = async (query = {}, tenantId = null) => {
    const where = buildTicketsV2Where(query, tenantId);

    const [statusGroups, priorityGroups, totalTickets, customerGroups, createdRows] = await Promise.all([
        prisma.tickets.groupBy({
            by: ['status'],
            where,
            _count: { id: true }
        }),
        prisma.tickets.groupBy({
            by: ['priority'],
            where,
            _count: { id: true }
        }),
        prisma.tickets.count({ where }),
        prisma.tickets.groupBy({
            by: ['customer_id'],
            where,
            _count: { id: true },
            orderBy: { _count: { customer_id: 'desc' } },
            take: 6
        }),
        prisma.tickets.findMany({
            where,
            select: {
                status: true,
                resolution_due_at: true,
                first_response_due_at: true,
                created_at: true
            }
        })
    ]);

    const statusKeys = ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'];
    const priorityKeys = ['Urgent', 'High', 'Medium', 'Low'];
    const statusCounts = Object.fromEntries(statusKeys.map((k) => [k, 0]));
    const priorityCounts = Object.fromEntries(priorityKeys.map((k) => [k, 0]));

    for (const g of statusGroups) {
        const label = denormalizeStatus(String(g.status || ''));
        if (!(label in statusCounts)) statusCounts[label] = 0;
        statusCounts[label] += g._count.id;
    }
    for (const g of priorityGroups) {
        const p = String(g.priority || 'Medium');
        if (!(p in priorityCounts)) priorityCounts[p] = 0;
        priorityCounts[p] += g._count.id;
    }

    const customerIdsTop = customerGroups.map((g) => g.customer_id).filter((id) => id != null);
    const tid = requireTenantId(tenantId, 'getTicketsDashboardStats');
    const customersMeta = customerIdsTop.length
        ? await prisma.customers.findMany({
            where: { id: { in: customerIdsTop }, tenant_id: tid },
            select: { id: true, company_name: true, short_name: true }
        })
        : [];
    const customerLabelById = new Map(
        customersMeta.map((c) => [
            c.id,
            (c.short_name && String(c.short_name).trim()) || c.company_name || String(c.id)
        ])
    );
    const topCustomers = customerGroups.map((g) => {
        const label = customerLabelById.get(g.customer_id) || String(g.customer_id);
        return [label, g._count.id];
    });

    const monthlyCounts = {};
    for (const row of createdRows) {
        if (!row.created_at) continue;
        const d = new Date(row.created_at);
        if (Number.isNaN(d.getTime())) continue;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthlyCounts[key] = (monthlyCounts[key] || 0) + 1;
    }
    const trendEntries = Object.entries(monthlyCounts).sort((a, b) => a[0].localeCompare(b[0]));

    const openTickets =
        (statusCounts['Open'] || 0) +
        (statusCounts['In Progress'] || 0) +
        (statusCounts['Pending Customer'] || 0) +
        (statusCounts['Paused'] || 0);
    const closedTickets = statusCounts['Closed'] || 0;
    const resolvedTickets = statusCounts['Resolved'] || 0;
    const resolutionRate =
        totalTickets > 0 ? Math.round(((resolvedTickets + closedTickets) / totalTickets) * 100) : 0;

    const slaCounts = accumulateTicketDashboardSla(createdRows, Date.now());

    return {
        totalTickets,
        openTickets,
        resolvedTickets,
        resolutionRate,
        statusCounts,
        priorityCounts,
        topCustomers,
        trendEntries,
        slaCounts
    };
};

/**
 * RD tasks linked from tickets matching the v2 filter (replaces full getRDTasks() for ticket dashboard Sankey).
 */
export const getTicketDashboardLinkedRdTasks = async (query = {}, tenantId = null) => {
    const where = buildTicketsV2Where(query, tenantId);
    const ticketRows = await prisma.tickets.findMany({
        where,
        select: { id: true, linked_task_ids: true }
    });
    const taskIdSet = new Set();
    for (const t of ticketRows) {
        for (const tid of parseLinkedTaskIdsFromJson(t.linked_task_ids)) {
            taskIdSet.add(tid);
        }
    }
    const taskIds = Array.from(taskIdSet).slice(0, 2500);
    if (taskIds.length === 0) return [];

    const tid = requireTenantId(tenantId, 'getTicketDashboardLinkedRdTasks');
    const tasks = await prisma.rd_tasks.findMany({
        where: { id: { in: taskIds }, tenant_id: tid },
        select: {
            id: true,
            title: true,
            iteration_id: true,
            ticket_ids: true
        }
    });

    return tasks.map((t) => ({
        id: t.id,
        title: t.title,
        iterationId: t.iteration_id || undefined,
        ticketIds: parseRdTaskTicketIds(t.ticket_ids)
    }));
};

export const getTicketsV2 = async (query = {}, tenantId = null) => {
    const {
        page = 1,
        pageSize = 20,
        sortBy = 'updatedAt',
        sortDir = 'desc'
    } = query;

    const where = buildTicketsV2Where(query, tenantId);

    const sortMap = {
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        priority: 'priority',
        status: 'status',
        sla: 'resolution_due_at'
    };
    const orderField = sortMap[sortBy] || 'updated_at';
    const orderDirection = sortDir === 'asc' ? 'asc' : 'desc';

    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safePageSize = Math.min(200, Math.max(1, parseInt(pageSize, 10) || 20));
    const skip = (safePage - 1) * safePageSize;

    const [total, tickets] = await Promise.all([
        prisma.tickets.count({ where }),
        prisma.tickets.findMany({
            where,
            include: ticketListInclude,
            orderBy: { [orderField]: orderDirection },
            skip,
            take: safePageSize
        })
    ]);

    return {
        data: tickets.map(mapTicket),
        pagination: {
            page: safePage,
            pageSize: safePageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / safePageSize))
        }
    };
};

export const getTicketById = async (id, tenantId = null) => {
    const ticket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId),
        include: {
            ...ticketListInclude,
            ticket_watchers: {
                select: { user_id: true }
            }
        }
    });
    if (!ticket) return null;
    return mapTicket(ticket);
};

export const createTicket = async (userId, userName, ipAddress, data, tenantId = null) => {
    const {
        customerId,
        title,
        description,
        status = 'Open',
        priority = 'Medium',
        category,
        affectRange,
        assignedTo,
        createdBy,
        createdVia,
        skipAutoWatcher,
        impact,
        urgency,
        environment,
        productModule,
        firstResponseDueAt,
        resolutionDueAt
    } = data;

    const customerIdNum = parseInt(customerId, 10);
    if (!Number.isFinite(customerIdNum) || customerIdNum <= 0) {
        throw new Error('customerId is required');
    }

    const projectIdResolved = await resolveSalesProjectIdForTicket(data.projectId, customerIdNum);

    const ticket = await prisma.tickets.create({
        data: {
            ...withTenantId({}, tenantId),
            customer_id: customerIdNum,
            project_id: projectIdResolved,
            title,
            description,
            status: normalizeStatus(status),
            priority,
            category,
            affect_range: normalizeAffectRangeForStore(affectRange, customerId),
            assigned_to: assignedTo ? parseInt(assignedTo) : null,
            created_by: createdBy ? parseInt(createdBy) : null,
            created_via: createdVia || null,
            impact,
            urgency,
            environment,
            product_module: productModule,
            first_response_due_at: firstResponseDueAt ? new Date(firstResponseDueAt) : null,
            resolution_due_at: resolutionDueAt ? new Date(resolutionDueAt) : null
        }
    });

    await logAction(userId, userName, 'CREATE_TICKET', 'Ticket', ticket.id, {
        ticketId: ticket.id,
        customerId,
        title
    }, ipAddress);
    await createTicketEvent(ticket.id, 'Created', userId, { title, status, priority, assignedTo: assignedTo || null }, tenantId);

    // Handle attachments if provided
    if (data.attachments && Array.isArray(data.attachments) && data.attachments.length > 0) {
        const attachmentPromises = data.attachments.map(att =>
            prisma.ticket_attachments.create({
                data: {
                    ticket_id: ticket.id,
                    file_name: att.fileName,
                    file_path: att.filePath,
                    file_size: att.fileSize || 0,
                    file_type: att.fileType || 'application/octet-stream',
                    uploaded_by: parseInt(userId)
                }
            })
        );
        await Promise.all(attachmentPromises);
    }

    // Send assignment notification
    if (ticket.assigned_to) {
        const notificationTicket = {
            id: ticket.id,
            title: ticket.title,
            priority: ticket.priority
        };
        notifyTicketAssignment(ticket.assigned_to, notificationTicket, userName || 'System');
    }

    // Auto-add creator as watcher (can be skipped by caller)
    const creatorId = createdBy ? parseInt(createdBy) : (userId ? parseInt(userId) : null);
    if (!skipAutoWatcher && creatorId && Number.isFinite(creatorId) && creatorId > 0) {
        try {
            await prisma.ticket_watchers.create({
                data: { ticket_id: ticket.id, user_id: creatorId }
            });
        } catch (e) {
            if (!e.code || e.code !== 'P2002') console.error('Error auto-adding creator as watcher:', e);
        }
    }

    // Add additional watchers selected during creation
    if (Array.isArray(data.watcherIds) && data.watcherIds.length > 0) {
        for (const wid of data.watcherIds) {
            const watcherUid = parseInt(wid, 10);
            if (!Number.isFinite(watcherUid) || watcherUid <= 0 || watcherUid === creatorId) continue;
            try {
                await prisma.ticket_watchers.create({
                    data: { ticket_id: ticket.id, user_id: watcherUid }
                });
            } catch (e) {
                if (!e.code || e.code !== 'P2002') console.error('Error adding watcher during creation:', e);
            }
        }
    }

    return getTicketById(ticket.id, tenantId);
};

export const updateTicket = async (id, userId, userName, ipAddress, data, tenantId = null) => {
    const {
        customerId,
        title,
        description,
        status,
        priority,
        category,
        affectRange,
        assignedTo,
        impact,
        urgency,
        environment,
        productModule,
        rootCause,
        resolutionSummary
    } = data;

    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');

    const nextCustomerId = parseInt(customerId, 10);
    if (!Number.isFinite(nextCustomerId) || nextCustomerId <= 0) {
        throw new Error('customerId is required');
    }

    const normalizedStatus = normalizeStatus(status);
    const normalizedCurrentStatus = normalizeStatus(currentTicket.status);
    if (normalizedStatus === 'Paused' && !hasText(data.reason || data.pauseReason)) {
        throw new Error('Pause reason is required when pausing a ticket');
    }

    let nextProjectId;
    if (Object.prototype.hasOwnProperty.call(data, 'projectId')) {
        nextProjectId = await resolveSalesProjectIdForTicket(data.projectId, nextCustomerId);
    } else if (nextCustomerId !== currentTicket.customer_id && currentTicket.project_id != null) {
        const tid = requireTenantId(tenantId, 'updateTicket.linkedProjectCheck');
        const linked = await prisma.projects.findUnique({
            where: { id: currentTicket.project_id, tenant_id: tid },
            select: { customer_id: true },
        });
        nextProjectId =
            linked && linked.customer_id === nextCustomerId ? currentTicket.project_id : null;
    } else {
        nextProjectId = currentTicket.project_id;
    }

    const updateData = {
        customer_id: nextCustomerId,
        project_id: nextProjectId,
        title,
        description,
        status: normalizedStatus,
        priority,
        category,
        affect_range: normalizeAffectRangeForStore(affectRange, customerId || currentTicket.customer_id),
        assigned_to: assignedTo ? parseInt(assignedTo) : null,
        impact,
        urgency,
        environment,
        product_module: productModule,
        root_cause: rootCause,
        resolution_summary: resolutionSummary,
        version: (currentTicket.version || 1) + 1
    };

    if (normalizedStatus === 'Resolved' && normalizedCurrentStatus !== 'Resolved') {
        updateData.resolved_at = new Date();
    }
    if (normalizedStatus === 'Closed' && normalizedCurrentStatus !== 'Closed') {
        updateData.closed_at = new Date();
    }
    if (normalizedStatus === 'Pending_Customer' && normalizedCurrentStatus !== 'Pending_Customer') {
        updateData.pending_customer_since = new Date();
    }
    if (normalizedCurrentStatus === 'Open' && normalizedStatus !== 'Open' && !currentTicket.first_responded_at) {
        updateData.first_responded_at = new Date();
    }

    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: updateData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: updateData
        });
    }

    await logAction(userId, userName, 'UPDATE_TICKET', 'Ticket', id, {
        ticketId: id,
        updates: updateData,
        status
    }, ipAddress);
    const eventPayload = {
        updates: Object.keys(updateData),
        fromStatus: denormalizeStatus(currentTicket.status),
        toStatus: status
    };
    if (normalizedStatus === 'Paused') {
        eventPayload.reason = (data.reason || data.pauseReason || '').trim();
    }
    await createTicketEvent(id, 'Updated', userId, eventPayload, tenantId);

    // Send assignment notification if changed
    const newAssignedTo = assignedTo ? parseInt(assignedTo) : null;
    if (newAssignedTo && newAssignedTo !== currentTicket.assigned_to) {
        const notificationTicket = {
            id: parseInt(id),
            title: title || currentTicket.title,
            priority: priority || currentTicket.priority
        };
        notifyTicketAssignment(newAssignedTo, notificationTicket, userName || 'System');
    }

    // Notify watchers
    const actorId = userId ? parseInt(userId) : null;
    notifyTicketWatchers(parseInt(id), actorId, {
        id: parseInt(id),
        title: title || currentTicket.title,
        priority: priority || currentTicket.priority
    }, 'updated', userName);

    return getTicketById(id, tenantId);
};

const TICKET_TRANSITIONS = {
    Open: ['In Progress', 'Pending Customer', 'Paused', 'Resolved'],
    'In Progress': ['Pending Customer', 'Paused', 'Resolved', 'Open'],
    'Pending Customer': ['In Progress', 'Paused', 'Resolved', 'Closed'],
    Paused: ['In Progress', 'Open'],
    Resolved: ['Closed', 'In Progress'],
    Closed: ['In Progress']
};

const canTransition = (fromStatus, toStatus) => {
    if (fromStatus === toStatus) return true;
    return (TICKET_TRANSITIONS[fromStatus] || []).includes(toStatus);
};

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

const validateLifecycleTransition = ({ fromStatus, toStatus, currentTicket, reason }) => {
    if (fromStatus === 'Closed' && toStatus !== 'Closed') {
        throw new Error('Use reopen endpoint to move a closed ticket back to Open');
    }
    if (toStatus === 'In Progress' && !currentTicket.assigned_to) {
        throw new Error('Assignee is required before moving to In Progress');
    }
    if (toStatus === 'Resolved' && !hasText(currentTicket.resolution_summary)) {
        throw new Error('Resolution summary is required before moving to Resolved');
    }
    if (toStatus === 'Paused' && !hasText(reason)) {
        throw new Error('Pause reason is required when pausing a ticket');
    }
};

export const updateTicketStatus = async (id, userId, userName, ipAddress, payload, tenantId = null) => {
    const { toStatus: rawToStatus, reason, expectedVersion } = payload || {};
    if (rawToStatus == null || String(rawToStatus).trim() === '') {
        throw new Error('toStatus is required');
    }
    /**
     * `canTransition` / TICKET_TRANSITIONS use display labels with spaces ("In Progress").
     * Clients may send Prisma-style names ("In_Progress"); normalize → denormalize so checks match `fromStatus`.
     */
    const toStatus = denormalizeStatus(normalizeStatus(String(rawToStatus)));
    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');

    const fromStatus = denormalizeStatus(currentTicket.status);
    if (!canTransition(fromStatus, toStatus)) {
        throw new Error('Invalid status transition');
    }
    validateLifecycleTransition({ fromStatus, toStatus, currentTicket, reason: payload?.reason });
    if (expectedVersion && currentTicket.version && parseInt(expectedVersion) !== currentTicket.version) {
        throw new Error('Ticket version conflict');
    }

    const normalizedToStatus = normalizeStatus(toStatus);
    const updateData = {
        status: normalizedToStatus,
        version: (currentTicket.version || 1) + 1
    };

    if (normalizedToStatus === 'Pending_Customer' && currentTicket.status !== 'Pending_Customer') {
        updateData.pending_customer_since = new Date();
    }
    if (currentTicket.status === 'Open' && normalizedToStatus !== 'Open' && !currentTicket.first_responded_at) {
        updateData.first_responded_at = new Date();
    }
    if (normalizedToStatus === 'Resolved' && currentTicket.status !== 'Resolved') {
        updateData.resolved_at = new Date();
    }
    if (normalizedToStatus === 'Closed' && currentTicket.status !== 'Closed') {
        updateData.closed_at = new Date();
    }
    if (currentTicket.status === 'Closed' && normalizedToStatus === 'In_Progress') {
        updateData.reopened_count = (currentTicket.reopened_count || 0) + 1;
    }

    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: updateData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: updateData
        });
    }

    if ((normalizedToStatus === 'Resolved' || normalizedToStatus === 'Closed') && currentTicket.created_via === 'automation') {
        try {
            await prisma.error_reports.updateMany({
                where: { ticket_id: parseInt(id) },
                data: { status: 'resolved', updated_at: new Date() }
            });
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[TICKET] error_reports status sync failed:', e?.message);
        }
    }

    await logAction(userId, userName, 'UPDATE_TICKET_STATUS', 'Ticket', id, {
        ticketId: id,
        fromStatus,
        toStatus,
        reason: reason || null
    }, ipAddress);
    await createTicketEvent(id, fromStatus === 'Closed' && toStatus === 'In Progress' ? 'Reopened' : 'StatusChanged', userId, {
        fromStatus,
        toStatus,
        reason: reason || null
    }, tenantId);

    const actorId = userId ? parseInt(userId) : null;
    notifyTicketWatchers(parseInt(id), actorId, {
        id: parseInt(id),
        title: currentTicket.title,
        priority: currentTicket.priority
    }, 'status_changed', userName);

    return getTicketById(id, tenantId);
};

export const updateTicketAssignment = async (id, userId, userName, ipAddress, payload, tenantId = null) => {
    const { assignedTo, reason, expectedVersion } = payload;
    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');
    if (expectedVersion && currentTicket.version && parseInt(expectedVersion) !== currentTicket.version) {
        throw new Error('Ticket version conflict');
    }

    const nextAssignedTo = assignedTo ? parseInt(assignedTo) : null;
    const assignmentData = {
        assigned_to: nextAssignedTo,
        version: (currentTicket.version || 1) + 1
    };
    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: assignmentData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: assignmentData
        });
    }

    await logAction(userId, userName, 'UPDATE_TICKET_ASSIGNMENT', 'Ticket', id, {
        ticketId: id,
        fromAssignedTo: currentTicket.assigned_to,
        toAssignedTo: nextAssignedTo,
        reason: reason || null
    }, ipAddress);
    await createTicketEvent(id, 'AssignmentChanged', userId, {
        fromAssignedTo: currentTicket.assigned_to,
        toAssignedTo: nextAssignedTo,
        reason: reason || null
    }, tenantId);

    if (nextAssignedTo && nextAssignedTo !== currentTicket.assigned_to) {
        notifyTicketAssignment(nextAssignedTo, {
            id: parseInt(id),
            title: currentTicket.title,
            priority: currentTicket.priority
        }, userName || 'System');
    }

    // 若该工单已绑定飞书群，同步更新群名中的负责人部分
    if (nextAssignedTo !== currentTicket.assigned_to) {
        try {
            const feishuGroupService = (await import('../feishu/feishu.group.service.js')).default;
            await feishuGroupService.updateGroupNameForTicket(parseInt(id, 10));
        } catch (e) {
            // 非阻塞，仅打日志
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('[TICKET] 飞书群名同步失败(非阻塞):', e?.message);
            }
        }
    }

    return getTicketById(id, tenantId);
};

export const updateTicketTriage = async (id, userId, userName, ipAddress, payload, tenantId = null) => {
    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');

    const updateData = {
        impact: payload.impact,
        urgency: payload.urgency,
        environment: payload.environment,
        product_module: payload.productModule,
        category: payload.category,
        priority: payload.priority,
        version: (currentTicket.version || 1) + 1
    };

    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: updateData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: updateData
        });
    }

    await logAction(userId, userName, 'UPDATE_TICKET_TRIAGE', 'Ticket', id, {
        ticketId: id,
        updates: updateData
    }, ipAddress);
    await createTicketEvent(id, payload.priority && payload.priority !== currentTicket.priority ? 'PriorityChanged' : 'Updated', userId, {
        updates: Object.keys(updateData).filter(k => updateData[k] !== undefined)
    }, tenantId);

    return getTicketById(id, tenantId);
};

export const updateTicketResolution = async (id, userId, userName, ipAddress, payload, tenantId = null) => {
    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');
    const { rootCause, resolutionSummary, close = false, expectedVersion } = payload;
    if (close && !hasText(resolutionSummary || currentTicket.resolution_summary)) {
        throw new Error('Resolution summary is required before closing ticket');
    }
    if (expectedVersion && currentTicket.version && parseInt(expectedVersion) !== currentTicket.version) {
        throw new Error('Ticket version conflict');
    }

    const updateData = {
        root_cause: rootCause,
        resolution_summary: resolutionSummary,
        status: close ? 'Closed' : currentTicket.status,
        resolved_at: currentTicket.status !== 'Resolved' ? new Date() : currentTicket.resolved_at,
        closed_at: close && currentTicket.status !== 'Closed' ? new Date() : currentTicket.closed_at,
        version: (currentTicket.version || 1) + 1
    };

    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: updateData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: updateData
        });
    }

    if (close && currentTicket.created_via === 'automation') {
        try {
            await prisma.error_reports.updateMany({
                where: { ticket_id: parseInt(id) },
                data: { status: 'resolved', updated_at: new Date() }
            });
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[TICKET] error_reports status sync failed:', e?.message);
        }
    }

    await logAction(userId, userName, 'UPDATE_TICKET_RESOLUTION', 'Ticket', id, {
        ticketId: id,
        close,
        hasRootCause: !!rootCause,
        hasResolutionSummary: !!resolutionSummary
    }, ipAddress);
    await createTicketEvent(id, 'Updated', userId, {
        close,
        hasRootCause: !!rootCause,
        hasResolutionSummary: !!resolutionSummary
    }, tenantId);

    return getTicketById(id, tenantId);
};

export const reopenTicket = async (id, userId, userName, ipAddress, payload = {}, tenantId = null) => {
    const currentTicket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!currentTicket) throw new Error('Ticket not found');
    if (denormalizeStatus(currentTicket.status) !== 'Closed') {
        throw new Error('Only closed tickets can be reopened');
    }
    const reopenReason = payload.reopenReason;
    if (!hasText(reopenReason)) {
        throw new Error('reopenReason is required');
    }

    const reopenData = {
        status: 'Open',
        reopened_count: (currentTicket.reopened_count || 0) + 1,
        pending_customer_since: null,
        version: (currentTicket.version || 1) + 1
    };
    if (tenantId) {
        const updated = await prisma.tickets.updateMany({
            where: { id: parseInt(id), tenant_id: tenantId },
            data: reopenData
        });
        if (updated.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.update({
            where: { id: parseInt(id) },
            data: reopenData
        });
    }

    await logAction(userId, userName, 'REOPEN_TICKET', 'Ticket', id, {
        ticketId: id,
        reopenReason
    }, ipAddress);
    await createTicketEvent(id, 'Reopened', userId, { reopenReason }, tenantId);

    return getTicketById(id, tenantId);
};

export const deleteTicket = async (id, userId, userName, ipAddress, tenantId = null) => {
    const ticket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(id) }, tenantId)
    });
    if (!ticket) throw new Error('Ticket not found');
    if (ticket.status !== 'Open') {
        throw new Error('Only tickets in Open status can be deleted');
    }

    if (tenantId) {
        const deleted = await prisma.tickets.deleteMany({ where: { id: parseInt(id), tenant_id: tenantId } });
        if (deleted.count === 0) throw new Error('Ticket not found');
    } else {
        await prisma.tickets.delete({ where: { id: parseInt(id) } });
    }

    await logAction(userId, userName, 'DELETE_TICKET', 'Ticket', id, {
        ticketId: id,
        title: ticket.title
    }, ipAddress);

    return { success: true };
};

export const getLinkedTasks = async (ticketId, tenantId = null) => {
    const ticket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(ticketId) }, tenantId),
        select: { linked_task_ids: true }
    });

    if (!ticket || !ticket.linked_task_ids) {
        return [];
    }

    let taskIds = [];
    try {
        taskIds = Array.isArray(ticket.linked_task_ids)
            ? ticket.linked_task_ids
            : JSON.parse(ticket.linked_task_ids);
    } catch (e) {
        console.error('Error parsing linked_task_ids:', e);
        return [];
    }

    if (taskIds.length === 0) {
        return [];
    }

    // Fetch all linked tasks
    const tasks = await prisma.rd_tasks.findMany({
        where: { id: { in: taskIds } },
        include: {
            users_rd_tasks_assigned_toTousers: { select: { name: true } },
            rd_projects: { select: { name: true } }
        }
    });

    // Map tasks to frontend format
    return tasks.map(t => ({
        id: t.id,
        projectId: t.project_id,
        projectName: t.rd_projects?.name,
        title: t.title,
        status: t.status,
        priority: t.priority,
        assignedTo: t.assigned_to,
        assignedToName: t.users_rd_tasks_assigned_toTousers?.name,
        dueDate: t.due_date,
        createdAt: t.created_at,
        updatedAt: t.updated_at
    }));
};

export const getTicketEvents = async (ticketId, tenantId = null) => {
    const where = { ticket_id: parseInt(ticketId) };
    if (tenantId) {
        where.tickets = { tenant_id: requireTenantId(tenantId, 'getTicketEvents') };
    }
    const events = await prisma.ticket_events.findMany({
        where,
        include: {
            users: { select: { name: true } }
        },
        orderBy: { created_at: 'desc' }
    });

    return events.map((e) => ({
        id: e.id.toString(),
        ticketId: e.ticket_id.toString(),
        type: e.event_type,
        actorId: e.actor_id ? e.actor_id.toString() : undefined,
        actorName: e.users?.name,
        at: e.created_at,
        payload: e.payload || undefined
    }));
};

// Comments
export const getComments = async (ticketId, tenantId = null) => {
    const where = { ticket_id: parseInt(ticketId) };
    if (tenantId) {
        where.tenant_id = requireTenantId(tenantId, 'getComments');
    }
    const comments = await prisma.ticket_comments.findMany({
        where,
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return comments.map(c => ({
        id: c.id.toString(),
        ticketId: c.ticket_id.toString(),
        userId: c.user_id.toString(),
        userName: c.users?.name,
        userAvatar: c.users?.avatar_url,
        content: c.content,
        createdAt: c.created_at,
        updatedAt: c.updated_at
    }));
};

export const createComment = async (ticketId, userId, content, tenantId = null) => {
    const ticket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: parseInt(ticketId) }, tenantId),
        select: { id: true, title: true, priority: true }
    });
    if (!ticket) throw new Error('Ticket not found');

    const comment = await prisma.ticket_comments.create({
        data: {
            ...withTenantId({}, tenantId),
            ticket_id: parseInt(ticketId),
            user_id: parseInt(userId),
            content
        },
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        }
    });

    await createTicketEvent(ticketId, 'CommentAdded', userId, {
        commentId: comment.id.toString()
    });

    const actorId = userId ? parseInt(userId) : null;
    if (ticket) {
        notifyTicketWatchers(parseInt(ticketId), actorId, ticket, 'comment_added', comment.users?.name);
    }

    // 发送进度更新到飞书群（保持HTML格式）
    try {
        await feishuGroupService.sendProgressUpdate(parseInt(ticketId), {
            userName: comment.users?.name || '系统用户',
            content: content,  // 保持原始HTML格式
            progressType: 'comment'
        });
    } catch (feishuError) {
        // 飞书通知失败不影响主流程
        console.error('[TICKET_SERVICE] 发送飞书进度通知失败:', feishuError.message);
    }

    return {
        id: comment.id.toString(),
        ticketId: comment.ticket_id.toString(),
        userId: comment.user_id.toString(),
        userName: comment.users?.name,
        userAvatar: comment.users?.avatar_url,
        content: comment.content,
        createdAt: comment.created_at,
        updatedAt: comment.updated_at
    };
};

export const updateComment = async (id, content) => {
    const comment = await prisma.ticket_comments.update({
        where: { id: parseInt(id) },
        data: { content },
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        }
    });

    return {
        id: comment.id.toString(),
        ticketId: comment.ticket_id.toString(),
        userId: comment.user_id.toString(),
        userName: comment.users?.name,
        userAvatar: comment.users?.avatar_url,
        content: comment.content,
        createdAt: comment.created_at,
        updatedAt: comment.updated_at
    };
};

export const deleteComment = async (id) => {
    await prisma.ticket_comments.delete({ where: { id: parseInt(id) } });
    return { success: true };
};

// Attachments
export const getAttachments = async (ticketId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getAttachments');
    const attachments = await prisma.ticket_attachments.findMany({
        where: { ticket_id: parseInt(ticketId), tenant_id: tid },
        include: {
            users: {
                select: { name: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return attachments.map(a => ({
        id: a.id,
        ticketId: a.ticket_id,
        fileName: a.file_name,
        filePath: a.file_path,
        fileSize: a.file_size,
        fileType: a.file_type,
        createdAt: a.created_at,
        uploaderName: a.users?.name
    }));
};

export const createAttachment = async (ticketId, userId, data) => {
    const { fileName, filePath, fileSize, fileType } = data;
    const attachment = await prisma.ticket_attachments.create({
        data: {
            ticket_id: parseInt(ticketId),
            file_name: fileName,
            file_path: filePath,
            file_size: fileSize || 0,
            file_type: fileType || 'application/octet-stream',
            uploaded_by: parseInt(userId)
        },
        include: {
            users: {
                select: { name: true }
            }
        }
    });

    await createTicketEvent(ticketId, 'AttachmentAdded', userId, {
        attachmentId: attachment.id,
        fileName
    });

    return {
        id: attachment.id,
        ticketId: attachment.ticket_id,
        fileName: attachment.file_name,
        filePath: attachment.file_path,
        fileSize: attachment.file_size,
        fileType: attachment.file_type,
        createdAt: attachment.created_at,
        uploaderName: attachment.users?.name
    };
};

export const deleteAttachment = async (id) => {
    await prisma.ticket_attachments.delete({ where: { id: parseInt(id) } });
    return { success: true };
};

// Watchers
export const getTicketWatchers = async (ticketId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getTicketWatchers');
    const ticketIdNum = parseInt(ticketId, 10);
    if (!Number.isFinite(ticketIdNum) || ticketIdNum <= 0) return [];
    const watchers = await prisma.ticket_watchers.findMany({
        where: { ticket_id: ticketIdNum, tenant_id: tid },
        include: { users: { select: { id: true, name: true, avatar_url: true } } },
        orderBy: { created_at: 'asc' }
    });
    return watchers.map((w) => ({
        id: w.id,
        userId: w.user_id.toString(),
        userName: w.users?.name,
        userAvatar: w.users?.avatar_url,
        createdAt: w.created_at
    }));
};

export const addTicketWatcher = async (ticketId, userId, tenantId = null) => {
    const tid = parseInt(ticketId, 10);
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(tid) || tid <= 0) throw new Error('Invalid ticket id');
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Invalid user id');

    const ticket = await prisma.tickets.findFirst({
        where: scopeTicketsWhere({ id: tid }, tenantId),
        select: { id: true }
    });
    if (!ticket) throw new Error('Ticket not found');

    try {
        await prisma.ticket_watchers.create({
            data: { ticket_id: tid, user_id: uid }
        });
    } catch (e) {
        if (e.code === 'P2002') {
            // Already watching — idempotent
            return { ticketId: String(tid), userId: String(uid), alreadyWatching: true };
        }
        throw e;
    }
    return { ticketId: String(tid), userId: String(uid), alreadyWatching: false };
};

export const removeTicketWatcher = async (ticketId, userId) => {
    const tid = parseInt(ticketId, 10);
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(tid) || tid <= 0) throw new Error('Invalid ticket id');
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Invalid user id');

    const deleted = await prisma.ticket_watchers.deleteMany({
        where: { ticket_id: tid, user_id: uid }
    });
    if (deleted.count === 0) throw new Error('Watcher not found');
    return { success: true };
};
