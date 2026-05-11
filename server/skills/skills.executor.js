/**
 * Skills execution layer: registry, execute(name, args, ctx), envelope, audit.
 * See document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md.
 */
import { randomUUID } from 'crypto';
import * as aiCallAuditService from '../modules/audit/aiCallAudit.service.js';
import * as ticketHandlers from './handlers/ticketHandlers.js';
import * as rdSalesHandlers from './handlers/rdSalesHandlers.js';
import * as domainHandlers from './handlers/domainHandlers.js';
import * as emailHandlers from './handlers/emailHandlers.js';
import * as leaveHandlers from './handlers/leaveHandlers.js';
import * as contactsHandlers from './handlers/contactsHandlers.js';
import * as teamsHandlers from './handlers/teamsHandlers.js';
import * as ordersHandlers from './handlers/ordersHandlers.js';
import * as invoicesHandlers from './handlers/invoicesHandlers.js';
import * as quotesHandlers from './handlers/quotesHandlers.js';
import * as expensesHandlers from './handlers/expensesHandlers.js';
import * as expenseReportsHandlers from './handlers/expenseReportsHandlers.js';
import * as loansWriteoffsHandlers from './handlers/loansWriteoffsHandlers.js';
import * as counterpartiesHandlers from './handlers/counterpartiesHandlers.js';
import * as hrHandlers from './handlers/hrHandlers.js';
import * as llmGatewayHandlers from './handlers/llmGatewayHandlers.js';
import { requireAssistantSkillAccess } from './assistantComponentAccess.service.js';

const REGISTRY = {
  'sales_projects.list_projects': { handler: domainHandlers.sales_projects_list_projects },
  'sales_projects.create_project': { handler: domainHandlers.sales_projects_create_project },
  'sales_projects.update_project': { handler: domainHandlers.sales_projects_update_project },
  'product_roadmap.list_roadmaps': { handler: domainHandlers.product_roadmap_list_roadmaps },
  'product_roadmap.get_roadmap': { handler: domainHandlers.product_roadmap_get_roadmap },
  'product_roadmap.list_features': { handler: domainHandlers.product_roadmap_list_features },
  'product_roadmap.create_roadmap': { handler: domainHandlers.product_roadmap_create_roadmap },
  'product_roadmap.update_roadmap': { handler: domainHandlers.product_roadmap_update_roadmap },
  'product_roadmap.create_feature': { handler: domainHandlers.product_roadmap_create_feature },
  'product_roadmap.update_feature': { handler: domainHandlers.product_roadmap_update_feature },
  'product_roadmap.list_requirements': { handler: domainHandlers.product_roadmap_list_requirements },
  'product_roadmap.get_requirement': { handler: domainHandlers.product_roadmap_get_requirement },
  'product_roadmap.create_requirement': { handler: domainHandlers.product_roadmap_create_requirement },
  'product_roadmap.update_requirement': { handler: domainHandlers.product_roadmap_update_requirement },
  'product_roadmap.list_prds': { handler: domainHandlers.product_roadmap_list_prds },
  'product_roadmap.get_prd': { handler: domainHandlers.product_roadmap_get_prd },
  'product_roadmap.create_prd': { handler: domainHandlers.product_roadmap_create_prd },
  'product_roadmap.update_prd': { handler: domainHandlers.product_roadmap_update_prd },
  'tickets.list_my_tickets': { handler: ticketHandlers.list_my_tickets },
  'tickets.get_my_ticket_summary': { handler: ticketHandlers.get_my_ticket_summary },
  'tickets.search_tickets': { handler: ticketHandlers.search_tickets },
  'tickets.get_ticket_detail': { handler: ticketHandlers.get_ticket_detail },
  'tickets.get_ticket_activity': { handler: ticketHandlers.get_ticket_activity },
  'tickets.list_my_sla_risks': { handler: ticketHandlers.list_my_sla_risks },
  'tickets.create_ticket': { handler: ticketHandlers.create_ticket },
  'tickets.add_ticket_comment': { handler: ticketHandlers.add_ticket_comment },
  'tickets.update_ticket': { handler: ticketHandlers.update_ticket },
  'rd_projects.list_projects': { handler: rdSalesHandlers.rd_projects_list_projects },
  'rd_projects.list_tasks': { handler: rdSalesHandlers.rd_projects_list_tasks },
  'rd_projects.get_task': { handler: rdSalesHandlers.rd_projects_get_task },
  'rd_projects.create_task': { handler: rdSalesHandlers.rd_projects_create_task },
  'rd_projects.update_task': { handler: rdSalesHandlers.rd_projects_update_task },
  'rd_projects.list_iterations': { handler: rdSalesHandlers.rd_projects_list_iterations },
  'rd_projects.get_iteration': { handler: rdSalesHandlers.rd_projects_get_iteration },
  'rd_projects.create_iteration': { handler: rdSalesHandlers.rd_projects_create_iteration },
  'rd_projects.update_iteration': { handler: rdSalesHandlers.rd_projects_update_iteration },
  'runner.dispatch_rdtask_job': { handler: rdSalesHandlers.runner_dispatch_rdtask_job },
  'technical_center_runner.list_agents': { handler: domainHandlers.technical_center_runner_list_agents },
  'technical_center_runner.get_agent_status': { handler: domainHandlers.technical_center_runner_get_agent_status },
  'technical_center_runner.get_channels_health': { handler: domainHandlers.technical_center_runner_get_channels_health },
  'qa.list_test_cases': { handler: domainHandlers.qa_list_test_cases },
  'qa.get_test_case': { handler: domainHandlers.qa_get_test_case },
  'qa.get_dashboard': { handler: domainHandlers.qa_get_dashboard },
  'qa.create_test_case': { handler: domainHandlers.qa_create_test_case },
  'qa.update_test_case': { handler: domainHandlers.qa_update_test_case },
  'knowledge.list_entries': { handler: domainHandlers.knowledge_list_entries },
  'knowledge.get_entry': { handler: domainHandlers.knowledge_get_entry },
  'knowledge.create_entry': { handler: domainHandlers.knowledge_create_entry },
  'knowledge.update_entry': { handler: domainHandlers.knowledge_update_entry },
  'recruitment.list_candidates': { handler: domainHandlers.recruitment_list_candidates },
  'recruitment.get_candidate': { handler: domainHandlers.recruitment_get_candidate },
  'recruitment.create_candidate': { handler: domainHandlers.recruitment_create_candidate },
  'recruitment.update_candidate': { handler: domainHandlers.recruitment_update_candidate },
  'members.list_members': { handler: domainHandlers.members_list_members },
  'members.create_member': { handler: domainHandlers.members_create_member },
  'members.update_member': { handler: domainHandlers.members_update_member },
  'tasks.list_todos': { handler: domainHandlers.tasks_list_todos },
  'tasks.get_summary': { handler: domainHandlers.tasks_get_summary },
  'tasks.create_todo': { handler: domainHandlers.tasks_create_todo },
  'tasks.update_todo': { handler: domainHandlers.tasks_update_todo },
  'tenant_settings.get_settings': { handler: domainHandlers.tenant_settings_get_settings },
  'tenant_settings.update_settings': { handler: domainHandlers.tenant_settings_update_settings },
  'tenant_settings.create_bank_account': { handler: domainHandlers.tenant_settings_create_bank_account },
  'tenant_settings.update_bank_account': { handler: domainHandlers.tenant_settings_update_bank_account },
  'cloud_billing.get_credentials': { handler: domainHandlers.cloud_billing_get_credentials },
  'cloud_billing.get_cost_analytics': { handler: domainHandlers.cloud_billing_get_cost_analytics },
  'cloud_billing.save_credential': { handler: domainHandlers.cloud_billing_save_credential },
  'customers.list_customers': { handler: rdSalesHandlers.customers_list_customers },
  'customers.get_customer': { handler: rdSalesHandlers.customers_get_customer },
  'customers.list_follow_ups': { handler: rdSalesHandlers.customers_list_follow_ups },
  'customers.create_customer': { handler: rdSalesHandlers.customers_create_customer },
  'customers.update_customer': { handler: rdSalesHandlers.customers_update_customer },
  'customers.create_follow_up': { handler: rdSalesHandlers.customers_create_follow_up },
  'customers.update_follow_up': { handler: rdSalesHandlers.customers_update_follow_up },
  'customers.get_customer_directory': { handler: rdSalesHandlers.customers_get_customer_directory },
  'customers.batch_create_customers': { handler: rdSalesHandlers.customers_batch_create_customers },
  'customers.get_customer_interactions': { handler: rdSalesHandlers.customers_get_customer_interactions },
  'customers.get_customer_contacts': { handler: rdSalesHandlers.customers_get_customer_contacts },
  'customers.add_customer_contact': { handler: rdSalesHandlers.customers_add_customer_contact },
  'customers.get_marketing_docs': { handler: rdSalesHandlers.customers_get_marketing_docs },
  'customers.get_marketing_doc_by_id': { handler: rdSalesHandlers.customers_get_marketing_doc_by_id },
  'customers.create_marketing_doc_url': { handler: rdSalesHandlers.customers_create_marketing_doc_url },
  'customers.update_marketing_doc': { handler: rdSalesHandlers.customers_update_marketing_doc },
  'customers.get_customer_deploy_logs': { handler: rdSalesHandlers.customers_get_customer_deploy_logs },
  'customers.create_customer_deploy_log': { handler: rdSalesHandlers.customers_create_customer_deploy_log },
  'customers.update_customer_deploy_log': { handler: rdSalesHandlers.customers_update_customer_deploy_log },
  'email.search_mailbox_content': { handler: emailHandlers.email_search_mailbox_content },
  'email.compose_mail_draft': { handler: emailHandlers.email_compose_mail_draft },
  'email.create_email_profile': { handler: emailHandlers.email_create_email_profile },
  'email.delete_mailbox_email': { handler: emailHandlers.email_delete_mailbox_email },
  'email.delete_mailbox_emails_by_sender': { handler: emailHandlers.email_delete_mailbox_emails_by_sender },
  // Leave module skills
  'leave.list_leave_types': { handler: leaveHandlers.leave_list_leave_types },
  'leave.get_leave_type': { handler: leaveHandlers.leave_get_leave_type },
  'leave.create_leave_type': { handler: leaveHandlers.leave_create_leave_type },
  'leave.update_leave_type': { handler: leaveHandlers.leave_update_leave_type },
  'leave.update_leave_type_status': { handler: leaveHandlers.leave_update_leave_type_status },
  'leave.adjust_balance': { handler: leaveHandlers.leave_adjust_balance },
  'leave.generate_balances': { handler: leaveHandlers.leave_generate_balances },
  'leave.import_balances': { handler: leaveHandlers.leave_import_balances },
  'leave.list_my_requests': { handler: leaveHandlers.leave_list_my_requests },
  'leave.create_leave_request': { handler: leaveHandlers.leave_create_leave_request },
  'leave.cancel_request': { handler: leaveHandlers.leave_cancel_request },
  'leave.approve_request': { handler: leaveHandlers.leave_approve_request },
  'leave.reject_request': { handler: leaveHandlers.leave_reject_request },
  // Contacts module skills
  'contacts.update_contact': { handler: contactsHandlers.contacts_update_contact },
  'contacts.batch_create': { handler: contactsHandlers.contacts_batch_create },
  // Teams module skills
  'teams.list_teams': { handler: teamsHandlers.teams_list_teams },
  'teams.create_team': { handler: teamsHandlers.teams_create_team },
  'teams.update_team': { handler: teamsHandlers.teams_update_team },
  // Orders module skills
  'orders.list_orders': { handler: ordersHandlers.orders_list_orders },
  'orders.get_order': { handler: ordersHandlers.orders_get_order },
  'orders.create_order': { handler: ordersHandlers.orders_create_order },
  'orders.update_order': { handler: ordersHandlers.orders_update_order },
  // Invoices module skills
  'invoices.list_invoices': { handler: invoicesHandlers.invoices_list_invoices },
  'invoices.create_invoice': { handler: invoicesHandlers.invoices_create_invoice },
  'invoices.update_invoice': { handler: invoicesHandlers.invoices_update_invoice },
  // Quotes module skills
  'quotes.list_quotes': { handler: quotesHandlers.quotes_list_quotes },
  'quotes.get_quote': { handler: quotesHandlers.quotes_get_quote },
  'quotes.create_quote': { handler: quotesHandlers.quotes_create_quote },
  'quotes.update_quote': { handler: quotesHandlers.quotes_update_quote },
  // Expenses module skills
  'expenses.list_claims': { handler: expensesHandlers.expenses_list_claims },
  'expenses.create_claim': { handler: expensesHandlers.expenses_create_claim },
  'expenses.update_claim': { handler: expensesHandlers.expenses_update_claim },
  'expenses.list_categories': { handler: expensesHandlers.expenses_list_categories },
  'expenses.create_category': { handler: expensesHandlers.expenses_create_category },
  'expenses.update_category': { handler: expensesHandlers.expenses_update_category },
  // Expense reports module skills
  'expense_reports.list_reports': { handler: expenseReportsHandlers.expense_reports_list_reports },
  'expense_reports.create_report': { handler: expenseReportsHandlers.expense_reports_create_report },
  'expense_reports.update_report': { handler: expenseReportsHandlers.expense_reports_update_report },
  'expense_reports.withdraw_report': { handler: expenseReportsHandlers.expense_reports_withdraw_report },
  'expense_reports.submit_report': { handler: expenseReportsHandlers.expense_reports_submit_report },
  'expense_reports.approve_report': { handler: expenseReportsHandlers.expense_reports_approve_report },
  'expense_reports.reject_report': { handler: expenseReportsHandlers.expense_reports_reject_report },
  'expense_reports.get_report_invoices': { handler: expenseReportsHandlers.expense_reports_get_report_invoices },
  'expense_reports.get_report_approval_actors': { handler: expenseReportsHandlers.expense_reports_get_report_approval_actors },
  'expense_reports.get_report_bank_account': { handler: expenseReportsHandlers.expense_reports_get_report_bank_account },
  'expense_reports.generate_report_pdf': { handler: expenseReportsHandlers.expense_reports_generate_report_pdf },
  // Loans & writeoffs module skills
  'loans_writeoffs.list_advances': { handler: loansWriteoffsHandlers.loans_writeoffs_list_advances },
  'loans_writeoffs.get_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_get_advance },
  'loans_writeoffs.create_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_create_advance },
  'loans_writeoffs.update_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_update_advance },
  'loans_writeoffs.submit_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_submit_advance },
  'loans_writeoffs.withdraw_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_withdraw_advance },
  'loans_writeoffs.approve_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_approve_advance },
  'loans_writeoffs.reject_advance': { handler: loansWriteoffsHandlers.loans_writeoffs_reject_advance },
  'loans_writeoffs.confirm_advance_paid': { handler: loansWriteoffsHandlers.loans_writeoffs_confirm_advance_paid },
  'loans_writeoffs.list_eligible_advances': { handler: loansWriteoffsHandlers.loans_writeoffs_list_eligible_advances },
  'loans_writeoffs.list_writeoffs': { handler: loansWriteoffsHandlers.loans_writeoffs_list_writeoffs },
  'loans_writeoffs.get_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_get_writeoff },
  'loans_writeoffs.create_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_create_writeoff },
  'loans_writeoffs.update_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_update_writeoff },
  'loans_writeoffs.submit_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_submit_writeoff },
  'loans_writeoffs.withdraw_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_withdraw_writeoff },
  'loans_writeoffs.approve_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_approve_writeoff },
  'loans_writeoffs.reject_writeoff': { handler: loansWriteoffsHandlers.loans_writeoffs_reject_writeoff },
  'loans_writeoffs.generate_advance_pdf': { handler: loansWriteoffsHandlers.loans_writeoffs_generate_advance_pdf },
  'loans_writeoffs.generate_writeoff_pdf': { handler: loansWriteoffsHandlers.loans_writeoffs_generate_writeoff_pdf },
  // Counterparties module skills
  'counterparties.list_entities': { handler: counterpartiesHandlers.counterparties_list_entities },
  'counterparties.list_for_expense': { handler: counterpartiesHandlers.counterparties_list_for_expense },
  'counterparties.get_entity': { handler: counterpartiesHandlers.counterparties_get_entity },
  'counterparties.create_entity': { handler: counterpartiesHandlers.counterparties_create_entity },
  'counterparties.update_entity': { handler: counterpartiesHandlers.counterparties_update_entity },
  'counterparties.list_accounts': { handler: counterpartiesHandlers.counterparties_list_accounts },
  'counterparties.create_account': { handler: counterpartiesHandlers.counterparties_create_account },
  'counterparties.update_account': { handler: counterpartiesHandlers.counterparties_update_account },
  // HR module skills
  'hr.list_employees': { handler: hrHandlers.hr_list_employees },
  'hr.get_employee': { handler: hrHandlers.hr_get_employee },
  'hr.create_employee': { handler: hrHandlers.hr_create_employee },
  'hr.update_employee': { handler: hrHandlers.hr_update_employee },
  // HRM module skills
  'hrm.list_employees': { handler: hrHandlers.hrm_list_employees },
  'hrm.get_employee': { handler: hrHandlers.hrm_get_employee },
  'hrm.create_employee': { handler: hrHandlers.hrm_create_employee },
  'hrm.update_employee': { handler: hrHandlers.hrm_update_employee },
  'hrm.list_organizations': { handler: hrHandlers.hrm_list_organizations },
  'hrm.create_organization': { handler: hrHandlers.hrm_create_organization },
  'hrm.update_organization': { handler: hrHandlers.hrm_update_organization },
  // LLM Gateway module skills
  'llm_gateway.get_config': { handler: llmGatewayHandlers.llm_gateway_get_config },
  'llm_gateway.update_config': { handler: llmGatewayHandlers.llm_gateway_update_config },
  'llm_gateway.list_dlp_policies': { handler: llmGatewayHandlers.llm_gateway_list_dlp_policies },
  'llm_gateway.get_dlp_policy': { handler: llmGatewayHandlers.llm_gateway_get_dlp_policy },
  'llm_gateway.create_dlp_policy': { handler: llmGatewayHandlers.llm_gateway_create_dlp_policy },
  'llm_gateway.update_dlp_policy': { handler: llmGatewayHandlers.llm_gateway_update_dlp_policy },
  'llm_gateway.toggle_dlp_policy': { handler: llmGatewayHandlers.llm_gateway_toggle_dlp_policy },
  'llm_gateway.list_dlp_logs': { handler: llmGatewayHandlers.llm_gateway_list_dlp_logs },
  'llm_gateway.get_security_dashboard': { handler: llmGatewayHandlers.llm_gateway_get_security_dashboard },
  'llm_gateway.list_security_events': { handler: llmGatewayHandlers.llm_gateway_list_security_events },
  'llm_gateway.get_security_event': { handler: llmGatewayHandlers.llm_gateway_get_security_event },
  'llm_gateway.get_security_status': { handler: llmGatewayHandlers.llm_gateway_get_security_status },
  'llm_gateway.get_compliance_standards': { handler: llmGatewayHandlers.llm_gateway_get_compliance_standards },
  'llm_gateway.generate_compliance_report': { handler: llmGatewayHandlers.llm_gateway_generate_compliance_report },
};

/**
 * @param {string} name - Skill full name
 * @param {Object} args - Skill input
 * @param {Object} ctx - { userId, userName, source, requestId }
 * @returns {Promise<{ meta, data, error }>} Envelope
 */
export async function execute(name, args, ctx = {}) {
  const requestId = ctx.requestId || randomUUID();
  const start = Date.now();
  const actor = { userId: ctx.userId, userName: ctx.userName, source: ctx.source || 'unknown' };

  if (!ctx.userId) {
    const envelope = buildEnvelope(requestId, name, actor, null, null, { code: 'UNAUTHORIZED', message: 'Not authenticated', details: { field: 'x-user-id' } });
    return envelope;
  }

  const entry = REGISTRY[name];
  const safeArgs = args && typeof args === 'object' ? args : {};
  if (!entry) {
    await aiCallAuditService.logInvocation({
      requestId,
      skillName: name,
      userId: ctx.userId,
      userName: ctx.userName,
      source: ctx.source,
      sessionOrTraceId: ctx.sessionOrTraceId,
      durationMs: Date.now() - start,
      resultStatus: 'INVALID_ARGUMENT',
      requestParams: safeArgs,
      responseSummary: 'Unknown skill',
    });
    return buildEnvelope(requestId, name, actor, null, null, { code: 'INVALID_ARGUMENT', message: 'Unknown skill', details: { field: 'name' } });
  }

  try {
    if (ctx?.skipAssistantAccessGuard !== true) {
      await requireAssistantSkillAccess(name, ctx);
    }
    const { meta: handlerMeta, data } = await entry.handler(safeArgs, ctx);
    const durationMs = Date.now() - start;
    const responseSummary = summarizeResponse(data, null);
    await aiCallAuditService.logInvocation({
      requestId,
      skillName: name,
      userId: ctx.userId,
      userName: ctx.userName,
      source: ctx.source,
      sessionOrTraceId: ctx.sessionOrTraceId,
      durationMs,
      resultStatus: 'ok',
      requestParams: safeArgs,
      responseSummary,
    });
    return buildEnvelope(requestId, name, actor, data, handlerMeta, null);
  } catch (err) {
    const durationMs = Date.now() - start;
    const code = err.code || 'INTERNAL_ERROR';
    const responseSummary = [code, err.message || 'Skill execution failed'].filter(Boolean).join(': ');
    await aiCallAuditService.logInvocation({
      requestId,
      skillName: name,
      userId: ctx.userId,
      userName: ctx.userName,
      source: ctx.source,
      sessionOrTraceId: ctx.sessionOrTraceId,
      durationMs,
      resultStatus: code,
      requestParams: safeArgs,
      responseSummary,
    });
    return buildEnvelope(requestId, name, actor, null, null, {
      code,
      message: err.message || 'Skill execution failed',
      details: err.details || {},
    });
  }
}

/** Short summary of skill response for audit (max ~2k chars). */
function summarizeResponse(data, error) {
  if (error) return null;
  if (data === undefined || data === null) return 'ok';
  try {
    const s = JSON.stringify(data);
    const max = 2000;
    if (s.length <= max) return s;
    return s.slice(0, max) + '…';
  } catch {
    return 'ok';
  }
}

function buildEnvelope(requestId, skill, actor, data, scopeMeta, error) {
  const meta = {
    requestId,
    skill,
    version: 'v1',
    timestamp: new Date().toISOString(),
    actor: {
      userId: actor.userId,
      userName: actor.userName,
      source: actor.source,
    },
    scope: scopeMeta || {},
    pagination: scopeMeta?.pagination || null,
    dataPolicy: { masked: [], notes: '' },
  };
  return {
    meta,
    data: error ? null : data,
    error: error ? { code: error.code, message: error.message, details: error.details } : null,
  };
}

export function getRegisteredSkillNames() {
  return Object.keys(REGISTRY);
}
