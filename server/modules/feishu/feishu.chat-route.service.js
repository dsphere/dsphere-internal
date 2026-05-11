/**
 * 飞书群消息路由服务
 * 统一识别群类型（工单群 / 迭代群 / 销售群 / 未知群），
 * 并把消息分发到对应逻辑，避免所有群都走工单机器人路径。
 */

import crypto from 'crypto';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { findIterationBindingByChatId, findProjectBindingByChatId, normalizeChatId } from './feishu.binding.service.js';
import { getGroupRoutingConfig, getRawConfig } from './feishu.config.service.js';
import feishuGroupService from './feishu.group.service.js';
import { handleProgressCommand } from './feishu.iteration-automation.service.js';
import { buildMessages } from './feishu.ai-chat.service.js';
import { chatWithTools } from '../../utils/aiChatService.js';
import { getAiModelForModule, getActiveAiModel } from '../../utils/aiModelHelper.js';


const logger = createFeishuLogger('feishu-chat-route');

const _processedEventIds = new Map();
const _isSenderBot = false;

export const FEISHU_GROUP_TYPES = {
  TICKET: 'ticket',
  ITERATION: 'iteration',
  SALES: 'sales',
  UNKNOWN: 'unknown',
  P2P: 'p2p',
};

function buildChatIdCandidates(chatId) {
  const raw = String(chatId || '').trim();
  if (!raw) return [];
  const normalized = normalizeChatId(raw);
  const withoutPrefix = normalized.startsWith('oc_') ? normalized.slice(3) : normalized;
  return [...new Set([raw, normalized, withoutPrefix].filter(Boolean))];
}

function isP2PChat(message) {
  const chatType = String(message?.chat_type || '').trim().toLowerCase();
  if (chatType === 'p2p' || chatType === 'private') return true;
  const chatId = String(message?.chat_id || message?.open_chat_id || '').trim();
  return chatId.startsWith('ou_');
}

function isBotMentioned(message, config) {
  if (isP2PChat(message)) return true;

  const mentions = Array.isArray(message?.mentions) ? message.mentions : [];
  if (mentions.length === 0) return false;

  const appId = String(config?.feishu_app_id || '').trim();
  const botUserId = String(config?.feishu_bot_user_id || '').trim();

  return mentions.some((mention) => {
    const mentionOpenId = mention?.id?.open_id;
    const mentionUserId = mention?.id?.user_id;
    const mentionAppId = mention?.id?.app_id;
    const mentionName = String(mention?.name || '');

    if (botUserId && (mentionOpenId === botUserId || mentionUserId === botUserId)) return true;
    if (mentionAppId && appId && mentionAppId === appId) return true;
    if (mentionName && (
      mentionName.toLowerCase().includes('bot')
      || mentionName.includes('机器人')
      || mentionName.includes('AI-')
      || mentionName.includes('Wiki')
    )) {
      return true;
    }
    return !mentionUserId && Boolean(mentionOpenId);
  });
}

function getFirstMeaningfulLine(text) {
  const lines = String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines[0] || '';
}

function isIterationProgressQuery(text) {
  const firstLine = getFirstMeaningfulLine(text);
  if (!firstLine) return false;
  return /^(?:\/)?(?:进度|status|状态|progress)(?:\s|[:：-]|$)/i.test(firstLine);
}

function isChatIdInList(chatId, list = []) {
  const candidates = new Set(buildChatIdCandidates(chatId));
  for (const item of list) {
    for (const candidate of buildChatIdCandidates(item)) {
      if (candidates.has(candidate)) return true;
    }
  }
  return false;
}

async function findTicketBindingByChatId(chatId) {
  const possibleIds = buildChatIdCandidates(chatId);
  if (possibleIds.length === 0) return null;
  return prisma.ticket_feishu_groups.findFirst({
    where: {
      OR: possibleIds.map((id) => ({ feishu_group_id: id })),
    },
    select: {
      id: true,
      ticket_id: true,
      feishu_group_id: true,
      group_name: true,
      tenant_id: true,
    },
  });
}

export async function detectFeishuGroupContext(chatId) {
  const normalizedChatId = normalizeChatId(String(chatId || '').trim());
  if (!normalizedChatId) {
    return { groupType: FEISHU_GROUP_TYPES.UNKNOWN, chatId: normalizedChatId, source: 'missing-chat-id' };
  }

  const ticketBinding = await findTicketBindingByChatId(normalizedChatId);
  if (ticketBinding) {
    return {
      groupType: FEISHU_GROUP_TYPES.TICKET,
      chatId: normalizedChatId,
      source: 'ticket_feishu_groups',
      ticketId: ticketBinding.ticket_id,
      tenantId: ticketBinding.tenant_id,
      binding: ticketBinding,
    };
  }

  const iterationBinding = await findIterationBindingByChatId(normalizedChatId);
  if (iterationBinding) {
    return {
      groupType: FEISHU_GROUP_TYPES.ITERATION,
      chatId: normalizedChatId,
      source: 'iteration_feishu_groups',
      iterationId: iterationBinding.iteration_id,
      tenantId: iterationBinding.tenant_id,
      binding: iterationBinding,
    };
  }

  const projectBinding = await findProjectBindingByChatId(normalizedChatId);
  if (projectBinding) {
    return {
      groupType: FEISHU_GROUP_TYPES.SALES,
      chatId: normalizedChatId,
      source: 'project_feishu_groups',
      projectId: projectBinding.project_id,
      tenantId: projectBinding.tenant_id,
      binding: projectBinding,
    };
  }

  const routeConfig = await getGroupRoutingConfig();
  if (isChatIdInList(normalizedChatId, routeConfig.salesGroupChatIds)) {
    return {
      groupType: FEISHU_GROUP_TYPES.SALES,
      chatId: normalizedChatId,
      source: 'feishu_tenant_settings.feishu_sales_group_chat_ids',
    };
  }

  return {
    groupType: FEISHU_GROUP_TYPES.UNKNOWN,
    chatId: normalizedChatId,
    source: 'unmatched',
  };
}

export async function handleNonTicketGroupMessage(message, context = {}) {
  const chatId = String(message?.chat_id || message?.open_chat_id || context?.chatId || '').trim();
  const _routeConfig = await getGroupRoutingConfig();
  const rawConfig = await getRawConfig();
  const { text } = feishuGroupService.extractMessageBody(message?.content, { stripLeadingMention: true });
  const mentioned = isBotMentioned(message, rawConfig);

  logger.info('[FEISHU_ROUTE] 非工单群消息进入分流', {
    chatId,
    groupType: context?.groupType || FEISHU_GROUP_TYPES.UNKNOWN,
    source: context?.source || 'unknown',
    mentioned,
    preview: text.slice(0, 80),
  });

  // 迭代群内「进度」关键词（无需 @机器人）
  if (context?.groupType === FEISHU_GROUP_TYPES.ITERATION && isIterationProgressQuery(text)) {
    const sent = await handleProgressCommand(chatId);
    if (sent) {
      return { handled: true, alreadySent: true };
    }
  }

  if (!mentioned) {
    return { handled: false };
  }

  // @机器人 后尝试查询命令（销售项目/迭代/个人晨报）
  try {
    const { handleBotQueryCommand } = await import('./feishu.bot-query.service.js');
    const queryResult = await handleBotQueryCommand(chatId, message, text, {
      groupType: context?.groupType,
      projectId: context?.projectId,
      iterationId: context?.iterationId,
    });
    if (queryResult.handled) {
      return queryResult;
    }
  } catch (err) {
    logger.warn('[FEISHU_ROUTE] bot query command error', { error: err?.message });
  }

  // help 命令：返回帮助卡片（按群类型差异化）
  const trimmed = String(text || '').trim().toLowerCase();
  if (/^(?:\/)?(?:help|帮助)(?:\s|$)/.test(trimmed)) {
    const helpType = context?.groupType || 'unknown';
    try {
      const helpCard = feishuGroupService.getHelpCard(helpType);
      return { handled: true, sendCard: helpCard };
    } catch {
      return { handled: true, response: feishuGroupService.getHelpMessage(helpType) };
    }
  }

  // 未匹配查询命令，走 AI 聊天
  logger.info('[FEISHU_ROUTE] 未匹配命令，交给 AI 处理', { chatId, groupType: context?.groupType });
  const sessionId = `feishu-ai:group:${chatId}`;
  const { userId: operatorUserId, userName: operatorUserName } = await feishuGroupService.getOperatorFromMessage(message);
  const chatMessages = await buildMessages(sessionId, text, true);
  let tid = context?.tenantId || null;
  // 未绑定群的 tenantId 查找：直接查 feishu_tenant_settings 表用 feishu_app_id 匹配
  if (!tid) {
    logger.warn('[FEISHU_ROUTE] 群未绑定租户，尝试通过 feishu_app_id 查找', { chatId });
    // 从 feishu_tenant_settings 表查找 feishu_app_id 对应的 tenant_id
    const allTenantSettings = await prisma.feishu_tenant_settings.findMany({
      where: { feishu_app_id: { not: null } },
      select: { tenant_id: true, feishu_app_id: true },
    });
    // 优先找有 app_id 的第一条记录（本地只有一个 org 配了飞书）
    const matched = allTenantSettings.find(r => String(r.feishu_app_id || '').trim() !== '');
    if (matched) {
      tid = matched.tenant_id;
      logger.info('[FEISHU_ROUTE] 通过 feishu_app_id 找到 tenantId', { chatId, appId: matched.feishu_app_id, tid });
    }
  }
  if (!tid) {
    logger.warn('[FEISHU_ROUTE] 无法确定 tenantId，跳过 AI 聊天路由', { chatId });
    return { handled: false };
  }
  const { model: feishuModel } = await getAiModelForModule(
    'feishu_ai_group',
    () => getActiveAiModel('feishu_ai_group_chat'),
    'feishu_ai_group_chat',
    tid
  );
  const result = await chatWithTools({
    messages: chatMessages,
    sessionId,
    provider: feishuModel.provider,
    modelName: feishuModel.modelName,
    tenantId: tid,
    caller: {
      userId: operatorUserId || '1',
      userName: operatorUserName || 'Feishu Group AI',
      source: 'feishu_group',
    },
    operation: 'feishu_ai_group_chat',
    requestId: crypto.randomUUID(),
  });
  return { handled: true, response: result.content };
}

export default {
  FEISHU_GROUP_TYPES,
  detectFeishuGroupContext,
  handleNonTicketGroupMessage,
};
