/**
 * Module detection - detects which module the user wants to interact with.
 * Uses LLM classification or keyword fallback.
 */

import { callAiModel } from '../utils/aiModelHelper.js';
import { createAiLogger } from './logger.js';

const logger = createAiLogger('module-detection');

/**
 * Module descriptions for LLM intent classification.
 */
export const MODULE_DESCRIPTIONS = {
  tickets: '工单/问题 - tickets, bug, issue, 问题追踪, 工单',
  customers: '客户/联系人 - customer, 客户, 跟进, follow-up, 联系人, 公司',
  rd_projects: '研发项目/任务/迭代 - R&D, 研发, 项目, task, iteration, 迭代, 开发',
  runner: '桌面作业调度 - runner, job, 作业, dispatch',
  qa: '测试用例 - test, QA, 用例, case, 质量',
  knowledge: '知识库/问答 - knowledge, 知识库, 问答, Q&A, 文档, wiki, 客户问答, 知识条目, 知识文档',
  recruitment: '招聘/候选人 - recruit, 招聘, 面试, candidate, 人才',
  members: '成员/权限 - member, 员工, 用户, 权限, permission',
  tasks: '待办任务 - todo, 待办, 任务, 清单',
  product_roadmap: '产品路线图/需求/PRD - product, roadmap, 功能, feature, requirement, 需求, prd',
  sales_projects: '销售项目 - sales, 销售, 项目',
  technical_center_runner: '技术中心通道 - technical, channel, health',
  tenant_settings: '租户设置 - settings, 配置, 银行, 账户',
  cloud_billing: '云成本账单 - cloud, billing, 成本, 费用',
  email: '邮箱/邮件 - email, mailbox, mail, mails, 邮件, 邮箱, 搜索邮件, 写邮件, 删邮件, 删除邮件, delete all mails from sender',
  expense_reports: '报销单/费用报销 - expense report, reimbursement, 报销单, 报销, 费用报销, 审批报销',
  expenses: '报销申请/报销类别 - expense claim, expenses, 报销申请, 报销类别, 费用类别',
  invoices: '发票 - invoice, invoices, 发票, OCR 发票',
  loans_writeoffs: '员工借款与冲销 - loan advance, writeoff, 员工借款, 预付款, 冲销, 付款单',
  counterparties: '收款方/交易对手 - counterparty, payee, 收款方, 对手方, 对公账户',
};

/**
 * Detect which module the conversation is about using LLM intent classification.
 * @param {string} lastUserMessage - Latest user message
 * @param {object[]} recentMessages - Recent conversation messages for context
 * @param {object} aiModelConfig - AI model config for making the classification call
 * @returns {Promise<string[]>} Array of matched module names
 */
export async function detectModules(lastUserMessage, recentMessages = [], aiModelConfig = null) {
  if (!aiModelConfig) {
    logger.info('detectModules: no aiModelConfig, using fallback');
    return detectModulesFallback(lastUserMessage, recentMessages);
  }

  const allText = [lastUserMessage, ...recentMessages.map(m => m.content || '')].join(' ').trim();
  if (!allText) {
    logger.debug('detectModules: empty message, returning []');
    return [];
  }

  const moduleList = Object.entries(MODULE_DESCRIPTIONS)
    .map(([key, desc]) => `- ${key}: ${desc}`)
    .join('\n');

  const prompt = `用户消息: "${allText}"

根据用户消息，判断用户想要操作哪个模块。返回模块名称列表，用逗号分隔。

可用模块:
${moduleList}

规则:
- 只返回模块名称，用逗号分隔，如: tickets, customers
- 如果消息是寒暄或模糊的查询（如"你好"、"你是谁"），返回空字符串
- 如果涉及多个模块，返回所有相关模块
- 不要添加任何解释或描述`;

  logger.debug('detectModules: calling LLM', {
    message: allText,
    promptLength: prompt.length,
    modelProvider: aiModelConfig.provider,
    modelName: aiModelConfig.modelName,
  });

  try {
    const response = await callAiModel(
      aiModelConfig,
      [{ role: 'user', content: prompt }],
      { temperature: 0 }
    );

    const content = String(response?.content || '').trim().toLowerCase();
    logger.debug('detectModules: LLM response', { content });

    if (!content) {
      logger.debug('detectModules: empty LLM response, using fallback');
      return detectModulesFallback(lastUserMessage, recentMessages);
    }

    const rawModules = content
      .split(/[,，]/)
      .map(m => m.trim().toLowerCase());

    logger.debug('detectModules: raw parsed modules', { rawModules });

    const modules = rawModules
      .filter(m => MODULE_DESCRIPTIONS[m])
      .map(m => {
        if (m === 'rd') return 'rd_projects';
        if (m === 'sales') return 'sales_projects';
        if (m === 'project') return 'rd_projects';
        return m;
      });

    const dedupedModules = [...new Set(modules)];

    logger.info('detectModules: final modules', {
      modules: dedupedModules,
      filteredCount: rawModules.length - modules.length,
      filteredOut: rawModules.filter(m => !MODULE_DESCRIPTIONS[m]),
    });

    if (dedupedModules.length === 0) {
      logger.info('detectModules: no valid modules parsed from LLM response, using fallback keywords');
      return detectModulesFallback(lastUserMessage, recentMessages);
    }

    return dedupedModules;
  } catch (e) {
    logger.error('detectModules: LLM call failed, using fallback', {
      error: e?.message,
      stack: e?.stack,
    });
    return detectModulesFallback(lastUserMessage, recentMessages);
  }
}

/**
 * Fallback keyword-based module detection when LLM is unavailable.
 */
export function detectModulesFallback(lastUserMessage, recentMessages = []) {
  const allText = [lastUserMessage, ...recentMessages.map(m => m.content || '')].join(' ').toLowerCase();
  if (!allText) {
    return [];
  }

  const matched = [];

  // Knowledge module - more specific patterns first
  if (/问答|knowledge base|知识库|客户问答|知识文档|知识条目|wiki/.test(allText)) {
    matched.push('knowledge');
  }
  // QA module
  if (/测试|test case|qa |用例|quality/.test(allText)) {
    matched.push('qa');
  }
  // Tickets module
  if (/工单|ticket|bug |issue|状态.*工单|工单.*状态/.test(allText)) {
    matched.push('tickets');
  }
  // Customers module - only if no knowledge keyword present
  if (/客户|customer/.test(allText) && !matched.includes('knowledge')) {
    matched.push('customers');
  }
  // RD projects
  if (/研发|rd |r&d|项目|task|迭代|iteration/.test(allText)) {
    matched.push('rd_projects');
  }
  // Runner
  if (/runner|作业|dispatch/.test(allText)) {
    matched.push('runner');
  }
  // Recruitment
  if (/招聘|recruit|candidate|面试/.test(allText)) {
    matched.push('recruitment');
  }
  // Members
  if (/成员|member|员工|用户|权限|permission/.test(allText)) {
    matched.push('members');
  }
  // Tasks
  if (/todo|待办|清单/.test(allText)) {
    matched.push('tasks');
  }
  // Product roadmap
  if (/roadmap|路线图|product.*规划|需求|requirement|prd/.test(allText)) {
    matched.push('product_roadmap');
  }
  // Sales projects
  if (/销售.*项目|项目.*销售/.test(allText)) {
    matched.push('sales_projects');
  }
  // Technical center runner
  if (/通道.*健康|health.*channel|technical.*runner/.test(allText)) {
    matched.push('technical_center_runner');
  }
  // Tenant settings
  if (/设置|config|银行|账户/.test(allText)) {
    matched.push('tenant_settings');
  }
  // Cloud billing
  if (/云.*账单|cloud.*billing|成本|费用/.test(allText)) {
    matched.push('cloud_billing');
  }
  // Email
  if (/邮件|邮箱|mailbox|email|e-mail|mails?\b|mail /.test(allText)) {
    matched.push('email');
  }
  // Expense reports
  if (/expense report|reimbursement|报销单|费用报销|报销.*审批|审批.*报销/.test(allText)) {
    matched.push('expense_reports');
  }
  if (/expense claim|expenses|报销申请|费用类别|报销类别/.test(allText)) {
    matched.push('expenses');
  }
  if (/invoice|invoices|发票|票据/.test(allText)) {
    matched.push('invoices');
  }
  if (/loan advance|writeoff|employee loan|借款|冲销|预付款单|付款单/.test(allText)) {
    matched.push('loans_writeoffs');
  }
  if (/counterparty|payee|counterparties|收款方|对手方|对公账户/.test(allText)) {
    matched.push('counterparties');
  }

  return matched;
}
