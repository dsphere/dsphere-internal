import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { getInteractionConfig } from './feishu.config.service.js';
import { buildWelcomeCard } from './feishu.card-templates.js';
import { markChatDisbanded } from './feishu.group.disbanded-chat.js';
import { isWorkday as _isWorkday } from './feishu.holiday.service.js';

const logger = createFeishuLogger('feishu-group-service');
// Cron: scheduleCron('0 9 * * 1-5', ...) - 工作日 9:00 工单群生命周期检查

/**
 * FeishuGroupService — 工单群生命周期
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto._stripLeadingTriggerWordsFromText = function (text, triggerWords = []) {
    if (!text || typeof text !== 'string') return '';
    if (!Array.isArray(triggerWords) || triggerWords.length === 0) return text;
    const triggerPattern = new RegExp(
      `^(?:${triggerWords
        .filter(Boolean)
        .sort((a, b) => String(b).length - String(a).length)
        .map(word => String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')})(?:\\s|[:：-])*`,
      'i'
    );

    const leadingWhitespace = text.match(/^\s*/)?.[0] || '';
    const trimmedText = text.slice(leadingWhitespace.length);
    const matched = triggerPattern.exec(trimmedText);
    if (!matched) return text;
    return leadingWhitespace + trimmedText.slice(matched[0].length);
  }
  proto._looksLikeReplyPrefix = function (line) {
    if (!line || typeof line !== 'string') return false;
    const trimmed = line.trim();
    // Typical Feishu reply prefix: "回复 张三: xxx"
    return /^(?:回复|reply|re:)\s*.+[:：]/i.test(trimmed);
  }
  proto._stripReplyPrefix = function (text) {
    if (!text || typeof text !== 'string') return '';
    const lines = text.split('\n');
    if (lines.length <= 1) return text;
    if (!this._looksLikeReplyPrefix(lines[0])) return text;
    return lines.slice(1).join('\n').trimStart();
  }
  proto._getFirstMeaningfulLine = function (text) {
    if (!text || typeof text !== 'string') return '';
    const rawLines = text.split('\n');
    if (rawLines.length === 0) return '';
    const trimmedLines = rawLines.map(line => line.trim());
    const firstNonEmpty = trimmedLines.find(line => line.length > 0) || '';
    if (trimmedLines.length > 1 && this._looksLikeReplyPrefix(trimmedLines[0])) {
      const nextLine = trimmedLines.find((line, idx) => idx > 0 && line.length > 0);
      return nextLine || firstNonEmpty;
    }
    return firstNonEmpty;
  }
  proto._replaceFeishuImageUrls = function (html, urlMap = {}) {
    if (!html || typeof html !== 'string') return html || '';
    if (!urlMap || typeof urlMap !== 'object') return html;
    return html.replace(/\/api\/feishu\/message-image\?[^"'>]*image_key=([^&"'>]+)/gi, (match, imageKey) => {
      const cleanKey = String(imageKey || '').trim();
      return urlMap[cleanKey] || match;
    });
  }
  proto._parseLinkedTaskIdList = function (raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  proto._summarizeTicketMetaItems = function (lines, emptyText, max = 2) {
    if (!Array.isArray(lines) || lines.length === 0) return emptyText;
    const head = lines.slice(0, max).join('；');
    return lines.length > max ? `${head} 等${lines.length}项` : head;
  }
  proto.getTicketTaskDeliverableSummary = async function (ticketId) {
    if (!ticketId) {
      return { taskSummary: '暂无任务', deliverableSummary: '暂无交付物' };
    }

    const ticketMeta = await prisma.tickets.findUnique({
      where: { id: Number(ticketId) },
      select: {
        linked_task_ids: true,
        ticket_attachments: {
          select: { file_name: true },
          orderBy: { created_at: 'desc' },
          take: 5,
        },
      },
    });

    const linkedTaskIds = this._parseLinkedTaskIdList(ticketMeta?.linked_task_ids);
    const linkedTasks = linkedTaskIds.length > 0
      ? await prisma.rd_tasks.findMany({
        where: { id: { in: linkedTaskIds } },
        select: { id: true, title: true, task_no: true },
        take: 5,
      })
      : [];

    const taskLines = linkedTasks.map((task) => {
      const no = task.task_no != null ? `#${task.task_no}` : `#${task.id}`;
      return `${no} ${task.title || '未命名任务'}`;
    });
    const deliverableLines = (ticketMeta?.ticket_attachments || [])
      .map((attachment) => attachment?.file_name)
      .filter(Boolean);

    return {
      taskSummary: this._summarizeTicketMetaItems(taskLines, linkedTaskIds.length > 0 ? `${linkedTaskIds.length} 项` : '暂无任务'),
      deliverableSummary: this._summarizeTicketMetaItems(deliverableLines, '暂无交付物'),
    };
  }
  proto._isStatusQueryCommand = function (text) {
    if (!text || typeof text !== 'string') return false;
    const firstLine = this._getFirstMeaningfulLine(text);
    if (!firstLine) return false;
    // Avoid false positives like "statusCode" appearing in logs.
    return /^(?:\/)?(?:状态|status|进度|progress|查询|query)(?:\s|[:：-]|$)/i.test(firstLine);
  }
  proto.createTicketGroup = async function (ticketId, memberIds, ticket, currentUserId = 4) {
    try {
      const tid = parseInt(ticketId, 10);
      if (!Number.isFinite(tid)) throw new Error('Invalid ticketId');

      // 合并关注人 + 触发拉群的人：拉群/再次拉群时始终包含工单关注人，以及当前操作人（小机器人拉群的触发者）
      const watchers = await prisma.ticket_watchers.findMany({
        where: { ticket_id: tid },
        select: { user_id: true }
      });
      const watcherUserIds = watchers.map((w) => String(w.user_id));
      const triggerUserId = currentUserId != null ? String(currentUserId) : '';
      const allMemberIds = [...new Set([
        ...(memberIds || []).map(String),
        ...watcherUserIds,
        ...(triggerUserId ? [triggerUserId] : [])
      ])].filter(Boolean);
      logger.info(`Creating Feishu group for ticket ${ticketId}`, {
        memberCount: allMemberIds.length,
        watcherCount: watcherUserIds.length,
        triggerUserId: triggerUserId || undefined
      });

      // 生成群组名称（前缀【工单】；含工单状态与负责人，负责人/状态变更时需同步更新群名）
      const assigneeName = ticket.assignedToName || '未分配';
      const groupName = this.buildTicketGroupName(ticketId, ticket.title, assigneeName, ticket.status);

      // 获取飞书用户ID映射（含关注人），返回成对列表以便写库
      const { feishuUserIds, userIds } = await this.getFeishuUserIdsWithMapping(allMemberIds);

      if (feishuUserIds.length === 0) {
        logger.warn(`No valid Feishu users found for ticket ${ticketId}, creating group with bot only`);
        // 继续创建群组，即使没有飞书用户ID（机器人会自动加入）
      }

      logger.info(`Creating group with Feishu user IDs`, {
        groupName,
        feishuUserIds,
        memberCount: feishuUserIds.length
      });

      // 创建群组（飞书 API 会将 feishuUserIds 中的用户拉入群）
      const groupInfo = await feishuClient.createGroup(groupName, feishuUserIds);

      if (!groupInfo || !groupInfo.chat_id) {
        throw new Error('Failed to create group: no chat_id returned');
      }

      // 延迟 5 秒再执行后续操作，避免群尚未就绪时发消息导致 230002 (Bot/User can NOT be out of the chat)
      const CREATE_GROUP_DELAY_MS = 5000;
      logger.info(`[FEISHU_SERVICE] 群已创建，等待 ${CREATE_GROUP_DELAY_MS / 1000} 秒后再设置公告与发消息`, { chatId: groupInfo.chat_id });
      await new Promise(r => setTimeout(r, CREATE_GROUP_DELAY_MS));

      // 生成群公告内容
      const announcement = this.generateGroupAnnouncement(ticket);

      // 设置群公告（可选，失败不影响群组创建）
      try {
        await feishuClient.setGroupAnnouncement(groupInfo.chat_id, announcement);
      } catch (announcementError) {
        logger.warn(`Failed to set group announcement for ticket ${ticketId}:`, announcementError);
        // 继续执行，不中断流程
      }

      // 保存群组信息到数据库（先保存再发消息，便于后续查询成员）
      await this.saveGroupInfo(tid, groupInfo, groupName, currentUserId);

      // 写入群成员记录（含关注人），便于提醒等逻辑按成员查 open_id
      if (userIds.length > 0 && feishuUserIds.length === userIds.length) {
        try {
          await this.updateGroupMembers(tid, userIds, feishuUserIds);
        } catch (memberErr) {
          logger.warn(`[FEISHU_SERVICE] 写入群成员记录失败(非阻塞): ${memberErr.message}`);
        }
      }

      // 拉群后发送工单状态并 @ 负责人，替代原卡片推送（无需推送服务器）
      try {
        await this.sendNewTicketGroupNotice(groupInfo.chat_id, ticket, userIds, feishuUserIds);
      } catch (noticeError) {
        logger.warn(`[FEISHU_SERVICE] 发送新工单群通知失败(非阻塞): ${noticeError.message}`);
      }

      logger.info(`Successfully created Feishu group for ticket ${ticketId}`, {
        groupId: groupInfo.chat_id,
        memberCount: feishuUserIds.length
      });

      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';

      return {
        groupId: groupInfo.chat_id,
        groupName: groupName,
        groupUrl: `${appUrl}/tickets/${ticketId}`,
        members: feishuUserIds.map((feishuId, index) => ({
          userId: userIds[index],
          feishuUserId: feishuId,
          status: 'invited'
        }))
      };
    } catch (error) {
      logger.error(`Failed to create Feishu group for ticket ${ticketId}:`, error);
      throw error;
    }
  }
  proto.sendNewTicketGroupNotice = async function (chatId, ticket, memberIds, feishuUserIds) {
    const responsibleUserId = ticket.assignedTo || ticket.createdBy;
    const responsibleName = ticket.assignedToName || ticket.createdByName || '负责人';
    const ticketSummary = await this.getTicketTaskDeliverableSummary(ticket.id);
    const noticeText = `您有新工单。\n任务：${ticketSummary.taskSummary}\n交付物：${ticketSummary.deliverableSummary}`;
    let openId = null;
    if (responsibleUserId != null && memberIds && feishuUserIds) {
      const idx = memberIds.findIndex(id => String(id) === String(responsibleUserId));
      if (idx >= 0 && feishuUserIds[idx]) openId = feishuUserIds[idx];
    }
    if (!openId && responsibleUserId != null) {
      const ids = await this.getFeishuUserIds([String(responsibleUserId)]);
      openId = ids && ids[0] ? ids[0] : null;
    }

    // 1. 发送 @负责人 您有新工单。
    if (openId) {
      await feishuClient.sendMessageWithMention(chatId, openId, responsibleName, noticeText);
      logger.info(`[FEISHU_SERVICE] 已发送新工单群通知并 @${responsibleName}`, { ticketId: ticket.id, chatId });
    } else {
      await feishuClient.sendMessageToChat(chatId, noticeText);
      logger.info(`[FEISHU_SERVICE] 已发送新工单群通知(未找到负责人飞书ID)`, { ticketId: ticket.id, chatId });
    }

    // 2. 根据配置选择发送欢迎卡片或状态卡片
    const interactionConfig = await getInteractionConfig();
    
    if (interactionConfig.sendWelcomeCard) {
      // 发送欢迎卡片（新建群时的首次使用引导）
      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
      const ticketData = {
        id: ticket.id,
        title: ticket.title,
        status: ticket.status || 'Open',
        statusText: ticket.statusText || '待处理',
        priority: ticket.priority || 'Medium',
        assignedTo: ticket.assignedToName || ticket.assignedTo || '未分配',
        customer: ticket.customerName || ticket.customer || '未知',
        createdAt: ticket.createdAt || new Date().toISOString(),
        taskSummary: ticketSummary.taskSummary,
        deliverableSummary: ticketSummary.deliverableSummary,
      };
      const welcomeCard = buildWelcomeCard(ticketData, {
        ticketUrl: `${appUrl}/tickets/${ticket.id}`,
        taskSummary: ticketSummary.taskSummary,
        deliverableSummary: ticketSummary.deliverableSummary,
      });
      if (welcomeCard && welcomeCard.type === 'interactive') {
        await feishuClient.sendAdvancedMessage(chatId, welcomeCard);
        logger.info(`[FEISHU_SERVICE] 已发送欢迎卡片`, { ticketId: ticket.id, chatId });
      }
    } else {
      // 发送与回复机器人「状态」相同效果的状态卡片（群已绑定工单，getTicketStatusCard 可用）
      const statusReply = await this.getTicketStatusCard(chatId);
      if (statusReply && statusReply.type === 'interactive' && statusReply.content) {
        await feishuClient.sendAdvancedMessage(chatId, statusReply);
        logger.info(`[FEISHU_SERVICE] 已发送工单状态卡片`, { ticketId: ticket.id, chatId });
      }
    }
  }
  proto.getTicketGroup = async function (ticketId) {
    try {
      const groupInfo = await prisma.ticket_feishu_groups.findUnique({
        where: { ticket_id: ticketId },
        include: {
          feishu_group_members: {
            include: {
              users: {
                select: { id: true, name: true, email: true }
              }
            }
          }
        }
      });

      if (!groupInfo) {
        return null;
      }

      return {
        groupId: groupInfo.feishu_group_id,
        groupName: groupInfo.group_name,
        groupUrl: groupInfo.group_url,
        createdAt: groupInfo.created_at,
        members: groupInfo.feishu_group_members.map(member => ({
          userId: member.user_id,
          userName: member.users?.name,
          joinStatus: member.join_status,
          invitedAt: member.invited_at,
          joinedAt: member.joined_at
        }))
      };
    } catch (error) {
      logger.error(`Failed to get ticket group for ticket ${ticketId}:`, error);
      throw error;
    }
  }
  proto.inviteMembersToTicketGroup = async function (ticketId, newMemberIds) {
    try {
      const groupInfo = await this.getTicketGroup(ticketId);
      if (!groupInfo) {
        throw new Error(`No Feishu group found for ticket ${ticketId}`);
      }

      const feishuUserIds = await this.getFeishuUserIds(newMemberIds);
      if (feishuUserIds.length === 0) {
        throw new Error('No valid Feishu users to invite');
      }

      // 邀请用户加入群组
      await feishuClient.inviteUsersToGroup(groupInfo.groupId, feishuUserIds);

      // 更新数据库中的成员信息
      await this.updateGroupMembers(ticketId, newMemberIds, feishuUserIds);

      logger.info(`Successfully invited ${feishuUserIds.length} members to group for ticket ${ticketId}`);
      
      return {
        groupId: groupInfo.groupId,
        invitedMembers: feishuUserIds.length
      };
    } catch (error) {
      logger.error(`Failed to invite members to ticket group ${ticketId}:`, error);
      throw error;
    }
  }
  proto.deleteTicketGroup = async function (ticketId, tenantId = null) {
    try {
      const groupWhere = { ticket_id: ticketId };
      if (tenantId != null) groupWhere.tenant_id = tenantId;
      const groupInfo = await this.getTicketGroup(ticketId);
      if (!groupInfo) {
        logger.warn(`No Feishu group found for ticket ${ticketId} during deletion`);
        return { success: true, message: 'No group to delete' };
      }

      const chatId = groupInfo.groupId;
      try {
        await feishuClient.disbandChat(chatId);
      } catch (disbandErr) {
        logger.warn(`Feishu disbandChat failed for ticket ${ticketId} (chat_id=${chatId?.slice?.(0, 12)}...), still removing DB record: ${disbandErr?.message}`);
      }

      await prisma.ticket_feishu_groups.delete({ where: groupWhere });

      // 标记该群已解散，后续禁止再向该群发消息，避免 230002
      markChatDisbanded(chatId);

      logger.info(`Successfully removed Feishu group record for ticket ${ticketId}`);
      return { success: true, groupId: chatId };
    } catch (error) {
      logger.error(`Failed to delete ticket group for ticket ${ticketId}:`, error);
      throw error;
    }
  }
}
