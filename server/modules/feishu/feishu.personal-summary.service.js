/**
 * 飞书个人摘要推送服务（PRD 056）
 *
 * 功能：
 *   F056-1：工作日 9:30 晨会摘要推送（私聊 / 产研群 / 两者）
 *   F056-2：实时任务提醒（P0/紧急任务分配时触发）
 *   F056-3：周五 17:00 迭代健康度快照（P2 可选）
 */

import prisma from '../../utils/prisma.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import {
    isPersonalDigestEnabled,
    isRealtimeAlertsEnabled,
    getPersonalDigestChannel,
    getRdDigestGroupChatId,
    isUserDigestPaused,
    getPersonalDigestTemplateId,
} from './feishu.automation.config.service.js';
import { getPersonalDailySummary, getIterationProgress } from './feishu.automation-query.service.js';
import { hasBeenPushed, markPushed, ENTITY_TYPES, PUSH_KINDS } from './feishu.push-state.service.js';
import { buildPersonalDigestCard, buildRealtimeAlertCard, buildHealthSnapshotCard, buildDeadlineDmCard, buildDeadlineGroupCard } from './feishu.card-templates.js';
import { formatDate } from './feishu.holiday.service.js';
import { findActiveIterationBindings } from './feishu.binding.service.js';

const logger = createFeishuLogger('feishu-personal-summary');
// Cron: scheduleCron('0 9,17 * * 1-5', ...) - 工作日 9:30 晨会摘要, 17:00 健康度快照

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * 获取用户的飞书 open_id（通过邮箱查询）
 */
async function getUserOpenId(userId, tenantId) {
    const user = await prisma.users.findUnique({
        where: { id: userId, tenant_id: tenantId },
        select: { email: true, name: true },
    });
    if (!user?.email) {
        logger.warn(`[PERSONAL] 用户无邮箱，跳过飞书查询 user=${userId}`);
        return null;
    }

    try {
        const data = await feishuClient.getUserIdByPhoneOrEmail({ emails: [user.email] });
        const openId = data?.user_list?.[0]?.user_id || null;
        if (!openId) {
            logger.warn(`[PERSONAL] 飞书未找到用户 user=${userId} (${user.name}) email=${user.email}`);
        }
        return openId;
    } catch (err) {
        logger.warn(`[PERSONAL] 飞书用户查询失败 user=${userId} (${user.name}) email=${user.email}`, err?.message);
        return null;
    }
}

/**
 * 定时推送入口：工作日 9:30 遍历产研成员发送晨会摘要
 * 由 cronJobs.js 在 9:30 槽位调用（错峰在项目推送之后）
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 */
export async function runPersonalDigestPush(targetTenantId = null) {
    if (!(await isPersonalDigestEnabled(targetTenantId))) {
        logger.info('[PERSONAL] 个人摘要推送已关闭');
        return;
    }

    const today = formatDate(new Date());

    // 决定要处理的 tenant 列表
    let tenantRows;
    if (targetTenantId) {
        tenantRows = [{ tenant_id: targetTenantId }];
    } else {
        tenantRows = await prisma.users.findMany({
            where: {
                employment_status: { notIn: ['TERMINATED', 'Terminated', 'INACTIVE'] },
            },
            select: { tenant_id: true },
            distinct: ['tenant_id'],
        });
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';

    for (const tenantRow of tenantRows) {
        const tenantId = tenantRow.tenant_id;
        if (!tenantId) continue;

        // 每个 tenant 读自己的 channel/template 配置
        const channel = await getPersonalDigestChannel(tenantId);
        const rdGroupChatId = await getRdDigestGroupChatId(tenantId);
        const digestTemplateId = await getPersonalDigestTemplateId(tenantId);

        const rdMembers = await prisma.users.findMany({
            where: {
                tenant_id: tenantId,
                employment_status: { notIn: ['TERMINATED', 'Terminated', 'INACTIVE'] },
            },
            select: { id: true, name: true, email: true },
        });

        logger.info(`[PERSONAL] 查询到 ${rdMembers.length} 个成员，channel=${channel}, tenant=${tenantId}`);

        for (const member of rdMembers) {
            const slotKey = today;
            if (await hasBeenPushed(ENTITY_TYPES.USER, String(member.id), PUSH_KINDS.PERSONAL_DIGEST, slotKey, tenantId)) {
                logger.info(`[PERSONAL] 跳过已推送 user=${member.id} (${member.name})`);
                continue;
            }

            if (await isUserDigestPaused(member.id)) continue;

            try {
                const summary = await getPersonalDailySummary(member.id, tenantId);
                if (!summary || summary.todayTodos.length === 0) {
                    logger.info(`[PERSONAL] 跳过无待办 user=${member.id} (${member.name}) todos=${summary?.todayTodos?.length || 0}`);
                    continue;
                }
                logger.info(`[PERSONAL] 准备推送 user=${member.id} (${member.name}) todos=${summary.todayTodos.length}`);

                const card = buildPersonalDigestCard({
                    userName: summary.userName,
                    todayTodos: summary.todayTodos,
                    iterationDigests: summary.iterationDigests,
                    riskItems: summary.riskItems,
                    todayScheduleEvents: summary.todayScheduleEvents,
                    dashboardUrl: `${appUrl}/dashboard`,
                }, digestTemplateId);

                let sent = false;

                if (channel === 'p2p' || channel === 'both') {
                    const openId = await getUserOpenId(member.id, tenantId);
                    if (openId) {
                        try {
                            await feishuClient.sendAdvancedMessage(openId, card);
                            sent = true;
                            logger.info(`[PERSONAL] 私聊推送成功 user=${member.id} (${member.name})`);
                        } catch (err) {
                            logger.warn(`[PERSONAL] 私聊推送失败 user=${member.id}`, err?.message);
                        }
                    }
                }

                if ((channel === 'rd_group' || channel === 'both') && rdGroupChatId) {
                    try {
                        await feishuClient.sendAdvancedMessage(rdGroupChatId, card);
                        sent = true;
                        logger.info(`[PERSONAL] 产研群推送成功 user=${member.id} (${member.name})`);
                    } catch (err) {
                        logger.warn(`[PERSONAL] 产研群推送失败 user=${member.id}`, err?.message);
                    }
                }

                if (sent) {
                    await markPushed({
                        entityType: ENTITY_TYPES.USER,
                        entityId: String(member.id),
                        pushKind: PUSH_KINDS.PERSONAL_DIGEST,
                        slotKey,
                        tenantId,
                    });
                } else {
                    logger.warn(`[PERSONAL] 所有渠道均发送失败，不标记已推送 user=${member.id} (${member.name})，下次可重试`);
                }
            } catch (err) {
                logger.error(`[PERSONAL] 摘要推送失败 user=${member.id}`, err);
            }
        }
    }
}

/**
 * 实时任务提醒（PRD 056-2）
 * 在任务分配 / P0 缺陷 / 紧急优先级变更时调用
 * @param {{ userId: number, taskTitle: string, taskType: string, priority?: string, triggerReason: string, taskUrl?: string, tenantId?: string|null }} opts
 */
export async function sendRealtimeAlert(opts) {
    logger.info(`[PERSONAL] sendRealtimeAlert 调用: userId=${opts.userId} task=${opts.taskTitle} priority=${opts.priority} reason=${opts.triggerReason}`);

    const alertsEnabled = await isRealtimeAlertsEnabled(opts.tenantId ?? null);
    if (!alertsEnabled) {
        logger.warn(`[PERSONAL] 实时提醒已关闭，跳过`);
        return;
    }

    const openId = await getUserOpenId(opts.userId);
    if (!openId) {
        logger.warn(`[PERSONAL] 实时提醒: 用户无飞书 open_id user=${opts.userId}`);
        return;
    }

    try {
        const card = buildRealtimeAlertCard({
            taskTitle: opts.taskTitle,
            taskType: opts.taskType,
            priority: opts.priority,
            triggerReason: opts.triggerReason,
            taskUrl: opts.taskUrl,
        });

        logger.info(`[PERSONAL] 准备发送实时提醒到 openId=${openId}`);
        await feishuClient.sendBotMessage(openId, JSON.stringify(card.content), 'interactive');
        logger.info(`[PERSONAL] 实时提醒已发送 user=${opts.userId} task=${opts.taskTitle}`);
    } catch (err) {
        logger.error(`[PERSONAL] 实时提醒发送失败 user=${opts.userId}`, err);
    }
}

/**
 * 周五 17:00 迭代健康度快照推送（PRD 056-3，P2 可选）
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 */
export async function runHealthSnapshotPush(targetTenantId = null) {
    const tenantRows = targetTenantId
        ? [{ tenant_id: targetTenantId }]
        : await prisma.iteration_feishu_groups.findMany({
            where: { automation_enabled: true, tenant_id: { not: null } },
            select: { tenant_id: true },
            distinct: ['tenant_id']
        });
    if (!tenantRows.length) return;

    const today = formatDate(new Date());
    for (const tenantRow of tenantRows) {
        const tenantId = String(tenantRow?.tenant_id || '').trim();
        if (!tenantId) continue;
        if (!(await isHealthSnapshotEnabled(tenantId))) continue;
        const bindings = await findActiveIterationBindings(tenantId);
        for (const binding of bindings) {
            try {
                const slotKey = `health-${today}`;
                if (await hasBeenPushed(ENTITY_TYPES.ITERATION, binding.iteration_id, PUSH_KINDS.HEALTH_SNAPSHOT, slotKey, tenantId)) {
                    continue;
                }

                const progress = await getIterationProgress(binding.iteration_id, tenantId);
                if (!progress) continue;

                const rate = progress.totalTasks > 0
                    ? Math.round((progress.completedTasks / progress.totalTasks) * 100)
                    : 0;
                const onTrack = progress.blockedTasks === 0 && rate >= 30;

                const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
                const card = buildHealthSnapshotCard({
                    iterationName: progress.iterationName,
                    totalTasks: progress.totalTasks,
                    completedRate: rate,
                    blockedCount: progress.blockedTasks,
                    riskCount: progress.pendingTasks > progress.totalTasks * 0.5 ? progress.pendingTasks : 0,
                    onTrack,
                    iterationUrl: `${appUrl}/iterations/${progress.iterationId}`,
                });

                await feishuClient.sendAdvancedMessage(binding.feishu_group_id, card);

                await markPushed({
                    entityType: ENTITY_TYPES.ITERATION,
                    entityId: binding.iteration_id,
                    pushKind: PUSH_KINDS.HEALTH_SNAPSHOT,
                    slotKey,
                    tenantId,
                });

                logger.info(`[PERSONAL] 健康度快照已推送 iteration=${binding.iteration_id}`);
            } catch (err) {
                logger.error(`[PERSONAL] 健康度快照推送失败 iteration=${binding.iteration_id}`, err);
            }
        }
    }
}

/**
 * 迭代即将上线提醒（独立功能）
 * 定时检查：查找 end_date 在未来 3 天内的 InProgress 迭代
 * 手动触发：指定 iterationId 立即发送
 *
 * 双通道推送：
 *   1. 私信：向每个有未完成任务的用户发送，列出具体任务
 *   2. 群通知：向迭代飞书群发送汇总，列出所有人及其未完成任务
 */
/**
 * 迭代即将上线提醒（每天 09:00 检查）
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 * @param {number|null} targetIterationId - 若指定则只检查该迭代
 */
export async function checkIterationDeadlineAlerts(targetTenantId = null, targetIterationId = null) {
    if (!(await isRealtimeAlertsEnabled(targetTenantId))) {
        logger.warn('[DEADLINE] 实时提醒已关闭');
        return { sent: 0, skipped: 0 };
    }

    const now = new Date();
    const threeDaysLater = new Date(now.getTime() + 3 * 86400000);

    let tenantRows;
    if (targetIterationId) {
        const iter = await prisma.product_iterations.findFirst({
            where: { id: targetIterationId },
            select: { id: true, name: true, end_date: true, tenant_id: true },
        });
        if (!iter || !iter.tenant_id) {
            logger.warn('[DEADLINE] 指定迭代不存在或无租户');
            return { sent: 0, skipped: 0 };
        }
        tenantRows = [{ tenant_id: iter.tenant_id }];
    } else if (targetTenantId) {
        tenantRows = [{ tenant_id: targetTenantId }];
    } else {
        const allTenantRows = await prisma.product_iterations.findMany({
            where: {
                status: 'InProgress',
                end_date: { lte: threeDaysLater, gte: now },
            },
            select: { tenant_id: true },
        });
        tenantRows = allTenantRows
            .filter(r => r.tenant_id)
            .map(r => ({ tenant_id: r.tenant_id }));
        const seen = new Set();
        tenantRows = tenantRows.filter(r => {
            if (seen.has(r.tenant_id)) return false;
            seen.add(r.tenant_id);
            return true;
        });
    }

    if (!tenantRows.length) {
        logger.info('[DEADLINE] 无符合条件的迭代');
        return { sent: 0, skipped: 0 };
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const dateKey = formatDate(now);
    let totalSent = 0;
    let totalSkipped = 0;

    for (const tenantRow of tenantRows) {
        const tenantId = tenantRow.tenant_id;
        if (!tenantId) continue;

        let urgentIterations;
        if (targetIterationId) {
            urgentIterations = await prisma.product_iterations.findMany({
                where: { id: targetIterationId, tenant_id: tenantId },
                select: { id: true, name: true, end_date: true, tenant_id: true },
            });
        } else {
            urgentIterations = await prisma.product_iterations.findMany({
                where: {
                    tenant_id: tenantId,
                    status: 'InProgress',
                    end_date: { lte: threeDaysLater, gte: now },
                },
                select: { id: true, name: true, end_date: true, tenant_id: true },
            });
        }

        for (const iter of urgentIterations) {
            try {
                const tasks = await prisma.rd_tasks.findMany({
                    where: {
                        iteration_id: iter.id,
                        tenant_id: tenantId,
                        parent_id: null,
                        status: { notIn: ['Online', 'Deployed', 'Closed'] },
                        assigned_to: { not: null },
                    },
                    select: { id: true, title: true, task_no: true, status: true, priority: true, assigned_to: true },
                });

                if (tasks.length === 0) {
                    logger.info(`[DEADLINE] 迭代 ${iter.name} 无未完成任务，跳过`);
                    continue;
                }

                const byUser = new Map();
                for (const t of tasks) {
                    const uid = Number(t.assigned_to);
                    if (!byUser.has(uid)) byUser.set(uid, []);
                    byUser.get(uid).push(t);
                }

                const userIds = [...byUser.keys()];
                const users = await prisma.users.findMany({
                    where: { id: { in: userIds }, tenant_id: tenantId },
                    select: { id: true, name: true, email: true },
                });
                const userMap = new Map(users.map(u => [u.id, u]));

                const endDateStr = iter.end_date
                    ? new Date(iter.end_date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' })
                    : '即将';

                for (const [uid, userTasks] of byUser) {
                    const slotKey = targetIterationId ? `deadline-manual-${iter.id}-${dateKey}` : `deadline-${iter.id}-${dateKey}`;
                    if (!targetIterationId && await hasBeenPushed(ENTITY_TYPES.USER, `${uid}-iter-${iter.id}`, PUSH_KINDS.REALTIME_ALERT, slotKey, tenantId)) {
                        totalSkipped++;
                        continue;
                    }

                    const openId = await getUserOpenId(uid, tenantId);
                    if (!openId) {
                        logger.warn(`[DEADLINE] 用户无飞书 open_id user=${uid}，跳过私信`);
                        continue;
                    }

                    const dmCard = buildDeadlineDmCard({
                        iterationName: iter.name,
                        endDateStr,
                        tasks: userTasks,
                        iterationUrl: `${appUrl}/iterations/${iter.id}`,
                    });

                    try {
                        await feishuClient.sendBotMessage(openId, JSON.stringify(dmCard.content), 'interactive');
                        totalSent++;
                        logger.info(`[DEADLINE] 私信已发送 user=${uid} iteration=${iter.name} tasks=${userTasks.length}`);
                    } catch (err) {
                        logger.error(`[DEADLINE] 私信发送失败 user=${uid}`, err);
                    }

                    if (!targetIterationId) {
                        await markPushed({
                            entityType: ENTITY_TYPES.USER,
                            entityId: `${uid}-iter-${iter.id}`,
                            pushKind: PUSH_KINDS.REALTIME_ALERT,
                            slotKey,
                            tenantId,
                        });
                    }
                }

                const binding = await findIterationBindingById(iter.id, tenantId);
                if (binding?.feishu_group_id) {
                    const groupCard = buildDeadlineGroupCard({
                        iterationName: iter.name,
                        endDateStr,
                        totalTasks: tasks.length,
                        byUser,
                        userMap,
                        iterationUrl: `${appUrl}/iterations/${iter.id}`,
                    });

                    try {
                        await feishuClient.sendBotMessage(binding.feishu_group_id, JSON.stringify(groupCard.content), 'interactive');
                        logger.info(`[DEADLINE] 群通知已发送 iteration=${iter.name} group=${binding.feishu_group_id}`);
                    } catch (err) {
                        logger.error(`[DEADLINE] 群通知发送失败 iteration=${iter.name}`, err);
                    }
                } else {
                    logger.info(`[DEADLINE] 迭代 ${iter.name} 未绑定飞书群，跳过群通知`);
                }

                logger.info(`[DEADLINE] 迭代截止提醒完成 iteration=${iter.id} (${iter.name}) users=${byUser.size}`);
            } catch (err) {
                logger.error(`[DEADLINE] 迭代截止提醒失败 iteration=${iter.id}`, err);
            }
        }
    }

    return { sent: totalSent, skipped: totalSkipped };
}

/**
 * 按迭代 ID 查找飞书群绑定（内部辅助）
 */
async function findIterationBindingById(iterationId, tenantId) {
    try {
        return await prisma.iteration_feishu_groups.findUnique({
            where: { iteration_id: iterationId, tenant_id: tenantId },
        });
    } catch {
        return null;
    }
}

export default {
    runPersonalDigestPush,
    sendRealtimeAlert,
    runHealthSnapshotPush,
    checkIterationDeadlineAlerts,
};
