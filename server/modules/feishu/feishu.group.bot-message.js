import feishuClient from './feishu.client.js';
import { parseTicketContentCommand } from './feishu.ticket-content.commands.js';
import { createFeishuLogger } from './feishu.logger.js';
import * as feishuAutoReplyService from './feishu.auto-reply.service.js';
import { isBotEnabled, getRawConfig, getInteractionConfig } from './feishu.config.service.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 机器人消息
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto._isP2PChat = function (message) {
    const t = String(message?.chat_type || '').trim().toLowerCase();
    const chatId = String(message?.chat_id || message?.open_chat_id || '').trim();
    const senderType = String(message?.sender?.sender_type || '').trim().toLowerCase();
    const senderIdType = String(message?.sender?.id?.type || '').trim().toLowerCase();
    const msgChatType = String(message?.message?.chat_type || '').trim().toLowerCase();
    const msgChatId = String(message?.message?.chat_id || message?.message?.open_chat_id || '').trim();
    const eventChatType = String(message?.event?.chat_type || '').trim().toLowerCase();
    const senderIdOpenId = String(message?.sender?.sender_id?.open_id || '').trim();
    logger.info(`[FEISHU_P2P_CHECK] chat_type=${t} chat_id=${chatId} msg.chat_type=${msgChatType} sender.sender_type=${senderType} sender.id.type=${senderIdType} event.chat_type=${eventChatType} sender.sid.open_id=${senderIdOpenId}`);
    if (t === 'p2p' || t === 'private') return true;
    if (msgChatType === 'p2p' || msgChatType === 'private') return true;
    if (eventChatType === 'p2p' || eventChatType === 'private') return true;
    if (chatId.startsWith('ou_')) return true;
    if (msgChatId.startsWith('ou_')) return true;
    if (senderType === 'p2p') return true;
    if (senderIdType === 'p2p') return true;
    return false;
  }
  proto.handleBotMessage = async function (message) {
    try {
      const { chat_id, content, mentions, sender, message_type } = message;
      const config = await getRawConfig();
      const appId = config.feishu_app_id || '';
      const botUserId = config.feishu_bot_user_id || '';
      const isP2P = this._isP2PChat(message);

      // 跳过机器人自身发的消息，避免处理自己发送的消息
      const senderOpenId = sender?.sender_id?.open_id;
      if (botUserId && senderOpenId === botUserId) {
        logger.info(`[FEISHU_BOT_CHECK] 跳过机器人自身消息 chat_id=${chat_id}`);
        return null;
      }

      // 检查是否@了机器人（支持多种方式检测）；单聊无需 @，直接视为对机器人说话
      let isMentioned = isP2P;

      // 方式1: 通过mentions数组检测
      if (mentions && mentions.length > 0) {
        isMentioned = mentions.some(mention => {
          const mentionOpenId = mention.id?.open_id;
          const mentionUnionId = mention.id?.union_id;
          const mentionUserId = mention.id?.user_id;
          const mentionAppId = mention.id?.app_id;
          const mentionName = mention.name;

          // 调试日志
          logger.info(`[FEISHU_BOT_CHECK] mention详情: ${JSON.stringify({
            open_id: mentionOpenId,
            union_id: mentionUnionId,
            user_id: mentionUserId,
            app_id: mentionAppId,
            name: mentionName,
            key: mention.key
          })}`);

          // 检测机器人的多种情况（配置从数据库读取）：
          // 1. app_id 匹配（机器人作为应用）
          // 2. user_id 为空但 open_id 有值（机器人特征）
          // 3. 名称包含"机器人"或"bot"或应用名
          // 4. feishu_bot_user_id 精确匹配
          
          if (botUserId && (mentionOpenId === botUserId || mentionUserId === botUserId)) {
            return true;
          }
          
          // 检查是否是机器人应用
          if (mentionAppId === appId) {
            return true;
          }
          
          // 检查名称是否是机器人相关
          if (mentionName && (
            mentionName.toLowerCase().includes('bot') ||
            mentionName.includes('机器人') ||
            mentionName.includes('AI-') ||
            mentionName.includes('Wiki')
          )) {
            return true;
          }
          
          // user_id 为空可能是机器人
          if (!mentionUserId && mentionOpenId) {
            return true;
          }
          
          return false;
        });
      }
      
      // 仅处理主动 @ 到机器人的消息，未 @ 的消息一律忽略（单聊除外，单聊无需 @）
      if (!isMentioned) {
        logger.info(`[FEISHU_BOT_CHECK] 未检测到@机器人，跳过处理 mentions=${JSON.stringify(mentions)} chat_id=${chat_id} isP2P=${isP2P} content前50=${String(content || '').slice(0, 50)}`);
        return null;
      }

      logger.info('[FEISHU_BOT_CHECK] 检测到@机器人或单聊，开始处理消息', { isP2P });

      // 解析消息内容（支持富文本/多行）
      const { text: textContent } = this.extractMessageBody(content, { stripLeadingMention: true });
      const imageKeys = this.extractImageKeysFromMessage(message);
      const parsedCommand = this.parseCommand(textContent);
      logger.info('[FEISHU_BOT_CHECK] @机器人消息解密体', {
        message_id: message?.message_id,
        chat_id,
        message_type,
        content,
        textContent,
        sender: sender?.sender_id
          ? {
              open_id: sender.sender_id.open_id,
              user_id: sender.sender_id.user_id || '(空)'
            }
          : sender || null,
        mentions,
        decrypted_message: message
      });

      // 检查机器人是否启用
      const botEnabled = await isBotEnabled();
      if (!botEnabled) {
        logger.info('[FEISHU_BOT_CHECK] 机器人已禁用，跳过处理');
        return null;
      }

      // 回复即跟进：检测回复消息且@机器人，自动创建跟进
      // 注意：处理完成后必须 return，避免被后续 isFollowUp 关键词再次匹配
      const parentId = message?.parent_id;
      const interactionConfig = await getInteractionConfig();
      if (parentId && !isP2P && interactionConfig.replyAsFollowupEnabled) {
        try {
          const extContext = await this.buildReplyContext(chat_id, '跟进');
          if (extContext.ticket) {
            // 直接调用跟进处理，传递原始内容，让 handleAddFollowUp 处理回复链
            const reply = await this.handleAddFollowUp(
              message,
              chat_id,
              extContext.ticketId,
              textContent,
              extContext.ticketGroupId,
              imageKeys
            );
            // 无论 reply 是否为 null，都直接返回，避免重复处理
            return reply;
          }
        } catch (replyFollowupError) {
          logger.warn('[FEISHU_REPLY_FOLLOWUP] 回复即跟进处理失败，继续常规流程:', replyFollowupError.message);
        }
      }

      // 检查是否是状态查询命令（优先于自动回复规则）
      if (this._isStatusQueryCommand(textContent)) {
        logger.info(`[FEISHU_STATUS] 检测到状态查询命令: ${textContent}`);
        try {
          const statusReply = await this.getTicketStatusCard(chat_id);
          if (statusReply.type === 'interactive') {
            await feishuClient.sendAdvancedMessage(chat_id, statusReply);
            return null;
          }
          return statusReply.content;
        } catch (statusError) {
          logger.error('[FEISHU_STATUS] 状态查询失败:', statusError);
          return '查询工单状态失败，请稍后重试。';
        }
      }

      // help/帮助：优先使用模板卡片，不交给自动回复规则
      if (parsedCommand.type === 'help') {
        const helpType = isP2P ? 'p2p' : 'ticket';
        try {
          const helpCard = this.getHelpCard(helpType);
          await feishuClient.sendAdvancedMessage(chat_id, helpCard);
          return null;
        } catch (cardErr) {
          logger.warn('[FEISHU_HELP] 帮助卡片发送失败，回退文本', { error: cardErr?.message });
          return this.getHelpMessage(helpType);
        }
      }

      // 查询命令（销售项目/迭代/个人晨报/操作命令），优先于自动回复和 AI
      try {
        const { handleBotQueryCommand } = await import('./feishu.bot-query.service.js');
        const queryResult = await handleBotQueryCommand(chat_id, message, textContent, {});
        if (queryResult.handled) {
          if (queryResult.sendCard) {
            await feishuClient.sendAdvancedMessage(chat_id, queryResult.sendCard);
            return null;
          }
          return queryResult.response || null;
        }
      } catch (queryErr) {
        logger.warn('[FEISHU_BOT] 查询命令处理失败，继续常规流程', { error: queryErr?.message });
      }

      // 工单内容 / 跟进记录 / 所有跟进记录（整段单行精确指令，须在「跟进」扩展关键字之前处理）
      const ticketContentCmd = parseTicketContentCommand(textContent);
      if (ticketContentCmd) {
        return await this.handleTicketContentCommands(chat_id, ticketContentCmd);
      }

      // 扩展命令：变更负责人 / 添加关注人 / 添加跟进记录（仅当匹配到关键词且当前群已绑定工单时执行）
      const lowerText = textContent.toLowerCase().trim();
      const firstLineText = this._getFirstMeaningfulLine(lowerText) || lowerText;
      const assignKeywords = ['变更负责人', '分配给', '指派', 'assign'];
      const watchersKeywords = ['添加关注人', '加关注', '关注', 'watch'];
      const followUpKeywords = ['跟进', '记录', '备注', 'follow', 'comment'];
      const isAssign = assignKeywords.some(kw => firstLineText.includes(kw));
      const isWatchers = watchersKeywords.some(kw => firstLineText.includes(kw));
      const isFollowUp = followUpKeywords.some(kw => firstLineText.includes(kw))
        || (message_type === 'post' && parsedCommand.type === 'unknown' && textContent.length > 0);
      if (isAssign || isWatchers || isFollowUp) {
        const extContext = await this.buildReplyContext(chat_id, textContent);
        if (!extContext.ticket) {
          // 尝试发送卡片提示，失败则回退到文本
          const reasonCard = this.getNoTicketReasonCard(extContext.noTicketReason);
          if (reasonCard) {
            try {
              await feishuClient.sendAdvancedMessage(chat_id, reasonCard);
              return null;
            } catch (cardErr) {
              logger.warn('[FEISHU_BOT] 发送未绑定卡片失败，回退文本:', cardErr.message);
            }
          }
          return await this.getNoTicketReasonMessage(extContext.noTicketReason);
        }
        if (isAssign) {
          const reply = await this.handleAssignOwner(message, chat_id, extContext.ticketId);
          if (reply != null) return reply;
        }
        if (isWatchers) {
          const reply = await this.handleAddWatchers(message, chat_id, extContext.ticketId);
          if (reply != null) return reply;
        }
        if (isFollowUp) {
          const reply = await this.handleAddFollowUp(message, chat_id, extContext.ticketId, textContent, extContext.ticketGroupId, imageKeys);
          if (reply != null) return reply;
        }
      }

      // 尝试匹配自动回复规则（仅用首行做匹配，避免日志/堆栈里的关键字误触发）
      try {
        const firstLineRaw = this._getFirstMeaningfulLine(textContent || '') || textContent;
        const matchedRule = await feishuAutoReplyService.matchRule(firstLineRaw);
        if (matchedRule) {
          logger.info(`[FEISHU_AUTOREPLY] 匹配到规则: ${matchedRule.name}`);
          
          // 获取工单上下文（如果有）
          const context = await this.buildReplyContext(chat_id, textContent);
          
          // 执行回复
          const reply = await feishuAutoReplyService.executeReply(matchedRule, context);
          
          // 根据回复类型发送对应消息
          if (reply.type === 'text') {
            // 文本消息直接返回
            return reply.content;
          } else if (reply.type === 'interactive' || reply.type === 'template') {
            // 卡片和模板消息需要异步发送
            try {
              await feishuClient.sendAdvancedMessage(chat_id, reply);
              logger.info(`[FEISHU_AUTOREPLY] 发送${reply.type === 'template' ? '模板' : '卡片'}消息成功`);
              return null; // 返回 null 表示已发送消息，不需要再回复文本
            } catch (sendError) {
              logger.error(`[FEISHU_AUTOREPLY] 发送高级消息失败:`, sendError);
              return `发送消息失败: ${sendError.message}`;
            }
          }
        }
      } catch (error) {
        logger.error('[FEISHU_AUTOREPLY] 自动回复处理失败:', error);
        // 继续使用原有的命令处理逻辑
      }

      // 原有命令处理逻辑（作为兜底）
      const command = parsedCommand;

      // 根据命令执行相应操作
      let response = '';
      switch (command.type) {
        case 'help':
          response = this.getHelpMessage();
          break;
        case 'status':
          response = await this.getTicketStatus(command.ticketId);
          break;
        case 'resolved':
          response = await this.handleResolvedMessage(message, command.originalText);
          break;
        case 'paused':
          response = await this.handlePauseMessage(message, command.originalText);
          break;
        case 'start_progress':
          response = await this.handleStartProgressMessage(message);
          break;
        case 'disband':
          response = await this.handleDisbandGroup(chat_id, message);
          break;
        case 'unknown':
          logger.info(`[FEISHU_BOT] unknown command isP2P=${isP2P} textContent=${textContent.slice(0, 50)}`);
          if (isP2P) {
            // 单聊走 AI 逻辑，由 controller 在收到 null 时调用 handleAiMessageEvent
            response = null;
          } else {
            response = '抱歉，我不理解您的指令。请输入"@机器人 help"查看可用命令。';
          }
          break;
        default:
          response = '功能正在开发中...';
      }

      logger.info('Handled bot message', { 
        chatId: chat_id, 
        command: command.type,
        responseLength: response?.length,
        isP2P: isP2P && response === null ? '(交由 AI 处理)' : undefined
      });

      return response;
    } catch (error) {
      logger.error('Failed to handle bot message:', error);
      const { reportErrorToSystemLog } = await import('../../utils/reportErrorToSystemLog.js');
      reportErrorToSystemLog(error, null, { path: '[feishu]', stage: 'handleBotMessage' });
      return '处理消息时发生错误，请稍后重试。';
    }
  }
}
