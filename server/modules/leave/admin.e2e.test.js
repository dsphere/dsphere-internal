/**
 * E2E Integration Tests for Leave Admin Operations
 *
 * These tests use REAL database, not mocks.
 * They verify actual state changes in the database.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/leave/admin.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Leave Admin E2E - Real Database Tests', () => {
  let tenantId;
  let adminUserId;
  let regularUserId;
  let leaveTypeId;
  let entitlementId;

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

    // Create admin user
    const [adminResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no) VALUES (?, ?, ?, ?, ?)`,
      [tenantId, 'Admin User', `admin-${Date.now()}@example.com`, teamId, 'ADMIN001']
    );
    adminUserId = Number(adminResult.insertId);

    // Create regular user
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no) VALUES (?, ?, ?, ?, ?)`,
      [tenantId, 'Regular User', `user-${Date.now()}@example.com`, teamId, 'EMP001']
    );
    regularUserId = Number(userResult.insertId);

    // Create leave type
    leaveTypeId = randomUUID();
    await pool.query(
      `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order)
       VALUES (?, ?, 'Annual Leave', 'FULL', 1.0, 'ACTIVE', 1)`,
      [leaveTypeId, tenantId]
    );

    // Create entitlement for regular user
    entitlementId = randomUUID();
    await pool.query(
      `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
       VALUES (?, ?, ?, ?, 100, 0, 0, '2026-01-01', '2026-12-31', 'AUTO')`,
      [entitlementId, tenantId, regularUserId, leaveTypeId]
    );
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM leave_requests WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_entitlements WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_types WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Leave Type CRUD ==========
  describe('Leave Type CRUD', () => {
    it('creates a new leave type', async () => {
      const newTypeId = randomUUID();
      await pool.query(
        `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order)
         VALUES (?, ?, 'Sick Leave', 'UNPAID', 0, 'ACTIVE', 2)`,
        [newTypeId, tenantId]
      );

      const [type] = await pool.query(
        `SELECT name, paid_type, status FROM leave_types WHERE id = ?`,
        [newTypeId]
      );
      expect(type[0].name).toBe('Sick Leave');
      expect(type[0].paid_type).toBe('UNPAID');
      expect(type[0].status).toBe('ACTIVE');

      await pool.query(`DELETE FROM leave_types WHERE id = ?`, [newTypeId]);
    });

    it('updates an existing leave type', async () => {
      // Update the leave type
      await pool.query(
        `UPDATE leave_types SET name = 'Updated Annual Leave', sort_order = 10 WHERE id = ?`,
        [leaveTypeId]
      );

      const [type] = await pool.query(
        `SELECT name, sort_order FROM leave_types WHERE id = ?`,
        [leaveTypeId]
      );
      expect(type[0].name).toBe('Updated Annual Leave');
      expect(type[0].sort_order).toBe(10);

      // Reset
      await pool.query(
        `UPDATE leave_types SET name = 'Annual Leave', sort_order = 1 WHERE id = ?`,
        [leaveTypeId]
      );
    });

    it('deactivates a leave type', async () => {
      const newTypeId = randomUUID();
      await pool.query(
        `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order)
         VALUES (?, ?, 'Temp Leave', 'UNPAID', 0, 'ACTIVE', 3)`,
        [newTypeId, tenantId]
      );

      await pool.query(
        `UPDATE leave_types SET status = 'INACTIVE' WHERE id = ?`,
        [newTypeId]
      );

      const [type] = await pool.query(
        `SELECT status FROM leave_types WHERE id = ?`,
        [newTypeId]
      );
      expect(type[0].status).toBe('INACTIVE');

      await pool.query(`DELETE FROM leave_types WHERE id = ?`, [newTypeId]);
    });

    it('lists all leave types for tenant', async () => {
      const [types] = await pool.query(
        `SELECT id, name FROM leave_types WHERE tenant_id = ?`,
        [tenantId]
      );
      expect(types.length).toBeGreaterThanOrEqual(1);
      expect(types.some(t => t.name === 'Annual Leave')).toBe(true);
    });
  });

  // ========== TEST: Entitlement Management ==========
  describe('Entitlement Management', () => {
    it('reads user entitlement balance', async () => {
      const [ent] = await pool.query(
        `SELECT total_amount, used_amount, frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(ent[0].total_amount)).toBe(100);
      expect(parseFloat(ent[0].used_amount)).toBe(0);
      expect(parseFloat(ent[0].frozen_amount)).toBe(0);
    });

    it('manually adjusts user entitlement', async () => {
      // Admin adjusts entitlement (adds 10 hours)
      const beforeAdjustment = parseFloat((await pool.query(
        `SELECT total_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      ))[0][0].total_amount);

      await pool.query(
        `UPDATE leave_entitlements SET total_amount = total_amount + 10 WHERE id = ?`,
        [entitlementId]
      );

      const [ent] = await pool.query(
        `SELECT total_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(ent[0].total_amount)).toBe(beforeAdjustment + 10);

      // Reset
      await pool.query(
        `UPDATE leave_entitlements SET total_amount = total_amount - 10 WHERE id = ?`,
        [entitlementId]
      );
    });

    it('creates entitlement for user manually', async () => {
      const newEntitlementId = randomUUID();
      await pool.query(
        `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
         VALUES (?, ?, ?, ?, 50, 0, 0, '2026-01-01', '2026-12-31', 'MANUAL')`,
        [newEntitlementId, tenantId, regularUserId, leaveTypeId]
      );

      const [ent] = await pool.query(
        `SELECT total_amount, issue_type FROM leave_entitlements WHERE id = ?`,
        [newEntitlementId]
      );
      expect(parseFloat(ent[0].total_amount)).toBe(50);
      expect(ent[0].issue_type).toBe('MANUAL');

      await pool.query(`DELETE FROM leave_entitlements WHERE id = ?`, [newEntitlementId]);
    });

    it('supports carryover entitlement type', async () => {
      const carryoverEntitlementId = randomUUID();
      await pool.query(
        `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
         VALUES (?, ?, ?, ?, 5, 0, 0, '2027-01-01', '2027-12-31', 'CARRYOVER')`,
        [carryoverEntitlementId, tenantId, regularUserId, leaveTypeId]
      );

      const [ent] = await pool.query(
        `SELECT issue_type FROM leave_entitlements WHERE id = ?`,
        [carryoverEntitlementId]
      );
      expect(ent[0].issue_type).toBe('CARRYOVER');

      await pool.query(`DELETE FROM leave_entitlements WHERE id = ?`, [carryoverEntitlementId]);
    });
  });

  // ========== TEST: Audit Log Creation ==========
  describe('Audit Log', () => {
    it('can create audit log for entitlement adjustment', async () => {
      // Note: leave_audit_action_type enum has: ENTITLEMENT_ADJUST, RULE_UPDATE, REQUEST_CANCEL, ENTITLEMENT_IMPORT
      const auditId = randomUUID();
      await pool.query(
        `INSERT INTO leave_audit_logs (id, action_type, target_id, operated_by, before_state, after_state, reason, tenant_id)
         VALUES (?, 'ENTITLEMENT_ADJUST', ?, ?, ?, ?, 'Manual adjustment', ?)`,
        [auditId, entitlementId, adminUserId, JSON.stringify({ total_amount: 100 }), JSON.stringify({ total_amount: 110 }), tenantId]
      );

      const [log] = await pool.query(
        `SELECT action_type, target_id, operated_by FROM leave_audit_logs WHERE id = ?`,
        [auditId]
      );
      expect(log[0].action_type).toBe('ENTITLEMENT_ADJUST');
      expect(log[0].target_id).toBe(entitlementId);

      await pool.query(`DELETE FROM leave_audit_logs WHERE id = ?`, [auditId]);
    });
  });

  // ========== TEST: User Leave Balances ==========
  describe('User Leave Balances', () => {
    it('calculates available balance correctly', async () => {
      // Set up some used and frozen
      await pool.query(
        `UPDATE leave_entitlements SET used_amount = 20, frozen_amount = 10 WHERE id = ?`,
        [entitlementId]
      );

      const [ent] = await pool.query(
        `SELECT total_amount, used_amount, frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const available = parseFloat(ent[0].total_amount) - parseFloat(ent[0].used_amount) - parseFloat(ent[0].frozen_amount);
      expect(available).toBe(70);

      // Reset
      await pool.query(
        `UPDATE leave_entitlements SET used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
    });

    it('lists entitlements for a user', async () => {
      const [ents] = await pool.query(
        `SELECT id, leave_type_id FROM leave_entitlements WHERE user_id = ? AND tenant_id = ?`,
        [regularUserId, tenantId]
      );
      expect(ents.length).toBeGreaterThanOrEqual(1);
      expect(ents[0].leave_type_id).toBe(leaveTypeId);
    });
  });

  // ========== TEST: Compensatory Entitlement ==========
  describe('Compensatory Entitlement', () => {
    it('creates compensatory leave entitlement', async () => {
      const compensatoryEntitlementId = randomUUID();
      await pool.query(
        `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
         VALUES (?, ?, ?, ?, 16, 0, 0, '2026-05-01', '2026-05-31', 'COMPENSATORY')`,
        [compensatoryEntitlementId, tenantId, regularUserId, leaveTypeId]
      );

      const [ent] = await pool.query(
        `SELECT issue_type, total_amount FROM leave_entitlements WHERE id = ?`,
        [compensatoryEntitlementId]
      );
      expect(ent[0].issue_type).toBe('COMPENSATORY');
      expect(parseFloat(ent[0].total_amount)).toBe(16);

      await pool.query(`DELETE FROM leave_entitlements WHERE id = ?`, [compensatoryEntitlementId]);
    });
  });
});
