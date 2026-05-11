/**
 * 飞书自动化推送配置服务
 * 管理 PRD 055/056/057 自动化推送的全局开关、默认值与实体级覆盖。
 * 配置项存储在 `feishu_tenant_settings` 中，与 feishu.config.service.js 模式对齐。
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-automation-config');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

const AUTOMATION_CONFIG_KEYS = [
    'feishu_automation_project_enabled',
    'feishu_automation_iteration_enabled',
    'feishu_automation_personal_digest_enabled',
    'feishu_automation_health_snapshot_enabled',
    'feishu_automation_realtime_alerts_enabled',
    'feishu_project_progress_interval_default',
    'feishu_automation_timezone',
    'feishu_personal_digest_channel',
    'feishu_rd_digest_group_chat_id',
    'feishu_project_progress_template_id',
    'feishu_project_start_template_id',
    'feishu_project_push_time',
    'feishu_iteration_push_time',
    'feishu_personal_digest_push_time',
    'feishu_personal_digest_template_id',
    'feishu_project_ai_weekly_enabled',
    'feishu_project_ai_weekly_cooldown_sec',
    'feishu_project_ai_weekly_push_time',
];

const DEFAULTS = {
    feishu_automation_project_enabled: 'true',
    feishu_automation_iteration_enabled: 'true',
    feishu_automation_personal_digest_enabled: 'true',
    feishu_automation_health_snapshot_enabled: 'false',
    feishu_automation_realtime_alerts_enabled: 'true',
    feishu_project_progress_interval_default: '1',
    feishu_automation_timezone: 'Asia/Shanghai',
    feishu_personal_digest_channel: 'p2p',
    feishu_rd_digest_group_chat_id: '',
    feishu_project_progress_template_id: '',
    feishu_project_start_template_id: '',
    feishu_project_push_time: '09:30',
    feishu_iteration_push_time: '10:00',
    feishu_personal_digest_push_time: '09:30',
    feishu_personal_digest_template_id: '',
    feishu_project_ai_weekly_enabled: 'false',
    feishu_project_ai_weekly_cooldown_sec: '600',
    feishu_project_ai_weekly_push_time: '16:00',
};

/**
 * 读取所有自动化配置（带默认值回退）
 * @param {string|null} tenantId - 租户 ID，若为 null 则返回默认值
 * @returns {Promise<Object>}
 */
export async function getAutomationConfig(tenantId) {
    if (!tenantId) {
        return { ...DEFAULTS };
    }
    try {
        const row = await prisma.feishu_tenant_settings.findUnique({
            where: { tenant_id: tenantId }
        });
        const map = { ...DEFAULTS };
        if (row) {
            for (const k of AUTOMATION_CONFIG_KEYS) {
                if (row[k] != null && String(row[k]).length) {
                    map[k] = row[k];
                }
            }
        }
        return map;
    } catch (err) {
        logger.error('[AUTOMATION_CONFIG] 读取失败，使用默认值', err);
        return { ...DEFAULTS };
    }
}

/**
 * 判断项目自动化总开关是否开启
 * @param {string|null} tenantId - 租户 ID，省略则检查默认值（全局开关）
 */
export async function isProjectAutomationEnabled(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_automation_project_enabled === 'true';
}

/**
 * 判断迭代自动化总开关是否开启
 * @param {string|null} tenantId - 租户 ID，省略则检查默认值（全局开关）
 */
export async function isIterationAutomationEnabled(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_automation_iteration_enabled === 'true';
}

/**
 * 判断个人摘要推送是否开启
 * @param {string|null} tenantId - 租户 ID，省略则检查默认值（全局开关）
 */
export async function isPersonalDigestEnabled(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_automation_personal_digest_enabled === 'true';
}

/**
 * 判断迭代健康度快照（周五 17:00）是否开启
 * @param {string|null} tenantId - 租户 ID，省略则检查默认值（全局开关）
 */
export async function isHealthSnapshotEnabled(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_automation_health_snapshot_enabled === 'true';
}

/**
 * 判断实时任务提醒是否开启
 * @param {string|null} tenantId - 租户 ID，省略则检查默认值（全局开关）
 */
export async function isRealtimeAlertsEnabled(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_automation_realtime_alerts_enabled === 'true';
}

/**
 * 获取项目进展推送间隔（工作日数）
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<number>} 1 | 3 | 5
 */
export async function getProjectProgressInterval(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    const val = parseInt(cfg.feishu_project_progress_interval_default, 10);
    return [1, 3, 5].includes(val) ? val : 1;
}

/**
 * 获取个人摘要推送通道
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string>} 'p2p' | 'rd_group' | 'both'
 */
export async function getPersonalDigestChannel(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_personal_digest_channel || 'p2p';
}

/**
 * 获取产研通知群 chat_id（若配置了产研群通道）
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string|null>}
 */
export async function getRdDigestGroupChatId(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_rd_digest_group_chat_id || null;
}

/**
 * 获取项目进展推送卡片模板 ID
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string|null>}
 */
export async function getProjectProgressTemplateId(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_project_progress_template_id || null;
}

export async function getProjectStartTemplateId(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_project_start_template_id || null;
}

/**
 * 获取项目进展推送时间（HH:MM 格式）
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string>} 如 "09:30"
 */
export async function getProjectPushTime(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_project_push_time || '09:30';
}

/**
 * 获取迭代进度推送时间（HH:MM 格式）
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string>} 如 "10:00"
 */
export async function getIterationPushTime(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_iteration_push_time || '10:00';
}

/**
 * 获取个人晨会摘要推送时间（HH:MM 格式）
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string>} 如 "09:30"
 */
export async function getPersonalDigestPushTime(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_personal_digest_push_time || '09:30';
}

/**
 * 获取个人晨会摘要卡片模板 ID
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 * @returns {Promise<string|null>}
 */
export async function getPersonalDigestTemplateId(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_personal_digest_template_id || null;
}

/**
 * 项目 AI 周报总开关（PRD v1.2）。
 * 环境变量 PROJECT_AI_WEEKLY_ENABLED=true|false 优先于 DB（未设置则读 feishu_tenant_settings）。
 * @param {string|null} tenantId - 租户 ID，省略则读默认值
 */
export async function isProjectAiWeeklyEnabled(tenantId = null) {
    const env = String(process.env.PROJECT_AI_WEEKLY_ENABLED || '').trim().toLowerCase();
    if (env === 'false' || env === '0') return false;
    if (env === 'true' || env === '1') return true;
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_project_ai_weekly_enabled === 'true';
}

/**
 * 同一项目周报指令冷却秒数。环境变量 PROJECT_AI_WEEKLY_COOLDOWN_SEC 覆盖 DB。
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 */
/**
 * AI 周报定时推送时刻（上海时区），与 dispatcher 比较用 HH:mm
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 */
export async function getProjectAiWeeklyPushTime(tenantId = null) {
    const cfg = await getAutomationConfig(tenantId);
    return cfg.feishu_project_ai_weekly_push_time || '16:00';
}

/**
 * @param {string|null} tenantId - 租户 ID，省略则取默认值
 */
export async function getProjectAiWeeklyCooldownSec(tenantId = null) {
    const env = parseInt(String(process.env.PROJECT_AI_WEEKLY_COOLDOWN_SEC || '').trim(), 10);
    if (Number.isFinite(env) && env >= 0) return Math.min(env, 86400);
    const cfg = await getAutomationConfig(tenantId);
    const v = parseInt(cfg.feishu_project_ai_weekly_cooldown_sec, 10);
    return Number.isFinite(v) && v >= 0 ? Math.min(v, 86400) : 600;
}

/**
 * 更新自动化配置
 * @param {Object} updates key-value 对象，仅接受白名单内的 key
 * @param {string} tenantId - 租户 ID（必填）
 * @returns {Promise<void>}
 */
export async function updateAutomationConfig(updates, tenantId) {
    if (!tenantId) {
        logger.error('[AUTOMATION_CONFIG] updateAutomationConfig 调用时未提供 tenantId');
        throw new Error('tenantId is required to update automation config');
    }
    const data = {};
    for (const [key, value] of Object.entries(updates)) {
        if (!AUTOMATION_CONFIG_KEYS.includes(key)) continue;
        data[key] = String(value);
    }
    if (Object.keys(data).length === 0) return;
    await prisma.feishu_tenant_settings.upsert({
        where: { tenant_id: tenantId },
        create: { tenant_id: tenantId, ...data },
        update: data
    });
    logger.info(`[AUTOMATION_CONFIG] 更新 ${Object.keys(data).length} 项配置`);
}

/**
 * 检查用户是否暂停了晨会摘要推送
 * @param {number} userId 用户 ID
 * @returns {Promise<boolean>} true = 已暂停
 */
export async function isUserDigestPaused(userId) {
    try {
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { preferences: true },
        });
        if (!user?.preferences) return false;
        const prefs = typeof user.preferences === 'string'
            ? JSON.parse(user.preferences)
            : user.preferences;
        return prefs?.feishuDigestPaused === true;
    } catch (err) {
        logger.warn(`[AUTOMATION_CONFIG] 读取用户偏好失败 userId=${userId}`, err?.message);
        return false;
    }
}

export default {
    getAutomationConfig,
    isProjectAutomationEnabled,
    isIterationAutomationEnabled,
    isPersonalDigestEnabled,
    isHealthSnapshotEnabled,
    isRealtimeAlertsEnabled,
    getProjectProgressInterval,
    getPersonalDigestChannel,
    getRdDigestGroupChatId,
    updateAutomationConfig,
    isUserDigestPaused,
    getProjectProgressTemplateId,
    getProjectStartTemplateId,
    getPersonalDigestTemplateId,
    getProjectPushTime,
    getIterationPushTime,
    getPersonalDigestPushTime,
    isProjectAiWeeklyEnabled,
    getProjectAiWeeklyCooldownSec,
    getProjectAiWeeklyPushTime,
};
