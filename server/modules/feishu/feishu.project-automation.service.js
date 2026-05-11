/**
 * 飞书项目自动化推送服务（PRD 055）
 *
 * 功能：
 *   F055-1：项目进入「进行中」或产生首个工作项时自动建群
 *   F055-2：工作日 9:30 项目进展推送（间隔 1/3/5 工作日，可配置）
 *   F055-3：项目完成时一次性通知
 */

import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import { isProjectAutomationEnabled, getProjectProgressInterval, getProjectProgressTemplateId, getProjectStartTemplateId } from './feishu.automation.config.service.js';
import { findActiveProjectBindings, findProjectBinding } from './feishu.binding.service.js';
import { createProjectGroup } from './feishu.automation-group.service.js';
import { getProjectProgress, getProjectCompleteData } from './feishu.automation-query.service.js';
import { hasBeenPushed, markPushed, ENTITY_TYPES, PUSH_KINDS } from './feishu.push-state.service.js';
import { workdayIndexSince } from './feishu.holiday.service.js';
import { buildProjectProgressCard, buildProjectCompleteCard, buildProjectStartCard } from './feishu.card-templates.js';
import { inviteProgressMentionOpenIds, prepareProgressMentionContext } from './feishu.project-progress-send.helper.js';
import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const logger = createFeishuLogger('feishu-project-automation');
// Cron: scheduleCron('0 9 * * 1-5', ...) - 工作日 9:30 项目进展推送

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * 触发项目建群（可在项目状态变更时调用）
 * @param {number} projectId
 * @param {{ projectName: string, memberUserIds?: number[], createdBy?: number }} opts
 */
export async function triggerProjectGroupCreation(projectId, opts = {}, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.project-automation.triggerProjectGroupCreation');
    if (!(await isProjectAutomationEnabled(safeTenantId))) {
        logger.info(`[PROJECT_AUTO] 项目自动化已关闭，跳过建群 project=${projectId}`);
        return null;
    }

    const groupResult = await createProjectGroup({
        projectId,
        projectName: opts.projectName || `项目-${projectId}`,
        memberUserIds: opts.memberUserIds,
        createdBy: opts.createdBy,
    }, safeTenantId);

    if (groupResult?.chatId && groupResult.isNew) {
        try {
            const project = await prisma.projects.findUnique({
                where: { id: projectId },
                select: {
                    id: true, name: true, status: true, delivery_status: true,
                    start_date: true, end_date: true, members: true, customer_id: true,
                    tenant_id: true,
                },
            });
            if (project) {
                if (project.tenant_id && String(project.tenant_id) !== String(safeTenantId)) {
                    return null;
                }
                const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
                const fmt = d => d ? new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' }) : null;

                const customer = project.customer_id
                    ? await prisma.customers.findUnique({
                        where: { id: project.customer_id },
                        select: { company_name: true, short_name: true, tenant_id: true }
                    })
                    : null;
                if (customer?.tenant_id && String(customer.tenant_id) !== String(safeTenantId)) {
                    return null;
                }

                let memberIds = [];
                try { memberIds = Array.isArray(project.members) ? project.members : JSON.parse(project.members || '[]'); } catch { /* ignore */ }
                const memberUsers = memberIds.length > 0
                    ? await prisma.users.findMany({
                        where: {
                            id: { in: memberIds.map(Number).filter(n => !isNaN(n)) },
                            tenant_id: safeTenantId
                        },
                        select: { id: true, name: true }
                    })
                    : [];
                const memberNames = memberUsers.map(u => u.name);

                let ownerName = null;
                if (opts.createdBy) {
                    const owner = await prisma.users.findUnique({
                        where: { id: Number(opts.createdBy) },
                        select: { name: true }
                    });
                    ownerName = owner?.name || null;
                }

                const todoCount = await prisma.todos.count({
                    where: { project_id: projectId, status: { not: 'Completed' }, tenant_id: safeTenantId }
                });
                const eventCount = await prisma.project_schedule_events.count({
                    where: { project_id: projectId, tenant_id: safeTenantId }
                });

                const { buildProjectStartCard: _buildCard } = await import('./feishu.card-templates.js');
                const startTemplateId = await getProjectStartTemplateId(safeTenantId);
                const card = buildProjectStartCard({
                    projectName: project.name,
                    customerName: customer?.short_name || customer?.company_name || '-',
                    ownerName,
                    memberNames,
                    startDate: fmt(project.start_date),
                    endDate: fmt(project.end_date),
                    status: project.delivery_status || project.status || '-',
                    todoCount,
                    eventCount,
                    projectUrl: `${appUrl}/projects/${projectId}`,
                }, startTemplateId);
                await feishuClient.sendAdvancedMessage(groupResult.chatId, card);
                logger.info(`[PROJECT_AUTO] 已发送项目启动卡片 project=${projectId} chat=${groupResult.chatId}`);
            }
        } catch (err) {
            logger.warn(`[PROJECT_AUTO] 项目启动卡片发送失败 project=${projectId}`, err?.message);
        }
    }

    return groupResult;
}

/**
 * 定时推送入口：遍历所有启用自动化的项目绑定，按间隔推送进展
 * 由 cronJobs.js 在 9:30 调用
 */
const runProjectProgressPushForTenant = async (tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'feishu.project-automation.runProjectProgressPushForTenant');
    const bindings = await findActiveProjectBindings(safeTenantId);
    if (bindings.length === 0) return;

    const interval = await getProjectProgressInterval(safeTenantId);
    const templateId = await getProjectProgressTemplateId(safeTenantId);
    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';

    for (const binding of bindings) {
        try {
            const progress = await getProjectProgress(binding.project_id, safeTenantId);
            if (!progress) {
                logger.info(`[PROJECT_AUTO] 跳过 project=${binding.project_id}：无进展数据`);
                continue;
            }

            const createdAt = binding.created_at || new Date();
            const rawDayIndex = await workdayIndexSince(createdAt);
            const dayIndex = Math.max(rawDayIndex, 1);

            if (interval > 1 && dayIndex % interval !== 0 && dayIndex !== 1) {
                logger.info(`[PROJECT_AUTO] 跳过 project=${binding.project_id}：间隔未到 day=${dayIndex} interval=${interval}`);
                continue;
            }

            const slotKey = `day-${dayIndex}`;
            if (await hasBeenPushed(ENTITY_TYPES.PROJECT, String(binding.project_id), PUSH_KINDS.PROJECT_PROGRESS, slotKey)) {
                continue;
            }

            const payload = {
                ...progress,
                dayIndex,
                projectUrl: `${appUrl}/projects/${progress.projectId}`,
            };
            const meta = await prepareProgressMentionContext(payload);
            await inviteProgressMentionOpenIds(binding.feishu_group_id, meta.feishuUserIds);
            const card = buildProjectProgressCard({
                ...payload,
                mentionOpenIdByUserId: meta.mentionOpenIdByUserId,
                mentionDisplayNameByUserId: meta.mentionDisplayNameByUserId,
            }, templateId);

            await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);

            const totalAll = (progress.todoStats?.total || 0) + (progress.taskStats?.total || 0);
            const doneAll = (progress.todoStats?.completed || 0) + (progress.taskStats?.completed || 0);
            await markPushed({
                entityType: ENTITY_TYPES.PROJECT,
                entityId: String(binding.project_id),
                pushKind: PUSH_KINDS.PROJECT_PROGRESS,
                slotKey,
                metadata: { dayIndex, rate: totalAll > 0 ? Math.round((doneAll / totalAll) * 100) : 0 },
            });

            logger.info(`[PROJECT_AUTO] 已推送进展 project=${binding.project_id} day=${dayIndex}`);
        } catch (err) {
            logger.error(`[PROJECT_AUTO] 推送失败 project=${binding.project_id}`, err);
        }
    }
};

/**
 * 定时推送入口：遍历所有启用自动化的项目绑定，按间隔推送进展
 * 由 cronJobs.js 在 9:30 槽位调用
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 */
export async function runProjectProgressPush(targetTenantId = null) {
    if (!(await isProjectAutomationEnabled(targetTenantId))) {
        logger.info('[PROJECT_AUTO] 项目自动化已关闭，跳过 9:30 进展推送');
        return;
    }
    const rows = targetTenantId
        ? [{ tenant_id: targetTenantId }]
        : await prisma.project_feishu_groups.findMany({
            where: { automation_enabled: true, tenant_id: { not: null } },
            select: { tenant_id: true },
            distinct: ['tenant_id']
        });
    for (const row of rows) {
        if (!row?.tenant_id) continue;
        try {
            await runProjectProgressPushForTenant(String(row.tenant_id));
        } catch (err) {
            logger.error(`[PROJECT_AUTO] 租户推送失败 tenant=${row.tenant_id}`, err);
        }
    }
}

/**
 * 项目完成通知（在项目状态变为完成时调用）
 * @param {number} projectId
 */
export async function notifyProjectComplete(projectId, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.project-automation.notifyProjectComplete');
    if (!(await isProjectAutomationEnabled(safeTenantId))) return;

    const binding = await findProjectBinding(projectId, safeTenantId);
    if (!binding?.automation_enabled) return;

    const pushKind = PUSH_KINDS.PROJECT_COMPLETE;
    if (await hasBeenPushed(ENTITY_TYPES.PROJECT, String(projectId), pushKind, 'done')) {
        logger.info(`[PROJECT_AUTO] 已推送过完成通知，跳过 project=${projectId}`);
        return;
    }

    try {
        const completeData = await getProjectCompleteData(projectId, safeTenantId);
        if (!completeData) return;

        const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
        const card = buildProjectCompleteCard({
            ...completeData,
            completedAt: new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }),
            projectUrl: `${appUrl}/projects/${completeData.projectId}`,
        });

        await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);

        await markPushed({
            entityType: ENTITY_TYPES.PROJECT,
            entityId: String(projectId),
            pushKind,
            slotKey: 'done',
        });

        logger.info(`[PROJECT_AUTO] 已推送完成通知 project=${projectId}`);
    } catch (err) {
        logger.error(`[PROJECT_AUTO] 完成通知推送失败 project=${projectId}`, err);
    }
}

/**
 * 手动推送项目进展到飞书群（不受间隔/幂等限制）
 * @param {number} projectId
 * @returns {Promise<{success: boolean, message: string, progress?: Object}>}
 */
export async function pushProjectProgressNow(projectId, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.project-automation.pushProjectProgressNow');
    const binding = await findProjectBinding(projectId, safeTenantId);
    if (!binding) {
        return { success: false, message: '该项目未绑定飞书群' };
    }
    if (!binding.automation_enabled) {
        return { success: false, message: '该项目自动化推送未开启' };
    }

    const progress = await getProjectProgress(projectId, safeTenantId);
    if (!progress) {
        return { success: false, message: '无法获取项目进展数据' };
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const templateId = await getProjectProgressTemplateId(safeTenantId);
    const createdAt = binding.created_at || new Date();
    const dayIndex = await workdayIndexSince(createdAt);

    const payload = {
        ...progress,
        dayIndex: dayIndex > 0 ? dayIndex : 1,
        projectUrl: `${appUrl}/projects/${progress.projectId}`,
    };
    const meta = await prepareProgressMentionContext(payload);
    await inviteProgressMentionOpenIds(binding.feishu_group_id, meta.feishuUserIds);
    const card = buildProjectProgressCard({
        ...payload,
        mentionOpenIdByUserId: meta.mentionOpenIdByUserId,
        mentionDisplayNameByUserId: meta.mentionDisplayNameByUserId,
    }, templateId);

    await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);

    logger.info(`[PROJECT_AUTO] 手动推送进展 project=${projectId} day=${dayIndex}`);
    return { success: true, message: '已推送项目进展到飞书群', progress };
}

/**
 * 手动发送项目启动卡片（不受建群时机限制）
 * @param {number} projectId
 */
export async function sendProjectStartCardNow(projectId, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.project-automation.sendProjectStartCardNow');
    const binding = await findProjectBinding(projectId, safeTenantId);
    if (!binding) return { success: false, message: '该项目未绑定飞书群' };

    const project = await prisma.projects.findUnique({
        where: { id: projectId },
        select: {
            id: true, name: true, status: true, delivery_status: true, tenant_id: true,
            start_date: true, end_date: true, members: true, customer_id: true, owner_id: true,
        },
    });
    if (!project) return { success: false, message: '项目不存在' };
    if (project.tenant_id && String(project.tenant_id) !== String(safeTenantId)) {
        return { success: false, message: '项目不存在' };
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const fmt = (d) => d ? new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' }) : '';

    const customer = project.customer_id
        ? await prisma.customers.findUnique({
            where: { id: project.customer_id },
            select: { company_name: true, short_name: true, tenant_id: true }
        })
        : null;
    if (customer?.tenant_id && String(customer.tenant_id) !== String(safeTenantId)) {
        return { success: false, message: '项目不存在' };
    }

    let memberIds = [];
    try { memberIds = Array.isArray(project.members) ? project.members : JSON.parse(project.members || '[]'); } catch { /* ignore */ }
    const memberUsers = memberIds.length > 0
        ? await prisma.users.findMany({
            where: {
                id: { in: memberIds.map(Number).filter(n => !isNaN(n)) },
                tenant_id: safeTenantId
            },
            select: { id: true, name: true }
        })
        : [];
    const memberNames = memberUsers.map(u => u.name);

    let ownerName = null;
    if (project.owner_id) {
        const owner = await prisma.users.findUnique({
            where: { id: Number(project.owner_id) },
            select: { name: true }
        });
        ownerName = owner?.name || null;
    }

    const todoCount = await prisma.todos.count({
        where: { project_id: projectId, status: { not: 'Completed' }, tenant_id: safeTenantId }
    });
    const eventCount = await prisma.project_schedule_events.count({
        where: { project_id: projectId, tenant_id: safeTenantId }
    });
    const startTemplateId = await getProjectStartTemplateId(safeTenantId);

    const card = buildProjectStartCard({
        projectName: project.name,
        customerName: customer?.short_name || customer?.company_name || '-',
        ownerName,
        memberNames,
        startDate: fmt(project.start_date),
        endDate: fmt(project.end_date),
        status: project.delivery_status || project.status || '-',
        todoCount,
        eventCount,
        projectUrl: `${appUrl}/projects/${projectId}`,
    }, startTemplateId);

    try {
        await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);
        logger.info(`[PROJECT_AUTO] 手动发送启动卡片 project=${projectId}`);
        return { success: true, message: '启动卡片已发送到飞书群' };
    } catch (err) {
        logger.error(`[PROJECT_AUTO] 手动发送启动卡片失败 project=${projectId}`, err?.message);
        return { success: false, message: err?.message || '发送失败' };
    }
}

export default {
    triggerProjectGroupCreation,
    runProjectProgressPush,
    notifyProjectComplete,
    pushProjectProgressNow,
};
