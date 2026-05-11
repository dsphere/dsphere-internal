/**
 * 飞书事件订阅 - 长连接方式（与官方文档一致）
 * @see https://open.feishu.cn/document/server-docs/event-subscription-guide/event-subscription-configure-/request-url-configuration-case
 * @see https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/event-subscription-guide/long-connection-mode
 * 需在飞书后台选择「使用长连接接收事件」；卡片回调仍走 Webhook。
 *
 * 入口统一：先判断单聊 / 群聊，再分发给对应模块（单聊 -> AI；群聊 -> 群组/工单逻辑）。
 */

import * as Lark from '@larksuiteoapi/node-sdk';
import { handleMessageEvent } from './feishu.controller.js';
import { handleAiMessageEvent } from './feishu.ai-chat.controller.js';
import { handleCardAction } from './feishu.card-action.handler.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import { isP2PChat } from './feishu.group.utils.js';
import { getTenantIdByAppId } from './feishu.config.service.js';
import prisma from '../../utils/prisma.js';

const logger = createFeishuLogger('feishu-ws-client');

/** 当前连接的 app_id，P2P 时直接用（无需从事件解析） */
let currentAppId = null;

/** 脱敏 app_secret：仅前 4 位 + ****，便于确认所用凭证而不泄露完整值 */
function maskAppSecret(s) {
  if (!s) return 'NOT_SET';
  return s.length >= 4 ? `${s.substring(0, 4)}****` : '****';
}

/**
 * 从 P2P 事件中解析 tenant_id
 * 直接用当前连接的 app_id 查找（WS 初始化时已确定）
 */
async function resolveTenantFromP2PEvent(event) {
  if (!currentAppId) {
    logger.warn('[FEISHU_WS] currentAppId 未初始化');
    return null;
  }

  const tenantId = await getTenantIdByAppId(currentAppId);
  logger.info('[FEISHU_WS] resolveTenantFromP2PEvent', { appId: currentAppId, tenantId });

  // 检查用户是否已绑定
  const senderOpenId = event?.message?.sender?.sender_id?.open_id;
  const user = await prisma.users.findFirst({
    where: { feishu_open_id: senderOpenId, tenant_id: tenantId },
    select: { tenant_id: true }
  });
  if (user?.tenant_id) {
    return user.tenant_id;
  }

  // tenant 确定但用户未绑定，返回 tenant 让业务层发"未绑定"提示
  logger.warn('[FEISHU_WS] tenant 确定但用户未绑定', { senderOpenId, tenantId });
  return tenantId;
}

let wsClient = null;

/** 事件去重缓存（避免飞书重试导致重复处理） */
const processedEventIds = new Map();
const EVENT_ID_TTL_MS = 5 * 60 * 1000; // 5 分钟过期

function isEventProcessed(eventId) {
  if (!eventId) return false;
  const now = Date.now();
  for (const [id, ts] of processedEventIds.entries()) {
    if (now - ts > EVENT_ID_TTL_MS) processedEventIds.delete(id);
  }
  if (processedEventIds.has(eventId)) {
    logger.info(`[FEISHU_WS] 事件已处理过，跳过: ${eventId}`);
    return true;
  }
  processedEventIds.set(eventId, now);
  return false;
}

/**
 * 将 SDK 推送的 data 转成与 Webhook 一致的 event 结构，供 handleMessageEvent 使用。
 * 飞书事件体含 sender（发件人 open_id/user_id）与 message，需一并传入以便解析发件人。
 * chat_type 可能在 data、data.event 或 data.message 上，需都尝试读取以兼容长连接/Webhook。
 */
function eventFromLongConnection(data) {
  const rawMessage = data?.message || data?.event?.message || {};
  const sender = data?.sender ?? data?.event?.sender ?? null;
  const chatId = rawMessage.chat_id || rawMessage.open_chat_id || data?.chat_id || data?.event?.chat_id;
  const chatType = rawMessage.chat_type ?? data?.chat_type ?? data?.event?.chat_type ?? '';
  const message = {
    ...rawMessage,
    chat_id: chatId,
    chat_type: chatType || rawMessage.chat_type,
    ...(sender && { sender })
  };
  return {
    message,
    chat_id: chatId
  };
}

/**
 * 启动长连接（飞书配置统一从数据库读取；默认启用长连接）
 * @returns {Promise<Lark.WSClient|null>} 已启动的 WSClient 或 null
 */
/**
 * 停止当前长连接（若有）。先尝试 SDK 的 close，再清空引用，便于用新配置重启。
 */
export async function stopFeishuLongConnection() {
  const current = wsClient;
  wsClient = null;
  if (!current) return;
  try {
    if (typeof current.close === 'function') {
      current.close();
    } else if (current.wsConfig?.getWSInstance?.()) {
      const instance = current.wsConfig.getWSInstance();
      if (instance && typeof instance.close === 'function') instance.close();
    }
  } catch (err) {
    logger.warn('[FEISHU_WS] 停止长连接时异常（可忽略）', err?.message || err);
  }
  logger.info('[FEISHU_WS] 长连接已停止');
}

/**
 * 使用当前数据库配置重启飞书长连接（变更集成设置后调用）。
 * @returns {Promise<Lark.WSClient|null>}
 */
export async function restartFeishuLongConnection() {
  await stopFeishuLongConnection();
  return startFeishuLongConnection();
}

export async function startFeishuLongConnection() {
  const { getRawConfig } = await import('./feishu.config.service.js');
  const config = await getRawConfig();
  // 默认启用长连接：未配置或非 'false' 时均启用
  const useLongConnection = String(config.feishu_use_long_connection || 'true').toLowerCase() !== 'false';
  if (!useLongConnection) {
    logger.info('[FEISHU_WS] 已配置为不使用长连接，跳过');
    return null;
  }

  const appId = config.feishu_app_id || '';
  const appSecret = config.feishu_app_secret || '';
  if (!appId || !appSecret) {
    logger.warn('[FEISHU_WS] 数据库中未配置 app_id 或 app_secret，长连接未启动');
    return null;
  }
  logger.info('[FEISHU_WS] 使用的凭证（用于确认 token 来源）', { appId, appSecret: maskAppSecret(appSecret) });

  try {
    const eventDispatcher = new Lark.EventDispatcher({}).register({
      'im.message.receive_v1': async (data) => {
        try {
          const eventId = data?.message?.message_id || data?.event?.message?.message_id;
          if (isEventProcessed(eventId)) return;

          const event = eventFromLongConnection(data);
          const p2p = isP2PChat(event);
          logger.info('[FEISHU_WS] 收到 im.message.receive_v1', {
            chat_id: event.chat_id,
            chat_type: event?.message?.chat_type,
            has_mentions: Array.isArray(event?.message?.mentions) && event.message.mentions.length > 0,
            mentions_count: event?.message?.mentions?.length,
            dispatch: p2p ? '单聊 -> AI' : '群聊 -> 群组/工单'
          });
          if (p2p) {
            // 过滤机器人自己发的消息，避免 sendBotMessage 触发 receive_v1 导致重复处理
            const senderType = event?.message?.sender?.sender_type;
            if (senderType === 'app') {
              logger.info('[FEISHU_WS] 忽略机器人自身发送的 P2P 消息', { chat_id: event.chat_id, message_id: event?.message?.message_id });
              return;
            }

            // P2P 消息需要先解析 tenant_id
            const tenantId = await resolveTenantFromP2PEvent(event);
            if (tenantId) {
              event.auth = { ...event.auth, tenant_id: tenantId };
            } else {
              logger.warn('[FEISHU_WS] P2P 消息无法解析 tenant_id，用户可能未绑定飞书账号', {
                senderOpenId: event?.message?.sender?.sender_id?.open_id,
                chat_id: event.chat_id
              });
            }
            try {
              await handleAiMessageEvent(event);
            } catch (err) {
              if (err?.code === 'TENANT_REQUIRED') {
                // 用户未绑定飞书账号，发送提示消息
                const chatId = event?.chat_id;
                const senderOpenId = event?.message?.sender?.sender_id?.open_id;
                logger.warn('[FEISHU_WS] 用户未绑定飞书账号，发送提示消息', { chatId, senderOpenId });
                try {
                  await feishuClient.sendBotMessage(chatId, '您的账号尚未与飞书绑定，无法处理此消息。请联系管理员完成绑定后重试。', 'text');
                } catch (sendErr) {
                  logger.error('[FEISHU_WS] 发送绑定提示消息失败', { chatId, error: sendErr.message });
                }
              } else {
                throw err;
              }
            }
          } else {
            await handleMessageEvent(event);
          }
        } catch (err) {
          const errMsg = err?.message ?? String(err);
          const errCode = err?.code;
          const errStack = err?.stack;
          logger.error('[FEISHU_WS] 处理消息失败', {
            chat_id: event?.chat_id,
            message_id: event?.message?.message_id,
            error: errMsg,
            code: errCode,
            stack: errStack ? errStack.split('\n').slice(0, 8).join(' | ') : undefined,
          });
        }
      },
      'card.action.trigger': async (data) => {
        try {
          const eventId = data?.context?.open_message_id || data?.open_message_id;
          if (isEventProcessed(eventId)) return;

          // 从 context 中获取消息 ID
          const openMessageId = data?.context?.open_message_id || data?.open_message_id;
          const _openChatId = data?.context?.open_chat_id || data?.open_chat_id;
          
          logger.info('[FEISHU_WS] 收到 card.action.trigger', {
            action: data?.action?.value?.action,
            ticketId: data?.action?.value?.ticketId,
            openMessageId
          });
          
          const cardResult = await handleCardAction({
            action: data?.action,
            open_id: data?.open_id || data?.operator?.open_id
          });
          
          // 长连接方式：需要主动调用 API 更新卡片
          if (cardResult && cardResult.type === 'interactive' && cardResult.content && openMessageId) {
            try {
              await feishuClient.updateCardMessage(openMessageId, cardResult.content);
              logger.info('[FEISHU_WS] 卡片已通过 API 更新', { 
                messageId: openMessageId,
                title: cardResult.content?.header?.title?.content 
              });
            } catch (updateErr) {
              logger.error('[FEISHU_WS] 更新卡片失败', { error: updateErr.message });
            }
          }
          
          // 返回空对象，卡片已通过 API 更新
          return {};
        } catch (err) {
          logger.error('[FEISHU_WS] 处理卡片回调失败', err);
          return {};
        }
      }
    });

    currentAppId = appId;
    wsClient = new Lark.WSClient({
      appId,
      appSecret,
      domain: Lark.Domain.Feishu,
      appType: Lark.AppType.SelfBuild,
      loggerLevel: Lark.LoggerLevel.warn
    });

    wsClient.start({ eventDispatcher });
    logger.info('[FEISHU_WS] 长连接已启动（使用长连接接收事件）');
    return wsClient;
  } catch (err) {
    logger.error('[FEISHU_WS] 长连接启动失败', err);
    return null;
  }
}

export function getFeishuWSClient() {
  return wsClient;
}
