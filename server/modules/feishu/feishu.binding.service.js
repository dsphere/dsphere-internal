/**
 * 飞书自动化群绑定服务
 * 管理 project_feishu_groups 和 iteration_feishu_groups 的 CRUD。
 * 与 ticket_feishu_groups 使用的 feishu.group.service.js 独立，避免污染工单路径。
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const logger = createFeishuLogger('feishu-binding');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * 规范化飞书群 chat_id：统一带 oc_ 前缀
 */
export function normalizeChatId(rawId) {
    if (!rawId) return rawId;
    return rawId.startsWith('oc_') ? rawId : `oc_${rawId}`;
}

// ─── 项目飞书群 ───

/**
 * 按项目 ID 查找飞书群绑定
 * @param {number} projectId
 * @returns {Promise<Object|null>}
 */
export async function findProjectBinding(projectId, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.findProjectBinding');
    return prisma.project_feishu_groups.findFirst({
        where: {
            project_id: projectId,
            tenant_id: safeTenantId
        },
    });
}

/**
 * 按飞书群 ID 查找项目绑定
 * @param {string} feishuGroupId
 * @returns {Promise<Object|null>}
 */
export async function findProjectBindingByChatId(feishuGroupId, tenantId) {
    const chatId = normalizeChatId(feishuGroupId);
    const where = { feishu_group_id: chatId };
    if (tenantId !== undefined) {
        where.tenant_id = tenantId;
    }
    return prisma.project_feishu_groups.findFirst({ where });
}

/**
 * 创建或更新项目飞书群绑定（幂等 upsert）
 * @param {{ projectId: number, feishuGroupId: string, groupName: string, groupUrl?: string, createdBy?: number }} data
 * @returns {Promise<Object>}
 */
export async function upsertProjectBinding({ projectId, feishuGroupId, groupName, groupUrl, createdBy, tenantId }) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.upsertProjectBinding');
    const chatId = normalizeChatId(feishuGroupId);
    const existing = await prisma.project_feishu_groups.findFirst({
        where: { project_id: projectId, tenant_id: safeTenantId }
    });
    const result = existing
        ? await prisma.project_feishu_groups.update({
            where: { id: existing.id },
            data: {
                feishu_group_id: chatId,
                group_name: groupName,
                group_url: groupUrl ?? undefined,
                updated_at: new Date(),
            }
        })
        : await prisma.project_feishu_groups.create({
            data: {
                project_id: projectId,
                tenant_id: safeTenantId,
                feishu_group_id: chatId,
                group_name: groupName,
                group_url: groupUrl ?? null,
                automation_enabled: true,
                created_by: createdBy ?? null,
            }
        });
    logger.info(`[BINDING] 项目绑定 upsert project=${projectId} chat=${chatId}`);
    return result;
}

/**
 * 更新项目绑定的自动化开关
 */
export async function setProjectAutomation(projectId, enabled, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.setProjectAutomation');
    const result = await prisma.project_feishu_groups.updateMany({
        where: { project_id: projectId, tenant_id: safeTenantId },
        data: { automation_enabled: enabled, updated_at: new Date() },
    });
    if (!result.count) throw new Error('Project binding not found');
    return result;
}

/**
 * 删除项目绑定
 */
export async function deleteProjectBinding(projectId, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.deleteProjectBinding');
    return prisma.project_feishu_groups.deleteMany({
        where: { project_id: projectId, tenant_id: safeTenantId },
    }).catch(err => {
        if (err.code === 'P2025') return null;
        throw err;
    });
}

/**
 * 查询所有启用自动化的项目绑定
 * @returns {Promise<Array>}
 */
export async function findActiveProjectBindings(tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.findActiveProjectBindings');
    return prisma.project_feishu_groups.findMany({
        where: {
            automation_enabled: true,
            tenant_id: safeTenantId
        },
    });
}

// ─── 迭代飞书群 ───

/**
 * 按迭代 ID 查找飞书群绑定
 * @param {string} iterationId
 * @returns {Promise<Object|null>}
 */
export async function findIterationBinding(iterationId, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.findIterationBinding');
    return prisma.iteration_feishu_groups.findFirst({
        where: {
            iteration_id: iterationId,
            tenant_id: safeTenantId
        },
    });
}

/**
 * 按飞书群 ID 查找迭代绑定
 * @param {string} feishuGroupId
 * @returns {Promise<Object|null>}
 */
export async function findIterationBindingByChatId(feishuGroupId, tenantId) {
    const chatId = normalizeChatId(feishuGroupId);
    const where = { feishu_group_id: chatId };
    if (tenantId !== undefined) {
        where.tenant_id = tenantId;
    }
    return prisma.iteration_feishu_groups.findFirst({ where });
}

/**
 * 创建或更新迭代飞书群绑定（幂等 upsert）
 * @param {{ iterationId: string, feishuGroupId: string, groupName: string, groupUrl?: string, createdBy?: number }} data
 * @returns {Promise<Object>}
 */
export async function upsertIterationBinding({ iterationId, feishuGroupId, groupName, groupUrl, createdBy, tenantId }) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.upsertIterationBinding');
    const chatId = normalizeChatId(feishuGroupId);
    const existing = await prisma.iteration_feishu_groups.findFirst({
        where: { iteration_id: iterationId, tenant_id: safeTenantId }
    });
    const result = existing
        ? await prisma.iteration_feishu_groups.update({
            where: { id: existing.id },
            data: {
                feishu_group_id: chatId,
                group_name: groupName,
                group_url: groupUrl ?? undefined,
                updated_at: new Date(),
            }
        })
        : await prisma.iteration_feishu_groups.create({
            data: {
                iteration_id: iterationId,
                tenant_id: safeTenantId,
                feishu_group_id: chatId,
                group_name: groupName,
                group_url: groupUrl ?? null,
                automation_enabled: true,
                created_by: createdBy ?? null,
            }
        });
    logger.info(`[BINDING] 迭代绑定 upsert iteration=${iterationId} chat=${chatId}`);
    return result;
}

/**
 * 更新迭代绑定的自动化开关
 */
export async function setIterationAutomation(iterationId, enabled, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.setIterationAutomation');
    const result = await prisma.iteration_feishu_groups.updateMany({
        where: { iteration_id: iterationId, tenant_id: safeTenantId },
        data: { automation_enabled: enabled, updated_at: new Date() },
    });
    if (!result.count) throw new Error('Iteration binding not found');
    return result;
}

/**
 * 删除迭代绑定
 */
export async function deleteIterationBinding(iterationId, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.deleteIterationBinding');
    return prisma.iteration_feishu_groups.deleteMany({
        where: { iteration_id: iterationId, tenant_id: safeTenantId },
    }).catch(err => {
        if (err.code === 'P2025') return null;
        throw err;
    });
}

/**
 * 查询所有启用自动化的迭代绑定
 * @returns {Promise<Array>}
 */
export async function findActiveIterationBindings(tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'feishu.binding.findActiveIterationBindings');
    return prisma.iteration_feishu_groups.findMany({
        where: {
            automation_enabled: true,
            tenant_id: safeTenantId
        },
    });
}

export default {
    normalizeChatId,
    findProjectBinding,
    findProjectBindingByChatId,
    upsertProjectBinding,
    setProjectAutomation,
    deleteProjectBinding,
    findActiveProjectBindings,
    findIterationBinding,
    findIterationBindingByChatId,
    upsertIterationBinding,
    setIterationAutomation,
    deleteIterationBinding,
    findActiveIterationBindings,
};
