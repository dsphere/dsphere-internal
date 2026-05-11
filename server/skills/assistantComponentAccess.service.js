import pool from '../db.js';
import { requireTenantId } from '../utils/tenantScope.js';

export const ASSISTANT_COMPONENT_CATALOG = [
  {
    componentKey: 'sales_projects',
    name: 'Sales Projects',
    description: 'Sales project read/create/update operations.',
  },
  {
    componentKey: 'product_roadmap',
    name: 'Product',
    description: 'Product and feature read/create/update operations.',
  },
  {
    componentKey: 'tickets',
    name: 'Tickets',
    description: 'Ticket lookup, detail, activity, and ticket write operations.',
  },
  {
    componentKey: 'rd_projects',
    name: 'R&D Projects',
    description: 'R&D project and task read/write operations.',
  },
  {
    componentKey: 'customers',
    name: 'Customers',
    description: 'Customer directory, detail, and follow-up read/write operations.',
  },
  {
    componentKey: 'qa',
    name: 'QA',
    description: 'QA dashboard and test case read/create/update operations.',
  },
  {
    componentKey: 'knowledge',
    name: 'Knowledge',
    description: 'Knowledge base entry read/create/update operations.',
  },
  {
    componentKey: 'recruitment',
    name: 'Recruitment',
    description: 'Candidate read/create/update operations.',
  },
  {
    componentKey: 'members',
    name: 'Members',
    description: 'Member directory read/create/update operations.',
  },
  {
    componentKey: 'tasks',
    name: 'Tasks',
    description: 'Todo and task summary read/create/update operations.',
  },
  {
    componentKey: 'tenant_settings',
    name: 'Tenant Settings',
    description: 'Tenant settings and bank account read/create/update operations.',
  },
  {
    componentKey: 'cloud_billing',
    name: 'Cloud Billing',
    description: 'Cloud credential and billing analytics read/create/update operations.',
  },
  {
    componentKey: 'expense_reports',
    name: 'Expense Reports',
    description: 'Expense report list/detail and workflow update operations.',
  },
  {
    componentKey: 'expenses',
    name: 'Expense Claims',
    description: 'Expense claim and expense category read/create/update operations.',
  },
  {
    componentKey: 'invoices',
    name: 'Invoices',
    description: 'Invoice read/create/update operations.',
  },
  {
    componentKey: 'loans_writeoffs',
    name: 'Loans & Writeoffs',
    description: 'Employee loan advance and writeoff workflow operations.',
  },
  {
    componentKey: 'counterparties',
    name: 'Counterparties',
    description: 'Counterparty entity/account read/create/update operations.',
  },
  {
    componentKey: 'technical_center_runner',
    name: 'Technical Center Runner',
    description: 'Runner agent read operations and job dispatch operations.',
  },
  {
    componentKey: 'email',
    name: 'Email',
    description: 'Mailbox content search and compose draft operations.',
  },
  {
    componentKey: 'llm_gateway',
    name: 'LLM Gateway',
    description: 'LLM Gateway configuration, DLP policies, security events, and compliance operations.',
  },
];

export const ASSISTANT_COMPONENT_KEY_SET = new Set(
  ASSISTANT_COMPONENT_CATALOG.map((item) => item.componentKey)
);

export const SKILL_COMPONENT_ACCESS_RULES = {
  'sales_projects.list_projects': { componentKey: 'sales_projects', action: 'read' },
  'sales_projects.create_project': { componentKey: 'sales_projects', action: 'update' },
  'sales_projects.update_project': { componentKey: 'sales_projects', action: 'update' },

  'product_roadmap.list_roadmaps': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.get_roadmap': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.list_features': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.create_roadmap': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.update_roadmap': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.create_feature': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.update_feature': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.list_requirements': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.get_requirement': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.create_requirement': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.update_requirement': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.list_prds': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.get_prd': { componentKey: 'product_roadmap', action: 'read' },
  'product_roadmap.create_prd': { componentKey: 'product_roadmap', action: 'update' },
  'product_roadmap.update_prd': { componentKey: 'product_roadmap', action: 'update' },

  'tickets.list_my_tickets': { componentKey: 'tickets', action: 'read' },
  'tickets.get_my_ticket_summary': { componentKey: 'tickets', action: 'read' },
  'tickets.search_tickets': { componentKey: 'tickets', action: 'read' },
  'tickets.get_ticket_detail': { componentKey: 'tickets', action: 'read' },
  'tickets.get_ticket_activity': { componentKey: 'tickets', action: 'read' },
  'tickets.list_my_sla_risks': { componentKey: 'tickets', action: 'read' },
  'tickets.create_ticket': { componentKey: 'tickets', action: 'update' },
  'tickets.add_ticket_comment': { componentKey: 'tickets', action: 'update' },
  'tickets.update_ticket': { componentKey: 'tickets', action: 'update' },

  'rd_projects.list_projects': { componentKey: 'rd_projects', action: 'read' },
  'rd_projects.list_tasks': { componentKey: 'rd_projects', action: 'read' },
  'rd_projects.get_task': { componentKey: 'rd_projects', action: 'read' },
  'rd_projects.list_iterations': { componentKey: 'rd_projects', action: 'read' },
  'rd_projects.get_iteration': { componentKey: 'rd_projects', action: 'read' },
  'rd_projects.create_task': { componentKey: 'rd_projects', action: 'update' },
  'rd_projects.update_task': { componentKey: 'rd_projects', action: 'update' },
  'rd_projects.create_iteration': { componentKey: 'rd_projects', action: 'update' },
  'rd_projects.update_iteration': { componentKey: 'rd_projects', action: 'update' },

  'customers.list_customers': { componentKey: 'customers', action: 'read' },
  'customers.get_customer': { componentKey: 'customers', action: 'read' },
  'customers.list_follow_ups': { componentKey: 'customers', action: 'read' },
  'customers.create_customer': { componentKey: 'customers', action: 'update' },
  'customers.update_customer': { componentKey: 'customers', action: 'update' },
  'customers.create_follow_up': { componentKey: 'customers', action: 'update' },
  'customers.update_follow_up': { componentKey: 'customers', action: 'update' },
  'customers.get_customer_directory': { componentKey: 'customers', action: 'read' },
  'customers.batch_create_customers': { componentKey: 'customers', action: 'update' },
  'customers.get_customer_interactions': { componentKey: 'customers', action: 'read' },
  'customers.get_customer_contacts': { componentKey: 'customers', action: 'read' },
  'customers.add_customer_contact': { componentKey: 'customers', action: 'update' },
  'customers.get_marketing_docs': { componentKey: 'customers', action: 'read' },
  'customers.get_marketing_doc_by_id': { componentKey: 'customers', action: 'read' },
  'customers.create_marketing_doc_url': { componentKey: 'customers', action: 'update' },
  'customers.update_marketing_doc': { componentKey: 'customers', action: 'update' },
  'customers.get_customer_deploy_logs': { componentKey: 'customers', action: 'read' },
  'customers.create_customer_deploy_log': { componentKey: 'customers', action: 'update' },
  'customers.update_customer_deploy_log': { componentKey: 'customers', action: 'update' },

  'qa.list_test_cases': { componentKey: 'qa', action: 'read' },
  'qa.get_test_case': { componentKey: 'qa', action: 'read' },
  'qa.get_dashboard': { componentKey: 'qa', action: 'read' },
  'qa.create_test_case': { componentKey: 'qa', action: 'update' },
  'qa.update_test_case': { componentKey: 'qa', action: 'update' },

  'knowledge.list_entries': { componentKey: 'knowledge', action: 'read' },
  'knowledge.get_entry': { componentKey: 'knowledge', action: 'read' },
  'knowledge.create_entry': { componentKey: 'knowledge', action: 'update' },
  'knowledge.update_entry': { componentKey: 'knowledge', action: 'update' },

  'recruitment.list_candidates': { componentKey: 'recruitment', action: 'read' },
  'recruitment.get_candidate': { componentKey: 'recruitment', action: 'read' },
  'recruitment.create_candidate': { componentKey: 'recruitment', action: 'update' },
  'recruitment.update_candidate': { componentKey: 'recruitment', action: 'update' },

  'members.list_members': { componentKey: 'members', action: 'read' },
  'members.create_member': { componentKey: 'members', action: 'update' },
  'members.update_member': { componentKey: 'members', action: 'update' },

  'tasks.list_todos': { componentKey: 'tasks', action: 'read' },
  'tasks.get_summary': { componentKey: 'tasks', action: 'read' },
  'tasks.create_todo': { componentKey: 'tasks', action: 'update' },
  'tasks.update_todo': { componentKey: 'tasks', action: 'update' },

  'tenant_settings.get_settings': { componentKey: 'tenant_settings', action: 'read' },
  'tenant_settings.update_settings': { componentKey: 'tenant_settings', action: 'update' },
  'tenant_settings.create_bank_account': { componentKey: 'tenant_settings', action: 'update' },
  'tenant_settings.update_bank_account': { componentKey: 'tenant_settings', action: 'update' },

  'cloud_billing.get_credentials': { componentKey: 'cloud_billing', action: 'read' },
  'cloud_billing.get_cost_analytics': { componentKey: 'cloud_billing', action: 'read' },
  'cloud_billing.save_credential': { componentKey: 'cloud_billing', action: 'update' },

  'expense_reports.list_reports': { componentKey: 'expense_reports', action: 'read' },
  'expense_reports.get_report_invoices': { componentKey: 'expense_reports', action: 'read' },
  'expense_reports.get_report_approval_actors': { componentKey: 'expense_reports', action: 'read' },
  'expense_reports.get_report_bank_account': { componentKey: 'expense_reports', action: 'read' },
  'expense_reports.generate_report_pdf': { componentKey: 'expense_reports', action: 'read' },
  'expense_reports.create_report': { componentKey: 'expense_reports', action: 'update' },
  'expense_reports.update_report': { componentKey: 'expense_reports', action: 'update' },
  'expense_reports.withdraw_report': { componentKey: 'expense_reports', action: 'update' },
  'expense_reports.submit_report': { componentKey: 'expense_reports', action: 'update' },
  'expense_reports.approve_report': { componentKey: 'expense_reports', action: 'update' },
  'expense_reports.reject_report': { componentKey: 'expense_reports', action: 'update' },

  'expenses.list_claims': { componentKey: 'expenses', action: 'read' },
  'expenses.list_categories': { componentKey: 'expenses', action: 'read' },
  'expenses.create_claim': { componentKey: 'expenses', action: 'update' },
  'expenses.update_claim': { componentKey: 'expenses', action: 'update' },
  'expenses.create_category': { componentKey: 'expenses', action: 'update' },
  'expenses.update_category': { componentKey: 'expenses', action: 'update' },

  'invoices.list_invoices': { componentKey: 'invoices', action: 'read' },
  'invoices.create_invoice': { componentKey: 'invoices', action: 'update' },
  'invoices.update_invoice': { componentKey: 'invoices', action: 'update' },

  'loans_writeoffs.list_advances': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.get_advance': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.list_eligible_advances': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.list_writeoffs': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.get_writeoff': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.generate_advance_pdf': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.generate_writeoff_pdf': { componentKey: 'loans_writeoffs', action: 'read' },
  'loans_writeoffs.create_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.update_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.submit_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.withdraw_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.approve_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.reject_advance': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.confirm_advance_paid': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.create_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.update_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.submit_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.withdraw_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.approve_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },
  'loans_writeoffs.reject_writeoff': { componentKey: 'loans_writeoffs', action: 'update' },

  'counterparties.list_entities': { componentKey: 'counterparties', action: 'read' },
  'counterparties.list_for_expense': { componentKey: 'counterparties', action: 'read' },
  'counterparties.get_entity': { componentKey: 'counterparties', action: 'read' },
  'counterparties.list_accounts': { componentKey: 'counterparties', action: 'read' },
  'counterparties.create_entity': { componentKey: 'counterparties', action: 'update' },
  'counterparties.update_entity': { componentKey: 'counterparties', action: 'update' },
  'counterparties.create_account': { componentKey: 'counterparties', action: 'update' },
  'counterparties.update_account': { componentKey: 'counterparties', action: 'update' },

  'technical_center_runner.list_agents': { componentKey: 'technical_center_runner', action: 'read' },
  'technical_center_runner.get_agent_status': { componentKey: 'technical_center_runner', action: 'read' },
  'technical_center_runner.get_channels_health': { componentKey: 'technical_center_runner', action: 'read' },
  'runner.dispatch_rdtask_job': { componentKey: 'technical_center_runner', action: 'update' },
  'email.search_mailbox_content': { componentKey: 'email', action: 'read' },
  'email.compose_mail_draft': { componentKey: 'email', action: 'update' },
  'email.create_email_profile': { componentKey: 'email', action: 'update' },
  'email.delete_mailbox_email': { componentKey: 'email', action: 'update' },
  'email.delete_mailbox_emails_by_sender': { componentKey: 'email', action: 'update' },
  // LLM Gateway module skills
  'llm_gateway.get_config': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.update_config': { componentKey: 'llm_gateway', action: 'update' },
  'llm_gateway.list_dlp_policies': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.get_dlp_policy': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.create_dlp_policy': { componentKey: 'llm_gateway', action: 'update' },
  'llm_gateway.update_dlp_policy': { componentKey: 'llm_gateway', action: 'update' },
  'llm_gateway.toggle_dlp_policy': { componentKey: 'llm_gateway', action: 'update' },
  'llm_gateway.list_dlp_logs': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.get_security_dashboard': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.list_security_events': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.get_security_event': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.get_security_status': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.get_compliance_standards': { componentKey: 'llm_gateway', action: 'read' },
  'llm_gateway.generate_compliance_report': { componentKey: 'llm_gateway', action: 'read' },
};

const getRuleBySkillName = (skillName) => {
  const key = String(skillName || '').trim();
  return SKILL_COMPONENT_ACCESS_RULES[key] || null;
};

const toBool = (value) => value === true || value === 1 || value === '1';

const ensureActorInsideTenant = async (userId, tenantId) => {
  const uid = Number.parseInt(String(userId || '').trim(), 10);
  if (!Number.isFinite(uid) || uid <= 0) {
    const err = new Error('Forbidden: valid actor user id is required');
    err.code = 'FORBIDDEN';
    throw err;
  }
  const [rows] = await pool.query(
    'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
    [uid, tenantId]
  );
  if (!Array.isArray(rows) || rows.length < 1) {
    const err = new Error('Forbidden: actor does not belong to tenant');
    err.code = 'FORBIDDEN';
    throw err;
  }
  return uid;
};

const loadTenantAccessMap = async (tenantId) => {
  const [rows] = await pool.query(
    `SELECT component_key, can_read, can_update
       FROM ai_assistant_component_access
      WHERE tenant_id = ?`,
    [tenantId]
  );
  const map = new Map();
  for (const row of rows || []) {
    const k = String(row?.component_key || '').trim();
    if (!k) continue;
    map.set(k, {
      canRead: toBool(row?.can_read),
      canUpdate: toBool(row?.can_update),
    });
  }
  return map;
};

export const listTenantAssistantComponentAccess = async (tenantId) => {
  const tid = requireTenantId(tenantId, 'assistantComponentAccess.list');
  const accessMap = await loadTenantAccessMap(tid);
  return ASSISTANT_COMPONENT_CATALOG.map((item) => {
    const row = accessMap.get(item.componentKey);
    return {
      componentKey: item.componentKey,
      name: item.name,
      description: item.description,
      canRead: Boolean(row?.canRead),
      canUpdate: Boolean(row?.canUpdate),
    };
  });
};

export const upsertTenantAssistantComponentAccess = async (tenantId, entries) => {
  const tid = requireTenantId(tenantId, 'assistantComponentAccess.upsert');
  const list = Array.isArray(entries) ? entries : [];
  const normalized = [];
  for (const entry of list) {
    const componentKey = String(entry?.componentKey || '').trim();
    if (!ASSISTANT_COMPONENT_KEY_SET.has(componentKey)) {
      const err = new Error(`Unknown component key: ${componentKey}`);
      err.code = 'INVALID_ARGUMENT';
      throw err;
    }
    normalized.push({
      componentKey,
      canRead: Boolean(entry?.canRead),
      canUpdate: Boolean(entry?.canUpdate),
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const row of normalized) {
      if (!row.canRead && !row.canUpdate) {
        await conn.query(
          'DELETE FROM ai_assistant_component_access WHERE tenant_id = ? AND component_key = ?',
          [tid, row.componentKey]
        );
        continue;
      }
      await conn.query(
        `INSERT INTO ai_assistant_component_access
           (tenant_id, component_key, can_read, can_update, created_at, updated_at)
         VALUES (?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE
           can_read = VALUES(can_read),
           can_update = VALUES(can_update),
           updated_at = VALUES(updated_at)`,
        [tid, row.componentKey, row.canRead ? 1 : 0, row.canUpdate ? 1 : 0]
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

export const requireAssistantSkillAccess = async (skillName, ctx = {}) => {
  const tid = requireTenantId(ctx?.tenantId, 'assistantComponentAccess.requireAssistantSkillAccess');
  await ensureActorInsideTenant(ctx?.userId, tid);

  const rule = getRuleBySkillName(skillName);
  if (!rule) {
    const err = new Error(`Forbidden: skill not mapped for assistant component access (${String(skillName || '')})`);
    err.code = 'FORBIDDEN';
    throw err;
  }

  if (!ctx.__assistantComponentAccessCache || ctx.__assistantComponentAccessCacheTenantId !== tid) {
     
    ctx.__assistantComponentAccessCache = await loadTenantAccessMap(tid);
     
    ctx.__assistantComponentAccessCacheTenantId = tid;
  }
  const access = ctx.__assistantComponentAccessCache.get(rule.componentKey);
  const granted = rule.action === 'read' ? Boolean(access?.canRead) : Boolean(access?.canUpdate);
  if (!granted) {
    const err = new Error(
      `Forbidden: AI assistant ${rule.action} access is disabled for component ${rule.componentKey}`
    );
    err.code = 'FORBIDDEN';
    throw err;
  }
  return rule;
};

