/**
 * 飞书自动化建群通用服务
 * 从工单建群模式（feishu.group.service.js）抽象，供项目/迭代自动化复用。
 *
 * 职责：
 *   1. 创建飞书群（调用 feishu.client.js）
 *   2. 拉入相关人员
 *   3. 设置群公告（可选）
 *   4. 持久化绑定（调用 feishu.binding.service.js）
 *   5. 幂等：同一实体多次调用不重复建群
 */

import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import {
    upsertProjectBinding,
    upsertIterationBinding,
    findProjectBinding,
    findIterationBinding,
} from './feishu.binding.service.js';

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

const logger = createFeishuLogger('feishu-automation-group');

const CREATE_GROUP_DELAY_MS = 5000;
const FEISHU_GROUP_NAME_MAX_LEN = 50;

/**
 * 系统 userIds → 飞书 open_ids 映射
 * 复用工单建群中 getFeishuUserIdsWithMapping 的逻辑。
 * @param {(number|string)[]} userIds 系统 user IDs
 * @returns {Promise<{ feishuUserIds: string[], userIds: number[] }>}
 */
export async function resolveFeishuUserIds(userIds, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.automation-group.resolveFeishuUserIds');
    if (!userIds?.length) return { feishuUserIds: [], userIds: [] };

    const users = await prisma.users.findMany({
        where: {
            id: { in: userIds.map(id => parseInt(id, 10)).filter(Number.isFinite) },
            tenant_id: safeTenantId
        },
        select: { id: true, email: true, name: true },
    });

    if (users.length === 0) return { feishuUserIds: [], userIds: [] };

    const emails = users.map(u => u.email).filter(e => e && String(e).trim() !== '');
    if (emails.length === 0) return { feishuUserIds: [], userIds: [] };

    const feishuUserData = await feishuClient.getUserIdByPhoneOrEmail({ emails });
    if (!feishuUserData?.user_list?.length) return { feishuUserIds: [], userIds: [] };

    const emailToOpenId = new Map();
    feishuUserData.user_list.forEach(fu => {
        if (fu.email && fu.user_id) emailToOpenId.set(fu.email, fu.user_id);
    });

    const resolvedUserIds = [];
    const resolvedFeishuIds = [];
    users.forEach(user => {
        const openId = emailToOpenId.get(user.email);
        if (openId) {
            resolvedUserIds.push(user.id);
            resolvedFeishuIds.push(openId);
        }
    });

    return { feishuUserIds: resolvedFeishuIds, userIds: resolvedUserIds };
}

/**
 * 截断群名到飞书限制
 */
function truncateGroupName(name) {
    if (!name) return '协作群';
    return name.length > FEISHU_GROUP_NAME_MAX_LEN
        ? name.slice(0, FEISHU_GROUP_NAME_MAX_LEN - 1) + '…'
        : name;
}

/**
 * 为项目创建飞书群（幂等）
 * @param {{ projectId: number, projectName: string, memberUserIds?: number[], createdBy?: number, description?: string }} opts
 * @returns {Promise<{ chatId: string, groupName: string, isNew: boolean }>}
 */
export async function createProjectGroup({ projectId, projectName, memberUserIds, createdBy, description }, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.automation-group.createProjectGroup');
    const existing = await findProjectBinding(projectId, safeTenantId);
    if (existing) {
        logger.info(`[AUTO_GROUP] 项目 ${projectId} 已有飞书群绑定 chat=${existing.feishu_group_id}，跳过建群`);
        return { chatId: existing.feishu_group_id, groupName: existing.group_name, isNew: false };
    }

    const groupName = truncateGroupName(`【项目】${projectName}`);
    const { feishuUserIds } = await resolveFeishuUserIds(memberUserIds || [], safeTenantId);

    logger.info(`[AUTO_GROUP] 创建项目群 project=${projectId} name=${groupName} members=${feishuUserIds.length}`);

    const groupInfo = await feishuClient.createGroup(groupName, feishuUserIds);
    if (!groupInfo?.chat_id) {
        throw new Error(`创建飞书群失败: project=${projectId}`);
    }

    await new Promise(r => setTimeout(r, CREATE_GROUP_DELAY_MS));

    if (description) {
        try {
            await feishuClient.setGroupAnnouncement(groupInfo.chat_id, description);
        } catch (err) {
            logger.warn(`[AUTO_GROUP] 设置群公告失败(非阻塞) project=${projectId}`, err?.message);
        }
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    await upsertProjectBinding({
        projectId,
        feishuGroupId: groupInfo.chat_id,
        groupName,
        groupUrl: `${appUrl}/projects/${projectId}`,
        createdBy,
        tenantId: safeTenantId,
    });

    return { chatId: groupInfo.chat_id, groupName, isNew: true };
}

/**
 * 为迭代创建飞书群（幂等）
 * @param {{ iterationId: string, iterationName: string, memberUserIds?: number[], createdBy?: number, description?: string }} opts
 * @returns {Promise<{ chatId: string, groupName: string, isNew: boolean }>}
 */
export async function createIterationGroup({ iterationId, iterationName, memberUserIds, createdBy, description }, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.automation-group.createIterationGroup');
    const existing = await findIterationBinding(iterationId, safeTenantId);
    if (existing) {
        logger.info(`[AUTO_GROUP] 迭代 ${iterationId} 已有飞书群绑定 chat=${existing.feishu_group_id}，跳过建群`);
        return { chatId: existing.feishu_group_id, groupName: existing.group_name, isNew: false };
    }

    const cleanName = iterationName.replace(/^迭代[-\s]*/, '');
    const groupName = truncateGroupName(`【迭代】${cleanName}`);
    const { feishuUserIds } = await resolveFeishuUserIds(memberUserIds || [], safeTenantId);

    logger.info(`[AUTO_GROUP] 创建迭代群 iteration=${iterationId} name=${groupName} members=${feishuUserIds.length}`);

    const groupInfo = await feishuClient.createGroup(groupName, feishuUserIds);
    if (!groupInfo?.chat_id) {
        throw new Error(`创建飞书群失败: iteration=${iterationId}`);
    }

    await new Promise(r => setTimeout(r, CREATE_GROUP_DELAY_MS));

    if (description) {
        try {
            await feishuClient.setGroupAnnouncement(groupInfo.chat_id, description);
        } catch (err) {
            logger.warn(`[AUTO_GROUP] 设置群公告失败(非阻塞) iteration=${iterationId}`, err?.message);
        }
    }

    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    await upsertIterationBinding({
        iterationId,
        feishuGroupId: groupInfo.chat_id,
        groupName,
        groupUrl: `${appUrl}/iterations/${iterationId}`,
        createdBy,
        tenantId: safeTenantId,
    });

    return { chatId: groupInfo.chat_id, groupName, isNew: true };
}

/**
 * 向已有飞书群追加成员
 * @param {string} chatId 飞书 chat_id
 * @param {(number|string)[]} userIds 系统 user IDs
 * @returns {Promise<void>}
 */
export async function addMembersToGroup(chatId, userIds, tenantId = null) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.automation-group.addMembersToGroup');
    const { feishuUserIds } = await resolveFeishuUserIds(userIds, safeTenantId);
    if (feishuUserIds.length === 0) {
        logger.info(`[AUTO_GROUP] 无可追加的飞书用户 chat=${chatId}`);
        return;
    }
    await feishuClient.inviteUsersToGroup(chatId, feishuUserIds);
    logger.info(`[AUTO_GROUP] 追加成员 chat=${chatId} count=${feishuUserIds.length}`);
}

export default {
    resolveFeishuUserIds,
    createProjectGroup,
    createIterationGroup,
    addMembersToGroup,
};
