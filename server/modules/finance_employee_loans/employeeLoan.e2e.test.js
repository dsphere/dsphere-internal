/**
 * E2E Integration Tests for Finance Employee Loans Module
 *
 * These tests use REAL database and call REAL service code.
 * They verify actual state changes via the employee loan service layer.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/finance_employee_loans/employeeLoan.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as loanService from './employeeLoan.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Finance Employee Loans E2E - Real Service Tests', () => {
  let tenantId;
  let userId;
  let managerUserId;
  let teamId;
  let counterpartyEntityId;
  let counterpartyAccountId;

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

    // Create counterparty entity (required for loan advances)
    const [entityResult] = await pool.query(
      `INSERT INTO counterparty_entities (tenant_id, entity_type, name, remark, created_by_user_id) VALUES (?, 'company', 'Test Counterparty', 'For testing', ?)`,
      [tenantId, userId]
    );
    counterpartyEntityId = Number(entityResult.insertId);

    // Create counterparty account
    const [accountResult] = await pool.query(
      `INSERT INTO counterparty_accounts (tenant_id, counterparty_entity_id, account_type, is_default, account_holder, bank_name, account_number) VALUES (?, ?, 'bank', 1, 'Test User', 'Test Bank', '1234567890')`,
      [tenantId, counterpartyEntityId]
    );
    counterpartyAccountId = Number(accountResult.insertId);
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM employee_loan_writeoff_allocations WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM employee_loan_advance_approvals WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM employee_loan_advances WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM employee_loan_writeoff_approvals WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM employee_loan_writeoffs WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_task_actions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_tasks WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_instances WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM counterparty_accounts WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM counterparty_entities WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: List Advances via Service ==========
  describe('List Advances', () => {
    it('retrieves advances for a user via service', async () => {
      const result = await loanService.listAdvances({}, userId, 'Employee', tenantId);

      expect(Array.isArray(result)).toBe(true);
    });

    it('filters advances by status via service', async () => {
      const result = await loanService.listAdvances({ status: 'draft' }, userId, 'Employee', tenantId);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  // ========== TEST: Create Advance via Service ==========
  describe('Create Advance', () => {
    it('creates loan advance via service', async () => {
      const result = await loanService.createAdvance({
        amount: 5000.00,
        currency: 'CNY',
        purpose: 'Business travel advance',
        repaymentNote: 'Repay within 30 days',
        counterpartyEntityId: counterpartyEntityId,
        counterpartyAccountId: counterpartyAccountId
      }, userId, tenantId);

      expect(result.id).toBeDefined();
      expect(result.status).toBe('draft');

      // Verify in DB
      const [advance] = await pool.query(
        `SELECT amount, currency, purpose, need_writeoff, status FROM employee_loan_advances WHERE id = ?`,
        [result.id]
      );
      expect(parseFloat(advance[0].amount)).toBe(5000.00);
      expect(advance[0].currency).toBe('CNY');
      expect(advance[0].purpose).toBe('Business travel advance');
      expect(advance[0].status).toBe('draft');

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [result.id]);
    });

    it('creates advance with USD currency via service', async () => {
      const result = await loanService.createAdvance({
        amount: 1000.00,
        currency: 'USD',
        purpose: 'International travel',
        counterpartyEntityId: counterpartyEntityId,
        counterpartyAccountId: counterpartyAccountId
      }, userId, tenantId);

      expect(result.currency).toBe('USD');

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [result.id]);
    });

    it('creates advance without counterparty (validation happens at submit)', async () => {
      // Counterparty is optional at creation, validated at submit time
      const result = await loanService.createAdvance({
        amount: 1000.00,
        currency: 'CNY',
        purpose: 'Test without counterparty'
        // No counterpartyEntityId or counterpartyAccountId
      }, userId, tenantId);

      expect(result.id).toBeDefined();
      expect(result.status).toBe('draft');

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [result.id]);
    });
  });

  // ========== TEST: Get Advance by ID via Service ==========
  describe('Get Advance By ID', () => {
    it('retrieves advance by id via service', async () => {
      const created = await loanService.createAdvance({
        amount: 3000.00,
        currency: 'CNY',
        purpose: 'Equipment purchase',
        counterpartyEntityId: counterpartyEntityId,
        counterpartyAccountId: counterpartyAccountId
      }, userId, tenantId);

      const result = await loanService.getAdvanceById(created.id, userId, 'Employee', tenantId);

      expect(result).toBeDefined();
      expect(parseFloat(result.amount)).toBe(3000.00);

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [created.id]);
    });
  });

  // ========== TEST: Update Advance via Service ==========
  describe('Update Advance', () => {
    it('updates advance amount via service', async () => {
      const created = await loanService.createAdvance({
        amount: 2000.00,
        currency: 'CNY',
        purpose: 'Original purpose',
        counterpartyEntityId: counterpartyEntityId,
        counterpartyAccountId: counterpartyAccountId
      }, userId, tenantId);

      const result = await loanService.updateAdvance(
        created.id,
        { amount: 2500.00 },
        userId,
        null,
        tenantId
      );

      expect(parseFloat(result.amount)).toBe(2500.00);

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [created.id]);
    });

    it('rejects update by non-owner', async () => {
      const created = await loanService.createAdvance({
        amount: 2000.00,
        currency: 'CNY',
        purpose: 'Test',
        counterpartyEntityId: counterpartyEntityId,
        counterpartyAccountId: counterpartyAccountId
      }, userId, tenantId);

      await expect(
        loanService.updateAdvance(created.id, { amount: 3000.00 }, managerUserId, null, tenantId)
      ).rejects.toThrow();

      // Clean up
      await pool.query(`DELETE FROM employee_loan_advances WHERE id = ?`, [created.id]);
    });
  });

  // ========== TEST: Create Writeoff via Service ==========
  describe('Create Writeoff', () => {
    it('creates writeoff via service', async () => {
      const result = await loanService.createWriteoff({
        totalAmount: 5000.00,
        currency: 'CNY',
        description: 'Loan repayment'
      }, userId, tenantId);

      expect(result.id).toBeDefined();
      expect(result.status).toBe('draft');

      // Verify in DB
      const [writeoff] = await pool.query(
        `SELECT total_amount, status FROM employee_loan_writeoffs WHERE id = ?`,
        [result.id]
      );
      expect(parseFloat(writeoff[0].total_amount)).toBe(5000.00);
      expect(writeoff[0].status).toBe('draft');

      // Clean up
      await pool.query(`DELETE FROM employee_loan_writeoffs WHERE id = ?`, [result.id]);
    });

    it('rejects writeoff with invalid amount', async () => {
      await expect(
        loanService.createWriteoff({
          totalAmount: -100,
          currency: 'CNY',
          description: 'Invalid'
        }, userId, tenantId)
      ).rejects.toThrow();
    });
  });

  // ========== TEST: List Writeoffs via Service ==========
  describe('List Writeoffs', () => {
    it('retrieves writeoffs via service', async () => {
      const result = await loanService.listWriteoffs({}, userId, 'Employee', tenantId);

      expect(Array.isArray(result)).toBe(true);
    });
  });
});
