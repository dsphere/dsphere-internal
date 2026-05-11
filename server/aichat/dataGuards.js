/**
 * Data fabrication guards - prevents LLM from fabricating data.
 * Ensures responses are based on actual tool results.
 */

import { createAiLogger } from './logger.js';

const logger = createAiLogger('data-guards');

/**
 * Data-fetching tools that should never allow LLM fabrication.
 * If any of these tools are called, we must use the tool's actual result.
 */
export const DATA_FETCHING_TOOLS = [
  // Tickets
  'tickets.list_my_tickets',
  'tickets.search_tickets',
  'tickets.get_ticket_detail',
  'tickets.get_my_ticket_summary',
  'tickets.get_ticket_activity',
  'tickets.list_my_sla_risks',
  // Customers
  'customers.list_customers',
  'customers.get_customer',
  'customers.list_follow_ups',
  'customers.get_customer_directory',
  'customers.get_customer_interactions',
  'customers.get_customer_contacts',
  'customers.get_marketing_docs',
  'customers.get_marketing_doc_by_id',
  'customers.get_customer_deploy_logs',
  // RD Projects
  'rd_projects.list_projects',
  'rd_projects.list_tasks',
  'rd_projects.get_task',
  'rd_projects.list_iterations',
  'rd_projects.get_iteration',
  // Members
  'members.list_members',
  // Knowledge
  'knowledge.list_entries',
  'knowledge.get_entry',
  // QA
  'qa.list_test_cases',
  'qa.get_test_case',
  'qa.get_dashboard',
  // Recruitment
  'recruitment.list_candidates',
  'recruitment.get_candidate',
  // Tasks
  'tasks.list_todos',
  'tasks.get_summary',
  // Product Roadmap
  'product_roadmap.list_roadmaps',
  'product_roadmap.list_features',
  'product_roadmap.list_requirements',
  'product_roadmap.list_prds',
  'product_roadmap.get_roadmap',
  'product_roadmap.get_requirement',
  'product_roadmap.get_prd',
  // Email
  'email.search_mailbox_content',
  // Expense/Invoice
  'expense_reports.list_expense_reports',
  'expenses.list_expenses',
  'invoices.list_invoices',
];

/**
 * Keywords that indicate user wants to query/fetch internal data.
 * If these are present but no tools were called, the AI likely fabricated data.
 */
export const DATA_QUERY_INTENT_PATTERNS = [
  // Chinese patterns
  /查看|查询|列出|显示|获取|搜索|查找|有哪些|有多少|列表|清单|汇总|统计|详情/,
  /创建|新建|添加|新增|录入/,
  /更新|修改|编辑|变更|调整/,
  /删除|移除|取消/,
  // English patterns
  /\b(view|list|show|get|fetch|search|find|query|display)\b/i,
  /\b(create|add|new|insert)\b/i,
  /\b(update|edit|modify|change)\b/i,
  /\b(delete|remove|cancel)\b/i,
  // Entity patterns (indicates internal data)
  /工单|ticket|客户|customer|成员|member|员工|任务|task|项目|project|迭代|iteration/i,
  /需求|requirement|prd|知识|knowledge|测试|test|用例|case|招聘|candidate/i,
  /报销|expense|发票|invoice|借款|loan|邮件|email|mail/i,
];

/**
 * Patterns that indicate general conversation (not data queries).
 * If only these are present, allow AI response without tool calls.
 */
export const GENERAL_CONVERSATION_PATTERNS = [
  /^(你好|您好|hi|hello|hey|嗨|哈喽)/i,
  /^(谢谢|感谢|thanks|thank you)/i,
  /^(再见|拜拜|bye|goodbye)/i,
  /你是谁|who are you|你能做什么|what can you do|帮助|help/i,
  /怎么用|how to use|使用说明|教程/i,
];

/**
 * Detect if user message implies a data query/mutation intent.
 */
export function hasDataQueryIntent(userText) {
  const text = String(userText || '').trim().toLowerCase();
  if (!text || text.length < 2) return false;
  
  for (const pattern of GENERAL_CONVERSATION_PATTERNS) {
    if (pattern.test(text)) return false;
  }
  
  for (const pattern of DATA_QUERY_INTENT_PATTERNS) {
    if (pattern.test(text)) return true;
  }
  
  return false;
}

/**
 * Detect patterns that suggest the LLM fabricated a list of data.
 * Common fabrication patterns: "Member ID 1", "ID: 1", numbered lists with structured data.
 */
export function detectFabricatedListPattern(content) {
  const text = String(content || '');
  const fabricatedIdPattern = /(?:ID|编号|序号)[\s:：]*[1-9]\d{0,2}\b/gi;
  const matches = text.match(fabricatedIdPattern) || [];
  if (matches.length >= 3) {
    return true;
  }
  const sequentialListPattern = /[-•]\s*\*{0,2}(?:Member|成员|用户|客户|工单|Ticket|Customer)\s*(?:ID\s*)?[1-9]\*{0,2}/gi;
  const listMatches = text.match(sequentialListPattern) || [];
  if (listMatches.length >= 2) {
    return true;
  }
  return false;
}

/**
 * Check if any data-fetching tool was called and returned empty or error.
 * If so, return a "no data found" message instead of allowing LLM to fabricate.
 */
export function enforceNoFabricationFromToolResults(toolEnvelopes, llmContent, lang = 'zh') {
  if (!Array.isArray(toolEnvelopes) || toolEnvelopes.length === 0) {
    return null;
  }

  const dataToolCalls = toolEnvelopes.filter(
    (item) => DATA_FETCHING_TOOLS.includes(item?.toolName)
  );

  if (dataToolCalls.length === 0) {
    return null;
  }

  const failedTools = dataToolCalls.filter((item) => item?.envelope?.error);
  if (failedTools.length > 0 && failedTools.length === dataToolCalls.length) {
    const toolNames = failedTools.map((t) => t.toolName).join(', ');
    logger.warn('[enforceNoFabricationFromToolResults] All data tools failed', { toolNames });
    return lang === 'en'
      ? `Sorry, failed to retrieve data from the system (${toolNames}). Please try again or contact administrator.`
      : `抱歉，无法从系统获取数据 (${toolNames})。请重试或联系管理员。`;
  }

  const successfulTools = dataToolCalls.filter((item) => !item?.envelope?.error);
  const allEmpty = successfulTools.every((item) => {
    const envelope = item?.envelope;
    if (!envelope) return true;
    
    const data = envelope.data;
    if (!data) return true;
    
    if (Array.isArray(data)) return data.length === 0;
    if (Array.isArray(data.data)) return data.data.length === 0;
    if (Array.isArray(data.members)) return data.members.length === 0;
    if (Array.isArray(data.customers)) return data.customers.length === 0;
    if (Array.isArray(data.tickets)) return data.tickets.length === 0;
    if (Array.isArray(data.tasks)) return data.tasks.length === 0;
    if (Array.isArray(data.projects)) return data.projects.length === 0;
    if (Array.isArray(data.entries)) return data.entries.length === 0;
    if (Array.isArray(data.candidates)) return data.candidates.length === 0;
    if (Array.isArray(data.todos)) return data.todos.length === 0;
    if (Array.isArray(data.items)) return data.items.length === 0;
    if (Array.isArray(data.results)) return data.results.length === 0;
    if (Array.isArray(data.list)) return data.list.length === 0;
    
    return false;
  });

  if (allEmpty && successfulTools.length > 0) {
    const toolNames = successfulTools.map((t) => t.toolName).join(', ');
    logger.info('[enforceNoFabricationFromToolResults] Data tools returned empty results', { toolNames });
    return lang === 'en'
      ? 'No data was found matching your query.'
      : '未找到符合查询条件的数据。';
  }

  if (detectFabricatedListPattern(llmContent)) {
    const toolNames = successfulTools.map((t) => t.toolName).join(', ');
    logger.warn('[enforceNoFabricationFromToolResults] LLM appears to have fabricated data despite tool results', {
      toolNames,
      contentPreview: String(llmContent || '').substring(0, 300),
    });
    return lang === 'en'
      ? 'Warning: The response may contain inaccurate data. Please verify with the actual system data.'
      : '警告：响应可能包含不准确的数据。请与实际系统数据核实。';
  }

  return null;
}

/**
 * Guard against fabricated data responses.
 * If user asked for internal data but no tools were called, return a warning.
 */
export function enforceNoFabricatedData(userText, content, toolCalls, lang = 'zh') {
  const hasIntent = hasDataQueryIntent(userText);
  const hasToolCalls = Array.isArray(toolCalls) && toolCalls.length > 0;
  const hasSuccessfulCall = hasToolCalls && toolCalls.some(tc => tc?.ok === true);
  
  if (hasIntent && hasSuccessfulCall && detectFabricatedListPattern(content)) {
    logger.warn('[enforceNoFabricatedData] Detected likely fabricated list data despite successful tool call', {
      userText: String(userText || '').substring(0, 100),
      contentPreview: String(content || '').substring(0, 300),
    });
    const zhWarning = '抱歉，检测到响应可能包含虚构数据。请重新查询或联系管理员确认数据状态。';
    const enWarning = 'Sorry, the response may contain fabricated data. Please retry or contact your administrator to verify data status.';
    return lang === 'en' ? enWarning : zhWarning;
  }
  
  logger.debug('[enforceNoFabricatedData]', {
    userText: String(userText || '').substring(0, 100),
    hasIntent,
    hasToolCalls,
    hasSuccessfulCall,
    toolCallCount: toolCalls?.length || 0,
  });
  
  if (hasIntent && !hasToolCalls) {
    const zhWarning = [
      '抱歉，我无法完成这个请求。',
      '原因：未能调用内部系统接口获取真实数据。',
      '请检查：',
      '1. 您的账号是否有相关模块的访问权限',
      '2. 请求是否足够明确（例如指定具体的模块或操作）',
      '如需帮助，请联系管理员或换一种方式描述您的需求。',
    ].join('\n');
    
    const enWarning = [
      'Sorry, I cannot complete this request.',
      'Reason: Failed to call internal system APIs to fetch real data.',
      'Please check:',
      '1. Whether your account has access to the relevant modules',
      '2. Whether the request is specific enough (e.g., specify the module or operation)',
      'For assistance, contact your administrator or rephrase your request.',
    ].join('\n');
    
    return lang === 'en' ? enWarning : zhWarning;
  }
  
  if (hasIntent && hasToolCalls && !hasSuccessfulCall) {
    const failedTools = toolCalls.map(tc => tc?.name || 'unknown').join(', ');
    const zhWarning = [
      '注意：内部系统接口调用失败，以下结果可能不完整或不准确。',
      `失败的接口: ${failedTools}`,
      '请核实数据或联系管理员。',
      '',
      String(content || ''),
    ].join('\n');
    
    const enWarning = [
      'Warning: Internal system API calls failed. The following result may be incomplete or inaccurate.',
      `Failed APIs: ${failedTools}`,
      'Please verify the data or contact your administrator.',
      '',
      String(content || ''),
    ].join('\n');
    
    return lang === 'en' ? enWarning : zhWarning;
  }
  
  return content;
}
