import { getRegisteredSkillNames } from './skills.executor.js';
import { getSkillToolDefinitions } from './skillToolDefinitions.js';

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
  'expenses',
  'invoices',
  'loans_writeoffs',
  'counterparties',
  'expense_reports',
]);

describe('skill tool definitions', () => {
  test('registers expanded skills in executor', () => {
    const names = getRegisteredSkillNames();
    expect(names).toEqual(
      expect.arrayContaining([
        'sales_projects.create_project',
        'product_roadmap.create_roadmap',
        'qa.create_test_case',
        'knowledge.create_entry',
        'recruitment.create_candidate',
        'members.create_member',
        'tasks.create_todo',
        'tenant_settings.update_settings',
        'cloud_billing.save_credential',
        'technical_center_runner.list_agents',
        'customers.create_customer',
        'tickets.update_ticket',
        'rd_projects.update_task',
        'email.search_mailbox_content',
        'email.create_email_profile',
        'email.delete_mailbox_email',
        'email.delete_mailbox_emails_by_sender',
        'expense_reports.create_report',
        'expenses.create_claim',
        'invoices.list_invoices',
        'loans_writeoffs.list_advances',
        'counterparties.list_entities',
      ])
    );
  });

  test('exposes tool definitions for expanded skills', () => {
    const toolNames = getSkillToolDefinitions().map((item) => item.function.name);
    expect(toolNames).toEqual(
      expect.arrayContaining([
        'sales_projects.create_project',
        'product_roadmap.update_feature',
        'qa.get_dashboard',
        'knowledge.update_entry',
        'recruitment.list_candidates',
        'members.update_member',
        'tasks.get_summary',
        'tenant_settings.create_bank_account',
        'cloud_billing.get_cost_analytics',
        'technical_center_runner.get_channels_health',
        'customers.update_follow_up',
        'customers.get_marketing_docs',
        'tickets.update_ticket',
        'rd_projects.update_task',
        'email.compose_mail_draft',
        'email.create_email_profile',
        'email.delete_mailbox_email',
        'email.delete_mailbox_emails_by_sender',
        'expense_reports.list_reports',
        'expenses.list_claims',
        'invoices.list_invoices',
        'loans_writeoffs.list_advances',
        'counterparties.list_entities',
      ])
    );
  });

  test('loads customers schemas from markdown specs', () => {
    const tool = getSkillToolDefinitions().find((item) => item.function.name === 'customers.list_customers');
    expect(tool).toBeTruthy();
    expect(String(tool.function.description || '').toLowerCase()).toContain('customer');
    expect(tool.function.parameters).toHaveProperty('properties.search');
  });

  test('key migrated modules resolve descriptions from markdown specs', () => {
    const tools = getSkillToolDefinitions();
    const byName = Object.fromEntries(tools.map((t) => [t.function.name, t.function]));
    expect(byName['tickets.list_my_tickets'].description).toContain('分页列出');
    expect(byName['rd_projects.list_projects'].description).toContain('R&D');
    expect(byName['runner.dispatch_rdtask_job'].description).toContain('Runner');
    expect(byName['sales_projects.list_projects'].description).toContain('销售项目');
    expect(byName['product_roadmap.list_roadmaps'].description).toContain('路线图');
    expect(byName['qa.get_dashboard'].description).toContain('QA');
    expect(byName['recruitment.list_candidates'].description).toContain('候选人');
    expect(byName['members.list_members'].description).toContain('成员');
    expect(byName['tasks.get_summary'].description).toContain('待办');
    expect(byName['technical_center_runner.list_agents'].description).toContain('Runner');
    expect(byName['email.search_mailbox_content'].description).toContain('mailbox');
    expect(byName['expense_reports.list_reports'].description).toContain('expense report');
    expect(byName['expenses.list_claims'].description).toContain('expense claims');
    expect(byName['invoices.list_invoices'].description).toContain('invoices');
    expect(byName['loans_writeoffs.list_advances'].description).toContain('loan advances');
    expect(byName['counterparties.list_entities'].description).toContain('counterparty entities');
  });

  test('all registered skills in markdown-only modules have tool definitions', () => {
    const registered = getRegisteredSkillNames();
    const migratedNames = registered.filter((n) => MARKDOWN_ONLY_PREFIXES.has(n.split('.')[0]));
    const toolNames = new Set(getSkillToolDefinitions().map((item) => item.function.name));
    for (const name of migratedNames) {
      expect(toolNames.has(name)).toBe(true);
    }
  });
});
