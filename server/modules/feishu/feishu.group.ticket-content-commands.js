import feishuClient from './feishu.client.js';
import { buildTicketContentCommandChunks } from './feishu.ticket-content.commands.js';
import { createFeishuLogger } from './feishu.logger.js';
import { logAction } from '../../auditService.js';
import { isWorkday as _isWorkday } from './feishu.holiday.service.js';

const logger = createFeishuLogger('feishu-group-service');
// Cron: scheduleCron('0 9,14 * * 1-5', ...) - 工作日 9:00/14:00 工单内容指令

/**
 * FeishuGroupService — 工单内容指令
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.handleTicketContentCommands = async function (chatId, commandType) {
    if (!chatId || String(chatId).trim() === '') {
      return `⚠️ ${await this.getNoTicketReasonMessage('missing_chat_id')}`;
    }
    const binding = await this.getGroupBindingFromApp(chatId);
    if (!binding?.ticketId) {
      return `⚠️ ${await this.getNoTicketReasonMessage('group_not_linked')}`;
    }
    const ticketId = binding.ticketId;
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
    try {
      const { chunks } = await buildTicketContentCommandChunks(ticketId, commandType, baseUrl);
      const K = chunks.length;
      for (let i = 0; i < K; i++) {
        let text = chunks[i];
        if (K > 1) {
          text = `共 ${K} 条消息（第 ${i + 1}/${K} 条）\n\n${text}`;
        }
        await feishuClient.sendBotMessage(chatId, text, 'text');
        if (i < K - 1) {
          await new Promise((r) => setTimeout(r, 80));
        }
      }
      try {
        await logAction(
          '0',
          'FeishuBot',
          'FEISHU_TICKET_COMMAND',
          'FeishuTicketCommand',
          String(ticketId),
          JSON.stringify({ commandType, chatId: String(chatId).slice(0, 24) }),
          null,
          binding.tenantId
        );
      } catch (auditErr) {
        logger.warn('[FEISHU_TICKET_CMD] audit log failed', { error: auditErr?.message });
      }
      return null;
    } catch (err) {
      logger.error('[FEISHU_TICKET_CMD] handleTicketContentCommands failed', { ticketId, commandType, error: err?.message });
      return '获取工单内容失败，请稍后重试。';
    }
  }
}
