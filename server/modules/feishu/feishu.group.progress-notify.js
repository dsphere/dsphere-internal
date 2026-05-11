import feishuClient, { htmlToMarkdown } from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { formatChinaTime } from './feishu.group.utils.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 进度通知
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.sendProgressUpdate = async function (ticketId, progressData) {
    try {
      const { userName, content, progressType = 'comment' } = progressData;
      
      logger.info(`[FEISHU_PROGRESS] 发送进度更新到飞书群`, { ticketId, userName, progressType });
      
      // 获取工单关联的飞书群
      const ticketGroup = await prisma.ticket_feishu_groups.findFirst({
        where: { ticket_id: ticketId }
      });
      
      if (!ticketGroup) {
        logger.info(`[FEISHU_PROGRESS] 工单 ${ticketId} 未绑定飞书群，跳过通知`);
        return false;
      }
      
      const chatId = ticketGroup.feishu_group_id;
      
      // 获取工单信息
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketId },
        select: { title: true, status: true }
      });
      
      if (!ticket) {
        logger.warn(`[FEISHU_PROGRESS] 工单 ${ticketId} 不存在`);
        return false;
      }
      
      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
      const ticketUrl = `${appUrl}/tickets/${ticketId}?ticketTab=progress`;
      const updateTime = formatChinaTime(new Date());
      const normalizedContent = String(content || '')
        .replace(/<figure\b[\s\S]*?<\/figure>/gi, '\n（图片已同步到工单进度）\n')
        .replace(/<img\b[^>]*>/gi, '（图片已同步到工单进度）');
      const markdownContent = htmlToMarkdown(normalizedContent).substring(0, 500);

      const text = `📋 **工单 #${ticketId}** 进度更新\n` +
        `**状态**: ${ticket.status || '处理中'}\n` +
        `**更新人**: ${userName}\n**时间**: ${updateTime}\n` +
        `**内容**: ${markdownContent || '无'}\n` +
        `[查看工单](${ticketUrl})`;

      await feishuClient.sendBotMessage(chatId, text, 'post');
      logger.info('[FEISHU_PROGRESS] 进度更新发送成功', { ticketId, chatId });
      return true;
      
    } catch (error) {
      logger.error('[FEISHU_PROGRESS] 发送进度更新失败:', error);
      return false;
    }
  }
  proto.getTicketStatus = async function (_ticketId) {
    // 这里需要调用工单服务获取状态
    // 暂时返回模拟数据
    return `📊 工单状态信息:
📍 状态: 处理中
⏰ 创建时间: 2026-03-06 10:30
👤 负责人: 张三
📝 最新进展: 正在分析问题原因

详细信息请查看工单页面。`;
  }
}
