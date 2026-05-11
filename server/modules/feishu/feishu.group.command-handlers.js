import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { getExtensionReplyMessages } from './feishu.config.service.js';
import { logAction } from '../../auditService.js';
import { formatChinaTime } from './feishu.group.utils.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 业务指令处理
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.handleDisbandGroup = async function (chatId, message = null) {
    if (!chatId || String(chatId).trim() === '') {
      return `⚠️ ${await this.getNoTicketReasonMessage('missing_chat_id')}`;
    }
    const binding = await this.getGroupBindingFromApp(chatId);
    if (!binding?.ticketId) {
      return `⚠️ ${await this.getNoTicketReasonMessage('group_not_linked')}`;
    }
    const ticketId = binding.ticketId;
    const ticketGroupId = binding.ticketGroupId ?? null;
    const tenantId = binding.tenantId ?? null;

    // 第一步：获取发消息的具体的人（与跟进一致，优先飞书通讯录 API + 系统用户匹配）
    let operatorUserId = null;
    let operatorName = '飞书用户';
    if (message) {
      let operator = await this.getOperatorFromMessage(message, ticketGroupId);
      if (operator.userId == null && ticketGroupId) {
        const resolved = await this.resolveSenderAndEnsureInGroup(message, ticketGroupId);
        if (resolved) {
          operator = { userId: resolved.userId, userName: resolved.userName };
        }
      }
      if (operator.userId != null) operatorUserId = operator.userId;
      if (operator.userName) operatorName = operator.userName;
    }

    // 权限检查：仅工单负责人可解散群（需 tenantId 防止跨租户 auth bypass）
    if (operatorUserId != null) {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketId, tenant_id: tenantId },
        select: { assigned_to: true },
      });
      if (ticket && ticket.assigned_to != null && ticket.assigned_to !== operatorUserId) {
        return '⚠️ 仅工单负责人可解散群。';
      }
    }

    // 第二步：获取群名（用于审计展示）
    let groupName = null;
    try {
      const groupInfo = await this.getTicketGroup(ticketId);
      groupName = groupInfo?.groupName || null;
    } catch {
      // 忽略，仅用于审计展示
    }

    // 第三步：写入审计日志（谁、在什么时候、解散了哪个群），再执行解散
    const when = formatChinaTime(new Date());
    const whichGroup = groupName ? `「${groupName}」` : `(chat_id: ${String(chatId).slice(0, 12)}…)`;
    const details = `${operatorName} 于 ${when} 解散了工单 #${ticketId} 的群聊 ${whichGroup}`;
    await logAction(String(operatorUserId ?? '0'), operatorName, 'DISBAND', 'FeishuGroup', String(ticketId), details, null, tenantId);

    try {
      await this.deleteTicketGroup(ticketId, tenantId);
      return null; // 群已解散，不再向该群发送任何 API
    } catch (err) {
      logger.error('[FEISHU_DISBAND] 解散群失败:', err);
      return `解散群失败：${err?.message || '请稍后重试'}`;
    }
  }
  proto.handleResolvedMessage = async function (message, originalText) {
    try {
      const { chat_id, sender } = message;
      // 飞书事件中群 ID 可能在 chat_id 或 open_chat_id，优先用 chat_id（上游已归一化），否则用 open_chat_id
      const chatId = chat_id || message?.open_chat_id;
      if (!chatId) {
        logger.warn('[FEISHU_RESOLVED] 消息中无 chat_id 或 open_chat_id');
        return `⚠️ ${await this.getNoTicketReasonMessage('missing_chat_id')}`;
      }
      // sender 结构: { sender_id: { open_id, union_id, user_id }, sender_type, tenant_key }
      const senderOpenId = sender?.sender_id?.open_id;
      const senderUserId = sender?.sender_id?.user_id;

      logger.info(`[FEISHU_RESOLVED] 收到已解决消息`, { chatId, senderOpenId, senderUserId, originalText });

      const binding = await this.getGroupBindingFromApp(chatId);
      if (!binding) {
        return `⚠️ ${await this.getNoTicketReasonMessage('group_not_linked')}`;
      }

      const { ticketId, ticketGroupId, tenantId, ticket: ticketInfo } = binding;
      const assignedUserName = ticketInfo?.assignedTo || ticketInfo?.createdBy || '未分配';

      // 获取发送者的系统用户ID和用户名
      let systemUserId = null;
      let userName = '飞书用户'; // 默认用户名
      
      // 方式1: 尝试从飞书群成员表查询（通过 open_id 匹配）
      if (senderOpenId) {
        const groupMember = await prisma.feishu_group_members.findFirst({
          where: {
            group_id: ticketGroupId,
            feishu_user_id: senderOpenId,
            tenant_id: tenantId
          },
          include: {
            users: { select: { id: true, name: true } }
          }
        });
        
        logger.info(`[FEISHU_RESOLVED] 群成员查询结果: ${JSON.stringify(groupMember)}`);

        if (groupMember?.users) {
          systemUserId = groupMember.users.id;
          userName = groupMember.users.name;
        }
      }
      
      // 方式2: 尝试通过飞书API获取用户信息
      if (senderOpenId && !systemUserId) {
        try {
          const feishuUser = await feishuClient.getUserByOpenId(senderOpenId);
          if (feishuUser?.name) {
            userName = feishuUser.name;
            logger.info(`[FEISHU_RESOLVED] 从飞书API获取用户名: ${userName}`);
          }
        } catch (apiErr) {
          logger.warn(`[FEISHU_RESOLVED] 获取飞书用户信息失败: ${apiErr.message}`);
          // 如果有 senderUserId，使用它作为用户名
          if (senderUserId) {
            userName = `用户${senderUserId}`;
          }
        }
      } else if (!senderOpenId && senderUserId) {
        // 没有 open_id 但有 user_id
        userName = `用户${senderUserId}`;
      }

      const resolvedTime = new Date();
      const resolvedTimeStr = formatChinaTime(resolvedTime);

      // 如果没有 systemUserId，尝试使用工单的分配人或创建人
      if (!systemUserId) {
        systemUserId = ticketInfo?.assigned_to ?? ticketInfo?.created_by ?? null;
        logger.info(`[FEISHU_RESOLVED] 使用工单关联用户作为操作人: ${systemUserId}`);
      }

      const updateOperations = [
        // 更新工单状态（需 tenant_id 防止跨租户更新）
        prisma.tickets.update({
          where: { id: ticketId, tenant_id: tenantId },
          data: {
            status: 'Resolved',
            resolved_at: resolvedTime,
            updated_at: resolvedTime
          }
        }),
        // 添加事件记录（actor_id 可以为 null）
        prisma.ticket_events.create({
          data: {
            ticket_id: ticketId,
            tenant_id: tenantId,
            event_type: 'resolved',
            actor_id: systemUserId,
            payload: {
              action: 'ticket_resolved',
              resolved_by: userName,
              resolved_at: resolvedTime.toISOString(),
              source: 'feishu_chat',
              original_message: originalText
            }
          }
        })
      ];

      // 如果有用户ID，添加评论
      if (systemUserId) {
        updateOperations.push(
          prisma.ticket_comments.create({
            data: {
              ticket_id: ticketId,
              user_id: systemUserId,
              tenant_id: tenantId,
              content: `<div style="padding: 10px; background: #f0fdf4; border-left: 4px solid #22c55e; border-radius: 4px;">
<p><strong>✅ 工单已解决</strong></p>
<p>该工单已由 <strong>${userName}</strong> 在飞书群中标记为已解决。</p>
<p style="color: #666; font-size: 12px; margin-top: 8px;">解决时间：${resolvedTimeStr}<br/>来源：飞书群消息</p>
</div>`
            }
          })
        );
      }

      await prisma.$transaction(updateOperations);

      logger.info(`[FEISHU_RESOLVED] 工单状态更新成功`, { ticketId, systemUserId, userName, assignedUserName, hasComment: !!systemUserId });

      // 同步更新飞书群名（非阻塞）
      try {
        await this.updateGroupNameForTicket(ticketId);
      } catch (nameErr) {
        logger.warn('[FEISHU_RESOLVED] 同步更新群名失败(非阻塞):', nameErr?.message);
      }

      // 构建工单链接（已解决场景不加 tab 参数）
      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
      const ticketUrl = `${appUrl}/tickets/${ticketId}`;

      return `✅ 收到！工单 #${ticketId} 已标记为已解决。

📋 工单标题：${ticketInfo?.title ?? ''}
👤 处理人：${assignedUserName}
⏰ 解决时间：${resolvedTimeStr}
🔗 工单链接：${ticketUrl}

感谢您的确认！如有其他问题请随时反馈。`;

    } catch (error) {
      logger.error('[FEISHU_RESOLVED] 处理已解决消息失败:', error);
      return '⚠️ 处理消息时发生错误，请稍后重试。';
    }
  }
  proto.handlePauseMessage = async function (message, originalText) {
    try {
      const chatId = message.chat_id || message?.open_chat_id;
      if (!chatId) {
        return `⚠️ ${await this.getNoTicketReasonMessage('missing_chat_id')}`;
      }
      const reason = (originalText || '')
        .replace(/^(?:@[^\s]*\s*)?(?:暂停工单|暂停)\s*/i, '')
        .trim();
      if (!reason) {
        return '请填写暂停原因，例如：@机器人 暂停 等待客户反馈';
      }
      const binding = await this.getGroupBindingFromApp(chatId);
      if (!binding) {
        return `⚠️ ${await this.getNoTicketReasonMessage('group_not_linked')}`;
      }
      const { ticketId, ticketGroupId, tenantId, ticket: ticketInfo } = binding;
      const { userId: operatorUserId, userName: operatorName } = await this.getOperatorFromMessage(message, ticketGroupId);
      const systemUserId = operatorUserId ?? ticketInfo?.assigned_to ?? ticketInfo?.created_by ?? null;
      const userName = operatorName || '飞书用户';
      const ticketService = await import('../tickets/ticket.service.js');
      await ticketService.updateTicketStatus(
        String(ticketId),
        systemUserId || 0,
        userName,
        '',
        { toStatus: 'Paused', reason },
        tenantId
      );
      if (systemUserId) {
        const now = formatChinaTime(new Date());
        const bodyHtml = this._escapeHtml(reason).replace(/\n/g, '<br/>');
        await prisma.ticket_comments.create({
          data: {
            ticket_id: ticketId,
            user_id: systemUserId,
            tenant_id: tenantId,
            content: `<div style="padding: 10px; background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 4px;">
<p><strong>⏸ 工单已暂停</strong></p>
<p>原因：${bodyHtml}</p>
<p style="color: #666; font-size: 12px; margin-top: 8px;">操作人：${userName} · ${now} · 来源：飞书群</p>
</div>`
          }
        });
      }
      try {
        await this.updateGroupNameForTicket(ticketId);
      } catch (nameErr) {
        logger.warn('[FEISHU_PAUSE] 同步更新群名失败(非阻塞):', nameErr?.message);
      }
      return `✅ 工单 #${ticketId} 已暂停。\n原因：${reason}`;
    } catch (error) {
      logger.error('[FEISHU_PAUSE] 处理暂停消息失败:', error);
      return `⚠️ 操作失败：${error?.message || '请稍后重试'}`;
    }
  }
  proto.handleStartProgressMessage = async function (message) {
    try {
      const chatId = message.chat_id || message?.open_chat_id;
      if (!chatId) {
        return `⚠️ ${await this.getNoTicketReasonMessage('missing_chat_id')}`;
      }
      const binding = await this.getGroupBindingFromApp(chatId);
      if (!binding) {
        return `⚠️ ${await this.getNoTicketReasonMessage('group_not_linked')}`;
      }
      const { ticketId, ticketGroupId, tenantId, ticket: ticketInfo } = binding;
      const currentStatus = ticketInfo?.status != null ? String(ticketInfo.status).replace(/_/g, ' ') : '';
      if (currentStatus === 'In Progress') {
        return `工单 #${ticketId} 已在处理中，无需重复操作。`;
      }
      const { userId: operatorUserId, userName: operatorName } = await this.getOperatorFromMessage(message, ticketGroupId);
      const systemUserId = operatorUserId ?? ticketInfo?.assigned_to ?? ticketInfo?.created_by ?? null;
      const userName = operatorName || '飞书用户';
      const ticketService = await import('../tickets/ticket.service.js');
      await ticketService.updateTicketStatus(
        String(ticketId),
        systemUserId || 0,
        userName,
        '',
        { toStatus: 'In Progress' },
        tenantId
      );
      if (systemUserId) {
        const now = formatChinaTime(new Date());
        await prisma.ticket_comments.create({
          data: {
            ticket_id: ticketId,
            user_id: systemUserId,
            tenant_id: tenantId,
            content: `<div style="padding: 10px; background: #dbeafe; border-left: 4px solid #3b82f6; border-radius: 4px;">
<p><strong>▶ 开始处理</strong></p>
<p>由 <strong>${this._escapeHtml(userName)}</strong> 在飞书群内标记为开始处理。</p>
<p style="color: #666; font-size: 12px; margin-top: 8px;">${now} · 来源：飞书群</p>
</div>`
          }
        });
      }
      try {
        await this.updateGroupNameForTicket(ticketId);
      } catch (nameErr) {
        logger.warn('[FEISHU_START_PROGRESS] 同步更新群名失败(非阻塞):', nameErr?.message);
      }
      return `✅ 工单 #${ticketId} 已开始处理。`;
    } catch (error) {
      logger.error('[FEISHU_START_PROGRESS] 处理开始处理消息失败:', error);
      return `⚠️ 操作失败：${error?.message || '请稍后重试'}`;
    }
  }
  proto.handleAssignOwner = async function (message, chatId, ticketId) {
    try {
      const mentionIds = await this.getMentionedOpenIdsExcludingBot(message);
      const resolved = await this.resolveOpenIdsToUserIds(mentionIds);
      const first = resolved[0];
      const msgs = await getExtensionReplyMessages();
      if (!first) {
        logger.warn('[FEISHU_EXT] 指派无目标: mentionIds=%j resolvedCount=%s', mentionIds, resolved.length);
        return msgs.assignOwnerNoTarget;
      }
      const targetUserId = first.userId;
      const targetName = first.name;
      const { userId: operatorUserId, userName: operatorName } = await this.getOperatorFromMessage(message);
      const ipAddress = '';
      const binding = await this.getGroupBindingFromApp(chatId);
      const tenantId = binding?.tenantId ?? null;
      const ticketService = await import('../tickets/ticket.service.js');
      await ticketService.updateTicketAssignment(String(ticketId), operatorUserId || 0, operatorName || '系统', ipAddress, { assignedTo: String(targetUserId) }, tenantId);
      try {
        await this.inviteMembersToTicketGroup(ticketId, [targetUserId]);
      } catch (inviteErr) {
        logger.warn('[FEISHU_EXT] 邀请新负责人入群失败(非阻塞):', inviteErr?.message);
      }
      try {
        await this.updateGroupNameForTicket(ticketId);
      } catch (nameErr) {
        logger.warn('[FEISHU_EXT] 同步更新群名失败(非阻塞):', nameErr?.message);
      }
      return (msgs.assignOwnerSuccess || '已将工单负责人变更为 {name}，并已邀请其入群。').replace(/\{name\}/g, targetName);
    } catch (error) {
      logger.error('[FEISHU_EXT] handleAssignOwner failed:', error);
      return `操作失败：${error?.message || '未知错误'}`;
    }
  }
  proto.handleAddWatchers = async function (message, chatId, ticketId) {
    try {
      const mentionIds = await this.getMentionedOpenIdsExcludingBot(message);
      const resolved = await this.resolveOpenIdsToUserIds(mentionIds);
      const msgs = await getExtensionReplyMessages();
      if (resolved.length === 0) {
        return msgs.addWatchersNoTarget;
      }
      const binding = await this.getGroupBindingFromApp(chatId);
      const tenantId = binding?.tenantId ?? null;
      const ticketService = await import('../tickets/ticket.service.js');
      for (const r of resolved) {
        try {
          await ticketService.addTicketWatcher(String(ticketId), String(r.userId), tenantId);
        } catch (e) {
          if (e?.code !== 'P2002') logger.warn('[FEISHU_EXT] addTicketWatcher skip:', e?.message);
        }
      }
      try {
        await this.inviteMembersToTicketGroup(ticketId, resolved.map(r => r.userId));
      } catch (inviteErr) {
        logger.warn('[FEISHU_EXT] 邀请关注人入群失败(非阻塞):', inviteErr?.message);
      }
      const names = resolved.map(r => r.name).join('、');
      return (msgs.addWatchersSuccess || '已添加关注人：{names}，并已邀请入群。').replace(/\{names\}/g, names);
    } catch (error) {
      logger.error('[FEISHU_EXT] handleAddWatchers failed:', error);
      return `操作失败：${error?.message || '未知错误'}`;
    }
  }
  proto.fetchReplyChain = async function (message, maxDepth = 10) {
    const chain = [];
    let id = message?.parent_id || message?.root_id;
    const currentId = message?.message_id;
    if (!id || id === currentId) return chain;
    const seen = new Set([currentId]);
    for (let i = 0; i < maxDepth; i++) {
      if (seen.has(id)) break;
      seen.add(id);
      try {
        const detail = await feishuClient.getMessageById(id);
        const data = detail?.data ?? detail;
        const msg = Array.isArray(data?.items) ? data.items[0] : (data?.message || data);
        if (!msg || !msg.message_id) break;
        chain.push(msg);
        const nextId = msg.parent_id || msg.root_id;
        if (!nextId || nextId === msg.message_id) break;
        id = nextId;
      } catch (err) {
        logger.warn('[FEISHU_EXT] fetchReplyChain 获取父消息失败', { messageId: id, error: err?.message });
        break;
      }
    }
    return chain.reverse();
  }
  proto.processReplyChainForFollowUp = async function (chain, ticketId, actorId) {
    const result = [];
    const allImageKeyToUrl = {};
    const senderNameCache = new Map();
    for (const msg of chain) {
      const messageId = msg?.message_id || '';
      const msgType = msg?.msg_type || msg?.message_type || '';
      const content = msg?.body?.content ?? msg?.content;
      let text = '';
      let html = '';
      
      // 解析卡片类型消息（interactive），提取其中的文本内容
      if (msgType === 'interactive') {
        const cardContent = this._extractTextFromCard(content);
        if (cardContent) {
          text = cardContent.text;
          html = cardContent.html;
        } else {
          text = '（卡片消息）';
          html = '<p style="color:#999;">（卡片消息）</p>';
        }
      } else {
        let contentObj = null;
        if (content && typeof content === 'object') {
          contentObj = content;
        } else if (typeof content === 'string') {
          try {
            contentObj = JSON.parse(content);
          } catch {
            contentObj = null;
          }
        }
        if (contentObj) {
          const body = this.extractMessageBody(content, {
            includeTitle: true,
            stripLeadingMention: false,
            messageId
          });
          text = body.text || '';
          html = body.html || (text ? `<p>${this._escapeHtml(text).replace(/\n/g, '<br/>')}</p>` : '');
          const imageKeys = this._extractImageKeysFromContent(contentObj);
          if (Array.isArray(imageKeys) && imageKeys.length > 0 && actorId != null) {
            const attachResult = await this.saveFollowupImagesAsAttachments(ticketId, actorId, imageKeys, messageId);
            if (attachResult.imageKeyToUrl && typeof attachResult.imageKeyToUrl === 'object') {
              Object.assign(allImageKeyToUrl, attachResult.imageKeyToUrl);
            }
          }
        }
      }
      if (Object.keys(allImageKeyToUrl).length > 0 && html) {
        html = this._replaceFeishuImageUrls(html, allImageKeyToUrl);
      }
      let createTime = '';
      if (msg.create_time != null) {
        const ts = parseInt(String(msg.create_time), 10);
        if (Number.isFinite(ts)) {
          createTime = formatChinaTime(new Date(ts));
        }
      }
      let senderName = '飞书用户';
      // 飞书「获取消息」API 返回的是 sender.id + sender.id_type，不是 sender_id.open_id
      const senderType = msg?.sender?.sender_type;
      const idType = msg?.sender?.id_type;
      const senderId = msg?.sender?.id
        || msg?.sender_id?.open_id || msg?.sender?.sender_id?.open_id || msg?.sender?.open_id
        || msg?.sender_id?.user_id || msg?.sender?.sender_id?.user_id || msg?.sender?.user_id;
      if (senderId) {
        if (senderType === 'app' || idType === 'app_id') {
          senderName = '机器人';
        } else {
          const cached = senderNameCache.get(senderId);
          if (cached !== undefined) {
            senderName = cached;
          } else if (typeof feishuClient.getUserByOpenId === 'function' && (idType === 'open_id' || /^ou_/.test(String(senderId)))) {
            try {
              const u = await feishuClient.getUserByOpenId(senderId);
              if (u?.name) { senderName = u.name; senderNameCache.set(senderId, senderName); }
            } catch {
              senderNameCache.set(senderId, senderName);
            }
          } else if (typeof feishuClient.getUserByUserId === 'function' && (idType === 'user_id' || (!idType && !/^ou_/.test(String(senderId))))) {
            try {
              const u = await feishuClient.getUserByUserId(senderId);
              if (u?.name) { senderName = u.name; senderNameCache.set(senderId, senderName); }
            } catch {
              senderNameCache.set(senderId, senderName);
            }
          }
        }
      }
      result.push({ senderName, createTime, text, html });
    }
    return result;
  }
  proto.renderReplyChainHtml = function (processed) {
    if (!Array.isArray(processed) || processed.length === 0) return '';
    const style = 'margin:8px 0; padding:10px 12px; border-left:3px solid #d0d7de; background:#f6f8fa; color:#57606a; border-radius:4px;';
    const block = (item) => {
      const header = item.createTime
        ? `${this._escapeHtml(item.senderName)} · ${item.createTime}`
        : this._escapeHtml(item.senderName);
      const inner = item.html || `<p>${this._escapeHtml(item.text || '').replace(/\n/g, '<br/>')}</p>`;
      return `<p style="margin:0 0 6px 0; font-size:12px; color:#8c959f;">${header}</p><div style="margin-top:4px;">${inner}</div>`;
    };
    let inner = '';
    for (let i = processed.length - 1; i >= 0; i--) {
      const part = block(processed[i]);
      inner = inner ? `<blockquote style="${style}">${part}${inner}</blockquote>` : `<blockquote style="${style}">${part}</blockquote>`;
    }
    return `<p><strong>引用消息</strong></p>${inner}`;
  }
  proto.handleAddFollowUp = async function (message, chatId, ticketId, textContent, ticketGroupId, imageKeys = []) {
    try {
      const msgs = await getExtensionReplyMessages();
      let { userId: operatorUserId, userName: operatorName } = await this.getOperatorFromMessage(message, ticketGroupId);
      if (operatorUserId == null && ticketGroupId) {
        const resolved = await this.resolveSenderAndEnsureInGroup(message, ticketGroupId);
        if (resolved) {
          operatorUserId = resolved.userId;
          operatorName = resolved.userName;
        }
      }
      let actorId = operatorUserId ?? null;
      if (actorId == null) {
        const ticketRow = await prisma.tickets.findUnique({ where: { id: ticketId, tenant_id: tenantId }, select: { assigned_to: true, created_by: true } });
        actorId = ticketRow?.assigned_to ?? ticketRow?.created_by ?? null;
      }
      const triggerWords = ['跟进', '记录', '备注', 'follow', 'comment', '添加跟进'];
      const messageBody = this.extractMessageBody(message?.content, {
        includeTitle: true,
        stripLeadingMention: true,
        stripLeadingTriggerWords: triggerWords,
        messageId: message?.message_id
      });
      const rawTextForReply = String(messageBody.text || textContent || '').trim();
      const rawFirstLine = rawTextForReply.split('\n')[0]?.trim() || '';
      let inlineReplyText = '';
      if (this._looksLikeReplyPrefix(rawFirstLine)) {
        inlineReplyText = rawFirstLine.replace(/^(?:回复|reply|re:)\s*[^:：]+[:：]\s*/i, '').trim();
        if (!inlineReplyText) inlineReplyText = rawFirstLine;
      }
      let body = messageBody.text || textContent;
      body = this._stripLeadingTriggerWordsFromText(body, triggerWords);
      body = body.replace(/@_user_\d+\s*/g, '').trim();
      body = this._stripReplyPrefix(body);
      const hasImages = Array.isArray(imageKeys) && imageKeys.length > 0;
      let richBodyHtml = String(messageBody.html || '').trim();
      const inlineUrlMap = {};
      if (hasImages && actorId != null) {
        const attachResult = await this.saveFollowupImagesAsAttachments(ticketId, actorId, imageKeys, message?.message_id);
        if (attachResult.imageKeyToUrl && typeof attachResult.imageKeyToUrl === 'object') {
          Object.assign(inlineUrlMap, attachResult.imageKeyToUrl);
        }
      }
      if (Object.keys(inlineUrlMap).length > 0 && richBodyHtml) {
        richBodyHtml = this._replaceFeishuImageUrls(richBodyHtml, inlineUrlMap);
      }
      let replyText = '';
      let replyHtml = '';
      let replySection = '';
      const replyChain = await this.fetchReplyChain(message);
      if (replyChain.length > 0) {
        const processed = await this.processReplyChainForFollowUp(replyChain, ticketId, actorId);
        if ((!body || body.length === 0) && !richBodyHtml && !hasImages && processed.length > 0) {
          const last = processed[processed.length - 1];
          body = last.text || '';
          richBodyHtml = last.html || (body ? `<p>${this._escapeHtml(body).replace(/\n/g, '<br/>')}</p>` : '');
          replySection = processed.length > 1
            ? this.renderReplyChainHtml(processed.slice(0, -1))
            : '';
        } else {
          replySection = this.renderReplyChainHtml(processed);
        }
      } else {
        const replyMessageId = message?.parent_id || message?.root_id;
        if (replyMessageId && replyMessageId !== message?.message_id) {
          try {
            const replyDetail = await feishuClient.getMessageById(replyMessageId);
            const data = replyDetail?.data ?? replyDetail;
            const replyMessage = Array.isArray(data?.items)
              ? data.items[0]
              : (data?.message || data);
            const replyContent = replyMessage?.body?.content ?? replyMessage?.content;
            if (replyContent) {
              const replyBody = this.extractMessageBody(replyContent, {
                includeTitle: true,
                stripLeadingMention: false,
                messageId: replyMessage?.message_id || replyMessageId
              });
              replyText = replyBody.text || '';
              replyHtml = replyBody.html || (replyText ? `<p>${this._escapeHtml(replyText).replace(/\n/g, '<br/>')}</p>` : '');
              let replyContentObj = null;
              if (replyContent && typeof replyContent === 'object') {
                replyContentObj = replyContent;
              } else if (typeof replyContent === 'string') {
                try {
                  replyContentObj = JSON.parse(replyContent);
                } catch {
                  replyContentObj = null;
                }
              }
              if (replyContentObj) {
                const replyImageKeys = this._extractImageKeysFromContent(replyContentObj);
                if (Array.isArray(replyImageKeys) && replyImageKeys.length > 0 && actorId != null) {
                  const replyAttach = await this.saveFollowupImagesAsAttachments(
                    ticketId,
                    actorId,
                    replyImageKeys,
                    replyMessage?.message_id || replyMessageId
                  );
                  const replyMap = replyAttach.imageKeyToUrl || {};
                  if (Object.keys(replyMap).length > 0 && replyHtml) {
                    replyHtml = this._replaceFeishuImageUrls(replyHtml, replyMap);
                  }
                }
              }
            }
          } catch (error) {
            logger.warn('[FEISHU_EXT] Failed to fetch replied message', { replyMessageId, error: error?.message || error });
          }
        }
        if (!replyText && inlineReplyText) {
          replyText = inlineReplyText;
          replyHtml = `<p>${this._escapeHtml(inlineReplyText).replace(/\n/g, '<br/>')}</p>`;
        }
        if ((!body || body.length === 0) && !richBodyHtml && !hasImages) {
          if (replyText || replyHtml) {
            body = replyText || '';
            richBodyHtml = replyHtml || (body ? `<p>${this._escapeHtml(body).replace(/\n/g, '<br/>')}</p>` : '');
            replyText = '';
            replyHtml = '';
          } else {
            return msgs.followupNoContent;
          }
        } else if ((!body || body.length === 0) && !richBodyHtml && hasImages) {
          body = `（本次跟进包含 ${imageKeys.length} 张图片）`;
        }
        const normalizedBody = body.replace(/\s+/g, ' ').trim();
        const normalizedReply = replyText.replace(/\s+/g, ' ').trim();
        if (normalizedReply && normalizedBody && normalizedBody.includes(normalizedReply)) {
          replyText = '';
          replyHtml = '';
        }
        replySection = replyHtml
          ? `<p><strong>引用消息：</strong></p><blockquote style="margin:8px 0; padding:8px 12px; border-left:3px solid #d0d7de; background:#f6f8fa; color:#57606a;">${replyHtml}</blockquote>`
          : '';
      }
      if ((!body || body.length === 0) && !richBodyHtml && !hasImages && !replySection) {
        return msgs.followupNoContent;
      }
      if ((!body || body.length === 0) && !richBodyHtml && hasImages) {
        body = body || `（本次跟进包含 ${imageKeys.length} 张图片）`;
      }
      const now = formatChinaTime(new Date());
      const fallbackBodyHtml = body ? `<p>${this._escapeHtml(body).replace(/\n/g, '<br/>')}</p>` : '';
      const bodyHtml = richBodyHtml || fallbackBodyHtml;
      let content = `<p><strong>${this._escapeHtml(operatorName)}</strong> 于 ${now} 在飞书群内添加跟进：</p>${replySection}${bodyHtml}`;
      if (actorId == null) {
        const ticketRow = await prisma.tickets.findUnique({ where: { id: ticketId, tenant_id: tenantId }, select: { assigned_to: true, created_by: true } });
        const fallbackUserId = ticketRow?.assigned_to ?? ticketRow?.created_by ?? null;
        if (fallbackUserId == null) {
          logger.warn('[FEISHU_EXT] 跟进记录无法解析发消息人身份且工单无负责人/创建人，不创建记录');
          return '无法识别您的身份，无法记录跟进。请确保您已在系统用户中（飞书通讯录或群成员同步），或联系管理员。';
        }
        actorId = fallbackUserId;
        content = `<p>（发件人身份未识别）<strong>飞书群内成员</strong> 于 ${now} 在飞书群内添加跟进：</p>${bodyHtml}`;
        logger.info('[FEISHU_EXT] 跟进记录发件人未解析，以工单负责人占位保存并注明未识别');
      }
      const groupBinding = await prisma.ticket_feishu_groups.findUnique({
        where: { id: ticketGroupId },
        select: { tenant_id: true },
      });
      const tenantId = groupBinding?.tenant_id ?? null;
      const ticketService = await import('../tickets/ticket.service.js');
      await ticketService.createComment(String(ticketId), String(actorId), content, tenantId);
      let reply = actorId === operatorUserId
        ? (msgs.followupSuccess || '已记录跟进。')
        : '已记录跟进。（未识别您的身份，已以「飞书群内成员」记录，如需显示为您本人请联系管理员同步通讯录或群成员）';
      if (hasImages) {
        reply += ' 图片会直接显示在工单进度中。';
      }
      return reply;
    } catch (error) {
      logger.error('[FEISHU_EXT] handleAddFollowUp failed:', error);
      return `操作失败：${error?.message || '未知错误'}`;
    }
  }
}
