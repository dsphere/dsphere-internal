/**
 * 飞书自动化推送状态（水位）服务
 * 管理 feishu_automation_push_state 表的读写，实现推送去重与水位追踪。
 *
 * 核心概念：
 *   entity_type + entity_id + push_kind 唯一确定一条水位记录。
 *   last_push_slot_key 用于 Day-N 维度去重（如 "project:42:progress:day-3"）。
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-push-state');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * entity_type 枚举
 */
export const ENTITY_TYPES = {
    PROJECT: 'project',
    ITERATION: 'iteration',
    USER: 'user',
};

/**
 * push_kind 枚举
 */
export const PUSH_KINDS = {
    PROJECT_PROGRESS: 'project_progress',
    PROJECT_COMPLETE: 'project_complete',
    ITERATION_PROGRESS: 'iteration_progress',
    ITERATION_RELEASE: 'iteration_release',
    PERSONAL_DIGEST: 'personal_digest',
    HEALTH_SNAPSHOT: 'health_snapshot',
    REALTIME_ALERT: 'realtime_alert',
    /** 项目 AI 周报定时推送（按周 slot 去重） */
    PROJECT_AI_WEEKLY: 'project_ai_weekly',
    /** 项目 AI 周报群内指令（用于冷却，与定时 slot 独立） */
    PROJECT_AI_WEEKLY_CMD: 'project_ai_weekly_cmd',
};

/**
 * 获取推送状态
 * @param {string} entityType
 * @param {string} entityId
 * @param {string} pushKind
 * @param {string|number|null} tenantId 可选的租户ID
 * @returns {Promise<Object|null>}
 */
export async function getPushState(entityType, entityId, pushKind, tenantId = null) {
    return prisma.feishu_automation_push_state.findUnique({
        where: {
            entity_type_entity_id_push_kind: {
                entity_type: entityType,
                entity_id: String(entityId),
                push_kind: pushKind,
            },
            ...(tenantId ? { tenant_id: tenantId } : {}),
        },
    });
}

/**
 * 检查指定 slot_key 是否已推送过（用于 Day-N 去重）
 * @param {string} entityType
 * @param {string} entityId
 * @param {string} pushKind
 * @param {string} slotKey 如 "day-3"
 * @returns {Promise<boolean>}
 */
export async function hasBeenPushed(entityType, entityId, pushKind, slotKey) {
    const state = await getPushState(entityType, entityId, pushKind);
    if (!state) return false;
    return state.last_push_slot_key === slotKey;
}

/**
 * 记录推送完成（upsert 水位）
 * @param {{ entityType: string, entityId: string, pushKind: string, slotKey?: string, metadata?: Object }} params
 * @returns {Promise<Object>}
 */
export async function markPushed({ entityType, entityId, pushKind, slotKey, metadata }) {
    const now = new Date();
    const result = await prisma.feishu_automation_push_state.upsert({
        where: {
            entity_type_entity_id_push_kind: {
                entity_type: entityType,
                entity_id: String(entityId),
                push_kind: pushKind,
            },
        },
        update: {
            last_pushed_at: now,
            last_push_slot_key: slotKey ?? null,
            metadata: metadata ? JSON.stringify(metadata) : undefined,
            updated_at: now,
        },
        create: {
            entity_type: entityType,
            entity_id: String(entityId),
            push_kind: pushKind,
            last_pushed_at: now,
            last_push_slot_key: slotKey ?? null,
            metadata: metadata ? JSON.stringify(metadata) : null,
        },
    });
    logger.info(`[PUSH_STATE] marked ${entityType}:${entityId}:${pushKind} slot=${slotKey ?? '-'}`);
    return result;
}

/**
 * 批量获取推送状态
 * @param {string} pushKind
 * @param {string} [entityType]
 * @param {string|number|null} tenantId 可选的租户ID
 * @returns {Promise<Map<string, Object>>} key = "entityType:entityId"
 */
export async function batchGetPushStates(pushKind, entityType, tenantId = null) {
    const rows = await prisma.feishu_automation_push_state.findMany({
        where: {
            push_kind: pushKind,
            ...(entityType ? { entity_type: entityType } : {}),
            ...(tenantId ? { tenant_id: tenantId } : {}),
        },
    });
    const map = new Map();
    for (const row of rows) {
        map.set(`${row.entity_type}:${row.entity_id}`, row);
    }
    return map;
}

/**
 * 删除指定实体的推送状态（如绑定解除时清理）
 * @param {string} entityType
 * @param {string} entityId
 * @returns {Promise<number>} 删除行数
 */
export async function deletePushStates(entityType, entityId) {
    const result = await prisma.feishu_automation_push_state.deleteMany({
        where: {
            entity_type: entityType,
            entity_id: String(entityId),
        },
    });
    if (result.count > 0) {
        logger.info(`[PUSH_STATE] 清理 ${entityType}:${entityId} 共 ${result.count} 条`);
    }
    return result.count;
}

export default {
    ENTITY_TYPES,
    PUSH_KINDS,
    getPushState,
    hasBeenPushed,
    markPushed,
    batchGetPushStates,
    deletePushStates,
};
