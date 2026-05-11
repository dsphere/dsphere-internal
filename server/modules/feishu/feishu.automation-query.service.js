/**
 * 飞书自动化推送共用查询服务
 * 聚合项目/迭代/个人维度的数据，供定时推送服务调用。
 * 避免各推送模块各自拼 SQL / Prisma，降低 N+1 风险。
 */

import prisma from '../../utils/prisma.js';
import { Prisma } from '@prisma/client';
import { createFeishuLogger } from './feishu.logger.js';
import { nthWorkdayBefore } from './feishu.holiday.service.js';
import { requireTenantId, resolveTenantIdFromUserId } from '../../utils/tenantScope.js';

const _logger = createFeishuLogger('feishu-automation-query');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

// ─── 项目维度（PRD 055） ───

const TASK_COMPLETED_STATUSES = ['Closed', 'Rejected', 'Deployed', 'Online', 'Tested'];

/** PRD v1.1 §3.2.2：进展风险仅排除 Closed；Resolved 等仍参与停滞/超期（以实现为准）。 */
const TICKET_RISK_EXCLUDED = new Set(['Closed']);

const TICKET_STATUS_LABEL = {
    Open: '待处理',
    In_Progress: '处理中',
    Pending_Customer: '等待客户',
    Paused: '已暂停',
    Resolved: '已解决',
    Closed: '已关闭',
};

const TICKET_PRIORITY_RANK = { Urgent: 4, High: 3, Medium: 2, Low: 1 };

function staleDays(updatedAt) {
    return Math.max(1, Math.floor((Date.now() - updatedAt.getTime()) / 86400000));
}

const RD_TASK_CATEGORY_LABEL = {
    'Product Demand': '需求',
    Issue: '缺陷',
    'Dev Task': '任务',
    'Test Task': '测试任务',
    'Product Task': '产品任务',
};
function rdTaskTypeLabel(category) {
    return RD_TASK_CATEGORY_LABEL[category] || '需求';
}

const ITERATION_STATUS_LABEL = {
    NotStarted: '未开始',
    InProgress: '进行中',
    Paused: '已暂停',
    PendingRelease: '待部署',
    Published: '已部署',
    Released: '已发布',
    Completed: '完成',
    Closed: '已关闭',
    Deploying: '部署中',
};
function iterationStatusLabel(status) {
    return ITERATION_STATUS_LABEL[status] || status || '未开始';
}
const ITERATION_FINISHED_STATUSES = new Set(['Completed', 'Closed', 'Released', 'Published']);
function stripTaskTitlePrefix(title) {
    return String(title || '').replace(/^(REQ|BUG|DEV|TASK|TEST|PROD)\s*-\s*/i, '');
}

const RD_TASK_STATUS_LABEL = {
    New: '新建',
    InProgress: '进行中',
    ReadyForTest: '待测试',
    Testing: '测试中',
    TestFailed: '测试不通过',
    Closed: '已完成',
    Rejected: '已拒绝',
    Suspended: '已暂停',
};
const LEGACY_STATUS_NORMALIZE = {
    Under_PRD: 'InProgress', 'Under PRD': 'InProgress',
    Done_PRD: 'InProgress', 'Done PRD': 'InProgress',
    Developing: 'InProgress',
    Developed: 'ReadyForTest',
    Ready_for_Testing: 'ReadyForTest', 'Ready for Testing': 'ReadyForTest',
    Tested: 'Closed',
    Test_Failed: 'TestFailed', 'Test Failed': 'TestFailed',
    On_Hold: 'Suspended', 'On Hold': 'Suspended',
    Online: 'Closed',
    Deployed: 'Closed',
    Completed: 'Closed',
    Pending: 'New',
};
function rdTaskStatusLabel(status) {
    const normalized = LEGACY_STATUS_NORMALIZE[status] || status;
    return RD_TASK_STATUS_LABEL[normalized] || status || '新建';
}

const TODO_STATUS_LABEL = { Pending: '待处理', Completed: '已完成' };
function todoStatusLabel(status) {
    return TODO_STATUS_LABEL[status] || status || '待处理';
}

function isTaskCompleted(status) {
    return TASK_COMPLETED_STATUSES.includes(status);
}

function shanghaiDateKey(d) {
    return new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
}

/** SLA 截止日（自然日，上海）早于「今天」上海日期 → 超期（PRD §3.2.2 日切北京时间）。 */
function isSlaOverdueShanghai(slaDt) {
    if (!slaDt) return false;
    const dueStr = shanghaiDateKey(slaDt);
    const todayStr = shanghaiDateKey(new Date());
    return dueStr < todayStr;
}

function slaOverdueCalendarDays(slaDt) {
    const dueStr = shanghaiDateKey(slaDt);
    const todayStr = shanghaiDateKey(new Date());
    const a = new Date(`${dueStr}T12:00:00+08:00`);
    const b = new Date(`${todayStr}T12:00:00+08:00`);
    return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}

function isTodoDueOverdueShanghai(dueDate) {
    if (!dueDate) return false;
    return shanghaiDateKey(dueDate) < shanghaiDateKey(new Date());
}

function todoOverdueCalendarDays(dueDate) {
    const dueStr = shanghaiDateKey(dueDate);
    const todayStr = shanghaiDateKey(new Date());
    const a = new Date(`${dueStr}T12:00:00+08:00`);
    const b = new Date(`${todayStr}T12:00:00+08:00`);
    return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}

function mentionUserIdForWorkItem(assigneeId, projectOwnerId) {
    const a = assigneeId != null ? Number(assigneeId) : NaN;
    if (Number.isFinite(a)) return a;
    const o = projectOwnerId != null ? Number(projectOwnerId) : NaN;
    if (Number.isFinite(o)) return o;
    return null;
}

const KIND_ORDER = { overdue: 0, stagnation: 1, unassigned: 2 };
const ENTITY_ORDER = { ticket: 0, task: 1, todo: 2 };

function sortAndTruncateRisks(items, maxItems = 24) {
    const rank = (r) => {
        const kindOrd = KIND_ORDER[r.kind] ?? 9;
        const entOrd = ENTITY_ORDER[r.entity] ?? 9;
        const pr = Number(r.priorityRank) || 0;
        return [kindOrd, entOrd, -pr, -(r.idNum ?? 0)];
    };
    const sorted = [...items].sort((a, b) => {
        const ra = rank(a);
        const rb = rank(b);
        for (let i = 0; i < ra.length; i++) {
            if (ra[i] !== rb[i]) return ra[i] - rb[i];
        }
        return 0;
    });
    return sorted.slice(0, maxItems);
}

function buildTicketStats(salesTickets) {
    const byStatus = {};
    const byPriority = { Urgent: 0, High: 0, Medium: 0, Low: 0 };
    let closed = 0;
    for (const tk of salesTickets) {
        const st = tk.status || 'Open';
        byStatus[st] = (byStatus[st] || 0) + 1;
        if (st === 'Closed') closed++;
        const p = tk.priority || 'Medium';
        if (byPriority[p] !== undefined) byPriority[p]++;
    }
    const statusOrder = ['Open', 'In_Progress', 'Pending_Customer', 'Paused', 'Resolved', 'Closed'];
    const statusParts = [];
    for (const key of statusOrder) {
        const c = byStatus[key] || 0;
        if (c > 0) statusParts.push(`${TICKET_STATUS_LABEL[key] || key} ${c}`);
    }
    for (const key of Object.keys(byStatus)) {
        if (!statusOrder.includes(key) && byStatus[key] > 0) {
            statusParts.push(`${key} ${byStatus[key]}`);
        }
    }
    const priParts = [];
    if (byPriority.Urgent) priParts.push(`紧急 ${byPriority.Urgent}`);
    if (byPriority.High) priParts.push(`高 ${byPriority.High}`);
    const medLow = (byPriority.Medium || 0) + (byPriority.Low || 0);
    if (medLow) priParts.push(`中/低 ${medLow}`);
    return {
        total: salesTickets.length,
        closed,
        open: salesTickets.length - closed,
        byStatus,
        byPriority,
        statusSummaryText: statusParts.join(' · ') || '—',
        prioritySummaryText: priParts.join(' · ') || '—',
    };
}

function summarizeIterationItems(items, emptyText, max = 3) {
    if (!Array.isArray(items) || items.length === 0) return emptyText;
    const head = items.slice(0, max).join('；');
    return items.length > max ? `${head} 等${items.length}项` : head;
}

/**
 * 获取项目进展 DTO（PRD 055 全景进度格式）
 * 分类统计：事件、待办、任务（按迭代拆分）、**工单**、风险提示、本周关键事件
 * 风险与停滞窗口：PRD 055 v1.1 §3.2.2（T−2W/T−4 工作日，`updated_at` 口径见 B2.4）
 */
export async function getProjectProgress(projectId, tenantId = null) {
    const project = await prisma.projects.findUnique({
        where: { id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
        select: {
            id: true,
            name: true,
            status: true,
            customer_id: true,
            members: true,
            created_at: true,
            owner_id: true,
            tenant_id: true,
        },
    });
    if (!project) return null;

    const projectOwnerId = project.owner_id != null ? Number(project.owner_id) : null;

    const customer = project.customer_id
        ? await prisma.customers.findUnique({ where: { id: project.customer_id, ...(tenantId ? { tenant_id: tenantId } : {}) }, select: { company_name: true, tenant_id: true } })
        : null;
    if (!customer) return null;

    const [projectEvents, todos, salesTickets] = await Promise.all([
        prisma.project_events.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, type: true, description: true, created_by: true, created_at: true },
            orderBy: { created_at: 'desc' },
        }),
        prisma.todos.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: {
                id: true,
                title: true,
                status: true,
                due_date: true,
                assigned_to: true,
                linked_rd_task_id: true,
                updated_at: true,
            },
        }),
        prisma.tickets.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: {
                id: true,
                title: true,
                status: true,
                priority: true,
                assigned_to: true,
                updated_at: true,
                resolution_due_at: true,
                first_response_due_at: true,
            },
        }),
    ]);

    const customerId = project.customer_id;
    let rdTasks = [];
    if (customerId) {
        const cid = String(customerId);
        const tenantSql = tenantId ? Prisma.sql`AND t.tenant_id = ${tenantId}` : Prisma.empty;
        const rawTasks = await prisma.$queryRaw`
            SELECT
              t.id, t.title, t.status, t.priority, t.assigned_to,
              t.due_date, t.iteration_id, t.task_no, t.updated_at, t.category,
              GREATEST(
                COALESCE(t.updated_at, t.created_at),
                COALESCE((SELECT MAX(c.updated_at) FROM rd_tasks c WHERE c.parent_id = t.id), t.created_at),
                COALESCE((SELECT MAX(f.created_at) FROM rd_task_followups f WHERE f.task_id = t.id), t.created_at)
              ) AS last_activity_at
            FROM rd_tasks t
            WHERE t.parent_id IS NULL
              ${tenantSql}
              AND (JSON_CONTAINS(COALESCE(t.customer_ids, JSON_ARRAY()), JSON_QUOTE(${cid}))
                   OR JSON_CONTAINS(COALESCE(t.customer_ids, JSON_ARRAY()), CAST(${customerId} AS JSON)))
        `;
        rdTasks = rawTasks.map(t => ({
            ...t,
            assigned_to: t.assigned_to != null ? Number(t.assigned_to) : null,
            task_no: t.task_no != null ? Number(t.task_no) : null,
        }));
    }

    const eventCount = projectEvents.length;
    const now = new Date();
    const tMinus2W = await nthWorkdayBefore(now, 2);
    const tMinus4W = await nthWorkdayBefore(now, 4);

    const todoStats = { total: todos.length, completed: 0 };
    for (const t of todos) {
        if (t.status === 'Completed') todoStats.completed++;
    }

    const taskStats = { total: rdTasks.length, completed: 0 };
    for (const t of rdTasks) {
        if (isTaskCompleted(t.status)) taskStats.completed++;
    }

    const iterationIds = [...new Set(rdTasks.map(t => t.iteration_id).filter(Boolean))];
    const iterations = iterationIds.length > 0
        ? await prisma.product_iterations.findMany({
            where: { id: { in: iterationIds }, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, name: true, status: true },
        })
        : [];
    const iterMap = Object.fromEntries(iterations.map(i => [i.id, i]));

    const iterationBreakdown = [];
    for (const iterId of iterationIds) {
        const iter = iterMap[iterId];
        const iterTasks = rdTasks.filter(t => t.iteration_id === iterId);
        const done = iterTasks.filter(t => isTaskCompleted(t.status)).length;
        iterationBreakdown.push({
            iterationId: iterId,
            iterationName: iter?.name || iterId,
            iterationStatus: iterationStatusLabel(iter?.status),
            iterationFinished: ITERATION_FINISHED_STATUSES.has(iter?.status),
            completed: done,
            total: iterTasks.length,
        });
    }
    iterationBreakdown.sort((a, b) => (a.iterationFinished ? 1 : 0) - (b.iterationFinished ? 1 : 0));

    const ticketStats = buildTicketStats(salesTickets);

    const assignedUserIds = [...new Set([
        ...todos.map(t => t.assigned_to).filter(Boolean),
        ...rdTasks.map(t => (t.assigned_to != null ? Number(t.assigned_to) : null)).filter(Boolean),
        ...salesTickets.map(t => t.assigned_to).filter(Boolean),
        ...(Number.isFinite(projectOwnerId) ? [projectOwnerId] : []),
    ])];
    const users = assignedUserIds.length > 0
        ? await prisma.users.findMany({
            where: { id: { in: assignedUserIds }, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, name: true },
        })
        : [];
    const userNameMap = Object.fromEntries(users.map(u => [u.id, u.name]));

    const riskItems = [];

    for (const tk of salesTickets) {
        const st = tk.status || 'Open';
        if (TICKET_RISK_EXCLUDED.has(st)) continue;
        const sla = tk.resolution_due_at || tk.first_response_due_at || null;
        const pri = tk.priority || 'Medium';
        const pr = TICKET_PRIORITY_RANK[pri] || 1;
        const assignee = tk.assigned_to != null ? Number(tk.assigned_to) : null;
        const mentionUserId = mentionUserIdForWorkItem(assignee, projectOwnerId);

        const ticketSL = TICKET_STATUS_LABEL[st] || st;

        if (sla && isSlaOverdueShanghai(sla)) {
            const days = slaOverdueCalendarDays(sla);
            riskItems.push({
                type: '工单',
                id: tk.id,
                idNum: tk.id,
                title: tk.title,
                reason: `超期 ${days} 天`,
                entity: 'ticket',
                kind: 'overdue',
                priorityRank: pr,
                statusLabel: ticketSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
            continue;
        }

        const updatedAt = tk.updated_at ? new Date(tk.updated_at) : null;
        if (pri === 'Urgent' && updatedAt && updatedAt < tMinus2W) {
            riskItems.push({
                type: '工单',
                id: tk.id,
                idNum: tk.id,
                title: tk.title,
                reason: `${staleDays(updatedAt)}天未更新`,
                entity: 'ticket',
                kind: 'stagnation',
                priorityRank: pr,
                statusLabel: ticketSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
        } else if (pri === 'High' && updatedAt && updatedAt < tMinus4W) {
            riskItems.push({
                type: '工单',
                id: tk.id,
                idNum: tk.id,
                title: tk.title,
                reason: `${staleDays(updatedAt)}天未更新`,
                entity: 'ticket',
                kind: 'stagnation',
                priorityRank: pr,
                statusLabel: ticketSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
        }
    }

    for (const t of todos) {
        if (t.status === 'Completed') continue;
        const assignee = t.assigned_to != null ? Number(t.assigned_to) : null;
        const mentionUserId = mentionUserIdForWorkItem(assignee, projectOwnerId);
        const todoSL = todoStatusLabel(t.status);

        if (t.due_date && isTodoDueOverdueShanghai(t.due_date)) {
            const overdueDays = todoOverdueCalendarDays(t.due_date);
            riskItems.push({
                type: '待办',
                id: t.id,
                idNum: t.id,
                title: t.title,
                reason: `超期 ${overdueDays} 天`,
                entity: 'todo',
                kind: 'overdue',
                priorityRank: 2,
                statusLabel: todoSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
            continue;
        }
        const uat = t.updated_at ? new Date(t.updated_at) : null;
        if (uat && uat < tMinus4W) {
            riskItems.push({
                type: '待办',
                id: t.id,
                idNum: t.id,
                title: t.title,
                reason: `${staleDays(uat)}天未更新`,
                entity: 'todo',
                kind: 'stagnation',
                priorityRank: 2,
                statusLabel: todoSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
        }
    }

    const unassignedCriticalHigh = rdTasks.filter(t =>
        !t.assigned_to && ['Critical', 'High'].includes(t.priority) && !isTaskCompleted(t.status)
    );
    for (const t of unassignedCriticalHigh) {
        const pr = t.priority === 'Critical' ? 4 : 3;
        riskItems.push({
            type: rdTaskTypeLabel(t.category),
            id: t.task_no ?? t.id,
            idNum: Number(t.task_no) || 0,
            title: stripTaskTitlePrefix(t.title),
            reason: '',
            entity: 'task',
            kind: 'unassigned',
            priorityRank: pr,
            statusLabel: rdTaskStatusLabel(t.status),
            assigneeUserId: null,
            mentionUserId: Number.isFinite(projectOwnerId) ? projectOwnerId : null,
        });
    }

    for (const t of rdTasks) {
        if (isTaskCompleted(t.status)) continue;
        const assignee = t.assigned_to != null ? Number(t.assigned_to) : null;
        const mentionUserId = mentionUserIdForWorkItem(assignee, projectOwnerId);
        const pr = t.priority === 'Critical' ? 4 : t.priority === 'High' ? 3 : t.priority === 'Medium' ? 2 : 1;
        const typeLabel = rdTaskTypeLabel(t.category);
        const cleanTitle = stripTaskTitlePrefix(t.title);
        const taskSL = rdTaskStatusLabel(t.status);

        if (t.due_date && shanghaiDateKey(t.due_date) < shanghaiDateKey(now)) {
            const dueMs = new Date(t.due_date).getTime();
            const overdueDays = Math.max(1, Math.ceil((now.getTime() - dueMs) / 86400000));
            riskItems.push({
                type: typeLabel,
                id: t.task_no ?? t.id,
                idNum: Number(t.task_no) || 0,
                title: cleanTitle,
                reason: `超期 ${overdueDays} 天`,
                entity: 'task',
                kind: 'overdue',
                priorityRank: pr,
                statusLabel: taskSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
            continue;
        }

        const lastActive = t.last_activity_at ? new Date(t.last_activity_at) : (t.updated_at ? new Date(t.updated_at) : null);
        if (t.priority === 'Critical' && lastActive && lastActive < tMinus2W) {
            riskItems.push({
                type: typeLabel,
                id: t.task_no ?? t.id,
                idNum: Number(t.task_no) || 0,
                title: cleanTitle,
                reason: `${staleDays(lastActive)}天未更新`,
                entity: 'task',
                kind: 'stagnation',
                priorityRank: pr,
                statusLabel: taskSL,
                assigneeUserId: Number.isFinite(assignee) ? assignee : null,
                mentionUserId,
            });
        }
    }

    const sortedRisks = sortAndTruncateRisks(riskItems, 24);

    const keyEvents = [];
    const milestoneEvents = projectEvents.filter(e => e.type === 'Milestone');
    for (const e of milestoneEvents) {
        const evtDate = new Date(e.created_at);
        const desc = (e.description || '').replace(/<[^>]*>/g, '').slice(0, 60);
        keyEvents.push({
            date: evtDate.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' }),
            title: desc || '里程碑事件',
            userName: e.created_by || null,
        });
    }

    return {
        projectId: project.id,
        projectName: project.name,
        status: project.status,
        customerName: customer?.company_name || null,
        projectOwnerId: Number.isFinite(projectOwnerId) ? projectOwnerId : null,
        eventCount,
        todoStats,
        taskStats,
        ticketStats,
        iterationBreakdown,
        riskItems: sortedRisks,
        keyEvents,
        userNameMap,
    };
}

/**
 * 获取项目完成通知所需的完整数据（PRD 055-3 丰富卡片）
 * 包含：待办明细、迭代交付、里程碑事件、交付物/附件
 */
export async function getProjectCompleteData(projectId, tenantId = null) {
    const project = await prisma.projects.findUnique({
        where: { id: projectId },
        select: {
            id: true, name: true, status: true, customer_id: true,
            delivery_status: true, start_date: true, end_date: true,
            tenant_id: true,
        },
    });
    if (!project) return null;
    if (tenantId && project.tenant_id && String(project.tenant_id) !== String(tenantId)) return null;

    const customer = project.customer_id
        ? await prisma.customers.findUnique({ where: { id: project.customer_id }, select: { company_name: true, tenant_id: true } })
        : null;
    if (tenantId && customer?.tenant_id && String(customer.tenant_id) !== String(tenantId)) return null;

    const [todos, projectEvents, deliveryOutputs, deliveryAttachments] = await Promise.all([
        prisma.todos.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, title: true, status: true, due_date: true, assigned_to: true },
            orderBy: { id: 'asc' },
        }),
        prisma.project_events.findMany({
            where: { project_id: projectId, type: 'Milestone', ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, description: true, created_by: true, created_at: true },
            orderBy: { created_at: 'desc' },
        }),
        prisma.project_delivery_phase_outputs.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, stage: true, output_key: true, content_text: true },
            orderBy: { id: 'asc' },
        }),
        prisma.project_delivery_phase_attachments.findMany({
            where: { project_id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, stage: true, name: true, file_type: true },
            orderBy: { id: 'asc' },
        }),
    ]);

    const customerId = project.customer_id;
    let rdTasks = [];
    if (customerId) {
        const cid = String(customerId);
        const tenantSql = tenantId ? Prisma.sql`AND tenant_id = ${tenantId}` : Prisma.empty;
        const rawTasks = await prisma.$queryRaw`
            SELECT id, title, status, priority, assigned_to, due_date, iteration_id, task_no
            FROM rd_tasks
            WHERE parent_id IS NULL
              ${tenantSql}
              AND (JSON_CONTAINS(COALESCE(customer_ids, JSON_ARRAY()), JSON_QUOTE(${cid}))
                   OR JSON_CONTAINS(COALESCE(customer_ids, JSON_ARRAY()), CAST(${customerId} AS JSON)))
        `;
        rdTasks = rawTasks.map(t => ({
            ...t,
            assigned_to: t.assigned_to != null ? Number(t.assigned_to) : null,
            task_no: t.task_no != null ? Number(t.task_no) : null,
        }));
    }

    const iterationIds = [...new Set(rdTasks.map(t => t.iteration_id).filter(Boolean))];
    const iterations = iterationIds.length > 0
        ? await prisma.product_iterations.findMany({
            where: { id: { in: iterationIds }, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, name: true, version: true, status: true },
        })
        : [];

    const assignedUserIds = [...new Set([
        ...todos.map(t => t.assigned_to).filter(Boolean),
        ...rdTasks.map(t => t.assigned_to).filter(Boolean),
    ])];
    const users = assignedUserIds.length > 0
        ? await prisma.users.findMany({
            where: { id: { in: assignedUserIds }, ...(tenantId ? { tenant_id: tenantId } : {}) },
            select: { id: true, name: true },
        })
        : [];
    const userNameMap = Object.fromEntries(users.map(u => [u.id, u.name]));

    const todoDetails = todos.map(t => ({
        id: t.id,
        title: t.title,
        completed: t.status === 'Completed',
        assignee: userNameMap[t.assigned_to] || null,
    }));

    const _iterNameMap = Object.fromEntries(iterations.map(i => [i.id, i]));
    const iterationDelivery = iterations.map(iter => {
        const iterTasks = rdTasks.filter(t => t.iteration_id === iter.id);
        const done = iterTasks.filter(t => isTaskCompleted(t.status)).length;
        return {
            iterationName: iter.name,
            version: iter.version || null,
            status: iter.status,
            completed: done,
            total: iterTasks.length,
        };
    });

    const milestoneEvents = projectEvents.map(e => {
        const desc = (e.description || '').replace(/<[^>]*>/g, '').slice(0, 80);
        return {
            id: e.id,
            date: new Date(e.created_at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' }),
            title: desc || '里程碑事件',
            userName: e.created_by || null,
        };
    });

    const deliverables = [];
    for (const o of deliveryOutputs) {
        const label = o.output_key.replace(/_/g, ' ');
        deliverables.push(`${label}（${o.stage}）`);
    }
    for (const a of deliveryAttachments) {
        deliverables.push(a.name);
    }

    const todoStats = { total: todos.length, completed: todos.filter(t => t.status === 'Completed').length };
    const taskStats = { total: rdTasks.length, completed: rdTasks.filter(t => isTaskCompleted(t.status)).length };

    return {
        projectId: project.id,
        projectName: project.name,
        customerName: customer?.company_name || null,
        deliveryStatus: project.delivery_status,
        todoDetails,
        todoStats,
        taskStats,
        iterationDelivery,
        milestoneEvents,
        deliverables,
        rdTasks: rdTasks.map(t => ({
            id: t.id,
            taskNo: t.task_no,
            title: t.title,
            completed: isTaskCompleted(t.status),
            assignee: userNameMap[t.assigned_to] || null,
        })),
    };
}

// ─── 迭代维度（PRD 057） ───

/**
 * 获取迭代进度 DTO（仅顶层任务，排除子任务）
 * @param {string} iterationId
 * @returns {Promise<Object|null>} IterationProgressDTO
 */
export async function getIterationProgress(iterationId, tenantId = null) {
    const iteration = await prisma.product_iterations.findUnique({
        where: { id: iterationId },
        select: {
            id: true,
            name: true,
            status: true,
            in_progress_at: true,
            project_id: true,
            tenant_id: true,
        },
    });
    if (!iteration) return null;
    if (tenantId && iteration.tenant_id && String(iteration.tenant_id) !== String(tenantId)) return null;

    const tasks = await prisma.rd_tasks.findMany({
        where: {
            iteration_id: iterationId,
            parent_id: null,
            ...(tenantId ? { tenant_id: tenantId } : {}),
        },
        select: { id: true, status: true, priority: true, title: true, assigned_to: true, task_no: true },
    });

    const latestRelease = await prisma.release_history.findFirst({
        where: { iteration_id: iterationId, ...(tenantId ? { tenant_id: tenantId } : {}) },
        orderBy: [{ release_date: 'desc' }, { created_at: 'desc' }],
        include: {
            release_documents: {
                select: { name: true },
                orderBy: { created_at: 'desc' },
                take: 5,
            },
        },
    });

    const COMPLETED = ['Closed', 'Online', 'Deployed', 'Tested'];
    const IN_PROGRESS = ['InProgress', 'ReadyForTest', 'Testing', 'TestFailed', 'Developing', 'Developed', 'Ready for Testing', 'Test Failed'];
    const BLOCKED = ['Suspended', 'Rejected', 'On Hold'];

    const statusCounts = { completed: 0, inProgress: 0, pending: 0, blocked: 0 };
    for (const t of tasks) {
        const s = t.status || '';
        if (COMPLETED.includes(s)) statusCounts.completed++;
        else if (IN_PROGRESS.includes(s)) statusCounts.inProgress++;
        else if (BLOCKED.includes(s)) statusCounts.blocked++;
        else statusCounts.pending++;
    }

    const taskLines = tasks.map((task) => {
        const no = task.task_no != null ? `#${task.task_no}` : `#${task.id}`;
        return `${no} ${task.title || '未命名任务'}`;
    });
    const deliverableLines = (latestRelease?.release_documents || [])
        .map((doc) => doc?.name)
        .filter(Boolean);

    return {
        iterationId: iteration.id,
        iterationName: iteration.name,
        status: iteration.status,
        inProgressAt: iteration.in_progress_at,
        projectId: iteration.project_id,
        totalTasks: tasks.length,
        completedTasks: statusCounts.completed,
        inProgressTasks: statusCounts.inProgress,
        pendingTasks: statusCounts.pending,
        blockedTasks: statusCounts.blocked,
        tasks,
        taskSummary: summarizeIterationItems(taskLines, tasks.length > 0 ? `${tasks.length} 项` : '暂无任务'),
        deliverableSummary: summarizeIterationItems(deliverableLines, '暂无交付物'),
        latestReleaseVersion: latestRelease?.version || null,
    };
}

// ─── 个人维度（PRD 056） ───

const RD_TASK_COMPLETED = ['Closed', 'Online', 'Deployed', 'Tested'];

/**
 * 获取用户今日待办摘要 DTO（PRD 056 增强版）
 * 包含：任务编号/项目名/迭代名/跳转链接、阻塞信息、今日日程、迭代截止日
 */
export async function getPersonalDailySummary(userId, tenantId = null) {
    const safeTenantId = tenantId
        ? requireTenantId(tenantId, 'getPersonalDailySummary')
        : requireTenantId(await resolveTenantIdFromUserId(userId), 'getPersonalDailySummary');

    const user = await prisma.users.findUnique({
        where: { id: userId, tenant_id: safeTenantId },
        select: { id: true, name: true, email: true },
    });
    if (!user) return null;

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';

    const myTasks = await prisma.rd_tasks.findMany({
        where: {
            assigned_to: userId,
            tenant_id: safeTenantId,
            status: { notIn: RD_TASK_COMPLETED },
        },
        select: {
            id: true, title: true, status: true, priority: true,
            iteration_id: true, project_id: true, due_date: true,
            task_no: true, blocked_by_task_id: true, blocker_reason: true,
        },
        orderBy: [{ priority: 'asc' }, { due_date: 'asc' }],
        take: 20,
    });

    // --- Resolve blocker tasks ---
    const blockerIds = [...new Set(myTasks.map(t => t.blocked_by_task_id).filter(Boolean))];
    const blockerTaskMap = new Map();
    if (blockerIds.length > 0) {
        const blockers = await prisma.rd_tasks.findMany({
            where: { id: { in: blockerIds }, tenant_id: safeTenantId },
            select: { id: true, title: true, task_no: true, project_id: true, status: true },
        });
        for (const b of blockers) blockerTaskMap.set(b.id, b);
    }

    // --- Resolve rd_projects names ---
    const rdProjectIds = [...new Set([
        ...myTasks.map(t => t.project_id),
        ...[...blockerTaskMap.values()].map(b => b.project_id),
    ].filter(Boolean))];
    const rdProjectNameMap = new Map();
    if (rdProjectIds.length > 0) {
        const rdProjects = await prisma.rd_projects.findMany({
            where: { id: { in: rdProjectIds }, tenant_id: safeTenantId },
            select: { id: true, name: true },
        });
        for (const p of rdProjects) rdProjectNameMap.set(p.id, p.name);
    }

    // --- Resolve iterations: tasks + member_ids + created_by ---
    const allUserTaskIters = await prisma.rd_tasks.findMany({
        where: { assigned_to: userId, iteration_id: { not: null }, tenant_id: safeTenantId },
        select: { iteration_id: true },
        distinct: ['iteration_id'],
    });
    const taskIterationIds = new Set(allUserTaskIters.map(t => t.iteration_id));

    const allInProgressIters = await prisma.product_iterations.findMany({
        where: { status: 'InProgress', tenant_id: safeTenantId },
        select: { id: true, name: true, end_date: true, start_date: true, in_progress_at: true, status: true, member_ids: true, created_by: true },
    });

    const iterationMap = new Map();
    const iterationDigests = [];

    for (const iter of allInProgressIters) {
        const isMember = (() => {
            try {
                const arr = Array.isArray(iter.member_ids) ? iter.member_ids : (typeof iter.member_ids === 'string' ? JSON.parse(iter.member_ids) : []);
                return Array.isArray(arr) && arr.some(m => parseInt(m) === userId);
            } catch { return false; }
        })();
        const isOwner = iter.created_by && parseInt(iter.created_by) === userId;
        const hasTask = taskIterationIds.has(iter.id);

        if (isMember || isOwner || hasTask) {
            iterationMap.set(iter.id, iter);
        }
    }

    for (const [iterId, iter] of iterationMap) {
        const progress = await getIterationProgress(iterId, safeTenantId);
        if (!progress) continue;
        const rate = progress.totalTasks > 0
            ? Math.round((progress.completedTasks / progress.totalTasks) * 100) : 0;
        const dayIndex = iter.in_progress_at
            ? Math.max(1, Math.ceil((Date.now() - new Date(iter.in_progress_at).getTime()) / 86400000))
            : null;
        iterationDigests.push({
            iterationId: progress.iterationId || iterId,
            name: progress.iterationName || iter.name || iterId,
            rate,
            endDate: iter.end_date ? new Date(iter.end_date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' }) : null,
            dayIndex,
        });
    }

    // --- Build todayTodos with enriched fields ---
    const now = new Date();
    const todayTodos = myTasks.map(t => {
        const taskNo = t.task_no != null ? Number(t.task_no) : null;
        const projectName = rdProjectNameMap.get(t.project_id) || null;
        const iter = iterationMap.get(t.iteration_id);
        const iterationName = iter?.name || null;
        const overdueDays = (t.due_date && new Date(t.due_date) < now)
            ? Math.ceil((now - new Date(t.due_date)) / 86400000) : 0;

        const blocker = t.blocked_by_task_id ? blockerTaskMap.get(t.blocked_by_task_id) : null;
        let blockerInfo = null;
        if (blocker && !RD_TASK_COMPLETED.includes(blocker.status)) {
            const blockerProjectName = rdProjectNameMap.get(blocker.project_id) || null;
            const isCrossProject = blocker.project_id && blocker.project_id !== t.project_id;
            blockerInfo = {
                title: blocker.title,
                taskNo: blocker.task_no != null ? Number(blocker.task_no) : null,
                reason: t.blocker_reason || null,
                projectName: blockerProjectName,
                crossProject: isCrossProject,
            };
        }

        return {
            id: t.id,
            title: t.title,
            priority: t.priority,
            status: t.status,
            dueDate: t.due_date,
            taskNo,
            projectName,
            iterationName,
            taskUrl: t.project_id ? `${appUrl}/rd-projects/${t.project_id}/tasks/${t.id}` : null,
            overdueDays,
            blockerInfo,
        };
    });

    // --- Risk items: overdue + blocked ---
    const riskItems = [];
    for (const t of todayTodos) {
        if (t.overdueDays > 0) {
            const iterCtx = t.iterationName ? ` → 影响 ${t.iterationName}` : '';
            riskItems.push({
                title: `#${t.taskNo || '-'} ${t.title}`,
                reason: `超期 ${t.overdueDays} 天${iterCtx}`,
                priority: t.priority,
            });
        }
        if (t.blockerInfo) {
            const crossNote = t.blockerInfo.crossProject ? `（跨项目：${t.blockerInfo.projectName}）` : '';
            const blockerLabel = t.blockerInfo.taskNo ? `#${t.blockerInfo.taskNo}` : '';
            riskItems.push({
                title: `#${t.taskNo || '-'} ${t.title}`,
                reason: `被 ${blockerLabel} ${t.blockerInfo.title} 阻塞${crossNote}`,
                priority: t.priority,
            });
        }
    }

    // --- Today's schedule events (from sales projects via todos) ---
    const userTodos = await prisma.todos.findMany({
        where: { assigned_to: userId, tenant_id: safeTenantId },
        select: { project_id: true },
    });
    const salesProjectIds = [...new Set(userTodos.map(t => t.project_id).filter(Boolean))];

    let todayScheduleEvents = [];
    if (salesProjectIds.length > 0) {
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const todayEnd = new Date(todayStart.getTime() + 86400000);
        const scheduleEvents = await prisma.project_schedule_events.findMany({
            where: {
                project_id: { in: salesProjectIds },
                tenant_id: safeTenantId,
                start_date: { lte: todayEnd },
                OR: [
                    { end_date: { gte: todayStart } },
                    { end_date: null },
                ],
            },
            select: { id: true, title: true, type: true, start_date: true, project_id: true },
            orderBy: { start_date: 'asc' },
            take: 10,
        });

        const salesProjectNameMap = new Map();
        if (scheduleEvents.length > 0) {
            const spIds = [...new Set(scheduleEvents.map(e => e.project_id))];
            const salesProjects = await prisma.projects.findMany({
                where: { id: { in: spIds }, tenant_id: safeTenantId },
                select: { id: true, name: true },
            });
            for (const p of salesProjects) salesProjectNameMap.set(p.id, p.name);
        }

        todayScheduleEvents = scheduleEvents.map(e => {
            const d = new Date(e.start_date);
            const hh = String(d.getHours()).padStart(2, '0');
            const mm = String(d.getMinutes()).padStart(2, '0');
            const startTime = (hh !== '00' || mm !== '00') ? `${hh}:${mm}` : '';
            return {
                id: e.id,
                title: e.title,
                type: e.type,
                startTime,
                startDate: d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' }),
                projectName: salesProjectNameMap.get(e.project_id) || null,
            };
        });
    }

    return {
        userId: user.id,
        userName: user.name,
        todayTodos,
        iterationDigests,
        riskItems,
        todayScheduleEvents,
    };
}

export default {
    getProjectProgress,
    getProjectCompleteData,
    getIterationProgress,
    getPersonalDailySummary,
};
