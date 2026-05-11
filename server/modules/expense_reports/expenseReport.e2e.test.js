/**
 * E2E Integration Tests for Expense Reports
 *
 * These tests use REAL database and call REAL service code.
 * They verify actual state changes via the expense report service layer.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/expense_reports/expenseReport.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as expenseReportService from './expenseReport.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Expense Report E2E - Real Service Tests', () => {
  let tenantId;
  let userId;
  let managerUserId;
  let teamId;
  let bpmDefId;
  let bpmVersionId;
  let invoiceIds;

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
    teamId = teamResult.insertId;

    // Create manager user
    const [managerResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Manager', `manager-${Date.now()}@example.com`, teamId, 'MGR001', null]
    );
    managerUserId = Number(managerResult.insertId);

    // Create regular user with manager
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);

    // Create BPM approval flow for expenses
    bpmDefId = randomUUID();
    bpmVersionId = randomUUID();
    const bpmGraph = {
      nodes: [
        { id: 'start', type: 'start', label: 'Start', position: { x: 50, y: 200 } },
        { id: 'step-0', type: 'supervisor_task', label: 'Supervisor', config: { maxDepth: 10, skipSelf: true, taskName: 'Supervisor Approval', allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'] }, position: { x: 200, y: 200 } },
        { id: 'end-approved', type: 'end', label: 'Approved', config: { resultStatus: 'APPROVED' }, position: { x: 350, y: 200 } }
      ],
      edges: [
        { id: 'start-to-step-0', type: 'sequence', sourceNodeId: 'start', targetNodeId: 'step-0' },
        { id: 'step-0-to-end', type: 'sequence', sourceNodeId: 'step-0', targetNodeId: 'end-approved' }
      ]
    };
    await pool.query(
      `INSERT INTO bpm_definitions (id, tenant_id, flow_key, name, graph_json, metadata, is_template) VALUES (?, ?, 'expense', 'Expense Approval Flow', ?, '{}', 0)`,
      [bpmDefId, tenantId, JSON.stringify(bpmGraph)]
    );
    await pool.query(
      `INSERT INTO bpm_definition_versions (id, tenant_id, definition_id, version, graph_json, status, is_active) VALUES (?, ?, ?, 1, ?, 'PUBLISHED', 1)`,
      [bpmVersionId, tenantId, bpmDefId, JSON.stringify(bpmGraph)]
    );

    // Create invoices for testing - using direct SQL since invoice service needs specific setup
    const inv1Num = `INV-${Date.now()}-1`;
    const inv2Num = `INV-${Date.now()}-2`;
    invoiceIds = [];

    const [inv1] = await pool.query(
      `INSERT INTO invoices (tenant_id, user_id, invoice_number, file_name, file_path, amount, invoice_date, seller, is_used)
       VALUES (?, ?, ?, 'invoice1.pdf', '/invoices/invoice1.pdf', 100.00, '2026-05-01', 'Acme Corp', 0)`,
      [tenantId, userId, inv1Num]
    );
    invoiceIds.push(Number(inv1.insertId));

    const [inv2] = await pool.query(
      `INSERT INTO invoices (tenant_id, user_id, invoice_number, file_name, file_path, amount, invoice_date, seller, is_used)
       VALUES (?, ?, ?, 'invoice2.pdf', '/invoices/invoice2.pdf', 200.00, '2026-05-01', 'Beta Corp', 0)`,
      [tenantId, userId, inv2Num]
    );
    invoiceIds.push(Number(inv2.insertId));
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM expense_report_items WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM expense_reports WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM invoices WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_tasks WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_instances WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definition_versions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definitions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Get Reports via Service ==========
  describe('Get Reports', () => {
    it('retrieves reports for a user via service', async () => {
      const result = await expenseReportService.getReports(userId, 'Employee', {}, tenantId);

      expect(result.data).toBeDefined();
      expect(result.pagination).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('filters reports by tab via service', async () => {
      const result = await expenseReportService.getReports(userId, 'Employee', { tab: 'my' }, tenantId);

      expect(result.data).toBeDefined();
    });
  });

  // ========== TEST: Create Expense Report via Service ==========
  describe('Create Expense Report', () => {
    it('creates expense report with invoices via service', async () => {
      const result = await expenseReportService.createReport(
        userId,
        'Test User',
        {
          title: 'Business Trip Report',
          description: 'Travel to client site',
          invoiceIds: invoiceIds
        },
        tenantId
      );

      expect(result.id).toBeDefined();
      expect(result.title).toBe('Business Trip Report');
      expect(result.status).toBe('Draft');

      // Verify in DB
      const [report] = await pool.query(
        `SELECT title, total_amount, status FROM expense_reports WHERE id = ?`,
        [result.id]
      );
      expect(report[0].title).toBe('Business Trip Report');
      expect(parseFloat(report[0].total_amount)).toBe(300.00); // 100 + 200
      expect(report[0].status).toBe('Draft');

      // Verify items were created
      const [items] = await pool.query(
        `SELECT amount FROM expense_report_items WHERE report_id = ?`,
        [result.id]
      );
      expect(items.length).toBe(2);

      // Verify invoices are marked as used
      for (const invId of invoiceIds) {
        const [inv] = await pool.query(`SELECT is_used FROM invoices WHERE id = ?`, [invId]);
        expect(inv[0].is_used).toBe(1);
      }

      // Clean up
      await pool.query(`DELETE FROM expense_report_items WHERE report_id = ?`, [result.id]);
      await pool.query(`DELETE FROM expense_reports WHERE id = ?`, [result.id]);
      // Reset invoice used status
      await pool.query(`UPDATE invoices SET is_used = 0 WHERE id IN (?, ?)`, invoiceIds);
    });

    it('rejects report without invoices via service', async () => {
      await expect(
        expenseReportService.createReport(
          userId,
          'Test User',
          {
            title: 'Empty Report',
            description: 'No items'
            // No invoiceIds
          },
          tenantId
        )
      ).rejects.toThrow();
    });
  });

  // ========== TEST: Get Report Claims via Service ==========
  describe('Get Report Claims', () => {
    it('retrieves claims for a report via service', async () => {
      // First create a report
      const report = await expenseReportService.createReport(
        userId,
        'Test User',
        {
          title: 'Claims Test Report',
          invoiceIds: [invoiceIds[0]]
        },
        tenantId
      );

      const result = await expenseReportService.getReportClaims(report.id, userId, 'Employee', false, tenantId);

      expect(Array.isArray(result)).toBe(true);

      // Clean up
      await pool.query(`DELETE FROM expense_report_items WHERE report_id = ?`, [report.id]);
      await pool.query(`DELETE FROM expense_reports WHERE id = ?`, [report.id]);
      await pool.query(`UPDATE invoices SET is_used = 0 WHERE id = ?`, [invoiceIds[0]]);
    });
  });

  // ========== TEST: Report Status Transitions ==========
  describe('Report Status Transitions', () => {
    let reportId;

    beforeEach(async () => {
      const report = await expenseReportService.createReport(
        userId,
        'Test User',
        {
          title: 'Status Test Report',
          invoiceIds: [invoiceIds[0]]
        },
        tenantId
      );
      reportId = report.id;
    });

    afterEach(async () => {
      await pool.query(`DELETE FROM expense_report_items WHERE report_id = ?`, [reportId]);
      await pool.query(`DELETE FROM expense_reports WHERE id = ?`, [reportId]);
      await pool.query(`UPDATE invoices SET is_used = 0 WHERE id = ?`, [invoiceIds[0]]);
    });

    it('updates report via service', async () => {
      await expenseReportService.updateReport(
        reportId,
        userId,
        { title: 'Updated Title', description: 'Updated desc' },
        tenantId
      );

      const [report] = await pool.query(
        `SELECT title, description FROM expense_reports WHERE id = ?`,
        [reportId]
      );
      expect(report[0].title).toBe('Updated Title');
      expect(report[0].description).toBe('Updated desc');
    });
  });

  // ========== TEST: Submit Report via Service ==========
  describe('Submit Report', () => {
    let reportId;

    beforeEach(async () => {
      const report = await expenseReportService.createReport(
        userId,
        'Test User',
        {
          title: 'Submit Test Report',
          invoiceIds: [invoiceIds[0]]
        },
        tenantId
      );
      reportId = report.id;
    });

    afterEach(async () => {
      await pool.query(`DELETE FROM expense_report_items WHERE report_id = ?`, [reportId]);
      await pool.query(`DELETE FROM expense_reports WHERE id = ?`, [reportId]);
      await pool.query(`UPDATE invoices SET is_used = 0 WHERE id = ?`, [invoiceIds[0]]);
    });

    it('submits report for approval via service', async () => {
      await expenseReportService.submitReport(reportId, userId, 'Test User', tenantId);

      const [report] = await pool.query(
        `SELECT status, approval_stage FROM expense_reports WHERE id = ?`,
        [reportId]
      );
      expect(report[0].status).toBe('Submitted');
    });
  });

  // ========== TEST: Delete Report via Service ==========
  describe('Delete Report', () => {
    it('deletes report via service', async () => {
      // Create a report
      const report = await expenseReportService.createReport(
        userId,
        'Test User',
        {
          title: 'Delete Test Report',
          invoiceIds: [invoiceIds[1]]
        },
        tenantId
      );

      // Delete via service
      await expenseReportService.deleteReport(report.id, userId, tenantId);

      // Verify deleted
      const [deleted] = await pool.query(
        `SELECT id FROM expense_reports WHERE id = ?`,
        [report.id]
      );
      expect(deleted.length).toBe(0);

      // Reset invoice
      await pool.query(`UPDATE invoices SET is_used = 0 WHERE id = ?`, [invoiceIds[1]]);
    });
  });
});
