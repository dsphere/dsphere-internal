import { z } from 'zod';
import { apiClient } from '../apiClient.js';
import { checkRateLimit } from '../rateLimiter.js';

function stripInternalFields(ticket) {
  if (!ticket) return ticket;
  const { version, ...rest } = ticket;
  return rest;
}

function formatTicketList(result) {
  const items = (result.data || result || []).map(stripInternalFields);
  const pagination = result.pagination;
  const lines = items.map((t) =>
    `[#${t.id}] ${t.status || '-'} | ${t.priority || '-'} | ${t.title || '(no title)'} | ${t.customerName || ''} | assigned: ${t.assignedToName || 'unassigned'}`
  );
  if (pagination) {
    lines.push('', `Page ${pagination.page}/${pagination.totalPages} (${pagination.total} total)`);
  }
  return lines.join('\n') || 'No tickets found.';
}

function formatTicketDetail(ticket, events) {
  const t = stripInternalFields(ticket);
  const header = [
    `# Ticket #${t.id}: ${t.title}`,
    `Status: ${t.status} | Priority: ${t.priority} | Category: ${t.category || '-'}`,
    `Customer: ${t.customerName || t.customerId} | Assigned: ${t.assignedToName || 'unassigned'}`,
    `Created: ${t.createdAt} | Updated: ${t.updatedAt}`,
  ];
  if (t.description) header.push('', `## Description`, t.description);
  if (t.rootCause) header.push('', `## Root Cause`, t.rootCause);
  if (t.resolutionSummary) header.push('', `## Resolution`, t.resolutionSummary);

  if (Array.isArray(events) && events.length > 0) {
    header.push('', `## Events (${events.length})`);
    events.slice(0, 20).forEach((e) => {
      header.push(`- [${e.createdAt}] ${e.eventType}: ${e.payload ? JSON.stringify(e.payload) : ''}`);
    });
  }
  return header.join('\n');
}

// --- Read tools ---

export function registerTicketReadTools(server) {
  server.tool(
    'list_tickets',
    '查询工单列表，支持按状态、优先级、负责人筛选，支持分页',
    {
      status: z.enum(['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed']).optional().describe('按状态筛选'),
      priority: z.enum(['Urgent', 'High', 'Medium', 'Low']).optional().describe('按优先级筛选'),
      assignee_id: z.string().optional().describe('按负责人ID筛选'),
      customer_id: z.string().optional().describe('按客户ID筛选'),
      q: z.string().optional().describe('关键词搜索'),
      page: z.number().default(1).describe('页码'),
      page_size: z.number().default(20).describe('每页条数'),
    },
    async (params) => {
      checkRateLimit('read');
      const query = new URLSearchParams();
      if (params.status) query.set('statuses', params.status);
      if (params.priority) query.set('priorities', params.priority);
      if (params.assignee_id) query.set('assigneeIds', params.assignee_id);
      if (params.customer_id) query.set('customerId', params.customer_id);
      if (params.q) query.set('q', params.q);
      query.set('page', String(params.page));
      query.set('pageSize', String(params.page_size));

      const result = await apiClient.get(`/api/tickets/v2?${query}`);
      return { content: [{ type: 'text', text: formatTicketList(result) }] };
    }
  );

  server.tool(
    'get_ticket',
    '获取工单详情，包含完整信息和事件历史',
    {
      ticket_id: z.string().describe('工单ID'),
    },
    async (params) => {
      checkRateLimit('read');
      const [ticket, events] = await Promise.all([
        apiClient.get(`/api/tickets/${params.ticket_id}`),
        apiClient.get(`/api/tickets/${params.ticket_id}/events`).catch(() => []),
      ]);
      return { content: [{ type: 'text', text: formatTicketDetail(ticket, events) }] };
    }
  );

  server.tool(
    'search_tickets',
    '按关键词搜索工单',
    {
      q: z.string().describe('搜索关键词'),
      status: z.enum(['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed']).optional().describe('按状态筛选'),
      page_size: z.number().default(10).describe('返回条数'),
    },
    async (params) => {
      checkRateLimit('read');
      const query = new URLSearchParams();
      query.set('q', params.q);
      if (params.status) query.set('statuses', params.status);
      query.set('pageSize', String(params.page_size));

      const result = await apiClient.get(`/api/tickets/v2?${query}`);
      return { content: [{ type: 'text', text: formatTicketList(result) }] };
    }
  );
}

// --- Write tools ---

export function registerTicketWriteTools(server) {
  server.tool(
    'create_ticket',
    '创建新工单',
    {
      title: z.string().describe('工单标题'),
      description: z.string().optional().describe('工单描述'),
      customer_id: z.string().describe('客户ID'),
      priority: z.enum(['Urgent', 'High', 'Medium', 'Low']).default('Medium').describe('优先级'),
      category: z.string().optional().describe('工单分类'),
      assigned_to: z.string().optional().describe('负责人ID'),
    },
    async (params) => {
      checkRateLimit('write');
      const body = {
        title: params.title,
        description: params.description,
        customerId: params.customer_id,
        priority: params.priority,
        category: params.category,
        assignedTo: params.assigned_to,
      };
      const ticket = await apiClient.post('/api/tickets', body);
      return { content: [{ type: 'text', text: `Ticket #${ticket.id} created: ${ticket.title}` }] };
    }
  );

  server.tool(
    'update_ticket_status',
    '更新工单状态（Open → In Progress → Resolved → Closed）',
    {
      ticket_id: z.string().describe('工单ID'),
      status: z.enum(['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed']).describe('目标状态'),
      reason: z.string().optional().describe('状态变更原因'),
    },
    async (params) => {
      checkRateLimit('write');
      const body = { toStatus: params.status, reason: params.reason };
      const ticket = await apiClient.patch(`/api/tickets/${params.ticket_id}/status`, body);
      return { content: [{ type: 'text', text: `Ticket #${ticket.id} status updated to: ${ticket.status}` }] };
    }
  );

  server.tool(
    'update_ticket_assignment',
    '变更工单负责人',
    {
      ticket_id: z.string().describe('工单ID'),
      assigned_to: z.string().describe('新负责人ID'),
      reason: z.string().optional().describe('变更原因'),
    },
    async (params) => {
      checkRateLimit('write');
      const body = { assignedTo: params.assigned_to, reason: params.reason };
      const ticket = await apiClient.patch(`/api/tickets/${params.ticket_id}/assignment`, body);
      return { content: [{ type: 'text', text: `Ticket #${ticket.id} assigned to: ${ticket.assignedToName || params.assigned_to}` }] };
    }
  );

  server.tool(
    'add_ticket_comment',
    '为工单添加评论',
    {
      ticket_id: z.string().describe('工单ID'),
      content: z.string().describe('评论内容'),
    },
    async (params) => {
      checkRateLimit('write');
      const body = { ticketId: params.ticket_id, content: params.content };
      const comment = await apiClient.post('/api/ticket-comments', body);
      return { content: [{ type: 'text', text: `Comment added to ticket #${params.ticket_id}` }] };
    }
  );

  server.tool(
    'update_ticket_resolution',
    '填写工单根因和解决方案',
    {
      ticket_id: z.string().describe('工单ID'),
      root_cause: z.string().optional().describe('根因分析'),
      resolution_summary: z.string().optional().describe('解决方案'),
      close: z.boolean().default(false).describe('是否同时关闭工单'),
    },
    async (params) => {
      checkRateLimit('write');
      const body = {
        rootCause: params.root_cause,
        resolutionSummary: params.resolution_summary,
        close: params.close,
      };
      const ticket = await apiClient.patch(`/api/tickets/${params.ticket_id}/resolution`, body);
      return { content: [{ type: 'text', text: `Ticket #${ticket.id} resolution updated. Status: ${ticket.status}` }] };
    }
  );
}
