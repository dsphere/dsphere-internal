/**
 * Shared AI Function Calling tool definitions.
 * Used by web AI chat and Feishu AI bot to give LLMs the ability to
 * call ticket management operations via OpenAI-compatible tools API.
 *
 * Tools execute directly on the service layer (no HTTP round-trip).
 */

import * as ticketService from '../modules/tickets/ticket.service.js';
import { getActiveAiModel, callAiModel } from '../utils/aiModelHelper.js';
import prisma from '../utils/prisma.js';

// ---------------------------------------------------------------------------
// OpenAI function definitions (passed to the LLM via `tools` param)
// ---------------------------------------------------------------------------

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_tickets',
      description: '查询工单列表，支持按客户、状态、优先级筛选和关键词搜索',
      parameters: {
        type: 'object',
        properties: {
          customer_name: { type: 'string', description: '客户名称（支持模糊匹配）' },
          status: { type: 'string', enum: ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'], description: '按状态筛选' },
          priority: { type: 'string', enum: ['Urgent', 'High', 'Medium', 'Low'], description: '按优先级筛选' },
          q: { type: 'string', description: '关键词搜索' },
          page: { type: 'number', description: '页码，默认1' },
          page_size: { type: 'number', description: '每页条数，默认10' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_ticket',
      description: '获取工单详情，包含完整信息和事件历史',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '工单ID' },
        },
        required: ['ticket_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_tickets',
      description: '按关键词搜索工单，支持按客户和状态筛选',
      parameters: {
        type: 'object',
        properties: {
          customer_name: { type: 'string', description: '客户名称（支持模糊匹配）' },
          q: { type: 'string', description: '搜索关键词' },
          status: { type: 'string', enum: ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'], description: '状态筛选' },
        },
        required: ['q'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_ticket',
      description: '创建新工单。创建人自动设为当前对话用户。负责人必须指定。关注人仅在用户明确提及时才填写。customer_name、assigned_to_name、watcher_names 均支持中文姓名模糊匹配',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '工单标题' },
          description: { type: 'string', description: '工单描述' },
          customer_name: { type: 'string', description: '客户名称（支持模糊匹配）' },
          priority: { type: 'string', enum: ['Urgent', 'High', 'Medium', 'Low'], description: '优先级，默认 Medium' },
          category: { type: 'string', description: '工单分类' },
          assigned_to_name: { type: 'string', description: '负责人姓名（必填，支持模糊匹配）' },
          watcher_names: { type: 'array', items: { type: 'string' }, description: '关注人姓名列表（仅在用户明确提及时填写）' },
        },
        required: ['title', 'customer_name', 'assigned_to_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_ticket_status',
      description: '更新工单状态',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '工单ID' },
          status: { type: 'string', enum: ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'], description: '目标状态' },
          reason: { type: 'string', description: '变更原因' },
        },
        required: ['ticket_id', 'status'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_ticket_comment',
      description: '为工单添加评论',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '工单ID' },
          content: { type: 'string', description: '评论内容' },
        },
        required: ['ticket_id', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_ticket_assignment',
      description: '变更工单负责人',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '工单ID' },
          assigned_to_name: { type: 'string', description: '新负责人姓名（支持模糊匹配）' },
          reason: { type: 'string', description: '变更原因' },
        },
        required: ['ticket_id', 'assigned_to_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_ticket_resolution',
      description: '填写工单根因分析和解决方案，可同时关闭工单',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '工单ID' },
          root_cause: { type: 'string', description: '根因分析' },
          resolution_summary: { type: 'string', description: '解决方案' },
          close: { type: 'boolean', description: '是否同时关闭工单，默认 false' },
        },
        required: ['ticket_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_ticket',
      description: 'AI 分析工单内容，自动建议分类、优先级和处理方向',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: { type: 'string', description: '待分析的工单ID' },
        },
        required: ['ticket_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'summarize_tickets',
      description: 'AI 汇总工单情况，生成包含总数、状态分布、优先级分布、关键问题和建议行动的摘要报告',
      parameters: {
        type: 'object',
        properties: {
          customer_name: { type: 'string', description: '按客户名称筛选（可选，支持模糊匹配）' },
          status: { type: 'string', enum: ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'], description: '按状态筛选' },
        },
        required: [],
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Name → ID resolvers (fuzzy match by name)
// ---------------------------------------------------------------------------

async function resolveCustomerByName(name) {
  if (!name) return null;
  const trimmed = String(name).trim();
  const exact = await prisma.customers.findFirst({
    where: { OR: [{ company_name: trimmed }, { short_name: trimmed }] },
    select: { id: true, company_name: true },
  });
  if (exact) return exact;
  const fuzzy = await prisma.customers.findMany({
    where: { OR: [{ company_name: { contains: trimmed } }, { short_name: { contains: trimmed } }] },
    select: { id: true, company_name: true },
    take: 2,
  });
  return fuzzy.length === 1 ? fuzzy[0] : null;
}

function normalizePersonMentionForLookup(raw) {
  if (!raw) return '';
  let v = String(raw).trim();
  if (!v) return '';

  // Keep the first @mention when present (Feishu-style, etc.)
  const at = v.match(/@([^\s、,，;；/|]+)/);
  if (at?.[1]) v = at[1];

  // Common prefixes for assignee / watchers.
  v = v
    .replace(/^(?:负责人|处理人|经办人|跟进人|owner|assignee)\s*[:：]?\s*/i, '')
    .replace(/^(?:分配给|指派给|指派|交给|让|请|麻烦)\s*[:：]?\s*/i, '')
    .replace(/^(?:抄送|关注人|关注|cc|知会|通知|watcher(?:s)?|follower(?:s)?)\s*[:：]?\s*/i, '')
    .replace(/^由\s*/i, '')
    .replace(/^@+/, '')
    .trim();

  // Trim common suffixes that often follow a name in natural language.
  v = v.replace(/\s*(?:来)?(?:负责|处理|跟进|对接|推进|看一下|看看)\s*$/i, '').trim();

  // If user typed "张三（研发）" or similar, keep the core.
  v = v.replace(/[()（）[\]【】<>《》"'`]/g, '').trim();
  return v;
}

async function resolveUserByName(name) {
  if (!name) return null;
  const trimmed = normalizePersonMentionForLookup(name);
  if (!trimmed) return null;
  const exact = await prisma.users.findFirst({
    where: { name: { equals: trimmed } },
    select: { id: true, name: true },
  });
  if (exact) return exact;
  const fuzzy = await prisma.users.findMany({
    where: { name: { contains: trimmed } },
    select: { id: true, name: true },
    take: 2,
  });
  return fuzzy.length === 1 ? fuzzy[0] : null;
}

// ---------------------------------------------------------------------------
// Tool executor — runs a tool call and returns a string result
// ---------------------------------------------------------------------------

/**
 * Execute a tool call from the LLM.
 * @param {string} toolName
 * @param {object} args - parsed JSON arguments from the LLM
 * @param {{ userId: string|number, userName: string }} ctx - caller context
 * @returns {Promise<string>} human-readable result text
 */
export async function executeTool(toolName, args, ctx) {
  const userId = String(ctx.userId || '1');
  const userName = ctx.userName || 'AI Assistant';
  const source = 'ai_assistant';

  switch (toolName) {
    case 'list_tickets': {
      const query = {};
      if (args.customer_name) {
        const customer = await resolveCustomerByName(args.customer_name);
        if (!customer) return `未找到客户"${args.customer_name}"，请检查名称是否正确。`;
        query.customerId = customer.id;
      }
      if (args.status) query.statuses = args.status;
      if (args.priority) query.priorities = args.priority;
      if (args.q) query.q = args.q;
      query.page = args.page || 1;
      query.pageSize = args.page_size || 10;
      const result = await ticketService.getTicketsV2(query);
      const tickets = result.data || [];
      if (!tickets.length) return '未找到工单。';
      const lines = tickets.map(t =>
        `[#${t.id}] ${t.status} | ${t.priority} | ${t.title} | 客户: ${t.customerName || '-'} | 负责人: ${t.assignedToName || '未分配'}`
      );
      if (result.pagination) {
        lines.push(`\n第 ${result.pagination.page}/${result.pagination.totalPages} 页，共 ${result.pagination.total} 条`);
      }
      return lines.join('\n');
    }

    case 'get_ticket': {
      const ticket = await ticketService.getTicketById(args.ticket_id);
      if (!ticket) return `工单 #${args.ticket_id} 不存在。`;
      const events = await ticketService.getTicketEvents(parseInt(args.ticket_id)).catch(() => []);
      const lines = [
        `# 工单 #${ticket.id}: ${ticket.title}`,
        `状态: ${ticket.status} | 优先级: ${ticket.priority} | 分类: ${ticket.category || '-'}`,
        `客户: ${ticket.customerName || ticket.customerId} | 负责人: ${ticket.assignedToName || '未分配'}`,
        `创建: ${ticket.createdAt} | 更新: ${ticket.updatedAt}`,
      ];
      if (ticket.description) lines.push('', '## 描述', ticket.description);
      if (ticket.rootCause) lines.push('', '## 根因', ticket.rootCause);
      if (ticket.resolutionSummary) lines.push('', '## 解决方案', ticket.resolutionSummary);
      if (events.length > 0) {
        lines.push('', `## 事件 (${events.length})`);
        events.slice(0, 10).forEach(e => {
          lines.push(`- [${e.createdAt}] ${e.eventType}`);
        });
      }
      return lines.join('\n');
    }

    case 'search_tickets': {
      const query = { q: args.q, pageSize: 10 };
      if (args.customer_name) {
        const customer = await resolveCustomerByName(args.customer_name);
        if (!customer) return `未找到客户"${args.customer_name}"，请检查名称是否正确。`;
        query.customerId = customer.id;
      }
      if (args.status) query.statuses = args.status;
      const result = await ticketService.getTicketsV2(query);
      const tickets = result.data || [];
      if (!tickets.length) return `未找到包含"${args.q}"的工单。`;
      return tickets.map(t =>
        `[#${t.id}] ${t.status} | ${t.priority} | ${t.title} | ${t.customerName || ''}`
      ).join('\n');
    }

    case 'create_ticket': {
      const customer = await resolveCustomerByName(args.customer_name);
      if (!customer) return `未找到客户"${args.customer_name}"，请检查名称是否正确。`;

      if (!args.assigned_to_name) return '负责人为必填项，请指定负责人姓名。';
      const assignee = await resolveUserByName(args.assigned_to_name);
      if (!assignee) return `未找到负责人"${args.assigned_to_name}"，请检查姓名是否正确。`;

      let watcherIds = [];
      if (Array.isArray(args.watcher_names) && args.watcher_names.length > 0) {
        const unresolved = [];
        for (const name of args.watcher_names) {
          const u = await resolveUserByName(name);
          if (u) watcherIds.push(u.id);
          else unresolved.push(name);
        }
        if (unresolved.length > 0) return `未找到关注人：${unresolved.join('、')}，请检查姓名是否正确。`;
      }

      const ticket = await ticketService.createTicket(userId, userName, source, {
        title: args.title,
        description: args.description || '',
        customerId: customer.id,
        priority: args.priority || 'Medium',
        category: args.category || null,
        assignedTo: assignee.id,
        createdBy: parseInt(userId),
        createdVia: 'ai_assistant',
        watcherIds: watcherIds.length > 0 ? watcherIds : undefined,
      });
      const watcherLabel = watcherIds.length > 0 ? `，关注人: ${args.watcher_names.join('、')}` : '';
      return `已创建工单 #${ticket.id}: ${ticket.title}（客户: ${customer.company_name}，负责人: ${args.assigned_to_name}${watcherLabel}）`;
    }

    case 'update_ticket_status': {
      const ticket = await ticketService.updateTicketStatus(
        args.ticket_id, userId, userName, source,
        { toStatus: args.status, reason: args.reason }
      );
      return `工单 #${ticket.id} 状态已更新为: ${ticket.status}`;
    }

    case 'add_ticket_comment': {
      await ticketService.createComment(parseInt(args.ticket_id), parseInt(userId), args.content);
      return `已在工单 #${args.ticket_id} 添加评论。`;
    }

    case 'update_ticket_assignment': {
      if (!args.assigned_to_name) return '请指定新负责人姓名。';
      const newAssignee = await resolveUserByName(args.assigned_to_name);
      if (!newAssignee) return `未找到负责人"${args.assigned_to_name}"，请检查姓名是否正确。`;
      const ticket = await ticketService.updateTicketAssignment(
        args.ticket_id, userId, userName, source,
        { assignedTo: newAssignee.id, reason: args.reason }
      );
      return `工单 #${ticket.id} 负责人已变更为: ${args.assigned_to_name}`;
    }

    case 'update_ticket_resolution': {
      const ticket = await ticketService.updateTicketResolution(
        args.ticket_id, userId, userName, source,
        {
          rootCause: args.root_cause,
          resolutionSummary: args.resolution_summary,
          close: args.close || false,
        }
      );
      const closeLabel = args.close ? '（已关闭）' : '';
      return `工单 #${ticket.id} 解决方案已更新${closeLabel}`;
    }

    case 'analyze_ticket': {
      const ticket = await ticketService.getTicketById(args.ticket_id);
      if (!ticket) return `工单 #${args.ticket_id} 不存在。`;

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

      const aiModel = await getActiveAiModel('analyze_ticket');
      const analysis = await callAiModel(aiModel, [
        { role: 'user', content: prompt },
      ], { temperature: 0.3, _meta: { operation: 'analyze_ticket' } });

      return `## 工单 #${ticket.id} AI 分析\n\n${analysis || '(无分析结果)'}`;
    }

    case 'summarize_tickets': {
      const query = { pageSize: 100 };
      if (args.status) query.statuses = args.status;
      if (args.customer_name) {
        const customer = await resolveCustomerByName(args.customer_name);
        if (!customer) return `未找到客户"${args.customer_name}"。`;
        query.customerId = customer.id;
      }
      const result = await ticketService.getTicketsV2(query);
      const tickets = result.data || [];
      if (!tickets.length) return '未找到符合条件的工单。';

      const summary = tickets.map(t =>
        `- [#${t.id}] ${t.status} | ${t.priority} | ${t.title} | ${t.customerName || ''}`
      ).join('\n');

      const prompt = [
        `请基于以下 ${tickets.length} 个工单数据，生成一份简洁的中文工单情况摘要报告。`,
        '包含：总数、状态分布、优先级分布、关键问题、建议行动。',
        '',
        summary,
      ].join('\n');

      const aiModel = await getActiveAiModel('summarize_tickets');
      const report = await callAiModel(aiModel, [
        { role: 'user', content: prompt },
      ], { temperature: 0.3, _meta: { operation: 'summarize_tickets' } });

      return `## 工单摘要报告\n\n${report || '(无摘要)'}`;
    }

    default:
      return `未知工具: ${toolName}`;
  }
}
