import { htmlToMarkdown } from './feishu.client.js';
import { parseTicketContentCommand } from './feishu.ticket-content.commands.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import {
  SUPPORTED_COMMANDS,
  FEISHU_CARD_FOLLOWUPS_MAX_BYTES
} from './feishu.group.constants.js';
import { truncateByUtf8Bytes, formatChinaTime } from './feishu.group.utils.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 群绑定与卡片
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.getGroupBindingByChatId = async function (chatId) {
    if (!chatId || String(chatId).trim() === '') return null;
    const possibleIds = this._normalizeChatIds(chatId);
    logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingByChatId', { 查询参数: { chat_id: chatId, 规范化id列表: possibleIds } });
    const found = await prisma.ticket_feishu_groups.findFirst({
      where: possibleIds.length > 0
        ? { OR: possibleIds.map((id) => ({ feishu_group_id: id })) }
        : { feishu_group_id: chatId },
      include: {
        tickets: {
          include: {
            users_tickets_assigned_toTousers: { select: { id: true, name: true } },
            users_tickets_created_byTousers: { select: { id: true, name: true } },
            customers: { select: { company_name: true } }
          }
        }
      }
    });
    logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingByChatId 结果', { 查询参数: { chat_id: chatId }, 结果: found ? { ticket_id: found.ticket_id, group_id: found.id } : '未命中' });
    return found;
  }
  proto.buildBindingPayload = async function (ticketGroup, appUrl) {
    if (!ticketGroup?.tickets) return null;
    const baseUrl = appUrl || process.env.APP_URL || 'https://your-domain.example.com';
    const ticket = ticketGroup.tickets;
    const statusMap = {
      'Open': '🆕 待处理',
      'In_Progress': '🔄 处理中',
      'Pending_Customer': '⏳ 等待客户',
      'Paused': '⏸ 已暂停',
      'Resolved': '✅ 已解决',
      'Closed': '🏁 已关闭'
    };
    const events = await prisma.ticket_events.findMany({
      where: { ticket_id: ticket.id },
      orderBy: { created_at: 'desc' },
      take: 5,
      include: { users: { select: { name: true } } }
    });
    return {
      ticketId: ticket.id,
      ticketGroupId: ticketGroup.id,
      tenantId: ticketGroup.tenant_id,
      ticket: {
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        statusText: statusMap[ticket.status] || ticket.status,
        priority: ticket.priority,
        customer: ticket.customers?.company_name || '',
        assignedTo: ticket.users_tickets_assigned_toTousers?.name || '未分配',
        createdBy: ticket.users_tickets_created_byTousers?.name || '未知',
        createdAt: ticket.created_at ? formatChinaTime(ticket.created_at) : '',
        assigned_to: ticket.assigned_to,
        created_by: ticket.created_by
      },
      events: events.map(e => ({
        type: e.event_type,
        actor: e.users?.name || '系统',
        time: e.created_at ? formatChinaTime(e.created_at) : '',
        payload: e.payload
      })),
      ticketUrl: `${baseUrl}/tickets/${ticket.id}`,
      userName: ticket.users_tickets_assigned_toTousers?.name || ticket.users_tickets_created_byTousers?.name || '用户'
    };
  }
  proto.getGroupBindingFromApp = async function (chatId) {
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
    const url = `${baseUrl}/api/feishu/group-binding?chat_id=${encodeURIComponent(chatId)}`;
    logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp', { 查询参数: { chat_id: chatId }, 请求URL: url });

    const queryLocalBinding = async (reason) => {
      try {
        const ticketGroup = await this.getGroupBindingByChatId(chatId);
        const payload = ticketGroup ? await this.buildBindingPayload(ticketGroup, baseUrl) : null;
        logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp 本地回退结果', {
          查询参数: { chat_id: chatId },
          原因: reason,
          结果: payload ? { ticket_id: payload.ticketId } : '未命中'
        });
        return payload;
      } catch (e) {
        logger.warn('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp 本地回退异常', {
          查询参数: { chat_id: chatId },
          原因: reason,
          error: e?.message
        });
        return null;
      }
    };

    const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(baseUrl) || baseUrl.startsWith('http://localhost') || baseUrl.startsWith('http://127.0.0.1');
    if (isLocalhost) {
      return queryLocalBinding('localhost-direct');
    }

    try {
      const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp 结果', { 查询参数: { chat_id: chatId }, 结果: `HTTP ${res.status} 未命中` });
        return await queryLocalBinding(`http-${res.status}`);
      }
      const data = await res.json();
      const found = data?.ticketId != null ? data : null;
      logger.info('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp 结果', { 查询参数: { chat_id: chatId }, 结果: found ? { ticket_id: data.ticketId } : '未命中' });
      return found || await queryLocalBinding('http-empty-payload');
    } catch (e) {
      logger.warn('[FEISHU_QUERY] 查群绑定 getGroupBindingFromApp 请求失败', { 查询参数: { chat_id: chatId }, error: e?.message });
      return await queryLocalBinding(`fetch-error:${e?.message || 'unknown'}`);
    }
  }
  proto.buildReplyContext = async function (chatId, textContent) {
    try {
      if (!chatId || String(chatId).trim() === '') {
        logger.warn('[FEISHU_AUTOREPLY] buildReplyContext 缺少 chatId，无法查询绑定工单');
        return { message: textContent, chat_id: chatId, noTicketReason: 'missing_chat_id' };
      }

      const binding = await this.getGroupBindingFromApp(chatId);

      logger.info('[FEISHU_AUTOREPLY] 群绑定查询(APP)', {
        chatId: chatId?.substring?.(0, 20) + (chatId?.length > 20 ? '...' : ''),
        found: !!binding,
        ticketId: binding?.ticketId
      });

      const context = { message: textContent, chat_id: chatId };
      if (!binding) {
        context.noTicketReason = 'group_not_linked';
        return context;
      }

      context.ticketId = binding.ticketId;
      context.ticketGroupId = binding.ticketGroupId;
      context.ticket = binding.ticket;
      context.ticketUrl = binding.ticketUrl;
      context.userName = binding.userName;
      context.events = binding.events || [];
      return context;
    } catch (error) {
      logger.error('[FEISHU_AUTOREPLY] 构建回复上下文失败:', error);
      return { message: textContent };
    }
  }
  proto.getTicketStatusCard = async function (chatId) {
    try {
      const context = await this.buildReplyContext(chatId, 'status');
      
      if (!context.ticket) {
        return {
          type: 'text',
          content: await this.getNoTicketReasonMessage(context.noTicketReason)
        };
      }
      
      const ticket = context.ticket;
      const ticketId = context.ticketId ?? ticket.id;
      const appUrl = context.ticketUrl;

      // 最近 2 条跟进记录（工单评论）作为「最新动态」展示，显示完整内容；受飞书卡片 30KB 请求体限制，跟进块超出时截断
      const recentComments = await prisma.ticket_comments.findMany({
        where: { ticket_id: ticketId },
        orderBy: { created_at: 'desc' },
        take: 2,
        include: { users: { select: { name: true } } }
      });
      const stripHtmlToText = (html) => {
        if (!html || typeof html !== 'string') return '';
        const normalized = String(html)
          .replace(/<figure\b[\s\S]*?<\/figure>/gi, '\n（图片）\n')
          .replace(/<img\b[^>]*>/gi, '（图片）');
        let markdown = htmlToMarkdown(normalized).trim().replace(/\n{3,}/g, '\n\n') || '';
        // Card markdown treats ![]() as an "image" requiring image_key; strip it to avoid 11310.
        markdown = markdown.replace(/!\[[^\]]*]\([^)]*\)/g, '（图片）');
        return markdown;
      };
      let followupsText = '';
      if (recentComments.length > 0) {
        const raw = recentComments.map(c => {
          const time = c.created_at ? formatChinaTime(c.created_at) : '';
          const name = c.users?.name || '用户';
          const body = stripHtmlToText(c.content) || '（无内容）';
          return `**${time} ${name}**\n${body}`;
        }).join('\n\n---\n\n');
        const truncateSuffix = '\n\n…（内容过长已截断，请点击「查看详情」查看完整进度）';
        followupsText = truncateByUtf8Bytes(raw, FEISHU_CARD_FOLLOWUPS_MAX_BYTES, truncateSuffix);
      } else {
        followupsText = '暂无跟进记录';
      }

      const { taskSummary, deliverableSummary } = await this.getTicketTaskDeliverableSummary(ticketId);

      // 返回卡片消息
      return {
        type: 'interactive',
        content: {
          config: { wide_screen_mode: true },
          header: {
            title: { tag: 'plain_text', content: `📋 工单 #${ticket.id} 状态` },
            template: ticket.status === 'Resolved' ? 'green' : ticket.status === 'In_Progress' ? 'blue' : 'grey'
          },
          elements: [
            {
              tag: 'div',
              fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**标题**\n${ticket.title}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**状态**\n${ticket.statusText}` } }
              ]
            },
            {
              tag: 'div',
              fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**处理人**\n${ticket.assignedTo}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**客户**\n${ticket.customer || '未知'}` } }
              ]
            },
            {
              tag: 'div',
              fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**优先级**\n${ticket.priority || '普通'}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**创建时间**\n${ticket.createdAt}` } }
              ]
            },
            {
              tag: 'div',
              fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${taskSummary}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${deliverableSummary}` } }
              ]
            },
            {
              tag: 'markdown',
              content: `**最近跟进**\n${followupsText}`
            },
            {
              tag: 'action',
              actions: [
                {
                  tag: 'button',
                  text: { tag: 'plain_text', content: '查看详情' },
                  type: 'primary',
                  url: appUrl
                }
              ]
            }
          ]
        }
      };
    } catch (error) {
      logger.error('[FEISHU_STATUS] 获取工单状态卡片失败:', error);
      return {
        type: 'text',
        content: '查询工单状态失败，请稍后重试。'
      };
    }
  }
  /**
   * 根据群类型生成差异化帮助卡片
   * @param {'p2p'|'ticket'|'sales'|'iteration'|'unknown'} [groupType='p2p']
   */
  proto.getHelpCard = function (groupType) {
    const base = SUPPORTED_COMMANDS.filter(c => !c.needTicket);
    const ext = SUPPORTED_COMMANDS.filter(c => c.needTicket);
    const baseLines = base.map(c => `${c.keywords} — ${c.description}`).join('\n');
    const extLines = ext.map(c => `${c.keywords} — ${c.description}`).join('\n');

    const querySection = [
      '晨报 / 今日摘要 — 查看今日个人待办摘要',
      '项目列表 / 我的项目 — 列出你参与的销售项目',
      '项目进展 <项目名> — 查看指定项目进展',
      '迭代列表 / 我的迭代 — 列出你参与的迭代',
      '迭代进展 <迭代名> — 查看指定迭代进展',
    ].join('\n');

    const projExtSection = [
      '生成周报 / /weekly — 生成本周 AI 周报（有冷却）',
      '待办列表 — 查看我的项目待办',
      '风险提示 — 查看超期/高危风险项',
      '关键事件 — 查看里程碑事件',
      '完成待办 <标题> — 标记待办为已完成',
      '指派待办 <标题> @某人 — 变更待办负责人',
      '项目内容 / 项目全文 — 查看项目详情',
      '跟进记录 — 最近 5 条待办跟进',
      '所有跟进记录 — 全部待办跟进',
      '解散群 — 解散当前项目群',
    ].join('\n');

    const iterExtSection = [
      '任务列表 / 我的任务 — 查看我的迭代任务',
      '未完成任务 — 查看我的未完成任务',
      '任务详情 #编号 — 查看任务完整信息',
      '完成 #编号 — 标记任务为已完成',
      '开始 #编号 — 开始处理任务',
      '暂停 #编号 — 暂停任务',
      '指派 #编号 @某人 — 变更任务负责人',
      '添加关注人 #编号 @多人 — 添加任务关注人',
      '跟进 #编号 内容 — 添加跟进记录',
      '跟进记录 #编号 — 最近 5 条跟进',
      '所有跟进记录 #编号 — 全部跟进记录',
      '解散群 — 解散当前迭代群',
    ].join('\n');

    const elements = [];
    const type = String(groupType || '').toLowerCase();

    if (type === 'ticket') {
      elements.push({ tag: 'markdown', content: `**📋 基础命令**\n${baseLines}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🔧 工单扩展命令**\n${extLines}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🔍 查询命令**\n${querySection}` });
    } else if (type === 'sales') {
      elements.push({ tag: 'markdown', content: `**🔍 查询命令**\n${querySection}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**📁 销售项目群命令**\n${projExtSection}` });
    } else if (type === 'iteration') {
      elements.push({ tag: 'markdown', content: `**🔍 查询命令**\n${querySection}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🚀 迭代群命令**\n${iterExtSection}` });
    } else {
      elements.push({ tag: 'markdown', content: `**📋 工单群基础命令**\n${baseLines}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🔧 工单群扩展命令**\n${extLines}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🔍 查询命令（所有群 / 私聊）**\n${querySection}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**📁 销售项目群命令**\n${projExtSection}` });
      elements.push({ tag: 'hr' });
      elements.push({ tag: 'markdown', content: `**🚀 迭代群命令**\n${iterExtSection}` });
    }

    elements.push({
      tag: 'note',
      elements: [{ tag: 'plain_text', content: '提示：所有查询和操作仅返回你有权限访问的数据。发送 help 查看此卡片。' }],
    });

    return {
      type: 'interactive',
      content: {
        config: { wide_screen_mode: true },
        header: {
          title: { tag: 'plain_text', content: '🤖 DSphere 机器人帮助' },
          template: 'blue',
        },
        elements,
      },
    };
  }
  proto.getHelpMessage = function (groupType) {
    const base = SUPPORTED_COMMANDS.filter(c => !c.needTicket);
    const ext = SUPPORTED_COMMANDS.filter(c => c.needTicket);
    const baseLines = base.map(c => `• ${c.keywords} - ${c.description}`).join('\n');
    const extLines = ext.map(c => `• ${c.keywords} - ${c.description}`).join('\n');
    const queryLines = '• 晨报 / 今日摘要 — 今日待办\n• 项目列表 / 项目进展 <名称>\n• 迭代列表 / 迭代进展 <名称>';
    const type = String(groupType || '').toLowerCase();
    if (type === 'ticket') {
      return `🤖 工单群命令：\n\n📋 基础命令:\n${baseLines}\n\n📌 扩展命令:\n${extLines}\n\n🔍 查询命令:\n${queryLines}`;
    }
    if (type === 'sales') {
      return `🤖 销售项目群命令：\n\n🔍 查询命令:\n${queryLines}\n\n📁 项目命令:\n• 生成周报 / /weekly\n• 待办列表 / 风险提示 / 关键事件\n• 完成待办 <标题> / 指派待办 <标题> @某人\n• 项目内容 / 跟进记录 / 所有跟进记录\n• 解散群`;
    }
    if (type === 'iteration') {
      return `🤖 迭代群命令：\n\n🔍 查询命令:\n${queryLines}\n\n🚀 迭代命令:\n• 任务列表 / 我的任务 / 未完成任务\n• 任务详情 #编号 / 完成 #编号 / 开始 #编号\n• 暂停 #编号 / 指派 #编号 @某人\n• 添加关注人 #编号 @多人\n• 跟进 #编号 内容 / 跟进记录 #编号\n• 所有跟进记录 #编号 / 解散群`;
    }
    return `🤖 机器人可用命令：\n\n📋 基础命令:\n${baseLines}\n\n📌 工单命令:\n${extLines}\n\n🔍 查询命令:\n${queryLines}`;
  }
  proto.tryHandleByKeywordOrCommand = async function (chatId, message, userText) {
    const text = String(userText || '').trim();
    const parsed = this.parseCommand(text);
    if (this._isStatusQueryCommand(text)) {
      try {
        const statusReply = await this.getTicketStatusCard(chatId);
        if (statusReply?.type === 'interactive') {
          return { handled: true, sendCard: statusReply };
        }
        return { handled: true, response: statusReply?.content || '查询工单状态失败，请稍后重试。' };
      } catch (err) {
        logger.warn('[FEISHU_GROUP] tryHandleByKeywordOrCommand status failed', { chatId, error: err?.message });
        return { handled: true, response: '查询工单状态失败，请稍后重试。' };
      }
    }
    if (parsed.type === 'help') {
      try {
        const helpCard = this.getHelpCard('ticket');
        return { handled: true, sendCard: helpCard };
      } catch {
        return { handled: true, response: this.getHelpMessage('ticket') };
      }
    }
    const ticketContentCmd = parseTicketContentCommand(text);
    if (ticketContentCmd) {
      const out = await this.handleTicketContentCommands(chatId, ticketContentCmd);
      if (out != null) {
        return { handled: true, response: out };
      }
      return { handled: true, alreadySent: true };
    }
    // 销售项目 / 迭代 / 个人晨报 查询命令
    const { handleBotQueryCommand } = await import('./feishu.bot-query.service.js');
    const queryResult = await handleBotQueryCommand(chatId, message, text);
    if (queryResult.handled) return queryResult;

    return { handled: false };
  }
}
