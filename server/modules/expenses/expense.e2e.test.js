/**
 * E2E Integration Tests for Expenses Module
 *
 * These tests use REAL database and call REAL service code.
 * They verify actual state changes via the expense service layer.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/expenses/expense.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as expenseService from './expense.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Expenses E2E - Real Service Tests', () => {
  let tenantId;
  let userId;
  let managerUserId;
  let teamId;
  let categoryId;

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

    // Create expense category
    const [catResult] = await pool.query(
      `INSERT INTO expense_categories (tenant_id, name, subcategory, is_active) VALUES (?, 'Travel', 'Transportation', 1)`,
      [tenantId]
    );
    categoryId = catResult.insertId;
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM expense_claims WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM expense_categories WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Create Expense Claim via Service ==========
  describe('Create Expense Claim', () => {
    it('creates expense claim with PENDING status via service', async () => {
      const result = await expenseService.createClaim({
        userId: userId,
        amount: 150.00,
        currency: 'CNY',
        category: 'Travel',
        subcategory: 'Transportation',
        city: 'Beijing',
        date: '2026-05-01',
        description: 'Client visit'
      }, tenantId);

      expect(result.id).toBeDefined();
      expect(result.status).toBe('Pending');

      // Verify in DB
      const [claim] = await pool.query(
        `SELECT user_id, amount, currency, category, subcategory, status FROM expense_claims WHERE id = ?`,
        [result.id]
      );
      expect(Number(claim[0].user_id)).toBe(userId);
      expect(parseFloat(claim[0].amount)).toBe(150.00);
      expect(claim[0].currency).toBe('CNY');
      expect(claim[0].category).toBe('Travel');
      expect(claim[0].status).toBe('Pending');
    });

    it('creates expense claim with attachments via service', async () => {
      const attachments = [
        { fileName: 'receipt1.pdf', url: '/uploads/receipt1.pdf', md5: 'abc123' },
        { fileName: 'receipt2.jpg', url: '/uploads/receipt2.jpg', md5: 'def456' }
      ];

      const result = await expenseService.createClaim({
        userId: userId,
        amount: 80.00,
        currency: 'CNY',
        category: 'Meals',
        subcategory: 'Food',
        date: '2026-05-02',
        description: 'Team dinner',
        attachments
      }, tenantId);

      expect(result.id).toBeDefined();

      // Verify attachments in DB (MySQL JSON auto-parses)
      const [claim] = await pool.query(
        `SELECT attachments FROM expense_claims WHERE id = ?`,
        [result.id]
      );
      const parsedAttachments = claim[0].attachments;
      expect(parsedAttachments.length).toBe(2);
      expect(parsedAttachments[0].md5).toBe('abc123');
    });

    it('rejects claim with invalid date', async () => {
      await expect(
        expenseService.createClaim({
          userId: userId,
          amount: 100,
          category: 'Travel',
          date: 'invalid-date',
          description: 'Test'
        }, tenantId)
      ).rejects.toThrow();
    });

    it('rejects claim with zero amount', async () => {
      await expect(
        expenseService.createClaim({
          userId: userId,
          amount: 0,
          category: 'Travel',
          date: '2026-05-01',
          description: 'Test'
        }, tenantId)
      ).rejects.toThrow();
    });
  });

  // ========== TEST: Expense Claim Status Changes via Service ==========
  describe('Expense Claim Status Changes', () => {
    let claimId;

    beforeEach(async () => {
      const result = await expenseService.createClaim({
        userId: userId,
        amount: 200.00,
        category: 'Travel',
        date: '2026-05-01',
        description: 'Status test'
      }, tenantId);
      claimId = result.id;
    });

    it('updates status from Pending to Approved via service', async () => {
      await expenseService.updateClaim(claimId, { status: 'Approved' }, userId, tenantId);

      const [claim] = await pool.query(
        `SELECT status FROM expense_claims WHERE id = ?`,
        [claimId]
      );
      expect(claim[0].status).toBe('Approved');
    });

    it('updates status from Pending to Rejected via service', async () => {
      await expenseService.updateClaim(claimId, { status: 'Rejected' }, userId, tenantId);

      const [claim] = await pool.query(
        `SELECT status FROM expense_claims WHERE id = ?`,
        [claimId]
      );
      expect(claim[0].status).toBe('Rejected');
    });

    it('rejects status update with invalid status', async () => {
      await expect(
        expenseService.updateClaim(claimId, { status: 'InvalidStatus' }, userId, tenantId)
      ).rejects.toThrow();
    });
  });

  // ========== TEST: Get Claims via Service ==========
  describe('Get Claims', () => {
    it('retrieves claims for a user', async () => {
      // Create a claim first
      await expenseService.createClaim({
        userId: userId,
        amount: 250.00,
        category: 'Travel',
        date: '2026-05-01',
        description: 'Get test'
      }, tenantId);

      const result = await expenseService.getClaims(userId, 'Employee', null, {}, tenantId);

      expect(result.data.length).toBeGreaterThan(0);
      expect(result.pagination).toBeDefined();
    });

    it('filters claims by status', async () => {
      const result = await expenseService.getClaims(userId, 'Employee', 'Pending', {}, tenantId);

      for (const claim of result.data) {
        expect(claim.status).toBe('Pending');
      }
    });
  });

  // ========== TEST: Expense Categories via Service ==========
  describe('Expense Categories', () => {
    it('creates expense category via service', async () => {
      const uniqueName = `Meals-${Date.now()}`;
      const result = await expenseService.createCategory(uniqueName, 'Business Meals', tenantId);

      expect(result.id).toBeDefined();
      expect(result.name).toBe(uniqueName);

      // Verify in DB
      const [cat] = await pool.query(
        `SELECT name, subcategory, is_active FROM expense_categories WHERE id = ?`,
        [result.id]
      );
      expect(cat[0].name).toBe(uniqueName);
      expect(cat[0].subcategory).toBe('Business Meals');
    });

    it('retrieves categories via service', async () => {
      const result = await expenseService.getCategories(tenantId);

      expect(result.length).toBeGreaterThan(0);
    });
  });

  // ========== TEST: Expense Limits via Service ==========
  describe('Expense Limits', () => {
    it('creates role-based expense limit via service', async () => {
      await expenseService.saveLimit({
        role: 'Employee',
        categoryId: categoryId,
        amount: 5000.00,
        currency: 'CNY'
      }, tenantId);

      // Verify in DB
      const [limits] = await pool.query(
        `SELECT role, amount, currency FROM expense_limits WHERE role = 'Employee' AND category_id = ?`,
        [categoryId]
      );
      expect(limits.length).toBeGreaterThan(0);
      expect(limits[0].role).toBe('Employee');
      expect(parseFloat(limits[0].amount)).toBe(5000.00);
      expect(limits[0].currency).toBe('CNY');
    });

    it('retrieves limits via service', async () => {
      const result = await expenseService.getLimits(tenantId);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  // ========== TEST: Multi-Currency ==========
  describe('Multi-Currency Support', () => {
    it('handles USD expenses via service', async () => {
      const result = await expenseService.createClaim({
        userId: userId,
        amount: 50.00,
        currency: 'USD',
        category: 'Travel',
        date: '2026-05-01',
        description: 'USD expense'
      }, tenantId);

      expect(result.currency).toBe('USD');
      expect(parseFloat(result.amount)).toBe(50.00);

      // Verify in DB
      const [claim] = await pool.query(
        `SELECT amount, currency FROM expense_claims WHERE id = ?`,
        [result.id]
      );
      expect(parseFloat(claim[0].amount)).toBe(50.00);
      expect(claim[0].currency).toBe('USD');
    });
  });
});
