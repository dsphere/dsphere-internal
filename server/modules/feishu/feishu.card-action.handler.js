/**
 * 飞书卡片按钮回调处理器
 * 处理状态卡按钮点击事件
 */

import { createFeishuLogger } from './feishu.logger.js';
import prisma from '../../utils/prisma.js';
import * as ticketService from '../tickets/ticket.service.js';
import {
  buildStatusCard,
  buildFollowupFormCard,
  buildPauseReasonFormCard,
  buildPersonSelectCard,
  buildSuccessCard,
  buildHelpCard
} from './feishu.card-templates.js';
import {
  formatErrorCard,
  mapErrorToKey
} from './feishu.error-messages.js';

const logger = createFeishuLogger('feishu-card-action');

function parseLinkedTaskIdList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/**
 * 根据飞书 open_id 查找系统用户
 * @param {string} openId 飞书 open_id
 * @returns {Promise<Object|null>} 用户对象或 null
 */
export async function findUserByOpenId(openId) {
  if (!openId) return null;
  
  try {
    // 先从 feishu_group_members 查找
    const member = await prisma.feishu_group_members.findFirst({
      where: { feishu_user_id: openId },
      include: { users: true }
    });
    if (member?.users) {
      return member.users;
    }
    
    // 再从 users 表的 feishu_open_id 字段查找
    const user = await prisma.users.findFirst({
      where: { feishu_open_id: openId }
    });
    return user;
  } catch (error) {
    logger.error('[CARD_ACTION] 查找用户失败:', { openId, error: error.message });
    return null;
  }
}

/**
 * 获取工单信息
 * @param {number} ticketId 工单 ID
 * @returns {Promise<Object|null>} 工单对象或 null
 */
export async function getTicket(ticketId) {
  if (!ticketId) return null;
  
  try {
    const ticket = await prisma.tickets.findUnique({
      where: { id: parseInt(ticketId) },
      include: {
        users_tickets_assigned_toTousers: { select: { id: true, name: true } },
        customers: { select: { id: true, company_name: true, short_name: true } },
        ticket_attachments: { select: { id: true } }
      }
    });
    return ticket;
  } catch (error) {
    logger.error('[CARD_ACTION] 获取工单失败:', { ticketId, error: error.message });
    return null;
  }
}

/**
 * 格式化工单对象供卡片使用
 * @param {Object} ticket 工单数据库对象
 * @returns {Object} 格式化后的工单对象
 */
export function formatTicketForCard(ticket) {
  if (!ticket) return null;
  
  const statusTextMap = {
    Open: '待处理',
    In_Progress: '处理中',
    Paused: '已暂停',
    Resolved: '已解决',
    Closed: '已关闭'
  };
  
  const linkedTaskCount = parseLinkedTaskIdList(ticket.linked_task_ids).length;
  const deliverableCount = Array.isArray(ticket.ticket_attachments) ? ticket.ticket_attachments.length : 0;
  
  return {
    id: ticket.id,
    title: ticket.title || '无标题',
    status: ticket.status,
    statusText: statusTextMap[ticket.status] || ticket.status,
    assignedTo: ticket.users_tickets_assigned_toTousers?.name || '未分配',
    customer: ticket.customers?.short_name || ticket.customers?.company_name || '未知',
    priority: ticket.priority || 'Medium',
    createdAt: ticket.created_at ? new Date(ticket.created_at).toLocaleString('zh-CN') : '-',
    taskSummary: linkedTaskCount > 0 ? `${linkedTaskCount} 项` : '暂无任务',
    deliverableSummary: deliverableCount > 0 ? `${deliverableCount} 项` : '暂无交付物'
  };
}

/**
 * 处理卡片按钮回调
 * @param {Object} event 飞书卡片回调事件
 * @param {Object} context 上下文信息
 * @returns {Promise<Object|null>} 返回卡片内容（用于更新）或 null
 */
export async function handleCardAction(event, _context = {}) {
  const { action, open_id: operatorOpenId } = event || {};
  
  if (!action || !action.value) {
    logger.warn('[CARD_ACTION] 无效的回调事件:', { event });
    return null;
  }
  
  const { action: actionType, ticketId } = action.value;
  
  logger.info('[CARD_ACTION] 收到卡片回调:', {
    actionType,
    ticketId,
    operatorOpenId
  });
  
  // 处理不需要用户验证的操作
  if (actionType === 'help') {
    return buildHelpCard();
  }
  
  if (actionType === 'cancel') {
    return null; // 取消操作，不更新卡片
  }
  
  // status 是只读操作，不需要用户验证
  if (actionType === 'status' && ticketId) {
    try {
      const ticket = await getTicket(ticketId);
      if (!ticket) {
        return formatErrorCard('TICKET_NOT_FOUND');
      }
      const formattedTicket = formatTicketForCard(ticket);
      const appUrl = `${process.env.APP_URL || ''}/tickets/${ticketId}`;
      return buildStatusCard(formattedTicket, {
        ticketUrl: appUrl,
        taskSummary: formattedTicket?.taskSummary,
        deliverableSummary: formattedTicket?.deliverableSummary,
      });
    } catch (error) {
      logger.error('[CARD_ACTION] 查看状态失败:', error.message);
      return formatErrorCard('SYSTEM_ERROR');
    }
  }
  
  try {
    // 查找操作者（写操作需要验证）
    const operator = await findUserByOpenId(operatorOpenId);
    if (!operator) {
      logger.warn('[CARD_ACTION] 操作者未找到:', { operatorOpenId });
      return formatErrorCard('ACCOUNT_NOT_LINKED', {
        bindingUrl: `${process.env.APP_URL || ''}/settings/feishu-binding`
      });
    }
    
    // 需要工单的操作
    if (!ticketId) {
      return formatErrorCard('TICKET_NOT_FOUND');
    }
    
    const ticket = await getTicket(ticketId);
    if (!ticket) {
      return formatErrorCard('TICKET_NOT_FOUND');
    }

    const appUrl = `${process.env.APP_URL || ''}/tickets/${ticketId}`;
    
    // 根据操作类型处理（需要用户验证的写操作）
    switch (actionType) {
      case 'followup':
        return buildFollowupFormCard(ticketId, { ticketTitle: ticket.title });
        
      case 'start_progress':
      case 'continue':
        // 开始处理和继续处理都是将状态改为 In_Progress
        return await handleStartProgress(ticket, operator);
        
      case 'pause':
        return buildPauseReasonFormCard(ticketId, { ticketTitle: ticket.title });
        
      case 'resolve':
        return await handleResolve(ticket, operator);
        
      case 'assign':
        return buildPersonSelectCard(ticketId, 'assign');
        
      case 'watch':
        return buildPersonSelectCard(ticketId, 'watch');
        
      case 'view':
        // 返回一个简单卡片，包含链接
        return {
          type: 'interactive',
          content: {
            config: { wide_screen_mode: true },
            elements: [{
              tag: 'action',
              actions: [{
                tag: 'button',
                text: { tag: 'plain_text', content: '在系统中查看工单详情' },
                type: 'primary',
                url: appUrl
              }]
            }]
          }
        };
        
      case 'submit_followup':
        return await handleSubmitFollowup(ticket, operator, action.value);
        
      case 'submit_pause':
        return await handleSubmitPause(ticket, operator, action.value);
        
      default:
        logger.warn('[CARD_ACTION] 未知操作类型:', { actionType });
        return null;
    }
  } catch (error) {
    logger.error('[CARD_ACTION] 处理失败:', { error: error.message, stack: error.stack });
    const errorKey = mapErrorToKey(error);
    return formatErrorCard(errorKey);
  }
}

/**
 * 处理"开始处理"操作
 */
async function handleStartProgress(ticket, operator) {
  const ticketId = ticket.id;
  const currentStatus = ticket.status;
  
  // 检查状态是否允许
  if (currentStatus !== 'Open' && currentStatus !== 'Paused') {
    if (currentStatus === 'In_Progress') {
      return formatErrorCard('ALREADY_IN_PROGRESS');
    }
    return formatErrorCard('INVALID_STATUS_TRANSITION');
  }
  
  try {
    await ticketService.updateTicketStatus(
      ticketId,
      operator.id,
      operator.name,
      null, // ipAddress
      { toStatus: 'In_Progress' }
    );
    
    return buildSuccessCard('start_progress', {
      summary: `工单 #${ticketId} 已开始处理`
    });
  } catch (error) {
    logger.error('[CARD_ACTION] 开始处理失败:', { ticketId, error: error.message });
    const errorKey = mapErrorToKey(error);
    return formatErrorCard(errorKey);
  }
}

/**
 * 处理"已解决"操作
 */
async function handleResolve(ticket, operator) {
  const ticketId = ticket.id;
  const currentStatus = ticket.status;
  
  // 检查状态是否允许
  if (currentStatus !== 'In_Progress' && currentStatus !== 'Paused') {
    if (currentStatus === 'Resolved') {
      return formatErrorCard('TICKET_RESOLVED');
    }
    if (currentStatus === 'Closed') {
      return formatErrorCard('TICKET_CLOSED');
    }
    return formatErrorCard('INVALID_STATUS_TRANSITION');
  }
  
  // 检查权限（只有负责人可以标记已解决）
  if (ticket.assigned_to_id !== operator.id) {
    return formatErrorCard('NO_PERMISSION_RESOLVE');
  }
  
  try {
    await ticketService.updateTicketStatus(
      ticketId,
      operator.id,
      operator.name,
      null,
      { toStatus: 'Resolved' }
    );
    
    return buildSuccessCard('resolve', {
      summary: `工单 #${ticketId} 已标记为已解决`
    });
  } catch (error) {
    logger.error('[CARD_ACTION] 标记已解决失败:', { ticketId, error: error.message });
    const errorKey = mapErrorToKey(error);
    return formatErrorCard(errorKey);
  }
}

/**
 * 处理"提交跟进"操作
 */
async function handleSubmitFollowup(ticket, operator, value) {
  const ticketId = ticket.id;
  const content = value.followup_content || value.input_value || '';
  
  if (!content || !content.trim()) {
    return formatErrorCard('MISSING_CONTENT');
  }
  
  try {
    await ticketService.createComment(ticketId, operator.id, content.trim());
    
    return buildSuccessCard('followup', {
      summary: `已记录跟进：${content.trim().substring(0, 50)}${content.trim().length > 50 ? '...' : ''}`
    });
  } catch (error) {
    logger.error('[CARD_ACTION] 记录跟进失败:', { ticketId, error: error.message });
    const errorKey = mapErrorToKey(error);
    return formatErrorCard(errorKey);
  }
}

/**
 * 处理"提交暂停"操作
 */
async function handleSubmitPause(ticket, operator, value) {
  const ticketId = ticket.id;
  const reason = value.pause_reason || value.input_value || '';
  const currentStatus = ticket.status;
  
  if (!reason || !reason.trim()) {
    return formatErrorCard('MISSING_REASON');
  }
  
  // 检查状态是否允许
  if (currentStatus !== 'In_Progress') {
    if (currentStatus === 'Paused') {
      return formatErrorCard('ALREADY_PAUSED');
    }
    return formatErrorCard('INVALID_STATUS_TRANSITION');
  }
  
  // 检查权限
  if (ticket.assigned_to_id !== operator.id) {
    return formatErrorCard('NO_PERMISSION_PAUSE');
  }
  
  try {
    await ticketService.updateTicketStatus(
      ticketId,
      operator.id,
      operator.name,
      null,
      { toStatus: 'Paused', reason: reason.trim() }
    );
    
    return buildSuccessCard('pause', {
      summary: `工单 #${ticketId} 已暂停，原因：${reason.trim()}`
    });
  } catch (error) {
    logger.error('[CARD_ACTION] 暂停工单失败:', { ticketId, error: error.message });
    const errorKey = mapErrorToKey(error);
    return formatErrorCard(errorKey);
  }
}

export default {
  handleCardAction,
  findUserByOpenId,
  getTicket,
  formatTicketForCard
};
