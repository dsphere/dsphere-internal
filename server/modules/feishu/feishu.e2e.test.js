/**
 * E2E Integration Tests for Feishu Module
 *
 * These tests use REAL database, not mocks.
 * They verify actual state changes in the feishu_* tables.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/feishu/feishu.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Feishu E2E - Real Database Tests', () => {
  let tenantId;
  let userId;
  let ticketId;
  let projectId;
  let iterationId;

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
      [tenantId, 'Test Tenant', `test-tenant-${Date.now()}`, '0'.repeat(64)]
    );

    // Create team
    const [teamResult] = await pool.query(
      `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
      ['Test Team', tenantId]
    );
    const teamId = teamResult.insertId;

    // Create manager
    const [managerResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Manager', `manager-${Date.now()}@example.com`, teamId, 'MGR001', null]
    );
    const managerUserId = Number(managerResult.insertId);

    // Create regular user
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);

    // Create customer (needed for ticket's customer_id)
    const [custResult] = await pool.query(
      `INSERT INTO customers (tenant_id, company_name) VALUES (?, 'Feishu Test Customer')`,
      [tenantId]
    );
    const customerId = custResult.insertId;

    // Create ticket
    const [ticketResult] = await pool.query(
      `INSERT INTO tickets (tenant_id, customer_id, title, status, created_by) VALUES (?, ?, 'Test Ticket', 'open', ?)`,
      [tenantId, customerId, userId]
    );
    ticketId = ticketResult.insertId;

    // Create project (for project_feishu_groups, we need sales_project)
    const [salesProjectResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name) VALUES (?, ?, 'Sales Test Project')`,
      [tenantId, customerId]
    );
    projectId = salesProjectResult.insertId;  // project_feishu_groups references sales_project.id

    // Create iteration (id is UUID, not auto_increment)
    iterationId = randomUUID();
    await pool.query(
      `INSERT INTO product_iterations (id, tenant_id, name, status) VALUES (?, ?, 'Sprint 1', 'planning')`,
      [iterationId, tenantId]
    );
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM feishu_group_members WHERE group_id IN (SELECT id FROM ticket_feishu_groups WHERE tenant_id = ?)`, [tenantId]);
    await pool.query(`DELETE FROM ticket_feishu_groups WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM iteration_feishu_groups WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM project_feishu_groups WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM feishu_automation_push_state WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM feishu_group_chat_activity WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM feishu_auto_reply_rules WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM work_calendar_exceptions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM product_iterations WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM sales_project WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM projects WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tickets WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM customers WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Tenant Settings ==========
  describe('Tenant Settings', () => {
    it('creates feishu tenant settings', async () => {
      await pool.query(
        `INSERT INTO feishu_tenant_settings (tenant_id, feishu_app_id, feishu_app_secret, feishu_automation_project_enabled, feishu_automation_iteration_enabled)
         VALUES (?, 'cli_test_app_id', 'encrypted_secret', 1, 1)`,
        [tenantId]
      );

      const [settings] = await pool.query(
        `SELECT feishu_app_id, feishu_automation_project_enabled, feishu_automation_iteration_enabled FROM feishu_tenant_settings WHERE tenant_id = ?`,
        [tenantId]
      );
      expect(settings[0].feishu_app_id).toBe('cli_test_app_id');
      expect(settings[0].feishu_automation_project_enabled).toBe("1");
      expect(settings[0].feishu_automation_iteration_enabled).toBe("1");

      await pool.query(`DELETE FROM feishu_tenant_settings WHERE tenant_id = ?`, [tenantId]);
    });
  });

  // ========== TEST: Ticket Feishu Group Binding ==========
  describe('Ticket Feishu Group Binding', () => {
    it('creates ticket-feishu group binding', async () => {
      const [result] = await pool.query(
        `INSERT INTO ticket_feishu_groups (tenant_id, ticket_id, feishu_group_id, group_name, group_url, created_by)
         VALUES (?, ?, 'fake_group_123', 'Ticket Group', 'https://feishu.cn/group/123', ?)`,
        [tenantId, ticketId, userId]
      );
      const bindingId = result.insertId;

      const [binding] = await pool.query(
        `SELECT ticket_id, feishu_group_id, group_name FROM ticket_feishu_groups WHERE id = ?`,
        [bindingId]
      );
      expect(Number(binding[0].ticket_id)).toBe(ticketId);
      expect(binding[0].feishu_group_id).toBe('fake_group_123');
      expect(binding[0].group_name).toBe('Ticket Group');

      await pool.query(`DELETE FROM ticket_feishu_groups WHERE id = ?`, [bindingId]);
    });

    it('enforces unique ticket_id (one group per ticket)', async () => {
      // Create first binding
      await pool.query(
        `INSERT INTO ticket_feishu_groups (tenant_id, ticket_id, feishu_group_id, group_name, created_by)
         VALUES (?, ?, 'group_1', 'First Group', ?)`,
        [tenantId, ticketId, userId]
      );

      // Attempt to create second binding for same ticket
      await expect(async () => {
        await pool.query(
          `INSERT INTO ticket_feishu_groups (tenant_id, ticket_id, feishu_group_id, group_name, created_by)
           VALUES (?, ?, 'group_2', 'Second Group', ?)`,
          [tenantId, ticketId, userId]
        );
      }).rejects.toThrow();

      // Clean up
      await pool.query(`DELETE FROM ticket_feishu_groups WHERE tenant_id = ?`, [tenantId]);
    });
  });

  // ========== TEST: Feishu Group Members ==========
  describe('Feishu Group Members', () => {
    it('adds members to ticket group', async () => {
      // Create group binding first
      const [groupResult] = await pool.query(
        `INSERT INTO ticket_feishu_groups (tenant_id, ticket_id, feishu_group_id, group_name, created_by)
         VALUES (?, ?, 'group_members_test', 'Members Test Group', ?)`,
        [tenantId, ticketId, userId]
      );
      const groupId = groupResult.insertId;

      // Add member
      const [memberResult] = await pool.query(
        `INSERT INTO feishu_group_members (tenant_id, group_id, user_id, feishu_user_id, join_status)
         VALUES (?, ?, ?, 'ou_test_feishu_user', 'invited')`,
        [tenantId, groupId, userId]
      );
      const memberId = memberResult.insertId;

      const [member] = await pool.query(
        `SELECT user_id, feishu_user_id, join_status FROM feishu_group_members WHERE id = ?`,
        [memberId]
      );
      expect(Number(member[0].user_id)).toBe(userId);
      expect(member[0].feishu_user_id).toBe('ou_test_feishu_user');
      expect(member[0].join_status).toBe('invited');

      // Clean up
      await pool.query(`DELETE FROM feishu_group_members WHERE id = ?`, [memberId]);
      await pool.query(`DELETE FROM ticket_feishu_groups WHERE id = ?`, [groupId]);
    });

    it('tracks member join status transitions', async () => {
      const [groupResult] = await pool.query(
        `INSERT INTO ticket_feishu_groups (tenant_id, ticket_id, feishu_group_id, group_name, created_by)
         VALUES (?, ?, 'group_status_test', 'Status Test Group', ?)`,
        [tenantId, ticketId, userId]
      );
      const groupId = groupResult.insertId;

      const [memberResult] = await pool.query(
        `INSERT INTO feishu_group_members (tenant_id, group_id, user_id, feishu_user_id, join_status)
         VALUES (?, ?, ?, 'ou_status_test', 'invited')`,
        [tenantId, groupId, userId]
      );
      const memberId = memberResult.insertId;

      // invited -> joined
      await pool.query(
        `UPDATE feishu_group_members SET join_status = 'joined', joined_at = NOW() WHERE id = ?`,
        [memberId]
      );

      const [joined] = await pool.query(
        `SELECT join_status, joined_at FROM feishu_group_members WHERE id = ?`,
        [memberId]
      );
      expect(joined[0].join_status).toBe('joined');
      expect(joined[0].joined_at).not.toBeNull();

      // joined -> left
      await pool.query(
        `UPDATE feishu_group_members SET join_status = 'left', left_at = NOW() WHERE id = ?`,
        [memberId]
      );

      const [left] = await pool.query(
        `SELECT join_status, left_at FROM feishu_group_members WHERE id = ?`,
        [memberId]
      );
      expect(left[0].join_status).toBe('left');
      expect(left[0].left_at).not.toBeNull();

      // Clean up
      await pool.query(`DELETE FROM feishu_group_members WHERE id = ?`, [memberId]);
      await pool.query(`DELETE FROM ticket_feishu_groups WHERE id = ?`, [groupId]);
    });
  });

  // ========== TEST: Project Feishu Group Binding ==========
  describe('Project Feishu Group Binding', () => {
    it('creates project-feishu group binding', async () => {
      const [result] = await pool.query(
        `INSERT INTO project_feishu_groups (tenant_id, project_id, feishu_group_id, group_name, group_url)
         VALUES (?, ?, 'project_group_456', 'Project Group', 'https://feishu.cn/group/456')`,
        [tenantId, projectId]
      );
      const bindingId = result.insertId;

      const [binding] = await pool.query(
        `SELECT project_id, feishu_group_id FROM project_feishu_groups WHERE id = ?`,
        [bindingId]
      );
      expect(Number(binding[0].project_id)).toBe(projectId);
      expect(binding[0].feishu_group_id).toBe('project_group_456');

      await pool.query(`DELETE FROM project_feishu_groups WHERE id = ?`, [bindingId]);
    });
  });

  // ========== TEST: Iteration Feishu Group Binding ==========
  describe('Iteration Feishu Group Binding', () => {
    it('creates iteration-feishu group binding', async () => {
      const [result] = await pool.query(
        `INSERT INTO iteration_feishu_groups (tenant_id, iteration_id, feishu_group_id, group_name, group_url)
         VALUES (?, ?, 'iteration_group_789', 'Iteration Group', 'https://feishu.cn/group/789')`,
        [tenantId, iterationId]
      );
      const bindingId = result.insertId;

      const [binding] = await pool.query(
        `SELECT iteration_id, feishu_group_id FROM iteration_feishu_groups WHERE id = ?`,
        [bindingId]
      );
      expect(binding[0].iteration_id).toBe(iterationId);
      expect(binding[0].feishu_group_id).toBe('iteration_group_789');

      await pool.query(`DELETE FROM iteration_feishu_groups WHERE id = ?`, [bindingId]);
    });
  });

  // ========== TEST: Automation Push State (Idempotency) ==========
  describe('Automation Push State', () => {
    it('records automation push to prevent duplicates', async () => {
      const pushSlotKey = `project_progress_${projectId}_2026-05-15`;

      await pool.query(
        `INSERT INTO feishu_automation_push_state (tenant_id, entity_type, entity_id, push_kind, last_pushed_at, last_push_slot_key)
         VALUES (?, 'project', ?, 'progress', NOW(), ?)`,
        [tenantId, projectId, pushSlotKey]
      );

      const [state] = await pool.query(
        `SELECT last_push_slot_key FROM feishu_automation_push_state WHERE tenant_id = ? AND entity_id = ?`,
        [tenantId, projectId]
      );
      expect(state[0].last_push_slot_key).toBe(pushSlotKey);

      await pool.query(`DELETE FROM feishu_automation_push_state WHERE tenant_id = ? AND entity_id = ?`, [tenantId, projectId]);
    });

    it('enforces unique push per entity', async () => {
      const pushSlotKey = `unique_push_${Date.now()}`;

      await pool.query(
        `INSERT INTO feishu_automation_push_state (tenant_id, entity_type, entity_id, push_kind, last_pushed_at, last_push_slot_key)
         VALUES (?, 'project', ?, 'progress', NOW(), ?)`,
        [tenantId, projectId, pushSlotKey]
      );

      await expect(async () => {
        await pool.query(
          `INSERT INTO feishu_automation_push_state (tenant_id, entity_type, entity_id, push_kind, last_pushed_at, last_push_slot_key)
           VALUES (?, 'project', ?, 'progress', NOW(), ?)`,
          [tenantId, projectId, pushSlotKey]
        );
      }).rejects.toThrow();

      await pool.query(`DELETE FROM feishu_automation_push_state WHERE tenant_id = ? AND entity_id = ?`, [tenantId, projectId]);
    });
  });

  // ========== TEST: Group Chat Activity ==========
  describe('Group Chat Activity', () => {
    it('records member activity in group', async () => {
      await pool.query(
        `INSERT INTO feishu_group_chat_activity (tenant_id, chat_id, sender_open_id, sent_at)
         VALUES (?, 'fake_chat_123', 'ou_test_sender', NOW())`,
        [tenantId]
      );

      const [activity] = await pool.query(
        `SELECT chat_id, sender_open_id FROM feishu_group_chat_activity WHERE tenant_id = ? AND chat_id = ?`,
        [tenantId, 'fake_chat_123']
      );
      expect(activity[0].chat_id).toBe('fake_chat_123');
      expect(activity[0].sender_open_id).toBe('ou_test_sender');

      // Clean up
      await pool.query(`DELETE FROM feishu_group_chat_activity WHERE tenant_id = ? AND chat_id = ?`, [tenantId, 'fake_chat_123']);
    });
  });

  // ========== TEST: Auto Reply Rules ==========
  describe('Auto Reply Rules', () => {
    it('creates auto reply rule with keyword matching', async () => {
      const keywords = JSON.stringify(['help', 'support', 'problem']);

      const [result] = await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled, priority)
         VALUES (?, 'Help Desk Rule', ?, 'contains', 'text', 'Please contact support@company.com for assistance.', 1, 1)`,
        [tenantId, keywords]
      );
      const ruleId = result.insertId;

      const [rule] = await pool.query(
        `SELECT name, match_type, reply_type, enabled, priority FROM feishu_auto_reply_rules WHERE id = ?`,
        [ruleId]
      );
      expect(rule[0].name).toBe('Help Desk Rule');
      expect(rule[0].match_type).toBe('contains');
      expect(rule[0].reply_type).toBe('text');
      expect(rule[0].enabled).toBe(1);
      expect(rule[0].priority).toBe(1);

      await pool.query(`DELETE FROM feishu_auto_reply_rules WHERE id = ?`, [ruleId]);
    });

    it('supports exact match and regex match types', async () => {
      // Exact match rule
      const [exactResult] = await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled)
         VALUES (?, 'Exact Match', '["hello"]', 'exact', 'text', 'Hi there!', 1)`,
        [tenantId]
      );
      const exactId = exactResult.insertId;

      // Regex match rule
      const [regexResult] = await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled)
         VALUES (?, 'Regex Match', '["^BUG-[0-9]+"]', 'regex', 'text', 'Filing bug report...', 1)`,
        [tenantId]
      );
      const regexId = regexResult.insertId;

      const [exact] = await pool.query(
        `SELECT match_type FROM feishu_auto_reply_rules WHERE id = ?`,
        [exactId]
      );
      const [regex] = await pool.query(
        `SELECT match_type FROM feishu_auto_reply_rules WHERE id = ?`,
        [regexId]
      );
      expect(exact[0].match_type).toBe('exact');
      expect(regex[0].match_type).toBe('regex');

      // Clean up
      await pool.query(`DELETE FROM feishu_auto_reply_rules WHERE id IN (?, ?)`, [exactId, regexId]);
    });

    it('supports enabling and disabling rules', async () => {
      const [result] = await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled)
         VALUES (?, 'Toggle Test', '["test"]', 'contains', 'text', 'Test response', 1)`,
        [tenantId]
      );
      const ruleId = result.insertId;

      // Disable
      await pool.query(
        `UPDATE feishu_auto_reply_rules SET enabled = 0 WHERE id = ?`,
        [ruleId]
      );

      const [disabled] = await pool.query(
        `SELECT enabled FROM feishu_auto_reply_rules WHERE id = ?`,
        [ruleId]
      );
      expect(disabled[0].enabled).toBe(0);

      // Enable
      await pool.query(
        `UPDATE feishu_auto_reply_rules SET enabled = 1 WHERE id = ?`,
        [ruleId]
      );

      const [enabled] = await pool.query(
        `SELECT enabled FROM feishu_auto_reply_rules WHERE id = ?`,
        [ruleId]
      );
      expect(enabled[0].enabled).toBe(1);

      await pool.query(`DELETE FROM feishu_auto_reply_rules WHERE id = ?`, [ruleId]);
    });

    it('supports priority ordering', async () => {
      // Create multiple rules with different priorities
      await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled, priority)
         VALUES (?, 'Low Priority', '["keyword"]', 'contains', 'text', 'Low priority response', 1, 3)`,
        [tenantId]
      );
      await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled, priority)
         VALUES (?, 'High Priority', '["keyword"]', 'contains', 'text', 'High priority response', 1, 1)`,
        [tenantId]
      );
      await pool.query(
        `INSERT INTO feishu_auto_reply_rules (tenant_id, name, keywords, match_type, reply_type, reply_content, enabled, priority)
         VALUES (?, 'Medium Priority', '["keyword"]', 'contains', 'text', 'Medium priority response', 1, 2)`,
        [tenantId]
      );

      const [rules] = await pool.query(
        `SELECT name, priority FROM feishu_auto_reply_rules WHERE tenant_id = ? ORDER BY priority ASC`,
        [tenantId]
      );
      expect(rules[0].name).toBe('High Priority');
      expect(rules[0].priority).toBe(1);
      expect(rules[1].name).toBe('Medium Priority');
      expect(rules[1].priority).toBe(2);
      expect(rules[2].name).toBe('Low Priority');
      expect(rules[2].priority).toBe(3);

      await pool.query(`DELETE FROM feishu_auto_reply_rules WHERE tenant_id = ?`, [tenantId]);
    });
  });

  // ========== TEST: Work Calendar Exceptions ==========
  describe('Work Calendar Exceptions', () => {
    it('creates holiday exception', async () => {
      await pool.query(
        `INSERT INTO work_calendar_exceptions (tenant_id, calendar_date, is_workday, label)
         VALUES (?, '2026-05-01', 0, 'Labor Day Holiday')`,
        [tenantId]
      );

      const [exception] = await pool.query(
        `SELECT DATE_FORMAT(calendar_date, '%Y-%m-%d') as formatted_date, is_workday, label FROM work_calendar_exceptions WHERE tenant_id = ?`,
        [tenantId]
      );
      expect(exception[0].formatted_date).toBe('2026-05-01');
      expect(exception[0].is_workday).toBe(0);
      expect(exception[0].label).toBe('Labor Day Holiday');

      await pool.query(`DELETE FROM work_calendar_exceptions WHERE tenant_id = ? AND calendar_date = ?`, [tenantId, '2026-05-01']);
    });

    it('creates workday override for weekend', async () => {
      await pool.query(
        `INSERT INTO work_calendar_exceptions (tenant_id, calendar_date, is_workday, label)
         VALUES (?, '2026-05-09', 1, 'Compensatory workday')`,
        [tenantId]
      );

      const [exception] = await pool.query(
        `SELECT is_workday FROM work_calendar_exceptions WHERE tenant_id = ? AND calendar_date = ?`,
        [tenantId, '2026-05-09']
      );
      expect(exception[0].is_workday).toBe(1);

      await pool.query(`DELETE FROM work_calendar_exceptions WHERE tenant_id = ? AND calendar_date = ?`, [tenantId, '2026-05-09']);
    });
  });
});
