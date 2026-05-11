/**
 * AI 周报结构化 Context（PRD 055 v1.2 §3.2）— 聚合层，供 Prompt / LLM 使用。
 * 迭代燃尽等 057 对齐数据后续可挂 burndownSnapshots。
 */

import prisma from '../../utils/prisma.js';
import { getProjectProgress } from './feishu.automation-query.service.js';
import { getProjectWeeklyReportWindow } from './feishu.project-weekly-ai.window.js';

const TICKET_DONE = ['Resolved', 'Closed'];

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * @param {number} projectId
 * @param {string|null} tenantId
 * @param {Date} [anchor]
 * @returns {Promise<object|null>}
 */
export async function buildProjectWeeklyAiContext(projectId, tenantId, anchor = new Date()) {
    const win = getProjectWeeklyReportWindow(anchor);
    const { windowStart, windowEndEffective } = win;

    const project = await prisma.projects.findUnique({
        where: { id: projectId, tenant_id: tenantId },
        select: { id: true, name: true, customer_id: true, owner_id: true },
    });
    if (!project) return null;

    const customer = project.customer_id
        ? await prisma.customers.findUnique({
            where: { id: project.customer_id, tenant_id: tenantId },
            select: { company_name: true },
        })
        : null;

    const customerId = project.customer_id;

    const [todosCompleted, todosTouched, projectEventsInWindow, ticketsNew, ticketsResolved, snapshot] = await Promise.all([
        prisma.todos.findMany({
            where: {
                project_id: projectId,
                tenant_id: tenantId,
                status: 'Completed',
                updated_at: { gte: windowStart, lte: windowEndEffective },
            },
            select: { id: true, title: true, assigned_to: true, updated_at: true },
            orderBy: { updated_at: 'desc' },
            take: 80,
        }),
        prisma.todos.findMany({
            where: {
                project_id: projectId,
                tenant_id: tenantId,
                status: { not: 'Completed' },
                updated_at: { gte: windowStart, lte: windowEndEffective },
            },
            select: { id: true, title: true, status: true, assigned_to: true, due_date: true, updated_at: true },
            orderBy: { updated_at: 'desc' },
            take: 40,
        }),
        prisma.project_events.findMany({
            where: {
                project_id: projectId,
                tenant_id: tenantId,
                created_at: { gte: windowStart, lte: windowEndEffective },
            },
            select: { id: true, type: true, description: true, created_at: true },
            orderBy: { created_at: 'desc' },
            take: 50,
        }),
        prisma.tickets.findMany({
            where: {
                project_id: projectId,
                tenant_id: tenantId,
                created_at: { gte: windowStart, lte: windowEndEffective },
            },
            select: { id: true, title: true, status: true, priority: true, assigned_to: true, created_at: true },
            orderBy: { created_at: 'desc' },
            take: 80,
        }),
        prisma.tickets.findMany({
            where: {
                project_id: projectId,
                tenant_id: tenantId,
                status: { in: TICKET_DONE },
                updated_at: { gte: windowStart, lte: windowEndEffective },
            },
            select: { id: true, title: true, status: true, priority: true, assigned_to: true, updated_at: true },
            orderBy: { updated_at: 'desc' },
            take: 80,
        }),
        getProjectProgress(projectId, tenantId),
    ]);

    let rdTasksTouched = [];
    if (customerId) {
        const cid = String(customerId);
        rdTasksTouched = await prisma.$queryRaw`
            SELECT t.id, t.title, t.status, t.priority, t.assigned_to, t.iteration_id, t.task_no, t.updated_at,
              GREATEST(
                COALESCE(t.updated_at, t.created_at),
                COALESCE((SELECT MAX(c.updated_at) FROM rd_tasks c WHERE c.parent_id = t.id), t.created_at),
                COALESCE((SELECT MAX(f.created_at) FROM rd_task_followups f WHERE f.task_id = t.id), t.created_at)
              ) AS last_activity_at
            FROM rd_tasks t
            WHERE t.parent_id IS NULL
              AND (
                t.updated_at >= ${windowStart} AND t.updated_at <= ${windowEndEffective}
                OR EXISTS (SELECT 1 FROM rd_tasks c WHERE c.parent_id = t.id AND c.updated_at >= ${windowStart} AND c.updated_at <= ${windowEndEffective})
                OR EXISTS (SELECT 1 FROM rd_task_followups f WHERE f.task_id = t.id AND f.created_at >= ${windowStart} AND f.created_at <= ${windowEndEffective})
              )
              AND (
                JSON_CONTAINS(COALESCE(t.customer_ids, JSON_ARRAY()), JSON_QUOTE(${cid}))
                OR JSON_CONTAINS(COALESCE(t.customer_ids, JSON_ARRAY()), CAST(${customerId} AS JSON))
              )
            ORDER BY last_activity_at DESC
            LIMIT 80
        `;
        rdTasksTouched = rdTasksTouched.map(t => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            assigned_to: t.assigned_to != null ? Number(t.assigned_to) : null,
            iteration_id: t.iteration_id,
            task_no: t.task_no != null ? Number(t.task_no) : null,
            updated_at: t.updated_at,
        }));
    }

    const iterationIds = [...new Set(rdTasksTouched.map(t => t.iteration_id).filter(Boolean))];

    return {
        meta: {
            timezone: 'Asia/Shanghai',
            anchorAt: anchor.toISOString(),
            windowStart: win.windowStart.toISOString(),
            windowEndOfficial: win.windowEndOfficial.toISOString(),
            windowEndEffective: win.windowEndEffective.toISOString(),
            fridayYmd: win.fridayYmd,
            saturdayYmd: win.saturdayYmd,
        },
        project: {
            id: project.id,
            name: project.name,
            customerName: customer?.company_name || null,
            ownerId: project.owner_id != null ? Number(project.owner_id) : null,
        },
        /** 当前全景与风险（与 v1.1 进展卡片同源口径，供叙事与校验引用） */
        progressSnapshot: snapshot,
        windowActivity: {
            todosCompleted,
            todosUpdatedNonCompleted: todosTouched,
            projectEvents: projectEventsInWindow,
            ticketsNew,
            ticketsResolvedOrClosedInWindow: ticketsResolved,
            rdTasksUpdated: rdTasksTouched,
        },
        /** 占位：与 057 燃尽/看板同源数据对接后填充 */
        iterationBurndown: [],
        iterationIdsInWindow: iterationIds,
    };
}
