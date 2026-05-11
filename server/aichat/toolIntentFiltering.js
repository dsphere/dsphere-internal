/**
 * Tool intent filtering - maps user message patterns to specific tools.
 * Used for smart tool selection based on user intent keywords.
 */

/**
 * Intent keywords for smart tool filtering - maps specific user message patterns to tools.
 * When user message matches these keywords, only the corresponding tools are included.
 */
export const TOOL_INTENT_KEYWORDS = {
  'customers.list_customers': ['列表客户', '查询客户', '所有客户', '客户列表', '显示客户', '有哪些客户', '客户有哪些', 'list customer', 'list customers', 'show customer', 'show customers', 'view customer', 'view customers', 'recent customers', 'all customers', 'customer list', 'my customers', 'get customers', 'find customers', 'search customers'],
  'customers.get_customer': ['客户详情', '客户 ID', '客户 id', '某个客户', '查看客户', '客户信息', 'customer detail', 'customer id', 'get customer', 'view customer detail'],
  'customers.create_customer': ['创建客户', '新建客户', '新增客户', '添加客户', 'create customer', 'add customer', 'new customer'],
  'customers.update_customer': ['更新客户', '修改客户', '编辑客户', '变更客户', 'update customer', 'edit customer', 'modify customer'],
  'customers.list_follow_ups': ['跟进记录', '销售跟进', '跟进列表', '查看跟进', 'follow up', 'follow ups', 'follow-up', 'follow-ups', 'list follow ups'],
  'customers.create_follow_up': ['创建跟进', '新建跟进', '添加跟进', '记跟进', 'create follow up', 'add follow up', 'new follow up'],
  'customers.update_follow_up': ['更新跟进', '修改跟进', 'update follow up', 'edit follow up'],
  'customers.get_customer_directory': ['客户目录', 'directory', 'customer directory'],
  'customers.batch_create_customers': ['批量创建客户', '批量添加客户', 'batch create customers', 'bulk add customers'],
  'customers.get_customer_interactions': ['客户交互', '交互记录', 'interactions', 'customer interactions'],
  'customers.get_customer_contacts': ['客户联系人', '联系人', 'contacts', 'customer contacts'],
  'customers.add_customer_contact': ['添加联系人', '新增联系人', 'add contact'],
  'customers.get_marketing_docs': ['营销文档', '市场文档', 'marketing docs', 'marketing documents'],
  'customers.get_marketing_doc_by_id': ['营销文档详情', '文档详情', 'marketing doc detail'],
  'customers.create_marketing_doc_url': ['创建营销文档', '新建营销文档', 'create marketing doc'],
  'customers.update_marketing_doc': ['更新营销文档', '修改营销文档', 'update marketing doc'],
  'customers.get_customer_deploy_logs': ['部署日志', 'deploy logs', 'deployment logs'],
  'customers.create_customer_deploy_log': ['创建部署日志', 'create deploy log'],
  'customers.update_customer_deploy_log': ['更新部署日志', 'update deploy log'],
  'tickets.list_my_tickets': ['列表工单', '查询工单', '所有工单', '工单列表', '有哪些工单', 'list ticket', 'list tickets', 'show ticket', 'show tickets', 'view ticket', 'view tickets', 'my tickets', 'all tickets', 'recent tickets', 'open tickets', 'get tickets'],
  'tickets.get_my_ticket_summary': ['工单汇总', '工单统计', 'summary', 'ticket summary', 'tickets summary'],
  'tickets.search_tickets': ['搜索工单', '筛选工单', 'filter tickets', 'search tickets', 'find tickets'],
  'tickets.get_ticket_detail': ['工单详情', '工单 ID', '工单 id', '某个工单', 'ticket detail', 'ticket id', 'get ticket'],
  'tickets.create_ticket': ['创建工单', '新建工单', '开单', '报障', '报修', 'create ticket', 'new ticket', 'add ticket', 'open ticket', 'submit ticket'],
  'tickets.update_ticket': ['更新工单', '修改工单', '处理工单', '分配工单', '指派工单', 'assign ticket', 'assign tickets', 'assign all tickets', 'assign to me', 'set assignee', 'update ticket', 'edit ticket', 'close ticket'],
  'tickets.add_ticket_comment': ['工单评论', '添加评论', '工单回复', 'ticket comment', 'add comment', 'reply ticket'],
  'rd_projects.list_iterations': ['迭代列表', '列出迭代', '查看迭代', 'list iterations'],
  'rd_projects.get_iteration': ['迭代详情', '迭代 ID', 'iteration detail'],
  'rd_projects.create_iteration': ['创建迭代', '新建迭代', 'create iteration'],
  'rd_projects.update_iteration': ['更新迭代', '修改迭代', '编辑迭代', 'update iteration'],
  'product_roadmap.list_requirements': ['需求列表', '列出需求', '查看需求列表', 'list requirements'],
  'product_roadmap.get_requirement': ['需求详情', '需求 ID', 'requirement detail'],
  'product_roadmap.create_requirement': ['创建需求', '新建需求', '新增需求', 'create requirement'],
  'product_roadmap.update_requirement': ['更新需求', '修改需求', '编辑需求', 'update requirement'],
  'product_roadmap.list_prds': ['prd 列表', '列出 prd', '查看 prd', 'list prds'],
  'product_roadmap.get_prd': ['prd 详情', 'prd id', '查看 prd 详情'],
  'product_roadmap.create_prd': ['创建 prd', '新建 prd', '新增 prd'],
  'product_roadmap.update_prd': ['更新 prd', '修改 prd', '编辑 prd'],
  'members.list_members': ['查看成员', '成员列表', '列出成员', '团队成员', 'team member', 'team members', 'view member', 'view members', 'view team member', 'view team members', 'list member', 'list members', 'list team member', 'list team members', 'show members', 'show team members', '所有成员', '有哪些成员', '员工列表', '查看员工', '团队人员'],
  'members.create_member': ['创建成员', '新建成员', '添加成员', '新增成员', 'create member', 'add member'],
  'members.update_member': ['更新成员', '修改成员', '编辑成员', 'update member', 'edit member'],
};

/**
 * Smart tool filtering based on user message content.
 * Only includes tools that match specific keywords in the user message.
 */
export function filterToolsByIntent(userMessage, tools) {
  if (!userMessage) return [];
  const lowered = String(userMessage).toLowerCase();
  const matchedTools = [];

  for (const [toolName, keywords] of Object.entries(TOOL_INTENT_KEYWORDS)) {
    if (keywords.some(kw => lowered.includes(kw))) {
      const tool = tools.find(t => t?.function?.name === toolName);
      if (tool) matchedTools.push(tool);
    }
  }

  return matchedTools;
}

/**
 * Module tool prefixes - maps module names to their tool names.
 */
export const MODULE_PREFIXES = {
  tickets: ['tickets.list_my_tickets', 'tickets.get_my_ticket_summary', 'tickets.search_tickets', 'tickets.get_ticket_detail', 'tickets.get_ticket_activity', 'tickets.list_my_sla_risks', 'tickets.create_ticket', 'tickets.add_ticket_comment', 'tickets.update_ticket'],
  customers: ['customers.list_customers', 'customers.get_customer', 'customers.list_follow_ups', 'customers.create_customer', 'customers.update_customer', 'customers.create_follow_up', 'customers.update_follow_up', 'customers.get_customer_directory', 'customers.batch_create_customers', 'customers.get_customer_interactions', 'customers.get_customer_contacts', 'customers.add_customer_contact', 'customers.get_marketing_docs', 'customers.get_marketing_doc_by_id', 'customers.create_marketing_doc_url', 'customers.update_marketing_doc', 'customers.get_customer_deploy_logs', 'customers.create_customer_deploy_log', 'customers.update_customer_deploy_log'],
  rd_projects: ['rd_projects.list_projects', 'rd_projects.list_tasks', 'rd_projects.get_task', 'rd_projects.create_task', 'rd_projects.update_task', 'rd_projects.list_iterations', 'rd_projects.get_iteration', 'rd_projects.create_iteration', 'rd_projects.update_iteration'],
  runner: ['runner.dispatch_rdtask_job'],
  qa: ['qa.list_test_cases', 'qa.get_test_case', 'qa.get_dashboard', 'qa.create_test_case', 'qa.update_test_case'],
  knowledge: ['knowledge.list_entries', 'knowledge.get_entry', 'knowledge.create_entry', 'knowledge.update_entry'],
  recruitment: ['recruitment.list_candidates', 'recruitment.get_candidate', 'recruitment.create_candidate', 'recruitment.update_candidate'],
  members: ['members.list_members', 'members.create_member', 'members.update_member'],
  tasks: ['tasks.list_todos', 'tasks.get_summary', 'tasks.create_todo', 'tasks.update_todo'],
  product_roadmap: ['product_roadmap.list_roadmaps', 'product_roadmap.get_roadmap', 'product_roadmap.list_features', 'product_roadmap.create_roadmap', 'product_roadmap.update_roadmap', 'product_roadmap.create_feature', 'product_roadmap.update_feature', 'product_roadmap.list_requirements', 'product_roadmap.get_requirement', 'product_roadmap.create_requirement', 'product_roadmap.update_requirement', 'product_roadmap.list_prds', 'product_roadmap.get_prd', 'product_roadmap.create_prd', 'product_roadmap.update_prd'],
  sales_projects: ['sales_projects.list_projects', 'sales_projects.create_project', 'sales_projects.update_project'],
  technical_center_runner: ['technical_center_runner.list_agents', 'technical_center_runner.get_agent_status', 'technical_center_runner.get_channels_health'],
  tenant_settings: ['tenant_settings.get_settings', 'tenant_settings.update_settings', 'tenant_settings.create_bank_account', 'tenant_settings.update_bank_account'],
  cloud_billing: ['cloud_billing.get_credentials', 'cloud_billing.get_cost_analytics', 'cloud_billing.save_credential'],
  email: [
    'email.search_mailbox_content',
    'email.compose_mail_draft',
    'email.create_email_profile',
    'email.delete_mailbox_email',
    'email.delete_mailbox_emails_by_sender',
  ],
  expense_reports: [
    'expense_reports.list_reports',
    'expense_reports.create_report',
    'expense_reports.update_report',
    'expense_reports.withdraw_report',
    'expense_reports.submit_report',
    'expense_reports.approve_report',
    'expense_reports.reject_report',
    'expense_reports.get_report_invoices',
    'expense_reports.get_report_approval_actors',
    'expense_reports.get_report_bank_account',
    'expense_reports.generate_report_pdf',
  ],
  expenses: [
    'expenses.list_claims',
    'expenses.create_claim',
    'expenses.update_claim',
    'expenses.list_categories',
    'expenses.create_category',
    'expenses.update_category',
  ],
  invoices: [
    'invoices.list_invoices',
    'invoices.create_invoice',
    'invoices.update_invoice',
  ],
  loans_writeoffs: [
    'loans_writeoffs.list_advances',
    'loans_writeoffs.get_advance',
    'loans_writeoffs.create_advance',
    'loans_writeoffs.update_advance',
    'loans_writeoffs.submit_advance',
    'loans_writeoffs.withdraw_advance',
    'loans_writeoffs.approve_advance',
    'loans_writeoffs.reject_advance',
    'loans_writeoffs.confirm_advance_paid',
    'loans_writeoffs.list_eligible_advances',
    'loans_writeoffs.list_writeoffs',
    'loans_writeoffs.get_writeoff',
    'loans_writeoffs.create_writeoff',
    'loans_writeoffs.update_writeoff',
    'loans_writeoffs.submit_writeoff',
    'loans_writeoffs.withdraw_writeoff',
    'loans_writeoffs.approve_writeoff',
    'loans_writeoffs.reject_writeoff',
    'loans_writeoffs.generate_advance_pdf',
    'loans_writeoffs.generate_writeoff_pdf',
  ],
  counterparties: [
    'counterparties.list_entities',
    'counterparties.list_for_expense',
    'counterparties.get_entity',
    'counterparties.create_entity',
    'counterparties.update_entity',
    'counterparties.list_accounts',
    'counterparties.create_account',
    'counterparties.update_account',
  ],
};

/**
 * Built-in probe tools to detect user intent.
 * These are minimal tools used first to determine which module to load.
 */
export const PROBE_TOOLS = [
  'tickets.list_my_tickets',
  'tickets.get_my_ticket_summary',
  'customers.list_customers',
  'email.search_mailbox_content',
];

/**
 * Get probe tools to detect user intent.
 * @param {object[]} tools - All available tools
 * @returns {object[]} Probe tools only
 */
export function getProbeTools(tools) {
  return tools.filter(t => PROBE_TOOLS.includes(t?.function?.name));
}

/**
 * Get full module tools after intent detection.
 * @param {object[]} tools - All available tools
 * @param {string[]} modules - Detected module names
 * @returns {object[]} Full tools for detected modules
 */
export function getModuleTools(tools, modules) {
  const result = [];
  const added = new Set();

  for (const module of modules) {
    const prefixes = MODULE_PREFIXES[module] || [];
    for (const prefix of prefixes) {
      if (added.has(prefix)) continue;
      const tool = tools.find(t => t?.function?.name === prefix);
      if (tool) {
        result.push(tool);
        added.add(prefix);
      }
    }
  }

  return result;
}

/**
 * Common tools for unclear intent - used when module detection fails.
 */
export const COMMON_TOOLS_FOR_UNCLEAR_INTENT = [
  'tickets', 'tasks', 'customers', 'members', 'rd_projects', 'runner', 'qa',
  'knowledge', 'recruitment', 'product_roadmap', 'sales_projects',
  'technical_center_runner', 'email', 'expense_reports', 'expenses',
  'invoices', 'loans_writeoffs', 'counterparties',
];
