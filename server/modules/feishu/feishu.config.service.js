/**
 * 飞书配置服务
 * 管理飞书机器人配置的读取、更新和验证
 */

import prisma from '../../utils/prisma.js';
import { encrypt, decrypt } from '../../encryption.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-config-service');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

// 敏感配置项列表
const SENSITIVE_KEYS = [
  'feishu_app_secret',
  'feishu_encrypt_key',
  'feishu_verification_token'
];

// 所有飞书配置项（统一从数据库读取，禁止从环境变量回退）
const FEISHU_CONFIG_KEYS = [
  'feishu_app_id',
  'feishu_app_secret',
  'feishu_encrypt_key',
  'feishu_verification_token',
  'feishu_card_template_id',
  'feishu_progress_template_id',
  'feishu_bot_enabled',
  /** 是否在登录页展示「飞书扫码」；需同时配置 app_id / app_secret */
  'feishu_qr_login_enabled',
  'feishu_use_long_connection', // 是否使用长连接接收事件，默认 true
  'feishu_bot_user_id',         // 机器人 open_id，用于 @ 检测
  'feishu_reminder_enabled',
  'feishu_reminder_times',
  'feishu_reminder_text',
  'feishu_reminder_active_hours', // 前 N 小时内负责人发过消息则视为活跃，不提醒；默认 8
  // 交互优化配置（Phase 1）
  'feishu_button_card_enabled',           // 是否启用按钮化状态卡，默认 true
  'feishu_reply_as_followup_enabled',     // 是否启用回复即跟进，默认 true
  'feishu_send_welcome_card',             // 是否发送欢迎卡片，默认 true
  // 扩展命令回复文案（@ 机器人变更负责人 / 添加关注人 / 跟进记录 + 未绑定工单原因）
  'feishu_reply_no_ticket_missing_chat_id',
  'feishu_reply_no_ticket_group_not_linked',
  'feishu_reply_assign_owner_success',
  'feishu_reply_assign_owner_no_target',
  'feishu_reply_add_watchers_success',
  'feishu_reply_add_watchers_no_target',
  'feishu_reply_followup_success',
  'feishu_reply_followup_no_content',
  'feishu_sales_group_chat_ids',
  'feishu_iteration_group_reply',
  'feishu_sales_group_reply',
  'feishu_unknown_group_reply',
  // 自动化推送配置（PRD 055/056/057）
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
];

/** 扩展命令回复文案默认值（未配置时使用） */
const EXTENSION_REPLY_DEFAULTS = {
  feishu_reply_no_ticket_missing_chat_id: '当前群未绑定工单。原因：无法识别当前群（消息中缺少群聊 ID），请确认在群内发送消息。',
  feishu_reply_no_ticket_group_not_linked: '当前群未绑定工单。原因：该群尚未通过工单详情中的「拉群」或「再次拉群」与任一工单关联，请先在系统中为工单创建或关联飞书群后再使用。',
  feishu_reply_assign_owner_success: '已将工单负责人变更为 {name}，并已邀请其入群。',
  feishu_reply_assign_owner_no_target: '请 @ 要指派的负责人',
  feishu_reply_add_watchers_success: '已添加关注人：{names}，并已邀请入群。',
  feishu_reply_add_watchers_no_target: '请 @ 要添加的关注人',
  feishu_reply_followup_success: '已记录跟进。',
  feishu_reply_followup_no_content: '请输入跟进内容。'
};

const GROUP_ROUTING_DEFAULTS = {
  feishu_iteration_group_reply: '当前群为迭代群，可发送「/进度」查看当前迭代进展。',
  feishu_sales_group_reply: '当前群为销售群，当前机器人将按销售群规则处理消息。',
  feishu_unknown_group_reply: '当前群暂未识别为工单群、迭代群或销售群，请先确认群绑定配置。'
};

async function resolveRequiredFeishuTenantId(tenantId) {
  if (tenantId === null || tenantId === undefined) {
    return null; // allow graceful fallback for read-only internal functions
  }
  return tenantId;
}

async function decryptFeishuSensitiveValue(value, tenantId) {
  if (!tenantId) {
    const err = new Error('Feishu sensitive value decryption called without tenant id');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return decrypt(value, tenantId);
}

function isEncryptedSettingValue(value) {
  const text = String(value || '').trim();
  if (!text) return false;
  if (text.startsWith('v1:')) {
    const payload = text.slice(3);
    const [ivHex = '', cipherHex = ''] = payload.split(':');
    return ivHex.length === 32 && /^[0-9a-f]+$/i.test(ivHex) && /^[0-9a-f]+$/i.test(cipherHex);
  }
  const [ivHex = '', cipherHex = ''] = text.split(':');
  return ivHex.length === 32 && /^[0-9a-f]+$/i.test(ivHex) && /^[0-9a-f]+$/i.test(cipherHex);
}

function parseChatIdList(value) {
  const raw = String(value || '').trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => String(item || '').trim())
        .filter(Boolean);
    }
  } catch {
    // ignore JSON parse error and fallback to split mode
  }
  return raw
    .split(/[\n,，;]/)
    .map((item) => String(item || '').trim())
    .filter(Boolean);
}

async function loadSettingsRow(tenantId = null) {
  const tid = await resolveRequiredFeishuTenantId(tenantId);
  if (tid) {
    return prisma.feishu_tenant_settings.findUnique({
      where: { tenant_id: tid }
    });
  }
  // 无 tenantId 时 fallback：按 feishu_app_id 唯一索引查找
  const fallback = await prisma.feishu_tenant_settings.findFirst({
    where: { feishu_app_id: { not: null } },
    orderBy: { tenant_id: 'asc' },
  });
  if (!fallback) return null;
  return { ...fallback, _resolvedTenantId: fallback.tenant_id };
}

/**
 * 通过 feishu_app_id 查找对应的 tenant_id
 * 依赖 feishu_app_id 上的唯一索引
 */
export async function getTenantIdByAppId(appId) {
  const row = await prisma.feishu_tenant_settings.findUnique({
    where: { feishu_app_id: appId }
  });
  return row?.tenant_id || null;
}

async function buildFeishuConfigFromRow(row, keyList, tenantId = null) {
  const tid = await resolveRequiredFeishuTenantId(tenantId) || row?._resolvedTenantId;
  const config = {};
  if (!row) {
    return config;
  }
  for (const k of keyList) {
    let value = row[k];
    if (SENSITIVE_KEYS.includes(k) && value) {
      const decryptedValue = await decryptFeishuSensitiveValue(value, tid);
      if (isEncryptedSettingValue(decryptedValue)) {
        logger.warn(`[FEISHU_CONFIG] 解密后仍为密文，置空处理: ${k}`);
        value = '';
      } else {
        value = decryptedValue;
      }
    }
    config[k] = value;
  }
  return config;
}

/**
 * 获取飞书配置（用于设置编辑页）
 * 返回解密后的真实值，前端可按需决定是否遮罩显示。
 * @returns {Promise<Object>} 配置对象
 */
export async function getConfig(tenantId) {
  try {
    const row = await loadSettingsRow(tenantId);
    const config = await buildFeishuConfigFromRow(row, FEISHU_CONFIG_KEYS, tenantId);

    // 飞书配置统一从数据库获取，不从环境变量回退
    const isConfigured = checkConfigComplete(config);

    return {
      ...config,
      is_configured: isConfigured
    };
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 获取配置失败:', error);
    return {
      is_configured: false,
      feishu_app_secret: '',
      feishu_encrypt_key: '',
      feishu_verification_token: ''
    };
  }
}

/**
 * 获取原始配置（解密，用于内部使用）
 * @returns {Promise<Object>} 配置对象
 */
export async function getRawConfig(tenantId) {
  try {
    const row = await loadSettingsRow(tenantId);
    const config = await buildFeishuConfigFromRow(row, FEISHU_CONFIG_KEYS, tenantId);

    // 长连接默认启用：未配置时视为 true
    if (config.feishu_use_long_connection === undefined || config.feishu_use_long_connection === '') {
      config.feishu_use_long_connection = 'true';
    }
    return config;
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 获取原始配置失败:', error);
    return { feishu_use_long_connection: 'true' };
  }
}

/**
 * 获取工单提醒配置（供定时任务使用）
 * @returns {Promise<{ enabled: boolean, times: string[], text: string }>}
 */
export async function getReminderConfig(tenantId) {
  try {
    const row = await loadSettingsRow(tenantId);
    const map = row || {};
    const enabled = (map.feishu_reminder_enabled || 'false') === 'true';
    const timesStr = map.feishu_reminder_times || '11:00,17:00';
    const times = timesStr.split(',').map(s => s.trim()).filter(Boolean);
    const text = (map.feishu_reminder_text || '怎么样啦？').trim() || '怎么样啦？';
    const activeHours = Math.max(0, parseInt(map.feishu_reminder_active_hours || '8', 10) || 8);
    return { enabled, times, text, activeHours };
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 获取提醒配置失败:', error);
    return { enabled: false, times: ['11:00', '17:00'], text: '怎么样啦？', activeHours: 8 };
  }
}

/**
 * 检查配置是否完整
 * @param {Object} config 配置对象
 * @returns {boolean} 是否完整配置
 */
function checkConfigComplete(config) {
  return !!(
    config.feishu_app_id &&
    config.feishu_app_secret &&
    config.feishu_encrypt_key &&
    config.feishu_verification_token
  );
}

/**
 * 判断字符串是否为 encryption.js 的加密格式（iv:hex，iv 为 16 字节 = 32 个十六进制字符）。
 * 用于保存时区分「用户新输入的明文」与「库里已有的加密串」，避免依赖 decrypt 抛错（decrypt 失败时返回原串不抛错）。
 */
function looksLikeEncrypted(value) {
  if (!value || typeof value !== 'string') return false;
  const colonIndex = value.indexOf(':');
  if (colonIndex === -1) return false;
  const ivHex = value.substring(0, colonIndex);
  const cipherHex = value.substring(colonIndex + 1);
  return ivHex.length === 32 && /^[0-9a-f]+$/i.test(ivHex) && /^[0-9a-f]+$/i.test(cipherHex);
}

/**
 * 统一将前端输入转换为 `feishu_tenant_settings` 可存储的字符串值。
 * - boolean => "true"/"false"
 * - number/bigint => string
 * - object/array => JSON string
 * - null/undefined => ""
 */
function normalizeIncomingSettingValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/**
 * 更新飞书配置
 * @param {Object} data 配置数据
 * @param {number} userId 用户ID
 * @returns {Promise<Object>} 更新结果
 */
export async function updateConfig(data, userId, tenantId) {
  if (!tenantId) {
    const err = new Error('updateConfig requires a tenant id');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  try {
    const tid = tenantId;
    const toWrite = {};
    const ignoredFields = [];
    const handledKeys = new Set();
    const dataKeys = data && typeof data === 'object' ? Object.entries(data) : [];
    const allowEmptyFeishuAppId =
      data?.force_clear_feishu_app_id === true ||
      String(data?.force_clear_feishu_app_id || '').trim().toLowerCase() === 'true' ||
      data?.allow_empty_feishu_app_id === true ||
      String(data?.allow_empty_feishu_app_id || '').trim().toLowerCase() === 'true';
    if (dataKeys.length === 0) {
      logger.warn('[FEISHU_CONFIG] updateConfig 收到空 data，跳过写入');
      return { success: true, message: '配置更新成功' };
    }

    // Strong safety write: if app id is explicitly provided and non-empty, always upsert it.
    const rawAppId = normalizeIncomingSettingValue(data?.feishu_app_id);
    const appIdValue = String(rawAppId || '').trim();
    if (appIdValue) {
      toWrite.feishu_app_id = appIdValue;
      handledKeys.add('feishu_app_id');
    }

    for (const [key, value] of dataKeys) {
      if (!FEISHU_CONFIG_KEYS.includes(key)) {
        continue;
      }
      if (handledKeys.has(key)) {
        continue;
      }

      let valueToSave = normalizeIncomingSettingValue(value);

      // Safety net: prevent accidental clear of app id from partial/empty payloads.
      if (key === 'feishu_app_id' && String(valueToSave || '').trim() === '' && !allowEmptyFeishuAppId) {
        logger.warn('[FEISHU_CONFIG] 忽略空 feishu_app_id 更新（未显式允许清空）');
        if (!ignoredFields.includes('feishu_app_id')) {
          ignoredFields.push('feishu_app_id');
        }
        continue;
      }

      // 敏感项：脱敏占位符不写入；已是加密格式（iv:hex）不重复加密；否则按明文加密后写入
      if (SENSITIVE_KEYS.includes(key)) {
        if (!valueToSave || valueToSave === '******') {
          continue;
        }
        if (looksLikeEncrypted(valueToSave)) {
          continue; // 已是加密串，不重复加密
        }
        logger.info(`[FEISHU_CONFIG] 加密配置: ${key}`);
        valueToSave = await encrypt(valueToSave, tid);
      }

      toWrite[key] = valueToSave;
    }

    if (Object.keys(toWrite).length > 0) {
      await prisma.feishu_tenant_settings.upsert({
        where: { tenant_id: tid },
        create: { tenant_id: tid, ...toWrite },
        update: toWrite
      });
      logger.info(`[FEISHU_CONFIG] 配置更新成功，用户ID: ${userId}，写入字段数 ${Object.keys(toWrite).length}`);

      await reloadClient(tid);
    } else {
      logger.warn('[FEISHU_CONFIG] 无有效配置项写入（可能均为敏感项未修改或 key 不在白名单）');
    }

    return {
      success: true,
      message: '配置更新成功',
      ...(ignoredFields.length > 0 ? { ignored_fields: ignoredFields } : {})
    };
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 更新配置失败:', error);
    throw new Error('配置更新失败: ' + error.message);
  }
}

/**
 * 测试飞书连接
 * @returns {Promise<Object>} 测试结果
 */
export async function testConnection(tenantId) {
  try {
    const config = await getRawConfig(tenantId);

    if (!config.feishu_app_id || !config.feishu_app_secret) {
      return {
        success: false,
        message: '配置不完整，请先配置 App ID 和 App Secret'
      };
    }

    // Ensure singleton client uses current tenant credentials before token request.
    await feishuClient.reinitialize({
      feishu_app_id: config.feishu_app_id,
      feishu_app_secret: config.feishu_app_secret,
      feishu_encrypt_key: config.feishu_encrypt_key,
      feishu_verification_token: config.feishu_verification_token
    });

    // 尝试获取 token
    const token = await feishuClient.getTenantAccessToken();

    if (token) {
      return {
        success: true,
        message: '连接成功',
        data: {
          app_id: config.feishu_app_id,
          has_token: true
        }
      };
    } else {
      return {
        success: false,
        message: '获取访问令牌失败，请检查配置'
      };
    }
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 测试连接失败:', error);
    return {
      success: false,
      message: '连接失败: ' + error.message
    };
  }
}

/**
 * 重新加载飞书客户端
 * @returns {Promise<void>}
 */
export async function reloadClient(tenantId) {
  try {
    const config = await getRawConfig(tenantId);

    // 重新初始化客户端
    await feishuClient.reinitialize({
      feishu_app_id: config.feishu_app_id,
      feishu_app_secret: config.feishu_app_secret,
      feishu_encrypt_key: config.feishu_encrypt_key,
      feishu_verification_token: config.feishu_verification_token
    });

    logger.info('[FEISHU_CONFIG] 飞书客户端重新加载成功');
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 重新加载飞书客户端失败:', error);
    throw error;
  }
}

/**
 * 检查飞书机器人是否启用
 * @param {number} tenantId - 租户 ID
 * @returns {Promise<boolean>} 是否启用
 */
export async function isBotEnabled(tenantId) {
  let tid = tenantId;
  if (!tid) {
    // 无 tenantId 时 fallback：取第一个配了 feishu_app_id 的 tenant
    const fallback = await prisma.feishu_tenant_settings.findFirst({
      where: { feishu_app_id: { not: null } },
      orderBy: { tenant_id: 'asc' },
      select: { tenant_id: true },
    });
    if (!fallback) return false;
    tid = fallback.tenant_id;
  }
  try {
    const row = await prisma.feishu_tenant_settings.findUnique({
      where: { tenant_id: tid },
      select: { feishu_bot_enabled: true }
    });

    return row?.feishu_bot_enabled === 'true';
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 检查机器人状态失败:', error);
    return true; // 默认启用
  }
}

/**
 * 获取交互优化配置（按钮化卡片、回复即跟进、欢迎卡片）
 * @returns {Promise<{ buttonCardEnabled: boolean, replyAsFollowupEnabled: boolean, sendWelcomeCard: boolean }>}
 */
export async function getInteractionConfig(tenantId) {
  try {
    const row = await loadSettingsRow(tenantId ?? null);
    const map = row || {};

    // 未配置时默认启用，欢迎卡片默认关闭（使用原来的状态卡片）
    const buttonCardEnabled = map.feishu_button_card_enabled !== 'false';
    const replyAsFollowupEnabled = map.feishu_reply_as_followup_enabled !== 'false';
    const sendWelcomeCard = map.feishu_send_welcome_card === 'true'; // 默认关闭

    return { buttonCardEnabled, replyAsFollowupEnabled, sendWelcomeCard };
  } catch (error) {
    logger.error('[FEISHU_CONFIG] 获取交互优化配置失败:', error);
    // 默认启用按钮卡片和回复即跟进，欢迎卡片默认关闭
    return { buttonCardEnabled: true, replyAsFollowupEnabled: true, sendWelcomeCard: false };
  }
}

/**
 * 获取扩展命令回复文案（含未绑定工单原因等），供群服务使用；未配置的项使用默认值
 * @returns {Promise<{ noTicketMissingChatId: string, noTicketGroupNotLinked: string, assignOwnerSuccess: string, assignOwnerNoTarget: string, addWatchersSuccess: string, addWatchersNoTarget: string, followupSuccess: string, followupNoContent: string }>}
 */
export async function getExtensionReplyMessages(tenantId) {
  let config = {};
  try {
    config = await getRawConfig(tenantId ?? null);
  } catch (e) {
    logger.warn('[FEISHU_CONFIG] getExtensionReplyMessages getRawConfig failed, using defaults:', e?.message);
  }
  return {
    noTicketMissingChatId: (config.feishu_reply_no_ticket_missing_chat_id || EXTENSION_REPLY_DEFAULTS.feishu_reply_no_ticket_missing_chat_id).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_no_ticket_missing_chat_id,
    noTicketGroupNotLinked: (config.feishu_reply_no_ticket_group_not_linked || EXTENSION_REPLY_DEFAULTS.feishu_reply_no_ticket_group_not_linked).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_no_ticket_group_not_linked,
    assignOwnerSuccess: (config.feishu_reply_assign_owner_success || EXTENSION_REPLY_DEFAULTS.feishu_reply_assign_owner_success).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_assign_owner_success,
    assignOwnerNoTarget: (config.feishu_reply_assign_owner_no_target || EXTENSION_REPLY_DEFAULTS.feishu_reply_assign_owner_no_target).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_assign_owner_no_target,
    addWatchersSuccess: (config.feishu_reply_add_watchers_success || EXTENSION_REPLY_DEFAULTS.feishu_reply_add_watchers_success).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_add_watchers_success,
    addWatchersNoTarget: (config.feishu_reply_add_watchers_no_target || EXTENSION_REPLY_DEFAULTS.feishu_reply_add_watchers_no_target).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_add_watchers_no_target,
    followupSuccess: (config.feishu_reply_followup_success || EXTENSION_REPLY_DEFAULTS.feishu_reply_followup_success).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_followup_success,
    followupNoContent: (config.feishu_reply_followup_no_content || EXTENSION_REPLY_DEFAULTS.feishu_reply_followup_no_content).trim() || EXTENSION_REPLY_DEFAULTS.feishu_reply_followup_no_content
  };
}

/**
 * 获取群类型分流配置
 * @returns {Promise<{ salesGroupChatIds: string[], iterationGroupReply: string, salesGroupReply: string, unknownGroupReply: string }>}
 */
export async function getGroupRoutingConfig(tenantId) {
  let config = {};
  try {
    config = await getRawConfig(tenantId ?? null);
  } catch (e) {
    logger.warn('[FEISHU_CONFIG] getGroupRoutingConfig getRawConfig failed, using defaults:', e?.message);
  }

  return {
    salesGroupChatIds: parseChatIdList(config.feishu_sales_group_chat_ids),
    iterationGroupReply:
      (config.feishu_iteration_group_reply || GROUP_ROUTING_DEFAULTS.feishu_iteration_group_reply).trim()
      || GROUP_ROUTING_DEFAULTS.feishu_iteration_group_reply,
    salesGroupReply:
      (config.feishu_sales_group_reply || GROUP_ROUTING_DEFAULTS.feishu_sales_group_reply).trim()
      || GROUP_ROUTING_DEFAULTS.feishu_sales_group_reply,
    unknownGroupReply:
      (config.feishu_unknown_group_reply || GROUP_ROUTING_DEFAULTS.feishu_unknown_group_reply).trim()
      || GROUP_ROUTING_DEFAULTS.feishu_unknown_group_reply,
  };
}

export default {
  getConfig,
  getRawConfig,
  updateConfig,
  testConnection,
  reloadClient,
  isBotEnabled,
  getInteractionConfig,
  getExtensionReplyMessages,
  getGroupRoutingConfig
};
