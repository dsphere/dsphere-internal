/**
 * 飞书 AI 机器人消息处理
 */

import crypto from 'crypto';
import pool from '../../db.js';
import feishuGroupService from './feishu.group.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { getRawConfig, isBotEnabled } from './feishu.config.service.js';
import { reinitializeAiClient } from './feishu.ai-client.js';
import feishuClient from './feishu.client.js';
import { chatWithTools } from '../../utils/aiChatService.js';
import { getAiModelForModule, getActiveAiModel } from '../../utils/aiModelHelper.js';
import * as ticketService from '../tickets/ticket.service.js';
import prisma from '../../utils/prisma.js';
import * as aiCallAuditService from '../audit/aiCallAudit.service.js';
import { decrypt } from '../../encryption.js';
import { isFeishuTenantSettingField } from './feishuTenantSettingsColumns.js';
import {
  TENANT_MCP_SETTINGS_SECRET_KEYS,
  isTenantMcpSettingsField,
} from '../settings/tenantMcpSettingsColumns.js';
import { isTenantTicketSettingsField } from '../settings/tenantTicketSettingsColumns.js';
import { isWideSystemSettingsColumn } from '../settings/wideSystemSettingsColumns.js';
import { createAiLogger } from '../../utils/ai.logger.js';
const { logChatTurn, getAuditUrlForRequestId } = aiCallAuditService;

const logger = createAiLogger('feishu-ai-chat-service');

// 私聊历史压缩：只保留关键信息，丢弃闲聊废话
const COMPRESS_KEEP_KEYWORDS = [
  '工单', 'ticket', 'TK-', '创建', '新建', '查询', '项目', '客户', '迭代',
  '负责人', '状态', '进度', '解决', '取消', '更新', '添加', '指派',
  '跟进', '备注', '描述', '截止', '优先级', '完成', '失败', '错误',
  '列表', '详情', '详情', 'ID', '编号', '列表',
];
const COMPRESS_DROP_PATTERNS = /^(你好|好的|嗯|收到|谢谢|了解|OK|好嘞|好的好的|没问题|辛苦|打扰|抱歉)$/i;
const COMPRESS_DROP_IF_SHORTER = 12; // 短于此且无关键词 → 丢弃

// ---------------------------------------------------------------------------
// Message deduplication (in-memory, TTL-based)
// ---------------------------------------------------------------------------
const DEDUP_TTL_MS = 60_000;
const processedEventIds = new Map();
const processedMessageIds = processedEventIds;
/** 已发送过「AI 处理失败」的 message_id，避免同一条消息因双通道（Webhook + 长连接）或重试导致重复发送 */
const sentErrorReplyMessageIds = new Set();
const SENT_ERROR_CAP = 500;

function isDuplicate(messageId) {
  if (!messageId) return false;
  const now = Date.now();
  if (processedMessageIds.has(messageId)) return true;
  processedMessageIds.set(messageId, now);
  if (processedMessageIds.size > 500) {
    for (const [id, ts] of processedMessageIds) {
      if (now - ts > DEDUP_TTL_MS) processedMessageIds.delete(id);
    }
  }
  return false;
}

function markErrorReplySent(messageId) {
  if (!messageId) return;
  sentErrorReplyMessageIds.add(messageId);
  if (sentErrorReplyMessageIds.size > SENT_ERROR_CAP) {
    const arr = [...sentErrorReplyMessageIds];
    sentErrorReplyMessageIds.clear();
    arr.slice(-Math.floor(SENT_ERROR_CAP / 2)).forEach((id) => sentErrorReplyMessageIds.add(id));
  }
}

function hasAlreadySentErrorReply(messageId) {
  return messageId ? sentErrorReplyMessageIds.has(messageId) : false;
}

// ---------------------------------------------------------------------------
// System prompts
// ---------------------------------------------------------------------------
const TOOL_SYSTEM_SUFFIX = '\n你可以调用工单管理工具来帮助用户查询、创建、更新工单。当用户提到工单相关操作时，主动使用工具完成。客户名和负责人支持中文姓名。';
const NO_THINKING_RULE = '\n回复时不要暴露你的思考过程、推理步骤或内心独白，直接给出最终答案。不要使用 markdown 表格语法，用简洁的列表或分条描述代替。';
const DEFAULT_SYSTEM_PROMPT_GROUP = '你是 DSphere AI 助手，群聊中请简洁回答，并避免刷屏。' + TOOL_SYSTEM_SUFFIX + NO_THINKING_RULE;
const DEFAULT_SYSTEM_PROMPT_DM = '你是 DSphere AI 助手，请简洁、准确回答用户问题。' + TOOL_SYSTEM_SUFFIX + NO_THINKING_RULE;

function summarizeMentions(mentions = []) {
  return {
    count: mentions.length,
    hasAppId: mentions.some((mention) => Boolean(mention?.id?.app_id)),
    hasOpenId: mentions.some((mention) => Boolean(mention?.id?.open_id)),
    hasUserId: mentions.some((mention) => Boolean(mention?.id?.user_id))
  };
}

function hashText(text) {
  if (!text) return null;
  return crypto.createHash('sha1').update(String(text)).digest('hex');
}

async function getSettingValue(key, fallback = null, tenantId = null) {
  if (!key) return fallback;
  if (!tenantId) return fallback;
  try {
    if (isFeishuTenantSettingField(key)) {
      const row = await prisma.feishu_tenant_settings.findUnique({
        where: { tenant_id: tenantId },
        select: { [key]: true }
      });
      const value = row?.[key];
      return value != null && String(value).trim() !== '' ? value : fallback;
    }
    if (isTenantTicketSettingsField(key)) {
      const row = await prisma.tenant_ticket_settings.findUnique({
        where: { tenant_id: tenantId },
        select: { [key]: true }
      });
      const value = row?.[key];
      return value != null && String(value).trim() !== '' ? value : fallback;
    }
    if (isTenantMcpSettingsField(key)) {
      const row = await prisma.tenant_mcp_settings.findUnique({
        where: { tenant_id: tenantId },
        select: { [key]: true }
      });
      const v = row?.[key];
      if (v == null || String(v).trim() === '') return fallback;
      if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(key) && v) {
        return (await decrypt(String(v), tenantId)) ?? fallback;
      }
      return String(v);
    }
    if (!isWideSystemSettingsColumn(key)) return fallback;
    const srow = await prisma.system_settings.findUnique({
      where: { tenant_id: tenantId },
      select: { [key]: true }
    });
    const value = srow?.[key];
    return value != null && String(value).trim() !== '' ? value : fallback;
  } catch (error) {
    logger.warn('[FEISHU_AI] Failed to load setting; using fallback', {
      key,
      error: error?.message || error
    });
    return fallback;
  }
}

async function getFirstUserId() {
  try {
    const user = await prisma.users.findFirst({
      select: { id: true },
      orderBy: { id: 'asc' }
    });
    return user?.id || null;
  } catch (error) {
    logger.warn('[FEISHU_AI] Failed to load first user', error?.message || error);
    return null;
  }
}

async function getFirstCustomerId() {
  try {
    const customer = await prisma.customers.findFirst({
      select: { id: true },
      orderBy: { id: 'asc' }
    });
    return customer?.id || null;
  } catch (error) {
    logger.warn('[FEISHU_AI] Failed to load first customer', error?.message || error);
    return null;
  }
}

async function getDefaultCustomerId(tenantId) {
  if (!tenantId) return null;
  const value = await getSettingValue('ticket_automation_default_customer_id', '1', tenantId);
  const parsed = parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    const exists = await prisma.customers.findUnique({ where: { id: parsed, tenant_id: tenantId }, select: { id: true } });
    if (exists?.id) return parsed;
  }
  return await getFirstCustomerId();
}

async function _getSystemUserId(tenantId) {
  if (!tenantId) return null;
  const value = await getSettingValue('ticket_automation_system_user_id', '1', tenantId);
  const parsed = parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    const exists = await prisma.users.findUnique({ where: { id: parsed, tenant_id: tenantId }, select: { id: true } });
    if (exists?.id) return parsed;
  }
  return await getFirstUserId();
}

function normalizeChatType(chatType) {
  return String(chatType || '').trim().toLowerCase();
}

function isGroupChat(message) {
  return normalizeChatType(message?.chat_type) === 'group';
}

function isP2PChat(message) {
  const chatType = normalizeChatType(message?.chat_type);
  if (chatType === 'p2p' || chatType === 'private') return true;
  const chatId = String(message?.chat_id ?? '').trim();
  if (chatId.startsWith('ou_')) return true;
  return false;
}

function isSenderBot(sender, config) {
  const botUserId = config.feishu_ai_bot_user_id || '';
  const senderOpenId = sender?.sender_id?.open_id;
  const senderUserId = sender?.sender_id?.user_id;
  return !!botUserId && (senderOpenId === botUserId || senderUserId === botUserId);
}

function isBotMentioned(message, config) {
  const mentions = message?.mentions || [];
  if (!mentions.length) return false;
  const appId = config.feishu_app_id || '';
  const botUserId = config.feishu_ai_bot_user_id || config.feishu_bot_user_id || '';
  return mentions.some((mention) => {
    const mentionOpenId = mention.id?.open_id;
    const mentionUserId = mention.id?.user_id;
    const mentionAppId = mention.id?.app_id;
    const mentionName = mention.name || '';

    if (botUserId && (mentionOpenId === botUserId || mentionUserId === botUserId)) return true;
    if (mentionAppId && appId && mentionAppId === appId) return true;
    if (mentionName) {
      const lowered = mentionName.toLowerCase();
      if (lowered.includes('bot') || mentionName.includes('机器人') || mentionName.includes('AI-')) return true;
    }
    if (!mentionUserId && mentionOpenId) return true;
    return false;
  });
}

async function getSessionHistory(sessionId, limit = 10, tenantId = null) {
  if (!sessionId) return [];
  const [rows] = await pool.query(
    `SELECT role, content
     FROM chat_history
     WHERE session_id = ?
       AND tenant_id <=> ?
     ORDER BY created_at DESC
     LIMIT ?`,
    [sessionId, tenantId, limit]
  );
  return rows.reverse().map((row) => ({ role: row.role, content: row.content }));
}

async function _appendHistory(sessionId, role, content, provider, tenantId) {
  if (!sessionId || !content) return;
  await pool.query(
    'INSERT INTO chat_history (tenant_id, session_id, role, content, provider) VALUES (?, ?, ?, ?, ?)',
    [tenantId, sessionId, role, String(content), provider || null]
  );
}

function hasKeyInformation(text) {
  return COMPRESS_KEEP_KEYWORDS.some((kw) => text.includes(kw));
}

function compressMessage(msg) {
  const c = msg.content || '';
  if (!c) return null;

  // 寒暄检测：短文本且匹配寒暄模式 → 丢弃
  if (c.length < COMPRESS_DROP_IF_SHORTER && COMPRESS_DROP_PATTERNS.test(c)) {
    return null;
  }

  // Tool 消息：截断过长的结果，只保留摘要
  if (msg.role === 'tool') {
    if (c.length > 2000) {
      // 尝试解析 JSON 并提取关键信息
      try {
        const parsed = JSON.parse(c);
        if (Array.isArray(parsed)) {
          return { role: 'tool', tool_call_id: msg.tool_call_id, content: `[${parsed.length} 条记录]` };
        } else if (typeof parsed === 'object' && parsed !== null) {
          const keys = Object.keys(parsed).slice(0, 5);
          return { role: 'tool', tool_call_id: msg.tool_call_id, content: `{${keys.join(', ')}...}` };
        }
      } catch {
        // 不是 JSON，截断处理
        return { role: 'tool', tool_call_id: msg.tool_call_id, content: c.slice(0, 200) + '...[已截断]' };
      }
    }
    return { role: 'tool', tool_call_id: msg.tool_call_id, content: c };
  }

  if (msg.role === 'user') {
    // 用户消息：有意图关键词则保留原文，太短且无关键词则丢弃
    if (!hasKeyInformation(c) && c.length < 20) {
      return null;
    }
    return { role: 'user', content: c };
  }

  // assistant 消息：截断超长内容，提取关键 ID
  const truncated = c.length > 300 ? c.slice(0, 300) + '...[已截断]' : c;
  const idMatch = c.match(/(?:工单|ticket|项目|客户)[#：:\s]*([A-Za-z0-9_-]{2,})/i);
  const parts = [truncated];
  if (idMatch) {
    parts.push(`提取ID: ${idMatch[1]}`);
  }
  return { role: 'assistant', content: parts.join(' | ') };
}

function compressHistory(messages) {
  if (!messages || messages.length <= 4) return messages;
  const recent = messages.slice(-4); // 完整保留最近 2 轮
  const older = messages.slice(0, -4);
  const compressed = older.map(compressMessage).filter((m) => m !== null);
  return [...compressed, ...recent];
}

export async function buildMessages(sessionId, userText, isGroup) {
  // For DM (私聊), only keep last 2 messages to minimize context window usage
  // For group chat, use normal compression
  const history = await getSessionHistory(sessionId, isGroup ? 10 : 2);
  const messages = isGroup
    ? [
        { role: 'system', content: DEFAULT_SYSTEM_PROMPT_GROUP },
        ...compressHistory(history),
        { role: 'user', content: userText }
      ]
    : [
        { role: 'system', content: DEFAULT_SYSTEM_PROMPT_DM },
        ...history,
        { role: 'user', content: userText }
      ];
  return messages;
}

function shouldAttemptTicketTool(userText) {
  if (!userText) return false;
  const lowered = String(userText).toLowerCase();
  if (/ticket|工单/.test(lowered)) return true;
  return /创建工单|新建工单|开单|报障|报修/.test(lowered);
}

function extractLabeledValue(text, labels, stopLabels) {
  if (!text) return '';
  const labelPattern = labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const stopPattern = stopLabels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(?:${labelPattern})\\s*[:：]\\s*([\\s\\S]*?)\\s*(?=(?:${stopPattern})\\s*[:：]|$)`, 'i');
  const match = text.match(re);
  return match ? String(match[1] || '').trim() : '';
}

async function resolveCustomerIdByName(name, tenantId) {
  const nameTrim = String(name || '').trim();
  if (!nameTrim) return null;
  const tid = tenantId || null;
  const exact = await prisma.customers.findFirst({
    where: { OR: [{ company_name: nameTrim }, { short_name: nameTrim }], ...(tid ? { tenant_id: tid } : {}) },
    select: { id: true, company_name: true, short_name: true }
  });
  if (exact?.id) return exact.id;
  const contains = await prisma.customers.findMany({
    where: {
      OR: [
        { company_name: { contains: nameTrim } },
        { short_name: { contains: nameTrim } }
      ],
      ...(tid ? { tenant_id: tid } : {})
    },
    select: { id: true },
    take: 2
  });
  if (contains.length === 1) return contains[0].id;
  return null;
}

async function resolveUserIdByName(name, tenantId) {
  const nameTrim = String(name || '').trim();
  if (!nameTrim) return null;
  const tid = tenantId || null;
  const exact = await prisma.users.findFirst({
    where: { name: { equals: nameTrim }, ...(tid ? { tenant_id: tid } : {}) },
    select: { id: true }
  });
  if (exact?.id) return exact.id;
  const contains = await prisma.users.findMany({
    where: { name: { contains: nameTrim }, ...(tid ? { tenant_id: tid } : {}) },
    select: { id: true },
    take: 2
  });
  if (contains.length === 1) return contains[0].id;
  return null;
}

function normalizePriority(input) {
  const raw = String(input || '').trim().toLowerCase();
  if (!raw) return null;
  if (['urgent', '紧急', 'p0', '高'].includes(raw)) return 'Urgent';
  if (['high', '高优', '高'].includes(raw)) return 'High';
  if (['low', '低', '低优'].includes(raw)) return 'Low';
  return 'Medium';
}

function parseWatcherNames(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return [];
  const names = [];
  const atMatches = [...value.matchAll(/@([^\s,，、;；\n]+)/g)];
  if (atMatches.length) {
    for (const match of atMatches) {
      const name = String(match[1] || '').trim();
      if (name) names.push(name);
    }
  }
  const cleaned = value.replace(/@([^\s,，、;；\n]+)/g, ' ').trim();
  if (cleaned) {
    const parts = cleaned.split(/[，,、;；\n]+/).map((part) => part.trim()).filter(Boolean);
    names.push(...parts);
  }
  return [...new Set(names)];
}

function parseTicketFields(userText) {
  const labels = [
    '客户',
    '客户名',
    '客户名称',
    '标题',
    '工单标题',
    '问题描述',
    '描述',
    '问题',
    '负责人',
    '指派',
    '优先级',
    '分类',
    '类别',
    '关注人',
    '抄送',
    '抄送人'
  ];
  const customerName = extractLabeledValue(userText, ['客户', '客户名', '客户名称'], labels);
  const title = extractLabeledValue(userText, ['标题', '工单标题'], labels);
  const description = extractLabeledValue(userText, ['问题描述', '描述', '问题'], labels);
  const assigneeName = extractLabeledValue(userText, ['负责人', '指派'], labels);
  const priority = extractLabeledValue(userText, ['优先级'], labels);
  const category = extractLabeledValue(userText, ['分类', '类别'], labels);
  const watcherRaw = extractLabeledValue(userText, ['关注人', '抄送', '抄送人'], labels);
  const watcherNames = parseWatcherNames(watcherRaw);
  return {
    customerName,
    title,
    description,
    assigneeName,
    priority,
    category,
    watcherNames
  };
}

async function _handleCreateTicketFromAi({ aiModel: _aiModel, userText, message, chatId: _chatId, tenantId }) {
  if (!shouldAttemptTicketTool(userText)) {
    return { handled: false };
  }
  const parsed = parseTicketFields(userText);
  let title = parsed.title;
  let description = parsed.description;
  const customerName = parsed.customerName;
  const assigneeName = parsed.assigneeName;
  const priority = normalizePriority(parsed.priority) || 'Medium';
  const category = parsed.category || null;
  const watcherNames = Array.isArray(parsed.watcherNames) ? parsed.watcherNames : [];

  if (!description) {
    description = userText.trim();
  }
  if (!title) {
    const firstLine = description.split('\n')[0].trim();
    title = firstLine.slice(0, 80) || '工单';
  }

  if (!title || !description) {
    return { handled: true, response: '请提供工单标题和问题描述，例如：创建工单 标题：无法登录 描述：登录时报错 500' };
  }

  const { userId, userName } = await feishuGroupService.getOperatorFromMessage(message);
  const creatorId = Number.isFinite(userId) && userId > 0 ? userId : null;
  if (!creatorId) {
    return { handled: true, response: '未识别到你的系统账号，请先绑定飞书账号与系统用户后再创建工单。' };
  }
  const customerIdResolved = await resolveCustomerIdByName(customerName, tenantId);
  if (customerName && !customerIdResolved) {
    return { handled: true, response: `未找到客户“${customerName}”，请提供客户ID或在系统中添加该客户。` };
  }
  const customerId = customerIdResolved || await getDefaultCustomerId();
  if (!customerId) {
    return { handled: true, response: '未配置可用客户，请在系统设置中设置默认客户后再试。' };
  }
  if (!assigneeName) {
    return { handled: true, response: '负责人为必填，请补充负责人，例如：负责人：张三' };
  }
  const assigneeId = await resolveUserIdByName(assigneeName, tenantId);
  if (!assigneeId) {
    return { handled: true, response: `未找到负责人“${assigneeName}”，请检查姓名是否与系统一致。` };
  }

  let watcherIds = [];
  if (watcherNames.length > 0) {
    const resolved = [];
    const unresolved = [];
    for (const name of watcherNames) {
      const uid = await resolveUserIdByName(name, tenantId);
      if (uid) resolved.push(uid);
      else unresolved.push(name);
    }
    if (unresolved.length > 0) {
      return { handled: true, response: `未找到关注人：${unresolved.join('、')}，请检查姓名是否与系统一致。` };
    }
    watcherIds = resolved;
  }

  const ticketData = {
    customerId,
    title,
    description,
    status: 'Open',
    priority,
    category,
    assignedTo: assigneeId,
    createdBy: creatorId,
    createdVia: 'feishu_ai',
    watcherIds: watcherIds.length > 0 ? watcherIds : undefined,
    skipAutoWatcher: true
  };

  try {
    const actionUserId = String(creatorId);
    const ticket = await ticketService.createTicket(
      actionUserId,
      userName || 'Feishu AI',
      'feishu_ai',
      ticketData
    );
    if (!ticket?.id) {
      return { handled: true, response: '创建工单失败，请稍后重试。' };
    }
    const customerLabel = customerName ? `，客户：${customerName}` : '';
    const assigneeLabel = assigneeName ? `，负责人：${assigneeName}` : '';
    return { handled: true, response: `已创建工单 #${ticket.id}：${title}${customerLabel}${assigneeLabel}` };
  } catch (error) {
    logger.error('[FEISHU_AI] Ticket creation failed', error);
    return { handled: true, response: '创建工单失败，请稍后重试。' };
  }
}

export async function handleAiMessageEvent(event, tenantId) {
  const message = event?.message || event;
  const chatId = message?.chat_id || message?.open_chat_id || event?.chat_id;
  const resolvedTenantId = tenantId || event?.auth?.tenant_id || null;
  logger.info('[FEISHU_AI] handleAiMessageEvent 入口', {
    chatId,
    messageId: message?.message_id,
    tenantId: resolvedTenantId,
    eventAuthTenantId: event?.auth?.tenant_id,
    senderType: message?.sender?.sender_type,
    senderId: message?.sender?.id,
    openId: message?.sender?.sender_id?.open_id,
    chatType: message?.chat_type,
    content: message?.content,
  });
  if (!chatId) {
    logger.warn('[FEISHU_AI] Missing chat_id; skipping message');
    return null;
  }

  const messageId = message?.message_id;
  if (isDuplicate(messageId)) {
    logger.info('[FEISHU_AI] Skip: duplicate message', { chatId, messageId });
    return null;
  }

  const config = await getRawConfig(resolvedTenantId);
  const botEnabled = await isBotEnabled(resolvedTenantId);
  logger.info('[FEISHU_AI] botEnabled 检查', { botEnabled, feishu_app_id: config?.feishu_app_id });
  if (!botEnabled) {
    logger.info('[FEISHU_AI] Bot disabled; skipping message');
    return null;
  }

  if (isSenderBot(message?.sender, config)) {
    logger.info('[FEISHU_AI] Skip: sender is bot', {
      chatId,
      messageId: message?.message_id,
      senderOpenId: message?.sender?.sender_id?.open_id,
      senderUserId: message?.sender?.sender_id?.user_id
    });
    return null;
  }

  const groupChat = isGroupChat(message);
  const p2pChat = isP2PChat(message);
  const mentionSummary = summarizeMentions(message?.mentions || []);
  logger.info('[FEISHU_AI] Incoming message', {
    chatId,
    messageId: message?.message_id,
    chatType: message?.chat_type,
    messageType: message?.message_type,
    groupChat,
    p2pChat,
    senderOpenId: message?.sender?.sender_id?.open_id,
    senderUserId: message?.sender?.sender_id?.user_id,
    mentionSummary
  });

  if (groupChat && !isBotMentioned(message, config)) {
    logger.info('[FEISHU_AI] Skip: group chat without bot mention', {
      chatId,
      messageId: message?.message_id
    });
    return null;
  }
  if (!groupChat && !p2pChat) {
    logger.info('[FEISHU_AI] Skip: unsupported chat type', { chatType: message?.chat_type });
    return null;
  }

  let messageBody = null;
  if (typeof feishuGroupService.extractMessageBody === 'function') {
    try {
      messageBody = feishuGroupService.extractMessageBody(message?.content, {
        includeTitle: true,
        stripLeadingMention: groupChat,
      });
      logger.info('[FEISHU_AI] extractMessageBody 结果', { messageBody });
    } catch (error) {
      logger.warn('[FEISHU_AI] extractMessageBody failed; fallback to extractTextFromMessage', error?.message || error);
    }
  }
  if (!messageBody) {
    const fallbackText = typeof feishuGroupService.extractTextFromMessage === 'function'
      ? feishuGroupService.extractTextFromMessage(message?.content)
      : '';
    messageBody = { text: fallbackText || '', html: '' };
  }
  const userText = (messageBody.text || '').trim();
  if (!userText) {
    logger.info('[FEISHU_AI] Skip: empty message text', {
      chatId,
      messageId: message?.message_id,
      htmlLength: (messageBody.html || '').length
    });
    return null;
  }

  const senderOpenId = message?.sender?.sender_id?.open_id;
  const sessionId = groupChat
    ? `feishu-ai:group:${chatId}`
    : `feishu-ai:dm:${senderOpenId || chatId}`;
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  try {
    logger.info('[FEISHU_AI] Parsed message body', {
      chatId,
      messageId: message?.message_id,
      textLength: userText.length,
      textBytes: Buffer.byteLength(userText, 'utf8'),
      textHash: hashText(userText),
      htmlLength: (messageBody.html || '').length,
      htmlBytes: Buffer.byteLength(messageBody.html || '', 'utf8'),
      sessionId
    });

    // 工单关键字优先：先尝试关键字/命令处理，未匹配再走大模型（Skills）
    const keywordResult = await feishuGroupService.tryHandleByKeywordOrCommand(chatId, message, userText);
    if (keywordResult.handled) {
      const client = await reinitializeAiClient(config);
      if (client) {
        if (keywordResult.sendCard) {
          await feishuClient.sendAdvancedMessage(chatId, keywordResult.sendCard);
        } else if (!keywordResult.alreadySent) {
          await client.sendBotMessage(chatId, keywordResult.response || '已处理。', 'text');
        }
      }
      logger.info('[FEISHU_AI] Handled by keyword/command', { chatId, hadCard: Boolean(keywordResult.sendCard) });
      return null;
    }

    const tid = resolvedTenantId || null;
    const { userId: operatorUserId, userName: operatorUserName } =
      await feishuGroupService.getOperatorFromMessage(message);
    logger.info('[FEISHU_AI] getOperatorFromMessage 结果', {
      chatId,
      operatorUserId,
      operatorUserName,
      tid,
    });

    const chatMessages = await buildMessages(sessionId, userText, groupChat);
    const firstMsg = chatMessages?.[0];
    const lastMsg = chatMessages?.[chatMessages.length - 1];
    logger.info('[FEISHU_AI] Delegating to AI chat service (Skills)', {
      sessionId,
      chatId,
      messageCount: chatMessages.length,
      operatorUserId,
      operatorUserName,
      tid,
      firstMsgRole: firstMsg?.role,
      firstMsgContentPreview: String(firstMsg?.content || '').slice(0, 100),
      lastMsgRole: lastMsg?.role,
      lastMsgContentPreview: String(lastMsg?.content || '').slice(0, 200),
    });

    const { model: feishuModel, fromAssignment } = await getAiModelForModule('feishu_ai', () => getActiveAiModel('feishu_ai_chat'), 'feishu_ai_chat', tid);
    logger.info('[FEISHU_AI] getAiModelForModule 结果', {
      chatId,
      sessionId,
      fromAssignment,
      feishuModelProvider: feishuModel?.provider,
      feishuModelName: feishuModel?.modelName,
      feishuModelHasApiKey: !!(feishuModel?.apiKey),
      tid,
    });
    let aiResult = null;
    let aiResultStage = 'unknown';
    try {
      logger.info('[FEISHU_AI] 调用 chatWithTools 之前', {
        chatId, sessionId, tid,
        operatorUserId, operatorUserName,
        messageCount: chatMessages.length,
        feishuModelProvider: feishuModel?.provider,
        feishuModelName: feishuModel?.modelName,
      });
      aiResultStage = 'chatWithTools';
      aiResult = await chatWithTools({
        messages: chatMessages,
        sessionId,
        provider: feishuModel.provider,
        modelName: feishuModel.modelName,
        tenantId: tid,
        caller: {
          userId: operatorUserId || '1',
          userName: operatorUserName || 'Feishu AI',
          source: 'feishu',
        },
        operation: 'feishu_ai_chat',
        requestId,
      });
      aiResultStage = 'chatWithTools_done';
    } catch (innerErr) {
      logger.error('[FEISHU_AI] chatWithTools 抛出异常', {
        chatId, sessionId, tid,
        stage: aiResultStage,
        error: innerErr?.message || String(innerErr),
        code: innerErr?.code,
        stack: innerErr?.stack ? innerErr.stack.split('\n').slice(0, 5).join(' | ') : undefined,
      });
      throw innerErr;
    }
    const responseText = aiResult.content;
    logger.info('[FEISHU_AI] AI response received', {
      sessionId,
      provider: aiResult.provider,
      modelName: aiResult.modelName,
      latencyMs: Date.now() - startedAt,
      responseLength: (responseText || '').length,
      responseHash: hashText(responseText || '')
    });

    const client = await reinitializeAiClient(config);
    if (!client) {
      logger.warn('[FEISHU_AI] AI client not initialized; reply not sent', { chatId, sessionId });
      return null;
    }

    await client.sendBotMessage(chatId, responseText || '当前未生成有效回复，请稍后再试。', 'text');
    logger.info('[FEISHU_AI] Reply sent', {
      chatId,
      sessionId,
      responseLength: (responseText || '').length
    });
    await logChatTurn({
      requestId,
      userId: operatorUserId || undefined,
      userName: operatorUserName || undefined,
      source: 'feishu',
      sessionOrTraceId: sessionId,
      durationMs: Date.now() - startedAt,
      resultStatus: 'ok',
      userInput: userText,
      aiOutput: responseText || '',
    });
    return null;
  } catch (error) {
    const errMsg = error?.message ?? String(error);
    const errCode = error?.code;
    const errStack = error?.stack;
    const stage = error?.stage || 'unknown';
    logger.error('[FEISHU_AI] Failed to handle message', {
      chatId,
      messageId: message?.message_id,
      tenantId: resolvedTenantId,
      tid,
      operatorUserId,
      operatorUserName,
      sessionId,
      error: errMsg,
      code: errCode,
      stage,
      innerStage: aiResultStage,
      stack: errStack ? errStack.split('\n').slice(0, 8).join(' | ') : undefined,
    });
    reportErrorToSystemLog(error, null, { path: '[feishu-ai]', stage: 'handleAiMessageEvent' });
    try {
      const operator = await feishuGroupService.getOperatorFromMessage(message);
      await logChatTurn({
        requestId,
        userId: operator?.userId,
        userName: operator?.userName,
        source: 'feishu',
        sessionOrTraceId: sessionId,
        durationMs: Date.now() - startedAt,
        resultStatus: 'INTERNAL_ERROR',
        userInput: userText,
        aiOutput: null,
      });
    } catch { /* ignore audit failure */ }
    const mid = message?.message_id;
    if (hasAlreadySentErrorReply(mid)) {
      logger.info('[FEISHU_AI] Skip duplicate error reply', { chatId, messageId: mid });
      return null;
    }
    const auditUrl = getAuditUrlForRequestId(requestId);
    const requestIdLine = `RequestID: ${requestId}`;
    const errorMessage = auditUrl
      ? `AI 处理失败，请稍后重试。${requestIdLine}\n查看审计记录：${auditUrl}`
      : `AI 处理失败，请稍后重试。${requestIdLine}`;
    try {
      const client = await reinitializeAiClient(config);
      if (client) {
        await client.sendBotMessage(chatId, errorMessage, 'text');
        markErrorReplySent(mid);
      }
    } catch (sendError) {
      logger.warn('[FEISHU_AI] Failed to send error reply', sendError?.message || sendError);
    }
    return null;
  }
}
