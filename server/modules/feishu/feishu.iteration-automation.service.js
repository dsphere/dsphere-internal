/**
 * 飞书迭代自动化推送服务（PRD 057）
 *
 * 功能：
 *   F057-1：迭代进入「进行中」时自动建群 + 写入 in_progress_at
 *   F057-2：工作日 10:00 迭代进度推送（第 1/3/5 工作日）
 *   F057-3：迭代发布成功通知
 *   F057-4：群内 /进度 指令响应（预留）
 */

import prisma from '../../utils/prisma.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import { isIterationAutomationEnabled } from './feishu.automation.config.service.js';
import { findActiveIterationBindings, findIterationBinding } from './feishu.binding.service.js';
import { createIterationGroup } from './feishu.automation-group.service.js';
import { getIterationProgress } from './feishu.automation-query.service.js';
import { hasBeenPushed, markPushed, ENTITY_TYPES, PUSH_KINDS } from './feishu.push-state.service.js';
import { workdayIndexSince } from './feishu.holiday.service.js';
import { buildIterationProgressCard, buildIterationStartCard, buildIterationReleaseCard } from './feishu.card-templates.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const logger = createFeishuLogger('feishu-iteration-automation');
// Cron: scheduleCron('0 10 * * 1-5', ...) - 工作日 10:00 迭代进度推送

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

const PUSH_DAY_SLOTS = [1, 3, 5];

/**
 * 迭代进入「进行中」时触发建群 + 标记 in_progress_at
 * @param {string} iterationId
 * @param {{ iterationName: string, memberUserIds?: number[], createdBy?: number }} opts
 */
export async function triggerIterationInProgress(iterationId, opts = {}, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.iteration-automation.triggerIterationInProgress');
    const iteration = await prisma.product_iterations.findUnique({
        where: { id: iterationId },
        select: { id: true, name: true, in_progress_at: true, member_ids: true, member_names: true, created_by: true, start_date: true, end_date: true, goal_description: true, tenant_id: true },
    });
    if (!iteration) return null;
    if (iteration.tenant_id && String(iteration.tenant_id) !== String(safeTenantId)) return null;

    if (!iteration.in_progress_at) {
        await prisma.product_iterations.updateMany({
            where: { id: iterationId, tenant_id: safeTenantId },
            data: { in_progress_at: new Date() },
        });
        logger.info(`[ITER_AUTO] 标记 in_progress_at iteration=${iterationId}`);
    }

    if (!(await isIterationAutomationEnabled(safeTenantId))) {
        logger.info(`[ITER_AUTO] 迭代自动化已关闭，跳过建群 iteration=${iterationId}`);
        return null;
    }

    // 聚合成员：迭代 member_ids + owner_id + created_by + 任务参与人 + 前端额外传入
    const passedIds = (opts.memberUserIds || []).map(Number).filter(n => !isNaN(n));
    const iterMemberIds = Array.isArray(iteration.member_ids)
        ? iteration.member_ids.map(Number).filter(n => !isNaN(n))
        : [];
    const creatorId = iteration.created_by ? [Number(iteration.created_by)] : [];

    // owner_id / owner_name 不在 Prisma schema 中，需通过 raw query 获取
    const ownerRows = await prisma.$queryRaw`
        SELECT owner_id, owner_name
        FROM product_iterations
        WHERE id = ${iterationId}
          AND tenant_id = ${safeTenantId}
        LIMIT 1
    `;
    const ownerId = ownerRows?.[0]?.owner_id ? [Number(ownerRows[0].owner_id)] : [];
    const dbOwnerName = ownerRows?.[0]?.owner_name || null;

    const taskAssignees = await prisma.rd_tasks.findMany({
        where: { iteration_id: iterationId, assigned_to: { not: null }, tenant_id: safeTenantId },
        select: { assigned_to: true },
        distinct: ['assigned_to'],
    });
    const taskUserIds = taskAssignees.map(t => Number(t.assigned_to)).filter(n => !isNaN(n));

    const memberUserIds = [...new Set([...iterMemberIds, ...ownerId, ...creatorId, ...taskUserIds, ...passedIds])];
    logger.info(`[ITER_AUTO] 聚合成员 iteration=${iterationId} iterMembers=${iterMemberIds} owner=${ownerId} creator=${creatorId} taskAssignees=${taskUserIds} passed=${passedIds.length} total=${memberUserIds.length}`);

    const groupResult = await createIterationGroup({
        iterationId,
        iterationName: opts.iterationName || iteration.name || `迭代-${iterationId}`,
        memberUserIds,
        createdBy: opts.createdBy,
    }, safeTenantId);

    // 建群成功后发送启动通知
    if (groupResult?.chatId) {
        try {
            const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
            const fmt = d => d ? new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' }) : null;
            const memberNames = Array.isArray(iteration.member_names) ? iteration.member_names : [];
            const progress = await getIterationProgress(iterationId, safeTenantId);
            let ownerName = dbOwnerName || iteration.created_by_name || null;
            if (!ownerName && iteration.created_by) {
                const owner = await prisma.users.findUnique({ where: { id: Number(iteration.created_by), tenant_id: safeTenantId }, select: { name: true } });
                ownerName = owner?.name || null;
            }
            const card = buildIterationStartCard({
                iterationName: iteration.name,
                startDate: fmt(iteration.start_date),
                endDate: fmt(iteration.end_date),
                ownerName,
                memberNames,
                goal: iteration.goal_description || null,
                taskSummary: progress?.taskSummary || '暂无任务',
                deliverableSummary: progress?.deliverableSummary || '暂无交付物',
                iterationUrl: `${appUrl}/iterations/${iterationId}`,
            });
            await feishuClient.sendAdvancedMessage(groupResult.chatId, card);
            logger.info(`[ITER_AUTO] 已发送启动通知到群 chat=${groupResult.chatId}`);
        } catch (err) {
            logger.warn(`[ITER_AUTO] 启动通知发送失败 iteration=${iterationId}`, err?.message);
        }
    }

    return groupResult;
}

/**
 * 手动发送启动通知（不重建群）
 */
export async function sendStartNotice(iterationId, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.iteration-automation.sendStartNotice');
    const binding = await findIterationBinding(iterationId, safeTenantId);
    if (!binding) return { success: false, message: '未绑定飞书群' };

    const iteration = await prisma.product_iterations.findUnique({
        where: { id: iterationId },
        select: { id: true, name: true, start_date: true, end_date: true, member_names: true, goal_description: true, created_by: true, created_by_name: true, tenant_id: true },
    });
    if (!iteration) return { success: false, message: '迭代不存在' };
    if (iteration.tenant_id && String(iteration.tenant_id) !== String(safeTenantId)) {
        return { success: false, message: '迭代不存在' };
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const fmt = d => d ? new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' }) : null;
    const progress = await getIterationProgress(iterationId, safeTenantId);
    const ownerRows2 = await prisma.$queryRaw`
        SELECT owner_name
        FROM product_iterations
        WHERE id = ${iterationId}
          AND tenant_id = ${safeTenantId}
        LIMIT 1
    `;
    let ownerName = ownerRows2?.[0]?.owner_name || iteration.created_by_name || null;
    if (!ownerName && iteration.created_by) {
        const owner = await prisma.users.findUnique({ where: { id: Number(iteration.created_by) }, select: { name: true } });
        ownerName = owner?.name || null;
    }
    const card = buildIterationStartCard({
        iterationName: iteration.name,
        startDate: fmt(iteration.start_date),
        endDate: fmt(iteration.end_date),
        ownerName,
        memberNames: Array.isArray(iteration.member_names) ? iteration.member_names : [],
        goal: iteration.goal_description || null,
        taskSummary: progress?.taskSummary || '暂无任务',
        deliverableSummary: progress?.deliverableSummary || '暂无交付物',
        iterationUrl: `${appUrl}/iterations/${iterationId}`,
    });

    await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);
    logger.info(`[ITER_AUTO] 手动发送启动通知 iteration=${iterationId} chat=${binding.feishu_group_id}`);
    return { success: true };
}

/**
 * 定时推送入口：遍历所有启用自动化的迭代绑定，在 Day 1/3/5 推送进度
 * 由 cronJobs.js 在 10:00 调用
 */
const runIterationProgressPushForTenant = async (tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'feishu.iteration-automation.runIterationProgressPushForTenant');
    const bindings = await findActiveIterationBindings(safeTenantId);
    if (bindings.length === 0) return;

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    for (const binding of bindings) {
        try {
            const progress = await getIterationProgress(binding.iteration_id, safeTenantId);
            if (!progress || !progress.inProgressAt) continue;

            const dayIndex = await workdayIndexSince(progress.inProgressAt);
            if (!PUSH_DAY_SLOTS.includes(dayIndex)) continue;

            const slotKey = `day-${dayIndex}`;
            if (await hasBeenPushed(ENTITY_TYPES.ITERATION, binding.iteration_id, PUSH_KINDS.ITERATION_PROGRESS, slotKey)) {
                continue;
            }

            const card = buildIterationProgressCard({
                iterationId: progress.iterationId,
                iterationName: progress.iterationName,
                dayIndex,
                totalTasks: progress.totalTasks,
                completedTasks: progress.completedTasks,
                inProgressTasks: progress.inProgressTasks,
                blockedTasks: progress.blockedTasks,
                taskSummary: progress.taskSummary,
                deliverableSummary: progress.deliverableSummary,
                iterationUrl: `${appUrl}/iterations/${progress.iterationId}`,
            });

            await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);
            await markPushed({
                entityType: ENTITY_TYPES.ITERATION,
                entityId: binding.iteration_id,
                pushKind: PUSH_KINDS.ITERATION_PROGRESS,
                slotKey,
                metadata: { dayIndex, totalTasks: progress.totalTasks, completedTasks: progress.completedTasks },
            });

            logger.info(`[ITER_AUTO] 已推送进度 iteration=${binding.iteration_id} day=${dayIndex}`);
        } catch (err) {
            logger.error(`[ITER_AUTO] 推送失败 iteration=${binding.iteration_id}`, err);
        }
    }
};

/**
 * 定时推送入口：遍历所有启用迭代自动化的租户推送进展
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 */
export async function runIterationProgressPush(targetTenantId = null) {
    if (!(await isIterationAutomationEnabled(targetTenantId))) {
        logger.info('[ITER_AUTO] 迭代自动化已关闭，跳过 10:00 进度推送');
        return;
    }
    const rows = targetTenantId
        ? [{ tenant_id: targetTenantId }]
        : await prisma.iteration_feishu_groups.findMany({
            where: { automation_enabled: true, tenant_id: { not: null } },
            select: { tenant_id: true },
            distinct: ['tenant_id']
        });
    for (const row of rows) {
        if (!row?.tenant_id) continue;
        try {
            await runIterationProgressPushForTenant(String(row.tenant_id));
        } catch (err) {
            logger.error(`[ITER_AUTO] 租户推送失败 tenant=${row.tenant_id}`, err);
        }
    }
}

/**
 * 迭代发布成功通知
 * @param {string} iterationId
 * @param {{ version?: string }} opts
 */
export async function notifyIterationRelease(iterationId, opts = {}, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.iteration-automation.notifyIterationRelease');
    if (!(await isIterationAutomationEnabled(safeTenantId))) return;

    const binding = await findIterationBinding(iterationId, safeTenantId);
    if (!binding?.automation_enabled) return;

    if (await hasBeenPushed(ENTITY_TYPES.ITERATION, iterationId, PUSH_KINDS.ITERATION_RELEASE, 'released')) {
        logger.info(`[ITER_AUTO] 已推送过发布通知，跳过 iteration=${iterationId}`);
        return;
    }

    try {
        const progress = await getIterationProgress(iterationId, safeTenantId);
        if (!progress) return;

        const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
        const card = buildIterationReleaseCard({
            iterationName: progress.iterationName,
            version: opts.version || progress.latestReleaseVersion || progress.iterationName,
            releasedAt: new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }),
            taskSummary: progress.taskSummary,
            deliverableSummary: progress.deliverableSummary,
            iterationUrl: `${appUrl}/iterations/${iterationId}`,
        });

        await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);

        await markPushed({
            entityType: ENTITY_TYPES.ITERATION,
            entityId: iterationId,
            pushKind: PUSH_KINDS.ITERATION_RELEASE,
            slotKey: 'released',
        });

        logger.info(`[ITER_AUTO] 已推送发布通知 iteration=${iterationId}`);
    } catch (err) {
        logger.error(`[ITER_AUTO] 发布通知推送失败 iteration=${iterationId}`, err);
    }
}

/**
 * 响应群内 /进度 指令（PRD 057-4）
 * @param {string} chatId 飞书群 chat_id
 * @returns {Promise<boolean>} 是否成功响应
 */
export async function handleProgressCommand(chatId) {
    const binding = await prisma.iteration_feishu_groups.findFirst({
        where: { feishu_group_id: chatId },
    });
    if (!binding) return false;

    try {
        const progress = await getIterationProgress(binding.iteration_id, binding.tenant_id);
        if (!progress) return false;

        const dayIndex = progress.inProgressAt
            ? await workdayIndexSince(progress.inProgressAt)
            : 0;

        const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
        const card = buildIterationProgressCard({
            iterationId: progress.iterationId,
            iterationName: progress.iterationName,
            dayIndex,
            totalTasks: progress.totalTasks,
            completedTasks: progress.completedTasks,
            inProgressTasks: progress.inProgressTasks,
            blockedTasks: progress.blockedTasks,
            taskSummary: progress.taskSummary,
            deliverableSummary: progress.deliverableSummary,
            iterationUrl: `${appUrl}/iterations/${progress.iterationId}`,
        });

        await feishuClient.sendAdvancedMessage(chatId, card);
        return true;
    } catch (err) {
        logger.error(`[ITER_AUTO] /进度 响应失败 chat=${chatId}`, err);
        return false;
    }
}

export default {
    triggerIterationInProgress,
    sendStartNotice,
    runIterationProgressPush,
    notifyIterationRelease,
    handleProgressCommand,
};
