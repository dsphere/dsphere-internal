import { z } from 'zod';
import { apiClient } from '../apiClient.js';
import { checkRateLimit } from '../rateLimiter.js';

// --- Write tools (these consume AI quota) ---

export function registerSmartWriteTools(server) {
  server.tool(
    'analyze_ticket',
    'AI 分析工单内容，自动建议分类、优先级和可能的负责人',
    {
      ticket_id: z.string().describe('待分析的工单ID'),
    },
    async (params) => {
      checkRateLimit('ai');

      const ticket = await apiClient.get(`/api/tickets/${params.ticket_id}`);

      const prompt = [
        '请分析以下工单，给出建议的分类(category)、优先级(priority)和负责人方向。',
        '用中文简洁回复，分条列出。',
        '',
        `标题：${ticket.title}`,
        `描述：${ticket.description || '(无)'}`,
        `当前状态：${ticket.status}`,
        `当前优先级：${ticket.priority}`,
        `当前分类：${ticket.category || '(未分类)'}`,
        `客户：${ticket.customerName || ticket.customerId}`,
      ].join('\n');

      const result = await apiClient.post('/api/ai/chat', {
        messages: [{ role: 'user', content: prompt }],
      });

      return {
        content: [{
          type: 'text',
          text: `## Ticket #${ticket.id} AI Analysis\n\n${result.content || '(no analysis)'}`,
        }],
      };
    }
  );

  server.tool(
    'summarize_tickets',
    'AI 汇总指定条件下的工单情况，生成摘要报告',
    {
      customer_id: z.string().optional().describe('客户ID（可选）'),
      days: z.number().default(7).describe('回溯天数'),
      status: z.enum(['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed']).optional().describe('按状态筛选'),
    },
    async (params) => {
      checkRateLimit('ai');

      const query = new URLSearchParams();
      if (params.customer_id) query.set('customerId', params.customer_id);
      if (params.status) query.set('statuses', params.status);
      query.set('pageSize', '100');

      const result = await apiClient.get(`/api/tickets/v2?${query}`);
      const tickets = result.data || result || [];

      if (tickets.length === 0) {
        return { content: [{ type: 'text', text: 'No tickets found for the specified criteria.' }] };
      }

      const summary = tickets.map((t) =>
        `- [#${t.id}] ${t.status} | ${t.priority} | ${t.title} | ${t.customerName || ''}`
      ).join('\n');

      const prompt = [
        `请基于以下 ${tickets.length} 个工单数据，生成一份简洁的中文工单情况摘要报告。`,
        '包含：总数、状态分布、优先级分布、关键问题、建议行动。',
        '',
        summary,
      ].join('\n');

      const aiResult = await apiClient.post('/api/ai/chat', {
        messages: [{ role: 'user', content: prompt }],
      });

      return {
        content: [{
          type: 'text',
          text: `## Ticket Summary Report\n\n${aiResult.content || '(no summary)'}`,
        }],
      };
    }
  );
}
