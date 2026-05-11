/**
 * Build OpenAI-format tool definitions from Skills registry for LLM Function Calling.
 * Used by aiChatService (web + Feishu) so all conversation goes through Skills layer.
 * See document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md §5.1, §5.4.
 */
import { getRegisteredSkillNames } from './skills.executor.js';
import { getCustomersMarkdownSkillSchemas } from './customersApiMarkdown.loader.js';
import { getTicketsMarkdownSkillSchemas } from './ticketsApiMarkdown.loader.js';
import { getRdProjectsMarkdownSkillSchemas } from './rdProjectsApiMarkdown.loader.js';
import { getRunnerMarkdownSkillSchemas } from './runnerApiMarkdown.loader.js';
import { getSalesProjectsMarkdownSkillSchemas } from './salesProjectsApiMarkdown.loader.js';
import { getProductRoadmapMarkdownSkillSchemas } from './productRoadmapApiMarkdown.loader.js';
import { getQaMarkdownSkillSchemas } from './qaApiMarkdown.loader.js';
import { getRecruitmentMarkdownSkillSchemas } from './recruitmentApiMarkdown.loader.js';
import { getMembersMarkdownSkillSchemas } from './membersApiMarkdown.loader.js';
import { getTasksMarkdownSkillSchemas } from './tasksApiMarkdown.loader.js';
import { getTechnicalCenterRunnerMarkdownSkillSchemas } from './technicalCenterRunnerApiMarkdown.loader.js';
import { getKnowledgeMarkdownSkillSchemas } from './knowledgeApiMarkdown.loader.js';
import { getEmailMarkdownSkillSchemas } from './emailApiMarkdown.loader.js';
import { getLeaveMarkdownSkillSchemas } from './leaveApiMarkdown.loader.js';
import { getLlmGatewayMarkdownSkillSchemas } from './llmGatewayApiMarkdown.loader.js';
import { getExpenseReportsMarkdownSkillSchemas } from './expenseReportsApiMarkdown.loader.js';
import { getExpensesMarkdownSkillSchemas } from './expensesApiMarkdown.loader.js';
import { getInvoicesMarkdownSkillSchemas } from './invoicesApiMarkdown.loader.js';
import { getLoansWriteoffsMarkdownSkillSchemas } from './loansWriteoffsApiMarkdown.loader.js';
import { getCounterpartiesMarkdownSkillSchemas } from './counterpartiesApiMarkdown.loader.js';

/** Markdown-only modules: no static SKILL_SCHEMAS fallback for these prefixes. */
const MARKDOWN_ONLY_PREFIXES = new Set([
  'tickets',
  'rd_projects',
  'runner',
  'sales_projects',
  'product_roadmap',
  'qa',
  'recruitment',
  'members',
  'tasks',
  'technical_center_runner',
  'knowledge',
  'email',
  'leave',
  'llm_gateway',
  'expense_reports',
  'expenses',
  'invoices',
  'loans_writeoffs',
  'counterparties',
]);

function getMigratedMarkdownSkillSchemas() {
  return {
    ...getTicketsMarkdownSkillSchemas(),
    ...getRdProjectsMarkdownSkillSchemas(),
    ...getRunnerMarkdownSkillSchemas(),
    ...getSalesProjectsMarkdownSkillSchemas(),
    ...getProductRoadmapMarkdownSkillSchemas(),
    ...getQaMarkdownSkillSchemas(),
    ...getRecruitmentMarkdownSkillSchemas(),
    ...getMembersMarkdownSkillSchemas(),
    ...getTasksMarkdownSkillSchemas(),
    ...getTechnicalCenterRunnerMarkdownSkillSchemas(),
    ...getKnowledgeMarkdownSkillSchemas(),
    ...getEmailMarkdownSkillSchemas(),
    ...getLeaveMarkdownSkillSchemas(),
    ...getLlmGatewayMarkdownSkillSchemas(),
    ...getExpenseReportsMarkdownSkillSchemas(),
    ...getExpensesMarkdownSkillSchemas(),
    ...getInvoicesMarkdownSkillSchemas(),
    ...getLoansWriteoffsMarkdownSkillSchemas(),
    ...getCounterpartiesMarkdownSkillSchemas(),
  };
}

/** Static OpenAI-compatible schemas for modules not yet fully driven from specs (e.g. tenant_settings, cloud_billing). */
const SKILL_SCHEMAS = {
  'tenant_settings.get_settings': {
    description: '获取租户设置与公司银行账户。',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  'tenant_settings.update_settings': {
    description: '更新租户设置；只允许显式传入的白名单字段。',
    parameters: {
      type: 'object',
      properties: {
        settings: { type: 'object', description: '需要保存的设置键值对' },
      },
      required: ['settings'],
    },
  },
  'tenant_settings.create_bank_account': {
    description: '创建公司银行账户。',
    parameters: {
      type: 'object',
      properties: {
        taxNumber: { type: 'string' },
        accountNumber: { type: 'string' },
        bankName: { type: 'string' },
        bankAddress: { type: 'string' },
        contactPhone: { type: 'string' },
        contactAddress: { type: 'string' },
      },
      required: ['accountNumber', 'bankName'],
    },
  },
  'tenant_settings.update_bank_account': {
    description: '更新公司银行账户。',
    parameters: {
      type: 'object',
      properties: {
        bankAccountId: { type: 'number' },
        taxNumber: { type: 'string' },
        accountNumber: { type: 'string' },
        bankName: { type: 'string' },
        bankAddress: { type: 'string' },
        contactPhone: { type: 'string' },
        contactAddress: { type: 'string' },
      },
      required: ['bankAccountId', 'accountNumber', 'bankName'],
    },
  },
  'cloud_billing.get_credentials': {
    description: '获取某客户的云厂商凭据列表。',
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'number' },
      },
      required: ['customerId'],
    },
  },
  'cloud_billing.get_cost_analytics': {
    description: '获取某客户的云成本分析。',
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'number' },
        period: { type: 'string', enum: ['month', 'year'] },
        service: { type: 'string' },
      },
      required: ['customerId'],
    },
  },
  'cloud_billing.save_credential': {
    description: '为某客户新增云凭据。',
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'number' },
        provider: { type: 'string' },
        accessKeyId: { type: 'string' },
        accessKeySecret: { type: 'string' },
        region: { type: 'string' },
        remark: { type: 'string' },
      },
      required: ['customerId', 'provider', 'accessKeyId', 'accessKeySecret'],
    },
  },
  'expenses.list_claims': {
    description: '列出当前用户的报销申请。',
    parameters: { type: 'object', properties: { userId: { type: 'number' } }, required: [] },
  },
  'expenses.create_claim': {
    description: '创建报销申请。',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number' },
        description: { type: 'string' },
        category: { type: 'string' },
        subcategory: { type: 'string' },
        city: { type: 'string' },
        expenseDate: { type: 'string' },
      },
      required: ['amount'],
    },
  },
  'expenses.update_claim': {
    description: '更新报销申请。',
    parameters: { type: 'object', properties: { claimId: { type: 'string' } }, required: ['claimId'] },
  },
  'expenses.list_categories': {
    description: '列出报销类别。',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  'expenses.create_category': {
    description: '创建报销类别。',
    parameters: { type: 'object', properties: { name: { type: 'string' }, subcategory: { type: 'string' } }, required: ['name'] },
  },
  'expenses.update_category': {
    description: '更新报销类别。',
    parameters: { type: 'object', properties: { categoryId: { type: 'string' } }, required: ['categoryId'] },
  },
  'invoices.list_invoices': {
    description: '列出发票记录。',
    parameters: { type: 'object', properties: { customerId: { type: 'number' }, status: { type: 'string' } }, required: [] },
  },
  'invoices.create_invoice': {
    description: '创建发票记录。',
    parameters: { type: 'object', properties: { fileName: { type: 'string' }, amount: { type: 'number' } }, required: [] },
  },
  'invoices.update_invoice': {
    description: '更新发票记录。',
    parameters: { type: 'object', properties: { invoiceId: { type: 'string' } }, required: ['invoiceId'] },
  },
  'loans_writeoffs.list_advances': {
    description: '列出员工借款预付款单。',
    parameters: { type: 'object', properties: { status: { type: 'string' } }, required: [] },
  },
  'loans_writeoffs.get_advance': {
    description: '查询借款预付款单详情。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.create_advance': {
    description: '创建借款预付款单。',
    parameters: { type: 'object', properties: { amount: { type: 'number' }, purpose: { type: 'string' } }, required: ['amount'] },
  },
  'loans_writeoffs.update_advance': {
    description: '更新借款预付款单。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.submit_advance': {
    description: '提交借款预付款单进入审批。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.withdraw_advance': {
    description: '撤回借款预付款单。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.approve_advance': {
    description: '审批通过借款预付款单。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.reject_advance': {
    description: '驳回借款预付款单。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' }, reason: { type: 'string' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.confirm_advance_paid': {
    description: '确认借款预付款单已支付。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.list_eligible_advances': {
    description: '列出可用于冲销的借款预付款单。',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  'loans_writeoffs.list_writeoffs': {
    description: '列出借款冲销付款单。',
    parameters: { type: 'object', properties: { status: { type: 'string' } }, required: [] },
  },
  'loans_writeoffs.get_writeoff': {
    description: '查询借款冲销付款单详情。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.create_writeoff': {
    description: '创建借款冲销付款单。',
    parameters: { type: 'object', properties: { totalAmount: { type: 'number' }, allocations: { type: 'array' } }, required: ['totalAmount'] },
  },
  'loans_writeoffs.update_writeoff': {
    description: '更新借款冲销付款单。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.submit_writeoff': {
    description: '提交借款冲销付款单进入审批。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.withdraw_writeoff': {
    description: '撤回借款冲销付款单。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.approve_writeoff': {
    description: '审批通过借款冲销付款单。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.reject_writeoff': {
    description: '驳回借款冲销付款单。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' }, reason: { type: 'string' } }, required: ['writeoffId'] },
  },
  'loans_writeoffs.generate_advance_pdf': {
    description: '获取借款预付款单 PDF 下载路径。',
    parameters: { type: 'object', properties: { advanceId: { type: 'number' } }, required: ['advanceId'] },
  },
  'loans_writeoffs.generate_writeoff_pdf': {
    description: '获取借款冲销付款单 PDF 下载路径。',
    parameters: { type: 'object', properties: { writeoffId: { type: 'number' } }, required: ['writeoffId'] },
  },
  'counterparties.list_entities': {
    description: '列出收款方/对手方实体。',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  'counterparties.list_for_expense': {
    description: '列出报销可选收款方。',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  'counterparties.get_entity': {
    description: '查询收款方实体详情。',
    parameters: { type: 'object', properties: { entityId: { type: 'number' } }, required: ['entityId'] },
  },
  'counterparties.create_entity': {
    description: '创建收款方实体。',
    parameters: { type: 'object', properties: { entityType: { type: 'string' }, name: { type: 'string' }, remark: { type: 'string' } }, required: ['entityType', 'name', 'remark'] },
  },
  'counterparties.update_entity': {
    description: '更新收款方实体。',
    parameters: { type: 'object', properties: { entityId: { type: 'number' } }, required: ['entityId'] },
  },
  'counterparties.list_accounts': {
    description: '列出收款方账户。',
    parameters: { type: 'object', properties: { entityId: { type: 'number' } }, required: ['entityId'] },
  },
  'counterparties.create_account': {
    description: '创建收款方账户。',
    parameters: { type: 'object', properties: { entityId: { type: 'number' }, accountType: { type: 'string' } }, required: ['entityId', 'accountType'] },
  },
  'counterparties.update_account': {
    description: '更新收款方账户。',
    parameters: { type: 'object', properties: { accountId: { type: 'number' } }, required: ['accountId'] },
  },
};

/**
 * @returns {Array<{ type: string, function: { name: string, description: string, parameters: object } }>}
 *   OpenAI tools array for chat.completions.create(tools).
 */
export function getSkillToolDefinitions() {
  const names = getRegisteredSkillNames();
  const customersMarkdown = getCustomersMarkdownSkillSchemas();
  const migratedMarkdown = getMigratedMarkdownSkillSchemas();
  const tools = [];
  for (const name of names) {
    const prefix = name.split('.')[0] || '';
    let schema;
    if (prefix === 'customers') {
      schema = customersMarkdown[name] || SKILL_SCHEMAS[name];
    } else if (MARKDOWN_ONLY_PREFIXES.has(prefix)) {
      schema = migratedMarkdown[name];
      if (!schema) {
        throw new Error(`Missing markdown tool definition for: ${name}`);
      }
    } else {
      schema = SKILL_SCHEMAS[name];
    }
    if (!schema) continue;
    tools.push({
      type: 'function',
      function: {
        name,
        description: schema.description,
        parameters: schema.parameters,
      },
    });
  }
  return tools;
}

/**
 * Check if data is effectively empty (null, undefined, empty array, or object with only empty arrays).
 * @param {any} data
 * @returns {boolean}
 */
function isEffectivelyEmpty(data) {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === 'object') {
    const values = Object.values(data);
    if (values.length === 0) return true;
    // Check if all values are empty arrays
    return values.every(v => Array.isArray(v) && v.length === 0);
  }
  return false;
}

/**
 * Convert Skills envelope to a string for LLM tool result content.
 * CRITICAL: When data is empty, we must explicitly tell the LLM not to fabricate data.
 * @param {{ meta, data, error }} envelope - from skills.executor.execute
 * @returns {string}
 */
export function envelopeToToolResult(envelope) {
  if (envelope.error) {
    return `错误: ${envelope.error.code} - ${envelope.error.message}。请告知用户此操作失败，不要编造数据。`;
  }
  if (envelope.data != null) {
    // CRITICAL: Check for empty results and give explicit instructions
    if (isEffectivelyEmpty(envelope.data)) {
      return JSON.stringify({
        _result: 'EMPTY',
        _instruction: '数据库查询成功但结果为空。请如实告知用户"未找到相关数据"或"当前没有记录"，绝对不要编造或虚构任何数据。',
        data: envelope.data,
      });
    }
    try {
      return typeof envelope.data === 'string' ? envelope.data : JSON.stringify(envelope.data);
    } catch {
      return String(envelope.data);
    }
  }
  return JSON.stringify({
    _result: 'NO_DATA',
    _instruction: '未返回任何数据。请告知用户当前没有数据，不要编造内容。',
  });
}
