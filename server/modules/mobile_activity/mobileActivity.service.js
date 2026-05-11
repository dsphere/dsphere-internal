/**
 * Mobile Activity Feed Service
 *
 * Aggregates recent events from tickets, approvals, and customers
 * into a unified activity feed for the mobile home page.
 */
import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/**
 * Activity item shape returned to mobile clients.
 * @typedef {Object} ActivityItem
 * @property {string} id
 * @property {string} type - ticket_created | ticket_updated | ticket_comment | approval_pending | approval_approved | approval_rejected
 * @property {string} title
 * @property {string} [subtitle]
 * @property {string} entityType - ticket | approval | customer
 * @property {string} entityId
 * @property {string} [actorName]
 * @property {string} timestamp
 * @property {Object} [metadata]
 */

/**
 * Get unified activity feed for a user.
 * Combines recent ticket events, approval tasks, and approval actions.
 *
 * @param {number} userId - The authenticated user's ID
 * @param {string} tenantId - Tenant context
 * @param {number} [limit=20] - Max items to return
 * @returns {Promise<ActivityItem[]>}
 */
export async function getActivityFeed(userId, tenantId, limit = DEFAULT_LIMIT) {
    const tid = requireTenantId(tenantId, 'getActivityFeed');
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('userId required');
        err.statusCode = 400;
        throw err;
    }

    const safeLimit = Math.min(Math.max(1, limit), MAX_LIMIT);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - 30);

    const [ticketEvents, pendingApprovals, approvalActions, recentTickets] = await Promise.all([
        getRecentTicketEvents(uid, tid, safeLimit, cutoffDate),
        getPendingApprovals(uid, tid, safeLimit),
        getRecentApprovalActions(uid, tid, safeLimit, cutoffDate),
        getRecentTicketsForUser(uid, tid, safeLimit, cutoffDate),
    ]);

    const allItems = [
        ...ticketEvents,
        ...pendingApprovals,
        ...approvalActions,
        ...recentTickets,
    ];

    allItems.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const seen = new Set();
    const deduped = [];
    for (const item of allItems) {
        const key = `${item.entityType}:${item.entityId}:${item.type}`;
        if (!seen.has(key)) {
            seen.add(key);
            deduped.push(item);
        }
        if (deduped.length >= safeLimit) break;
    }

    return deduped;
}

async function getRecentTicketEvents(userId, tenantId, limit, cutoffDate) {
    const events = await prisma.ticket_events.findMany({
        where: {
            created_at: { gte: cutoffDate },
            tickets: {
                tenant_id: tenantId,
                OR: [
                    { assigned_to: userId },
                    { created_by: userId },
                ],
            },
        },
        include: {
            tickets: { select: { id: true, title: true } },
            users: { select: { name: true } },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
    });

    return events.map((e) => ({
        id: `te_${e.id}`,
        type: mapTicketEventType(e.event_type),
        title: e.tickets?.title || `Ticket #${e.ticket_id}`,
        subtitle: getTicketEventSubtitle(e.event_type, e.users?.name),
        entityType: 'ticket',
        entityId: String(e.ticket_id),
        actorName: e.users?.name,
        timestamp: e.created_at?.toISOString() || new Date().toISOString(),
        metadata: { eventType: e.event_type },
    }));
}

function mapTicketEventType(eventType) {
    const typeMap = {
        created: 'ticket_created',
        status_changed: 'ticket_updated',
        assigned: 'ticket_updated',
        comment_added: 'ticket_comment',
        updated: 'ticket_updated',
    };
    return typeMap[eventType?.toLowerCase()] || 'ticket_updated';
}

function getTicketEventSubtitle(eventType, actorName) {
    const actor = actorName || 'Someone';
    const subtitles = {
        created: `${actor} created this ticket`,
        status_changed: `${actor} updated status`,
        assigned: `Assigned to ${actor}`,
        comment_added: `${actor} added a comment`,
        updated: `${actor} updated this ticket`,
    };
    return subtitles[eventType?.toLowerCase()] || `${actor} made changes`;
}

async function getPendingApprovals(userId, tenantId, limit) {
    const tasks = await prisma.approval_tasks.findMany({
        where: {
            tenant_id: tenantId,
            status: 'PENDING',
            OR: [
                { assignee_user_id: userId },
                { assignee_role: { not: null } },
            ],
        },
        include: {
            instance: {
                select: {
                    id: true,
                    title: true,
                    domain_type: true,
                    domain_id: true,
                    applicant: { select: { name: true } },
                },
            },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
    });

    const userRoleTasks = [];
    for (const task of tasks) {
        if (task.assignee_user_id === userId) {
            userRoleTasks.push(task);
        } else if (task.assignee_role) {
            userRoleTasks.push(task);
        }
    }

    return userRoleTasks.slice(0, limit).map((t) => ({
        id: `ap_${t.id}`,
        type: 'approval_pending',
        title: t.instance?.title || `Approval Request`,
        subtitle: `From ${t.instance?.applicant?.name || 'Unknown'}`,
        entityType: 'approval',
        entityId: t.instance?.id || t.instance_id,
        actorName: t.instance?.applicant?.name,
        timestamp: t.created_at?.toISOString() || new Date().toISOString(),
        metadata: {
            workflowType: t.instance?.domain_type,
            workflowId: t.instance?.domain_id,
            taskId: t.id,
        },
    }));
}

async function getRecentApprovalActions(userId, tenantId, limit, cutoffDate) {
    const actions = await prisma.approval_task_actions.findMany({
        where: {
            created_at: { gte: cutoffDate },
            task: {
                tenant_id: tenantId,
                instance: {
                    applicant_user_id: userId,
                },
            },
        },
        include: {
            task: {
                include: {
                    instance: {
                        select: {
                            id: true,
                            title: true,
                            domain_type: true,
                            domain_id: true,
                        },
                    },
                },
            },
            actor: { select: { name: true } },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
    });

    return actions.map((a) => ({
        id: `aa_${a.id}`,
        type: mapApprovalActionType(a.action_key),
        title: a.task?.instance?.title || 'Approval Request',
        subtitle: getApprovalActionSubtitle(a.action_key, a.actor?.name),
        entityType: 'approval',
        entityId: a.task?.instance?.id || a.task?.instance_id,
        actorName: a.actor?.name,
        timestamp: a.created_at?.toISOString() || new Date().toISOString(),
        metadata: {
            workflowType: a.task?.instance?.domain_type,
            workflowId: a.task?.instance?.domain_id,
            actionKey: a.action_key,
        },
    }));
}

function mapApprovalActionType(actionKey) {
    const typeMap = {
        APPROVE: 'approval_approved',
        REJECT: 'approval_rejected',
        RETURN: 'approval_rejected',
        WITHDRAW: 'approval_rejected',
    };
    return typeMap[actionKey?.toUpperCase()] || 'approval_pending';
}

function getApprovalActionSubtitle(actionKey, actorName) {
    const actor = actorName || 'Someone';
    const subtitles = {
        APPROVE: `${actor} approved`,
        REJECT: `${actor} rejected`,
        RETURN: `${actor} returned for revision`,
        WITHDRAW: 'Withdrawn',
        COMMENT: `${actor} commented`,
    };
    return subtitles[actionKey?.toUpperCase()] || `${actor} took action`;
}

async function getRecentTicketsForUser(userId, tenantId, limit, cutoffDate) {
    const tickets = await prisma.tickets.findMany({
        where: {
            tenant_id: tenantId,
            updated_at: { gte: cutoffDate },
            OR: [
                { assigned_to: userId },
                { created_by: userId },
            ],
        },
        include: {
            customers: { select: { company_name: true, short_name: true } },
            users_tickets_assigned_toTousers: { select: { name: true } },
        },
        orderBy: { updated_at: 'desc' },
        take: limit,
    });

    return tickets.map((t) => ({
        id: `t_${t.id}`,
        type: 'ticket_updated',
        title: t.title || `Ticket #${t.id}`,
        subtitle: t.customers?.short_name || t.customers?.company_name || 'Unknown customer',
        entityType: 'ticket',
        entityId: String(t.id),
        actorName: t.users_tickets_assigned_toTousers?.name,
        timestamp: t.updated_at?.toISOString() || new Date().toISOString(),
        metadata: {
            status: t.status,
            priority: t.priority,
            customerId: String(t.customer_id),
        },
    }));
}
