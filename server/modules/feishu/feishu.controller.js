/**
 * 飞书API路由控制器
 * 飞书相关异常均上报到系统日志（error_reports）
 */

import feishuGroupService, { isChatDisbanded } from './feishu.group.service.js';
import { handleAiMessageEvent } from './feishu.ai-chat.controller.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import { isP2PChat } from './feishu.group.utils.js';
import prisma from '../../utils/prisma.js';
import * as feishuConfigService from './feishu.config.service.js';
import * as feishuAutoReplyService from './feishu.auto-reply.service.js';
import { runTicketRemindersTest } from './feishu.ticket-reminder.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
import { handleCardAction } from './feishu.card-action.handler.js';
import { detectFeishuGroupContext, handleNonTicketGroupMessage, FEISHU_GROUP_TYPES } from './feishu.chat-route.service.js';
import { logAction } from '../../auditService.js';
import express from 'express';

const router = express.Router();

const logger = createFeishuLogger('feishu-controller');

const reqTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

/** 事件去重缓存（避免飞书重试导致重复处理） */
const processedEventIds = new Map();
const EVENT_ID_TTL_MS = 5 * 60 * 1000; // 5 分钟过期

function isEventProcessed(eventId) {
  if (!eventId) return false;
  const now = Date.now();
  // 清理过期条目
  for (const [id, ts] of processedEventIds.entries()) {
    if (now - ts > EVENT_ID_TTL_MS) {
      processedEventIds.delete(id);
    }
  }
  if (processedEventIds.has(eventId)) {
    logger.info(`[FEISHU_CALLBACK] 事件已处理过，跳过: ${eventId}`);
    return true;
  }
  processedEventIds.set(eventId, now);
  return false;
}

/** 将飞书异常上报到系统日志 */
function reportFeishuErrorToSystemLog(err, req, context = {}) {
  reportErrorToSystemLog(err, req, { path: '[feishu]', ...context });
}

function getFeishuRouteAuditActor(message) {
  const senderId = message?.sender?.sender_id || {};
  const rawId = senderId.user_id || senderId.open_id || '0';
  const rawName = senderId.user_id || senderId.open_id || 'FeishuBot';
  return {
    userId: String(rawId || '0').slice(0, 50),
    userName: String(rawName || 'FeishuBot').slice(0, 255),
  };
}

async function writeFeishuRouteAudit({
  message,
  action,
  chatId,
  groupContext,
  mentionedCount,
  preview,
  outcome,
  extra = {},
}) {
  try {
    const actor = getFeishuRouteAuditActor(message);
    await logAction(
      actor.userId,
      actor.userName,
      action,
      'FeishuChatRoute',
      String(chatId || 'unknown').slice(0, 50),
      {
        groupType: groupContext?.groupType || FEISHU_GROUP_TYPES.UNKNOWN,
        groupSource: groupContext?.source || 'unknown',
        mentionedCount: Number(mentionedCount || 0),
        preview: String(preview || '').slice(0, 120),
        outcome,
        ...extra,
      },
      null
    );
  } catch (auditErr) {
    logger.warn('[FEISHU_ROUTE_AUDIT] write failed', { action, error: auditErr?.message });
  }
}

/**
 * 飞书回调验证端点
 */
export const feishuCallback = async (req, res) => {
  try {
    logger.info(`[FEISHU_CALLBACK] ========== 收到飞书回调 ==========`);
    
    // 设置响应类型为 JSON
    res.setHeader('Content-Type', 'application/json');
    
    // 处理不同类型的 body（Buffer、字符串或已解析对象）
    let parsedBody;
    if (Buffer.isBuffer(req.body)) {
      // Buffer 类型，转换为字符串再解析
      const rawBody = req.body.toString('utf-8');
      logger.info(`[FEISHU_CALLBACK] Raw body (Buffer): ${rawBody.substring(0, 500)}...`);
      parsedBody = JSON.parse(rawBody);
    } else if (typeof req.body === 'string') {
      // 字符串类型，直接解析
      logger.info(`[FEISHU_CALLBACK] Raw body (String): ${req.body.substring(0, 500)}...`);
      parsedBody = JSON.parse(req.body);
    } else if (typeof req.body === 'object' && req.body !== null) {
      // 已经是对象，直接使用
      logger.info(`[FEISHU_CALLBACK] Body already parsed (Object): ${JSON.stringify(req.body).substring(0, 500)}...`);
      parsedBody = req.body;
    } else {
      logger.warn(`[FEISHU_CALLBACK] Unknown body type: ${typeof req.body}`);
      parsedBody = {};
    }
    
    logger.info(`[FEISHU_CALLBACK] Headers: ${JSON.stringify({
      'x-lark-signature': req.headers['x-lark-signature']?.substring(0, 20) + '...',
      'x-lark-request-timestamp': req.headers['x-lark-request-timestamp'],
      'x-lark-request-nonce': req.headers['x-lark-request-nonce'],
      'content-type': req.headers['content-type']
    })}`);
    logger.info(`[FEISHU_CALLBACK] Parsed body: ${JSON.stringify(parsedBody).substring(0, 500)}...`);

    // 处理加密数据
    let body = parsedBody;
    if (parsedBody.encrypt) {
      logger.info(`[FEISHU_CALLBACK] 检测到加密数据，进行解密...`);
      try {
        body = feishuClient.decryptCallbackData(parsedBody.encrypt);
        logger.info(`[FEISHU_CALLBACK] 解密后数据: ${JSON.stringify(body).substring(0, 1000)}...`);
      } catch (decryptError) {
        logger.error(`[FEISHU_CALLBACK] 解密失败: ${decryptError.message}`);
        logger.error(`[FEISHU_CALLBACK] 解密失败堆栈: ${decryptError.stack}`);
        // 解密失败时返回错误
        return res.status(400).send(JSON.stringify({ error: 'Decryption failed' }));
      }
    }

    // 飞书回调格式：schema 2.0 将 token 放在 header 中
    const challenge = body.challenge;
    const type = body.type || body.header?.event_type;
    const event = body.event;
    const uuid = body.uuid || body.header?.event_id;
    // token 可能在不同位置：外层 token 或 header.token
    const token = body.token || body.header?.token;
    const action = body.action || body.event?.action;
    const eventType = body.header?.event_type; // 新格式的事件类型

    // 处理URL验证请求（必须在token验证之前）
    if (challenge) {
      logger.info(`[FEISHU_CALLBACK] URL验证请求，challenge: ${challenge}`);
      // 返回 JSON 格式响应
      return res.status(200).send(JSON.stringify({ challenge }));
    }

    // 验证签名（优先于token验证，签名更安全）
    const signature = req.headers['x-lark-signature'];
    const timestamp = req.headers['x-lark-request-timestamp'];
    const nonce = req.headers['x-lark-request-nonce'];
    
    if (signature && !feishuClient.verifySignature(timestamp, nonce, signature, JSON.stringify(req.body))) {
      logger.warn('Signature verification failed');
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // 验证token（飞书配置从数据库读取；卡片回调请求跳过token验证，因为已有签名验证）
    const config = await feishuConfigService.getRawConfig();
    const expectedToken = config.feishu_verification_token || '';
    const isCardCallback = type === 'card.action.trigger';
    if (expectedToken && token && token !== expectedToken && !isCardCallback) {
      logger.warn(`[FEISHU_CALLBACK] Token验证失败`);
      logger.warn(`[FEISHU_CALLBACK] 期望token: ${expectedToken}`);
      logger.warn(`[FEISHU_CALLBACK] 收到token: ${token}`);
      return res.status(401).json({ error: 'Invalid token' });
    }

    // 处理卡片按钮回调
    if (type === 'card.action.trigger' && action) {
      logger.info('[FEISHU_CARD_CALLBACK] 收到卡片回调');
      try {
        const cardResult = await handleCardAction({
          action,
          open_id: req.body.open_id || req.body.operator?.open_id
        });
        
        if (cardResult && cardResult.type === 'interactive') {
          // 返回新卡片内容（飞书会用这个内容更新原卡片）
          return res.json({
            card: cardResult.content
          });
        }
        
        // 无需更新卡片，返回成功
        return res.json({ code: 0 });
      } catch (cardError) {
        logger.error('[FEISHU_CARD_CALLBACK] 处理卡片回调失败:', cardError);
        reportFeishuErrorToSystemLog(cardError, req, { handler: 'card.action.trigger' });
        return res.json({ code: 0 }); // 仍返回成功避免飞书重推
      }
    }

    // 处理事件回调（支持旧格式 type='event_callback' 和新格式 schema 2.0）
    if ((type === 'event_callback' || eventType) && event) {
      // 事件去重：避免飞书重试导致重复处理
      const eventId = uuid || event?.message?.message_id;
      if (isEventProcessed(eventId)) {
        return res.json({ code: 0 });
      }

      logger.info('[FEISHU_CALLBACK] 收到飞书事件回调', { 
        type,
        eventType,
        uuid 
      });

      // 处理不同类型的消息事件
      const actualEventType = eventType || event.type;
      switch (actualEventType) {
        case 'im.message.receive_v1':
          logger.info('[FEISHU_CALLBACK] 处理消息事件 im.message.receive_v1');
          await handleMessageEvent(event);
          break;
        default:
          logger.info('[FEISHU_CALLBACK] 未处理的事件类型', { eventType: actualEventType });
      }

      // 返回成功响应
      return res.json({ code: 0 });
    }

    // 其他情况返回成功
    res.json({ code: 0 });
  } catch (error) {
    logger.error('Error in feishu callback handler:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * 处理消息事件（供 Webhook 与长连接共用）
 * @param {Object} event - { message, chat_id? }
 */
export async function handleMessageEvent(event) {
  try {
    const message = event?.message || event;
    // 飞书事件体：sender 与 message 平级；chat_type 可能在 event 或 message 上，需统一带上
    const sender = message?.sender ?? event?.sender ?? null;
    const chatId = message?.chat_id || message?.open_chat_id || event?.chat_id;
    const chatType = message?.chat_type ?? event?.chat_type ?? '';
    const messageWithChatId = chatId
      ? { ...message, chat_id: chatId, chat_type: chatType || message?.chat_type, ...(sender && { sender }) }
      : { ...message, chat_type: chatType || message?.chat_type, ...(sender && { sender }) };

    if (!chatId) {
      logger.warn('[FEISHU_MESSAGE_EVENT] 无法获取群ID，请检查事件结构', {
        hasMessage: !!event?.message,
        messageKeys: message ? Object.keys(message) : [],
        eventKeys: event ? Object.keys(event) : []
      });
    }

    const senderId = message?.sender?.sender_id;
    const senderOpenId = senderId?.open_id;
    const mentionsCount = Array.isArray(message?.mentions) ? message.mentions.length : 0;
    const { text: extractedText } = feishuGroupService.extractMessageBody(message?.content, { stripLeadingMention: true });
    const previewText = String(extractedText || '').slice(0, 120);
    const isP2P = isP2PChat(messageWithChatId);
    logger.info('[FEISHU_MESSAGE_EVENT] isP2P 计算', { chatId, isP2P, chat_type: messageWithChatId?.chat_type, senderType: messageWithChatId?.sender?.sender_type });

    const groupContext = !isP2P && chatId
      ? await detectFeishuGroupContext(chatId)
      : { groupType: FEISHU_GROUP_TYPES.P2P, chatId };

    logger.info('[FEISHU_MESSAGE_EVENT] 处理消息事件', {
      chat_id: chatId,
      chat_type: message?.chat_type,
      message_type: message?.message_type,
      has_mentions: !!message?.mentions,
      mentions_count: message?.mentions?.length,
      sender: senderId ? { open_id: senderOpenId, user_id: senderId.user_id || '(空)' } : '(无)',
      group_type: groupContext?.groupType,
      group_source: groupContext?.source,
    });

    // 记录群内发言，供工单提醒「活跃」判断：前 N 小时内负责人发过消息则不提醒
    if (chatId && senderOpenId) {
      void prisma.feishu_group_chat_activity
        .create({
          data: {
            chat_id: chatId,
            sender_open_id: senderOpenId,
            sent_at: new Date()
          }
        })
        .catch((err) => logger.warn('[FEISHU_MESSAGE_EVENT] 记录群发言失败', { chatId: chatId?.slice?.(0, 16), err: err?.message }));
    }

    // 根据群类型分发处理逻辑：
    // - 工单群：原有工单机器人逻辑
    // - 迭代群 / 销售群 / 未知群：走群类型分流逻辑
    // - 单聊：沿用原有单聊 + AI 逻辑
    let response = null;
    let alreadySent = false;
    let routed = null;
    if (isP2P || groupContext?.groupType === FEISHU_GROUP_TYPES.TICKET) {
      response = await feishuGroupService.handleBotMessage(messageWithChatId);
    } else {
      routed = await handleNonTicketGroupMessage(messageWithChatId, groupContext);
      response = routed?.response || null;
      alreadySent = routed?.alreadySent === true;
      if (!routed?.handled) {
        response = null;
      }
      // 查询命令返回卡片消息，直接发送
      if (routed?.sendCard && chatId) {
        try {
          await feishuClient.sendAdvancedMessage(chatId, routed.sendCard);
          alreadySent = true;
        } catch (cardErr) {
          logger.error('[FEISHU_MESSAGE_EVENT] 发送查询卡片失败', { chatId, error: cardErr?.message });
        }
      }
    }

    if (!isP2P && chatId) {
      if (groupContext?.groupType === FEISHU_GROUP_TYPES.TICKET && (mentionsCount > 0 || response != null)) {
        await writeFeishuRouteAudit({
          message: messageWithChatId,
          action: 'FEISHU_ROUTE_TICKET_RECOGNIZED',
          chatId,
          groupContext,
          mentionedCount: mentionsCount,
          preview: previewText,
          outcome: response ? 'ticket_handler_replied' : 'ticket_handler_no_reply',
        });
      } else if (groupContext?.groupType === FEISHU_GROUP_TYPES.ITERATION && routed?.handled) {
        const isQueryCard = Boolean(routed?.sendCard);
        await writeFeishuRouteAudit({
          message: messageWithChatId,
          action: isQueryCard ? 'FEISHU_ROUTE_BOT_QUERY' : (alreadySent ? 'FEISHU_ROUTE_ITERATION_PROGRESS' : 'FEISHU_ROUTE_ITERATION_REPLY'),
          chatId,
          groupContext,
          mentionedCount: mentionsCount,
          preview: previewText,
          outcome: isQueryCard ? 'query_card_sent' : (alreadySent ? 'advanced_message_sent' : 'text_reply'),
        });
      } else if (groupContext?.groupType === FEISHU_GROUP_TYPES.SALES && routed?.handled) {
        const isQueryCard = Boolean(routed?.sendCard);
        await writeFeishuRouteAudit({
          message: messageWithChatId,
          action: isQueryCard ? 'FEISHU_ROUTE_BOT_QUERY' : 'FEISHU_ROUTE_SALES_REPLY',
          chatId,
          groupContext,
          mentionedCount: mentionsCount,
          preview: previewText,
          outcome: isQueryCard ? 'query_card_sent' : (response ? 'text_reply' : 'handled_without_reply'),
        });
      } else if (groupContext?.groupType === FEISHU_GROUP_TYPES.UNKNOWN && routed?.handled) {
        await writeFeishuRouteAudit({
          message: messageWithChatId,
          action: 'FEISHU_ROUTE_UNKNOWN_REPLY',
          chatId,
          groupContext,
          mentionedCount: mentionsCount,
          preview: previewText,
          outcome: response ? 'fallback_reply' : 'handled_without_reply',
        });
      }
    }

    if (alreadySent) {
      logger.info('[FEISHU_MESSAGE_EVENT] 已由分流逻辑直接发送高级消息');
      return;
    }

    // 单聊且未回复（如 unknown 命令）：走 AI 模型逻辑，使用系统已配置的模型
    if (response == null && isP2P && chatId) {
      logger.info('[FEISHU_MESSAGE_EVENT] 单聊交由 AI 处理', { chat_id: chatId });
      await handleAiMessageEvent({ message: messageWithChatId });
      return;
    }

    logger.info('[FEISHU_MESSAGE_EVENT] 处理结果', {
      hasResponse: !!response,
      responseLength: response?.length
    });

    // 如果有回复内容，发送回复消息（解散后的群不再发送，避免 230002）
    if (response && chatId) {
      if (isChatDisbanded(chatId)) {
        logger.info('[FEISHU_MESSAGE_EVENT] 群已解散，跳过发送回复', { chatId: chatId?.slice?.(0, 16) + '...' });
      } else {
        await feishuClient.sendBotMessage(chatId, response);
        logger.info('[FEISHU_MESSAGE_EVENT] 回复消息已发送');
      }
    }
  } catch (error) {
    logger.error('[FEISHU_MESSAGE_EVENT] 处理消息事件错误:', error);
    reportFeishuErrorToSystemLog(error, null, { stage: 'handleMessageEvent' });
  }
}

/**
 * 为工单创建飞书群组
 */
export const createTicketGroup = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { memberIds } = req.body;
    const tenantId = reqTenantId(req);
    // 获取当前用户ID（从请求头或认证中间件）
    const currentUserId = req.user?.id || parseInt(req.headers['x-user-id']) || 4; // 默认使用存在的用户ID
    
    logger.info(`[FEISHU_CONTROLLER] 创建飞书群组请求`, { 
      ticketId, 
      memberIds, 
      currentUserId 
    });

    // 验证参数
    if (!ticketId || !memberIds || !Array.isArray(memberIds)) {
      return res.status(400).json({ 
        error: 'Missing required parameters: ticketId and memberIds array' 
      });
    }

    // 从数据库获取真实的工单信息
    const ticket = await prisma.tickets.findUnique({
      where: { id: parseInt(ticketId) },
      include: {
        users_tickets_created_byTousers: {
          select: { id: true, name: true }
        },
        users_tickets_assigned_toTousers: {
          select: { id: true, name: true }
        },
        customers: {
          select: { id: true, company_name: true }
        }
      }
    });

    if (!ticket) {
      logger.error(`[FEISHU_CONTROLLER] 工单不存在: ${ticketId}`);
      return res.status(404).json({ error: '工单不存在' });
    }

    // 解析影响范围：存储的是客户ID或 'ALL_CUSTOMERS'
    let scopeOfImpactText = '未指定';
    try {
      const affectRange = ticket.affect_range;
      if (affectRange === 'ALL_CUSTOMERS') {
        scopeOfImpactText = '所有客户';
      } else if (affectRange) {
        // 尝试解析JSON数组或单个ID
        let customerIds = [];
        try {
          const parsed = JSON.parse(affectRange);
          customerIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          customerIds = [affectRange];
        }
        
        // 查询客户名称
        if (customerIds.length > 0) {
          const customers = await prisma.customers.findMany({
            where: { id: { in: customerIds.map(id => parseInt(id)) } },
            select: { company_name: true }
          });
          if (customers.length > 0) {
            scopeOfImpactText = customers.map(c => c.company_name).join('、');
          } else if (ticket.customers?.company_name) {
            scopeOfImpactText = ticket.customers.company_name;
          }
        }
      }
    } catch (err) {
      logger.warn(`[FEISHU_CONTROLLER] 解析影响范围失败: ${err.message}`);
      scopeOfImpactText = ticket.customers?.company_name || '未指定';
    }

    logger.info(`[FEISHU_CONTROLLER] 获取到工单信息`, {
      id: ticket.id,
      title: ticket.title,
      status: ticket.status,
      priority: ticket.priority,
      affect_range: ticket.affect_range,
      scopeOfImpactText: scopeOfImpactText,
      customer: ticket.customers?.company_name,
      createdBy: ticket.users_tickets_created_byTousers?.name,
      assignedTo: ticket.users_tickets_assigned_toTousers?.name
    });

    // 构建工单数据对象（匹配卡片模板变量；含 assignedTo 用于拉群后 @ 负责人）
    const ticketData = {
      id: ticket.id,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      scopeOfImpact: scopeOfImpactText,  // 影响范围（已转换为文本）
      customerName: ticket.customers?.company_name || ticket.users_tickets_created_byTousers?.name || '未知',
      createdByName: ticket.users_tickets_created_byTousers?.name || '未知',
      assignedToName: ticket.users_tickets_assigned_toTousers?.name || '未分配',
      assignedTo: ticket.assigned_to,  // 负责人 user id，用于拉群后 @
      createdBy: ticket.created_by,
      createdAt: ticket.created_at
    };

    await feishuConfigService.reloadClient(tenantId);

    const result = await feishuGroupService.createTicketGroup(
      parseInt(ticketId),
      memberIds,
      ticketData,
      currentUserId // 传递当前用户ID
    );

    logger.info(`Successfully created Feishu group for ticket ${ticketId}`);
    res.json(result);
  } catch (error) {
    logger.error(`Failed to create Feishu group for ticket ${req.params.ticketId}:`, error);
    reportFeishuErrorToSystemLog(error, req);
    
    if (error.message.includes('No valid Feishu users')) {
      return res.status(400).json({ error: '没有找到有效的飞书用户' });
    }
    
    res.status(500).json({ 
      error: '创建飞书群组失败',
      details: error.message 
    });
  }
};

/**
 * 按群 ID 查询绑定信息（供 APP 内「群是否绑定工单」判断；飞书侧通过 APP_URL 调用此接口作为唯一依据）
 * GET /api/feishu/group-binding?chat_id=xxx
 */
export const getGroupBinding = async (req, res) => {
  try {
    const chatId = req.query?.chat_id;
    if (!chatId || String(chatId).trim() === '') {
      return res.status(400).json({ error: '缺少 chat_id' });
    }
    const ticketGroup = await feishuGroupService.getGroupBindingByChatId(chatId);
    if (!ticketGroup) {
      return res.status(404).json({ error: '未找到该群绑定的工单' });
    }
    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const payload = await feishuGroupService.buildBindingPayload(ticketGroup, appUrl);
    if (!payload) {
      return res.status(404).json({ error: '未找到该群绑定的工单' });
    }
    res.json(payload);
  } catch (error) {
    logger.error('[FEISHU] getGroupBinding failed:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ error: '查询群绑定失败' });
  }
};

/**
 * 获取工单的飞书群组信息
 */
export const getTicketGroup = async (req, res) => {
  try {
    const { ticketId } = req.params;
    
    const groupInfo = await feishuGroupService.getTicketGroup(parseInt(ticketId));
    
    if (!groupInfo) {
      return res.status(404).json({ error: '未找到对应的飞书群组' });
    }

    res.json(groupInfo);
  } catch (error) {
    logger.error(`Failed to get ticket group for ticket ${req.params.ticketId}:`, error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ error: '获取群组信息失败' });
  }
};

/**
 * 邀请成员加入工单群组
 */
export const inviteGroupMembers = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { memberIds } = req.body;
    const tenantId = reqTenantId(req);
    
    if (!memberIds || !Array.isArray(memberIds)) {
      return res.status(400).json({ error: 'Missing memberIds array' });
    }

    await feishuConfigService.reloadClient(tenantId);

    const result = await feishuGroupService.inviteMembersToTicketGroup(
      parseInt(ticketId),
      memberIds
    );

    res.json(result);
  } catch (error) {
    logger.error(`Failed to invite members to ticket group ${req.params.ticketId}:`, error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ error: '邀请成员失败' });
  }
};

/**
 * 删除工单的飞书群组
 */
export const deleteTicketGroup = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const tenantId = reqTenantId(req);

    await feishuConfigService.reloadClient(tenantId);
    
    const result = await feishuGroupService.deleteTicketGroup(parseInt(ticketId));
    
    res.json(result);
  } catch (error) {
    logger.error(`Failed to delete ticket group for ticket ${req.params.ticketId}:`, error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ error: '删除群组失败' });
  }
};

/**
 * 测试飞书连接
 */
export const testFeishuConnection = async (req, res) => {
  try {
    const token = await feishuClient.getAppAccessToken();
    
    if (token) {
      res.json({ 
        success: true, 
        message: '飞书连接测试成功',
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(500).json({ 
        success: false, 
        error: '无法获取访问令牌' 
      });
    }
  } catch (error) {
    logger.error('Feishu connection test failed:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ 
      success: false, 
      error: '飞书连接测试失败',
      details: error.message 
    });
  }
};

/**
 * 发送卡片消息到工单绑定的飞书群
 */
export const sendTicketCard = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const tenantId = reqTenantId(req);
    
    logger.info(`[FEISHU_CONTROLLER] 发送卡片消息请求`, { ticketId });

    // 获取工单的飞书群组信息
    const groupInfo = await feishuGroupService.getTicketGroup(parseInt(ticketId));
    
    if (!groupInfo || !groupInfo.groupId) {
      return res.status(404).json({ error: '该工单未绑定飞书群组，请先创建飞书群' });
    }

    // 获取工单信息
    const ticket = await prisma.tickets.findUnique({
      where: { id: parseInt(ticketId) },
      include: {
        users_tickets_created_byTousers: {
          select: { id: true, name: true }
        },
        users_tickets_assigned_toTousers: {
          select: { id: true, name: true }
        },
        customers: {
          select: { id: true, company_name: true }
        },
        ticket_attachments: {
          select: { file_name: true },
          orderBy: { created_at: 'desc' },
          take: 5
        }
      }
    });

    if (!ticket) {
      return res.status(404).json({ error: '工单不存在' });
    }

    // 解析影响范围
    let scopeOfImpactText = '未指定';
    try {
      const affectRange = ticket.affect_range;
      if (affectRange === 'ALL_CUSTOMERS') {
        scopeOfImpactText = '所有客户';
      } else if (affectRange) {
        let customerIds = [];
        try {
          const parsed = JSON.parse(affectRange);
          customerIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          customerIds = [affectRange];
        }
        
        if (customerIds.length > 0) {
          const customers = await prisma.customers.findMany({
            where: { id: { in: customerIds.map(id => parseInt(id)) } },
            select: { company_name: true }
          });
          if (customers.length > 0) {
            scopeOfImpactText = customers.map(c => c.company_name).join('、');
          } else if (ticket.customers?.company_name) {
            scopeOfImpactText = ticket.customers.company_name;
          }
        }
      }
    } catch {
      scopeOfImpactText = ticket.customers?.company_name || '未指定';
    }

    // 构建工单数据
    const parseLinkedTaskIdList = (raw) => {
      if (!raw) return [];
      if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
      } catch {
        return [];
      }
    };
    const summarizeItems = (items, emptyText) => {
      if (!Array.isArray(items) || items.length === 0) return emptyText;
      const max = 3;
      const head = items.slice(0, max).join('；');
      return items.length > max ? `${head} 等${items.length}项` : head;
    };
    const linkedTaskIds = parseLinkedTaskIdList(ticket.linked_task_ids);
    const linkedTasks = linkedTaskIds.length > 0
      ? await prisma.rd_tasks.findMany({
        where: { id: { in: linkedTaskIds } },
        select: { id: true, task_no: true, title: true },
        take: 6
      })
      : [];
    const taskLines = linkedTasks.map((t) => `${t.task_no != null ? `#${t.task_no}` : `#${t.id}`} ${t.title || '未命名任务'}`);
    const deliverableLines = (ticket.ticket_attachments || []).map((a) => a.file_name).filter(Boolean);

    const ticketData = {
      id: ticket.id,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      scopeOfImpact: scopeOfImpactText,
      customerName: ticket.customers?.company_name || ticket.users_tickets_created_byTousers?.name || '未知',
      createdByName: ticket.users_tickets_created_byTousers?.name || '未知',
      assignedToName: ticket.users_tickets_assigned_toTousers?.name || '未分配',
      createdBy: ticket.created_by,
      createdAt: ticket.created_at,
      taskSummary: summarizeItems(taskLines, linkedTaskIds.length > 0 ? `${linkedTaskIds.length} 项` : '暂无任务'),
      deliverableSummary: summarizeItems(deliverableLines, '暂无交付物')
    };

    await feishuConfigService.reloadClient(tenantId);
    const config = await feishuConfigService.getRawConfig(tenantId);
    await feishuClient.sendTicketCardMessage(groupInfo.groupId, ticketData, {
      cardTemplateId: config.feishu_card_template_id || undefined
    });

    logger.info(`[FEISHU_CONTROLLER] 卡片消息发送成功`, { ticketId, groupId: groupInfo.groupId });
    res.json({ 
      success: true, 
      message: '卡片消息发送成功',
      groupId: groupInfo.groupId,
      groupName: groupInfo.groupName
    });
  } catch (error) {
    logger.error(`Failed to send ticket card for ticket ${req.params.ticketId}:`, error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ 
      error: '发送卡片消息失败',
      details: error.message 
    });
  }
};

/**
 * 延时更新卡片消息（用于超过3秒的业务处理）
 * @param {string} req.params.messageId 消息ID
 * @param {Object} req.body.cardContent 卡片内容
 */
export const updateCardMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { cardContent } = req.body;

    logger.info('[FEISHU_CONTROLLER] 延时更新卡片消息请求', { messageId });

    if (!messageId) {
      return res.status(400).json({ error: 'Missing messageId' });
    }
    if (!cardContent) {
      return res.status(400).json({ error: 'Missing cardContent' });
    }

    const result = await feishuClient.updateCardMessage(messageId, cardContent);

    res.json({ 
      success: true, 
      message: '卡片更新成功',
      data: result 
    });
  } catch (error) {
    logger.error(`Failed to update card message:`, error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ 
      error: '更新卡片失败',
      details: error.message 
    });
  }
};

// ==================== 飞书配置管理控制器 ====================

/**
 * 获取飞书配置
 */
export const getFeishuSettings = async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const config = await feishuConfigService.getConfig(tenantId);
    res.json({ success: true, data: config });
  } catch (error) {
    logger.error('[FEISHU_SETTINGS] 获取配置失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: '获取配置失败' });
  }
};

/**
 * 更新飞书配置。工单提醒字段需 API_FEISHU_TICKET_REMINDER_EDIT，否则对应键会被忽略。
 */
export const updateFeishuSettings = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    if (Object.keys(body).length === 0) {
      logger.warn('[FEISHU_SETTINGS] 更新配置请求 body 为空');
    }
    if (!hasApiPermissionFromReq(req, 'FEISHU_TICKET_REMINDER', 'EDIT')) {
      delete body.feishu_reminder_enabled;
      delete body.feishu_reminder_times;
      delete body.feishu_reminder_text;
      delete body.feishu_reminder_active_hours;
    }
    const userId = req.user?.id;
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const result = await feishuConfigService.updateConfig(body, userId, tenantId);
    // TEMP DEBUG (remove after 1-2 deploys): verify tenant-scoped app id persistence behavior.
    logger.info('[FEISHU_SETTINGS][TEMP_DEBUG] PUT /api/feishu/settings', {
      tenantId,
      feishu_app_id: String(body?.feishu_app_id || '').trim(),
      ignored_fields: Array.isArray(result?.ignored_fields) ? result.ignored_fields : []
    });
    // 变更配置后重启飞书长连接，使新 app_id/app_secret 等生效
    const { restartFeishuLongConnection } = await import('./feishu.ws-client.js');
    void restartFeishuLongConnection().catch(err => logger.warn('[FEISHU_SETTINGS] 重启长连接失败', err?.message || err));
    res.json({
      success: true,
      message: result.message,
      ...(Array.isArray(result?.ignored_fields) && result.ignored_fields.length > 0
        ? { ignored_fields: result.ignored_fields }
        : {})
    });
  } catch (error) {
    logger.error('[FEISHU_SETTINGS] 更新配置失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 测试飞书连接
 */
export const testFeishuSettingsConnection = async (req, res) => {
  try {
    const result = await feishuConfigService.testConnection(reqTenantId(req));
    res.json(result);
  } catch (error) {
    logger.error('[FEISHU_SETTINGS] 测试连接失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 工单提醒测试：仅对符合条件且近 5 分钟内创建的工单群发送提醒；需 API_FEISHU_TICKET_REMINDER_EDIT。
 */
export const testFeishuReminder = async (req, res) => {
  if (!hasApiPermissionFromReq(req, 'FEISHU_TICKET_REMINDER', 'EDIT')) {
    return res.status(403).json({ success: false, error: '无权限执行提醒测试' });
  }
  try {
    const { sent, message, debug } = await runTicketRemindersTest();
    res.json({ success: true, sent, message, ...(debug && { debug }) });
  } catch (error) {
    logger.error('[FEISHU_SETTINGS] 提醒测试失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message || '提醒测试失败' });
  }
};

// ==================== 自动回复规则管理控制器 ====================

/**
 * 获取规则列表
 */
export const getReplyRules = async (req, res) => {
  try {
    const enabledOnly = req.query.enabledOnly === 'true';
    const rules = await feishuAutoReplyService.getRules(enabledOnly);
    res.json({ success: true, data: rules });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 获取规则列表失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: '获取规则列表失败' });
  }
};

/**
 * 获取单条规则
 */
export const getReplyRule = async (req, res) => {
  try {
    const rule = await feishuAutoReplyService.getRuleById(req.params.id);
    if (!rule) {
      return res.status(404).json({ success: false, error: '规则不存在' });
    }
    res.json({ success: true, data: rule });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 获取规则失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: '获取规则失败' });
  }
};

/**
 * 创建规则
 */
export const createReplyRule = async (req, res) => {
  try {
    const userId = req.user?.id;
    const rule = await feishuAutoReplyService.createRule({
      ...req.body,
      created_by: userId
    });
    res.status(201).json({ success: true, data: rule });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 创建规则失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 更新规则
 */
export const updateReplyRule = async (req, res) => {
  try {
    const userId = req.user?.id;
    const rule = await feishuAutoReplyService.updateRule(req.params.id, {
      ...req.body,
      updated_by: userId
    });
    res.json({ success: true, data: rule });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 更新规则失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 删除规则
 */
export const deleteReplyRule = async (req, res) => {
  try {
    await feishuAutoReplyService.deleteRule(req.params.id);
    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 删除规则失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: '删除规则失败' });
  }
};

/**
 * 切换规则启用状态
 */
export const toggleReplyRule = async (req, res) => {
  try {
    const { enabled } = req.body;
    const rule = await feishuAutoReplyService.toggleRule(req.params.id, enabled);
    res.json({ success: true, data: rule });
  } catch (error) {
    logger.error('[FEISHU_REPLY_RULES] 切换规则状态失败:', error);
    reportFeishuErrorToSystemLog(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

router.post('/feishu/tickets/:ticketId/group', createTicketGroup);
router.get('/feishu/tickets/:ticketId/group', getTicketGroup);
router.post('/feishu/tickets/:ticketId/group/members', inviteGroupMembers);
router.delete('/feishu/tickets/:ticketId/group', deleteTicketGroup);
router.post('/feishu/tickets/:ticketId/send-card', sendTicketCard);
router.patch('/feishu/messages/:messageId/card', updateCardMessage);
router.get('/feishu/test-connection', testFeishuConnection);
router.get('/feishu/settings', getFeishuSettings);
router.put('/feishu/settings', updateFeishuSettings);
router.post('/feishu/settings/test', testFeishuSettingsConnection);
router.post('/feishu/settings/reminder-test', testFeishuReminder);
router.get('/feishu/reply-rules', getReplyRules);
router.get('/feishu/reply-rules/:id', getReplyRule);
router.post('/feishu/reply-rules', createReplyRule);
router.put('/feishu/reply-rules/:id', updateReplyRule);
router.delete('/feishu/reply-rules/:id', deleteReplyRule);
router.patch('/feishu/reply-rules/:id/toggle', toggleReplyRule);
