/**
 * 工单飞书群提醒：在工作日指定时间对已拉群且工单未完成/未关闭的群 @ 负责人发送提醒
 */

import prisma from '../../utils/prisma.js';
import feishuClient from './feishu.client.js';
import feishuGroupService from './feishu.group.service.js';
import { getReminderConfig } from './feishu.config.service.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-ticket-reminder');
// Cron: scheduleCron('0 10,15 * * 1-5', ...) - 工作日 10:00/15:00 工单提醒

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/** 同一负责人在此时间窗口（毫秒）内只提醒一次，避免同一时间收到多条 */
const ASSIGNEE_REMINDER_COOLDOWN_MS = 60 * 1000; // 1 分钟
/** 每条提醒之间的最小间隔（毫秒），缓慢提醒、避免瞬时刷屏 */
const DELAY_BETWEEN_SENDS_MS = 5000; // 5 秒
/** 负责人上次被提醒时间（assigneeId -> timestamp），超过此时间未用则清理 */
const lastReminderByAssigneeId = new Map();
const COOLDOWN_CLEANUP_AFTER_MS = 2 * 60 * 1000; // 2 分钟前的记录可删除

function cleanupCooldownMap() {
  const now = Date.now();
  for (const [assigneeId, ts] of lastReminderByAssigneeId.entries()) {
    if (now - ts > COOLDOWN_CLEANUP_AFTER_MS) lastReminderByAssigneeId.delete(assigneeId);
  }
}

/**
 * 获取当前 Asia/Shanghai 的 HH:mm 和星期几（1=Mon, 5=Fri）
 */
function getShanghaiTime() {
  const now = new Date();
  const str = now.toLocaleString('en-CA', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false });
  const [hour, minute] = str.split(':').map(Number);
  const day = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' })).getDay();
  const currentSlot = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { currentSlot, weekday: day };
}

/**
 * 解析某条工单群记录的负责人飞书 open_id（供提醒与活跃过滤共用）
 * @param {Object} row ticket_feishu_groups 记录（含 tickets）
 * @returns {Promise<string|null>}
 */
async function getAssigneeOpenId(row) {
  const assigneeId = row.tickets?.assigned_to;
  if (assigneeId == null) return null;
  const member = await prisma.feishu_group_members.findFirst({
    where: { group_id: row.id, user_id: assigneeId, tenant_id: row.tenant_id },
    select: { feishu_user_id: true }
  });
  if (member?.feishu_user_id) return member.feishu_user_id;
  const ids = await feishuGroupService.getFeishuUserIds([String(assigneeId)]);
  return ids && ids[0] ? ids[0] : null;
}

/**
 * 向一批符合条件的群发送提醒（内部共用）
 * @param {Array} toRemind 已过滤的 ticket_feishu_groups 列表（含 tickets），可带 row._assigneeOpenId 避免重复解析
 * @param {string} reminderText 提醒文案
 * @returns {Promise<number>} 成功发送数
 */
async function sendRemindersToGroups(toRemind, reminderText) {
  cleanupCooldownMap();
  const text = (reminderText || '怎么样啦？').trim() || '怎么样啦？';
  let sent = 0;
  for (const row of toRemind) {
    const ticket = row.tickets;
    const assigneeId = ticket.assigned_to;
    const assigneeName = ticket.users_tickets_assigned_toTousers?.name || '负责人';
    const chatId = row.feishu_group_id;

    // 同一负责人一分钟内最多提醒一次，缓慢提醒
    const lastAt = lastReminderByAssigneeId.get(assigneeId);
    if (lastAt != null && Date.now() - lastAt < ASSIGNEE_REMINDER_COOLDOWN_MS) {
      logger.debug(`[FEISHU_REMINDER] 跳过（负责人 ${assigneeId} 一分钟内已提醒） ticket=${ticket.id}`);
      continue;
    }

    let openId = row._assigneeOpenId != null ? row._assigneeOpenId : null;
    if (openId == null) {
      openId = await getAssigneeOpenId(row);
    }
    if (!openId) {
      logger.warn(`[FEISHU_REMINDER] 未找到负责人飞书 open_id ticket=${ticket.id} assignee=${assigneeId}`);
      continue;
    }
    try {
      await feishuClient.sendMessageWithMention(chatId, openId, assigneeName, text);
      lastReminderByAssigneeId.set(assigneeId, Date.now());
      logger.info(`[FEISHU_REMINDER] 已发送提醒 ticket=${ticket.id} chat=${chatId} @${assigneeName}`);
      sent += 1;
      // 每条提醒间隔一段时间，避免同一时间刷屏
      await new Promise(r => setTimeout(r, DELAY_BETWEEN_SENDS_MS));
    } catch (err) {
      logger.error(`[FEISHU_REMINDER] 发送失败 ticket=${ticket.id}`, err);
    }
  }
  return sent;
}

/**
 * 执行一次工单提醒：仅在工作日且当前时间命中配置的提醒时间时，向符合条件的群发送 @ 负责人的提醒
 * 按租户逐个处理，每租户独立配置提醒时间
 */
export async function runTicketReminders() {
  try {
    const { currentSlot, weekday } = getShanghaiTime();
    if (weekday === 0 || weekday === 6) {
      return;
    }

    const tenantRows = await prisma.ticket_feishu_groups.findMany({
      where: { tenant_id: { not: '' } },
      select: { tenant_id: true },
      distinct: ['tenant_id']
    });

    for (const row of tenantRows) {
      const tenantId = String(row?.tenant_id || '').trim();
      if (!tenantId) continue;

      const { enabled, times, text, activeHours } = await getReminderConfig(tenantId);
      if (!enabled || !times || times.length === 0) continue;
      if (!times.includes(currentSlot)) continue;

      const groups = await prisma.ticket_feishu_groups.findMany({
        where: { tenant_id: tenantId },
        include: {
          tickets: {
            include: {
              users_tickets_assigned_toTousers: {
                select: { id: true, name: true, email: true }
              }
            }
          }
        }
      });

      let toRemind = groups.filter(
        g => g.tickets != null &&
          !['Resolved', 'Closed', 'Paused'].includes(g.tickets.status) &&
          g.tickets.assigned_to != null
      );

      const threshold = new Date(Date.now() - activeHours * 60 * 60 * 1000);
      for (const row2 of toRemind) {
        const openId = await getAssigneeOpenId(row2);
        if (openId != null) row2._assigneeOpenId = openId;
      }
      const recentActivity = await prisma.feishu_group_chat_activity.findMany({
        where: { sent_at: { gte: threshold } },
        select: { chat_id: true, sender_open_id: true }
      });
      const activeSet = new Set(recentActivity.map((a) => `${a.chat_id}\t${a.sender_open_id}`));
      toRemind = toRemind.filter((row2) => {
        const openId = row2._assigneeOpenId;
        if (openId == null) return true;
        const key = `${row2.feishu_group_id}\t${openId}`;
        if (activeSet.has(key)) {
          logger.debug(`[FEISHU_REMINDER] 跳过（群活跃：负责人 ${row2.tickets.assigned_to} 近 ${activeHours}h 内发过消息） ticket=${row2.tickets.id}`);
          return false;
        }
        return true;
      });

      await sendRemindersToGroups(toRemind, text);
    }
  } catch (error) {
    logger.error('[FEISHU_REMINDER] runTicketReminders 失败', error);
  }
}

/**
 * 提醒测试：仅对符合条件且近 5 分钟内创建的工单群发送一次提醒，避免打扰其他群
 * @returns {Promise<{ sent: number, message: string, debug?: { totalInWindow, noTicket, statusExcluded, noAssignee } }>}
 */
export async function runTicketRemindersTest() {
  try {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const tenantRows = await prisma.ticket_feishu_groups.findMany({
      where: { tenant_id: { not: null }, created_at: { gte: fiveMinutesAgo } },
      select: { tenant_id: true },
      distinct: ['tenant_id']
    });

    let totalSent = 0;
    let totalGroups = 0;

    for (const row of tenantRows) {
      const tenantId = String(row?.tenant_id || '').trim();
      if (!tenantId) continue;

      const { text } = await getReminderConfig(tenantId);

      const groups = await prisma.ticket_feishu_groups.findMany({
        where: {
          tenant_id: tenantId,
          created_at: { gte: fiveMinutesAgo }
        },
        include: {
          tickets: {
            include: {
              users_tickets_assigned_toTousers: {
                select: { id: true, name: true, email: true }
              }
            }
          }
        }
      });

      totalGroups += groups.length;

      const statusClosed = (s) => s == null || ['Resolved', 'Closed', 'Paused'].includes(String(s));
      let _noTicket = 0;
      let _statusExcluded = 0;
      let _noAssignee = 0;
      const toRemind = groups.filter((g) => {
        if (g.tickets == null) {
          _noTicket += 1;
          return false;
        }
        if (statusClosed(g.tickets.status)) {
          _statusExcluded += 1;
          return false;
        }
        if (g.tickets.assigned_to == null) {
          _noAssignee += 1;
          return false;
        }
        return true;
      });

      const sent = await sendRemindersToGroups(toRemind, text);
      totalSent += sent;
    }

    logger.info('[FEISHU_REMINDER] 提醒测试', { totalGroups, totalSent });

    if (tenantRows.length === 0) {
      return { sent: 0, message: '近 5 分钟内没有新创建的工单群，请先为工单创建飞书群后再试', debug: { totalInWindow: 0, noTicket: 0, statusExcluded: 0, noAssignee: 0 } };
    }
    return { sent: totalSent, message: `已向 ${totalSent} 个群发送测试提醒`, debug: { totalInWindow: totalGroups, noTicket: 0, statusExcluded: 0, noAssignee: 0 } };
  } catch (error) {
    logger.error('[FEISHU_REMINDER] runTicketRemindersTest 失败', error);
    throw error;
  }
}

/** 保留最近 2 天数据，删除更早的 feishu_group_chat_activity 记录（定时清理） */
const FEISHU_ACTIVITY_RETENTION_DAYS = 2;

export async function cleanupFeishuGroupChatActivity() {
  const cutoff = new Date(Date.now() - FEISHU_ACTIVITY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const result = await prisma.feishu_group_chat_activity.deleteMany({
    where: { sent_at: { lt: cutoff } }
  });
  if (result.count > 0) {
    logger.info('[FEISHU_REMINDER] feishu_group_chat_activity 清理', { deleted: result.count, before: cutoff.toISOString() });
  }
  return result.count;
}
