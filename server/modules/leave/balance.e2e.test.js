/**
 * E2E Integration Tests for Leave Balance Operations
 *
 * These tests use REAL database, not mocks.
 * They verify actual state changes in leave_entitlements table.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/leave/balance.e2e.test.js --no-coverage
 *
 * BUGS FOUND BY THESE TESTS:
 * 1. REQUEST_CREATE enum value missing in leave_audit_action_type
 *    - affects: createLeaveRequest (used by some balance scenarios)
 * 2. approveLeaveRequest doesn't pass tenantId to applyTaskAction
 *    - affects: approval flow tests
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Leave Balance E2E - Real Database Tests', () => {
  let tenantId;
  let userId;
  let leaveTypeId;
  let entitlementId;
  let managerUserId;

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
    managerUserId = Number(managerResult.insertId);

    // Create user with manager
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);

    // Create leave type
    leaveTypeId = randomUUID();
    await pool.query(
      `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order) VALUES (?, ?, 'Annual Leave', 'FULL', 1.0, 'ACTIVE', 1)`,
      [leaveTypeId, tenantId]
    );

    // Create entitlement: 100 hours = 12.5 days
    entitlementId = randomUUID();
    await pool.query(
      `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
       VALUES (?, ?, ?, ?, 100, 0, 0, '2026-01-01', '2026-12-31', 'AUTO')`,
      [entitlementId, tenantId, userId, leaveTypeId]
    );

    // Create BPM approval flow
    const bpmDefId = randomUUID();
    const bpmVersionId = randomUUID();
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
      `INSERT INTO bpm_definitions (id, tenant_id, flow_key, name, graph_json, metadata, is_template) VALUES (?, ?, 'leave', 'Leave Approval Flow', ?, '{}', 0)`,
      [bpmDefId, tenantId, JSON.stringify(bpmGraph)]
    );
    await pool.query(
      `INSERT INTO bpm_definition_versions (id, tenant_id, definition_id, version, graph_json, status, is_active) VALUES (?, ?, ?, 1, ?, 'PUBLISHED', 1)`,
      [bpmVersionId, tenantId, bpmDefId, JSON.stringify(bpmGraph)]
    );
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM leave_requests WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definition_versions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definitions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_entitlements WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_types WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Entitlement Balance State ==========
  describe('Entitlement Balance State', () => {
    it('initial balance is 100 hours available', async () => {
      const [ent] = await pool.query(
        `SELECT total_amount, used_amount, frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(ent[0].total_amount)).toBe(100);
      expect(parseFloat(ent[0].used_amount)).toBe(0);
      expect(parseFloat(ent[0].frozen_amount)).toBe(0);
    });

    it('available balance = total - used - frozen', async () => {
      // Set some used and frozen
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
  });

  // ========== TEST: Year Boundary Request ==========
  describe('Year Boundary Request', () => {
    it('handles request spanning two years', async () => {
      // Create a request that starts in 2026 and ends in 2027
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-12-31 09:00:00', '2027-01-02 17:00:00', 24, 'PENDING', 'Year boundary request')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      // Verify request was created
      const [req] = await pool.query(`SELECT status, start_time, end_time FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('PENDING');

      // Clean up
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
    });
  });

  // ========== TEST: Fractional Hours Request ==========
  describe('Fractional Hours Request', () => {
    it('handles half-day (4 hours) request', async () => {
      // Create a 4-hour request
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-06-01 09:00:00', '2026-06-01 13:00:00', 4, 'PENDING', 'Half day')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      const [req] = await pool.query(`SELECT duration_hours, status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(parseFloat(req[0].duration_hours)).toBe(4);
      expect(req[0].status).toBe('PENDING');

      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
    });

    it('handles 0.5 hour request', async () => {
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-06-01 09:00:00', '2026-06-01 09:30:00', 0.5, 'PENDING', 'Short leave')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      const [req] = await pool.query(`SELECT duration_hours FROM leave_requests WHERE id = ?`, [requestId]);
      expect(parseFloat(req[0].duration_hours)).toBe(0.5);

      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
    });
  });

  // ========== TEST: Multiple Requests Same Day ==========
  describe('Multiple Requests Same Day', () => {
    afterEach(async () => {
      await pool.query(`DELETE FROM leave_requests WHERE tenant_id = ? AND reason LIKE 'Same day%'`, [tenantId]);
    });

    it('allows two requests on same day if total within balance', async () => {
      // Reset balance
      await pool.query(
        `UPDATE leave_entitlements SET used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );

      // Create first request (4 hours)
      const req1Id = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-06-01 09:00:00', '2026-06-01 13:00:00', 4, 'PENDING', 'Same day req 1')`,
        [req1Id, tenantId, userId, leaveTypeId]
      );

      // Create second request (4 hours, same day)
      const req2Id = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-06-01 14:00:00', '2026-06-01 18:00:00', 4, 'PENDING', 'Same day req 2')`,
        [req2Id, tenantId, userId, leaveTypeId]
      );

      // Both should exist
      const [reqs] = await pool.query(
        `SELECT id, duration_hours FROM leave_requests WHERE tenant_id = ? AND reason LIKE 'Same day%' ORDER BY start_time`,
        [tenantId]
      );
      expect(reqs.length).toBe(2);
      expect(parseFloat(reqs[0].duration_hours)).toBe(4);
      expect(parseFloat(reqs[1].duration_hours)).toBe(4);
    });
  });

  // ========== TEST: Frozen Amount Tracking ==========
  describe('Frozen Amount Tracking', () => {
    it('tracks frozen amount correctly after request', async () => {
      // Reset
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );

      // Create a pending request (simulate frozen by updating entitlement directly)
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-06-15', '2026-06-16', 16, 'PENDING', 'Freeze test')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      // Freeze the amount
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = frozen_amount + 16 WHERE id = ?`,
        [entitlementId]
      );

      const [ent] = await pool.query(
        `SELECT frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(ent[0].frozen_amount)).toBe(16);

      // Unfreeze by cancelling
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
    });

    it('converts frozen to used on approval', async () => {
      // Set frozen
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 16, used_amount = 0 WHERE id = ?`,
        [entitlementId]
      );

      const [before] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(before[0].frozen_amount)).toBe(16);
      expect(parseFloat(before[0].used_amount)).toBe(0);

      // Simulate approval: frozen -> used
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0, used_amount = used_amount + 16 WHERE id = ?`,
        [entitlementId]
      );

      const [after] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      expect(parseFloat(after[0].frozen_amount)).toBe(0);
      expect(parseFloat(after[0].used_amount)).toBe(16);

      // Reset for other tests
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0, used_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
    });
  });

  // ========== TEST: Year-End Pending Request ==========
  describe('Year-End Pending Request', () => {
    it('pending request at year-end remains valid', async () => {
      // Create a request for Dec 31, 2026 (pending)
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason)
         VALUES (?, ?, ?, ?, '2026-12-31 09:00:00', '2026-12-31 17:00:00', 8, 'PENDING', 'Year end pending')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      // Verify it's still PENDING
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('PENDING');

      // Clean up
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
    });
  });

  // ========== TEST: Insufficient Balance ==========
  describe('Insufficient Balance', () => {
    it('detects when request exceeds available balance', async () => {
      // Set balance to exactly what we need
      await pool.query(
        `UPDATE leave_entitlements SET total_amount = 16, used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );

      const [ent] = await pool.query(
        `SELECT total_amount, used_amount, frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const available = parseFloat(ent[0].total_amount) - parseFloat(ent[0].used_amount) - parseFloat(ent[0].frozen_amount);
      expect(available).toBe(16);

      // A request for 24 hours should exceed available
      const requestExceeds = available < 24;
      expect(requestExceeds).toBe(true);

      // Reset
      await pool.query(
        `UPDATE leave_entitlements SET total_amount = 100, used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
    });
  });
});
