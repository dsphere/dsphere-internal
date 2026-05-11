import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 群名与成员表
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.buildTicketGroupName = function (ticketId, title, assigneeName, status) {
    const statusLabel = FeishuGroupService.getTicketStatusLabel(status);
    const assignee = assigneeName || '未分配';
    const prefix = `【工单】`;
    const suffix = `-${statusLabel}-${assignee}`;
    const maxLen = FeishuGroupService.FEISHU_GROUP_NAME_MAX_LEN;
    const fixedLen = prefix.length + suffix.length;
    let titlePart = (title || '工单').trim();
    if (fixedLen + titlePart.length > maxLen) {
      const allowed = Math.max(1, maxLen - fixedLen - 1); // 留 1 字符给省略号
      titlePart = titlePart.slice(0, allowed) + (titlePart.length > allowed ? '…' : '');
    }
    return `${prefix}${titlePart}${suffix}`;
  }
  proto.updateGroupNameForTicket = async function (ticketId) {
    try {
      const ticket = await prisma.tickets.findUnique({
        where: { id: parseInt(ticketId, 10) },
        include: {
          users_tickets_assigned_toTousers: { select: { name: true } },
          users_tickets_created_byTousers: { select: { name: true } }
        }
      });
      if (!ticket) return;
      const group = await prisma.ticket_feishu_groups.findUnique({
        where: { ticket_id: parseInt(ticketId, 10) },
        select: { feishu_group_id: true, id: true }
      });
      if (!group?.feishu_group_id) return;
      const assigneeName = ticket.users_tickets_assigned_toTousers?.name || ticket.users_tickets_created_byTousers?.name || '未分配';
      const newName = this.buildTicketGroupName(ticket.id, ticket.title, assigneeName, ticket.status);
      const updated = await feishuClient.updateGroupName(group.feishu_group_id, newName);
      if (updated != null) {
        await prisma.ticket_feishu_groups.update({
          where: { ticket_id: parseInt(ticketId, 10) },
          data: { group_name: newName, updated_at: new Date() }
        });
      }
    } catch (e) {
      logger.warn('[FEISHU] updateGroupNameForTicket 失败(非阻塞):', e?.message);
    }
  }
  proto.updateGroupMembers = async function (ticketId, userIds, feishuUserIds) {
    try {
      const groupId = await prisma.ticket_feishu_groups.findUnique({
        where: { ticket_id: ticketId },
        select: { id: true }
      });

      if (!groupId) {
        throw new Error('Group not found in database');
      }

      const memberData = userIds.map((userId, index) => ({
        group_id: groupId.id,
        user_id: userId,
        feishu_user_id: feishuUserIds[index],
        join_status: 'invited',
        invited_at: new Date()
      }));

      // 批量创建成员记录
      await prisma.feishu_group_members.createMany({
        data: memberData,
        skipDuplicates: true
      });
    } catch (error) {
      logger.error('Failed to update group members:', error);
      throw error;
    }
  }
}
