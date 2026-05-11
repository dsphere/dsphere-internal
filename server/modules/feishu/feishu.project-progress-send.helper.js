/**
 * 项目进展卡片发送辅助：风险项 @ 负责人 / 项目负责人、发送前拉人入群（PRD 055 v1.1）
 */
import feishuClient from './feishu.client.js';
import feishuGroupService from './feishu.group.service.js';
import { createFeishuLogger } from './feishu.logger.js';
import prisma from '../../utils/prisma.js';

const logger = createFeishuLogger('feishu-project-progress-send');

const INVITE_BATCH_SIZE = 20;

/**
 * 从进展 DTO 收集需要 @ / 邀请的系统用户 ID（去重）
 * @param {{ projectOwnerId?: number|null, riskItems?: Array<{ mentionUserId?: number|null }> }} progress
 * @returns {number[]}
 */
export function collectMentionUserIdsForProgress(progress) {
    const set = new Set();
    if (!progress) return [];
    const owner = progress.projectOwnerId;
    if (owner != null && Number.isFinite(Number(owner))) {
        set.add(Number(owner));
    }
    for (const r of progress.riskItems || []) {
        const uid = r?.mentionUserId;
        if (uid != null && Number.isFinite(Number(uid))) {
            set.add(Number(uid));
        }
    }
    return Array.from(set);
}

/**
 * 解析 open_id 与展示名，供卡片 lark_md / 模板变量使用
 * @param {object} progress 完整或部分进展对象（至少含 riskItems / projectOwnerId）
 */
export async function prepareProgressMentionContext(progress) {
    const ids = collectMentionUserIdsForProgress(progress);
    if (ids.length === 0) {
        return {
            feishuUserIds: [],
            mentionOpenIdByUserId: {},
            mentionDisplayNameByUserId: {},
        };
    }

    const users = await prisma.users.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true },
    });
    const mentionDisplayNameByUserId = {};
    for (const u of users) {
        mentionDisplayNameByUserId[String(u.id)] = u.name || '同事';
    }

    const { feishuUserIds, userIds } = await feishuGroupService.getFeishuUserIdsWithMapping(ids);
    const mentionOpenIdByUserId = {};
    for (let i = 0; i < userIds.length; i++) {
        mentionOpenIdByUserId[userIds[i]] = feishuUserIds[i];
    }

    return { feishuUserIds, mentionOpenIdByUserId, mentionDisplayNameByUserId };
}

/**
 * 仅在「当前会话即该销售项目绑定群」时拉人，避免在 DM / 其他群误邀请
 */
export function shouldInviteForProjectProgressCard(chatId, context, resolvedProjectId) {
    if (!chatId || resolvedProjectId == null || context?.projectId == null) return false;
    return Number(context.projectId) === Number(resolvedProjectId);
}

/**
 * 将已映射的飞书 open_id 分批拉入群；单批失败只记日志，不阻塞发卡片
 */
export async function inviteProgressMentionOpenIds(chatId, feishuUserIds) {
    if (!chatId || !feishuUserIds?.length) return;
    for (let i = 0; i < feishuUserIds.length; i += INVITE_BATCH_SIZE) {
        const batch = feishuUserIds.slice(i, i + INVITE_BATCH_SIZE);
        try {
            await feishuClient.inviteUsersToGroup(chatId, batch);
        } catch (err) {
            logger.warn('[PROGRESS_SEND] inviteUsersToGroup batch failed', {
                chatId,
                batchSize: batch.length,
                error: err?.message,
            });
        }
    }
}
