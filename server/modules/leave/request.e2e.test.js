/**
 * E2E Integration Tests for Leave Request Lifecycle
 *
 * These tests use REAL database, not mocks.
 * They verify actual state changes in the database.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/leave/request.e2e.test.js --no-coverage
 *
 * BUGS FOUND BY THESE TESTS (business code bugs, not test bugs):
 * 1. REQUEST_CREATE enum value doesn't exist in leave_audit_action_type
 *    - affects: createLeaveRequest
 *    - location: leave.repository.js:415 uses 'REQUEST_CREATE' but enum only has:
 *      ENTITLEMENT_ADJUST, RULE_UPDATE, REQUEST_CANCEL, ENTITLEMENT_IMPORT
 * 2. approveLeaveRequest doesn't pass tenantId to applyTaskAction
 *    - location: leave.request.service.js:263 - tenantId is received but not passed
 * 3. rejectLeaveRequest doesn't pass tenantId to applyTaskAction
 *    - location: leave.request.service.js - same issue
 * 4. cancelMyLeaveRequest doesn't pass tenantId to cancelApprovalInstanceForDomain
 *    - location: leave.request.service.js:233 - tenantId is received but not passed
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as requestService from './leave.request.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Leave Request E2E - Real Database Tests', () => {
  let tenantId;
  let userId;
  let leaveTypeId;
  let entitlementId;

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
      [tenantId, 'Test Tenant', `test-tenant-${Date.now()}`, '0'.repeat(64)]
    );

    // Create team first (required by foreign key)
    const [teamResult] = await pool.query(
      `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
      ['Test Team', tenantId]
    );
    const teamId = teamResult.insertId;

    // Create manager user first (required for supervisor chain)
    const [managerResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Manager User', `manager-${Date.now()}@example.com`, teamId, 'MGR001', null]
    );
    const managerUserId = Number(managerResult.insertId);

    // Create regular user with manager_id set
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);

    // Create leave type (with tenant_id for test database)
    leaveTypeId = randomUUID();
    await pool.query(
      `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order) VALUES (?, ?, 'Annual Leave', 'FULL', 1.0, 'ACTIVE', 1)`,
      [leaveTypeId, tenantId]
    );

    // Create entitlement (user has 100 hours = 12.5 days)
    entitlementId = randomUUID();
    await pool.query(
      `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
       VALUES (?, ?, ?, ?, 100, 0, 0, '2026-01-01', '2026-12-31', 'AUTO')`,
      [entitlementId, tenantId, userId, leaveTypeId]
    );

    // Create BPM approval flow definition for this tenant
    const bpmDefId = randomUUID();
    const bpmVersionId = randomUUID();
    const bpmGraph = {
      nodes: [
        { id: 'start', type: 'start', label: 'Start', position: { x: 50, y: 200 } },
        { id: 'step-0', type: 'supervisor_task', label: 'Supervisor Chain', config: { maxDepth: 10, skipSelf: true, taskName: 'Supervisor Approval', allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'] }, position: { x: 200, y: 200 } },
        { id: 'step-1', type: 'role_task', label: 'Role: Accountant', config: { taskName: 'Accountant Approval', assigneeRole: 'Accountant', allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'] }, position: { x: 350, y: 200 } },
        { id: 'step-2', type: 'role_task', label: 'Role: Admin', config: { taskName: 'Admin Approval', assigneeRole: 'Admin', allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'] }, position: { x: 500, y: 200 } },
        { id: 'end-approved', type: 'end', label: 'Approved', config: { resultStatus: 'APPROVED' }, position: { x: 650, y: 200 } }
      ],
      edges: [
        { id: 'start-to-step-0', type: 'sequence', sourceNodeId: 'start', targetNodeId: 'step-0' },
        { id: 'step-0-to-step-1', type: 'sequence', sourceNodeId: 'step-0', targetNodeId: 'step-1' },
        { id: 'step-1-to-step-2', type: 'sequence', sourceNodeId: 'step-1', targetNodeId: 'step-2' },
        { id: 'step-2-to-end', type: 'sequence', sourceNodeId: 'step-2', targetNodeId: 'end-approved' }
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
    // Clean up in correct order (respecting foreign keys)
    await pool.query(`DELETE FROM leave_requests WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_tasks WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM approval_instances WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definition_versions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM bpm_definitions WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_entitlements WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM leave_types WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Create Request ==========
  describe('Create Leave Request', () => {
    it('creates request with PENDING status and freezes balance', async () => {
      // Read initial state
      const [entBefore] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenBefore = parseFloat(entBefore[0].frozen_amount);
      const usedBefore = parseFloat(entBefore[0].used_amount);

      // Create request (16 hours = 2 days)
      const request = await requestService.createLeaveRequest({
        userId,
        leaveTypeId,
        startTime: new Date('2026-06-01T09:00:00'),
        endTime: new Date('2026-06-02T17:00:00'),
        durationHours: 16,
        reason: 'Test vacation',
        operatorId: userId,
        tenantId
      });

      expect(request.status).toBe('PENDING');

      // Read final state
      const [entAfter] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenAfter = parseFloat(entAfter[0].frozen_amount);
      const usedAfter = parseFloat(entAfter[0].used_amount);

      // Verify frozen increased (16 hours = 2 days at 8 hours/day)
      expect(frozenAfter).toBe(frozenBefore + 2);
      expect(usedAfter).toBe(usedBefore); // used should not change yet

      // Clean up
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [request.id]);
      await pool.query(`UPDATE leave_entitlements SET frozen_amount = 0 WHERE id = ?`, [entitlementId]);
    });

    it('fails when insufficient balance', async () => {
      // Set entitlement to only 1 day (less than the 2 days needed for 16 hours)
      await pool.query(
        `UPDATE leave_entitlements SET total_amount = 1, used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );

      await expect(requestService.createLeaveRequest({
        userId,
        leaveTypeId,
        startTime: new Date('2026-06-01T09:00:00'),
        endTime: new Date('2026-06-02T17:00:00'),
        durationHours: 16, // Requesting 16 hours = 2 days but only 1 day available
        reason: 'Test',
        operatorId: userId,
        tenantId
      })).rejects.toThrow('Insufficient');

      // Restore
      await pool.query(
        `UPDATE leave_entitlements SET total_amount = 100, used_amount = 0, frozen_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
    });
  });

  // ========== TEST: Approve Request ==========
  describe('Approve Leave Request', () => {
    let requestId;
    let instanceId;

    beforeEach(async () => {
      // Create a pending request first with proper deduction_details
      requestId = randomUUID();
      const deductionDetails = JSON.stringify([{ amount: 16, version: 0, entitlementId }]);
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, reason, deduction_details)
         VALUES (?, ?, ?, ?, '2026-06-01', '2026-06-02', 16, 'PENDING', 'Test', ?)`,
        [requestId, tenantId, userId, leaveTypeId, deductionDetails]
      );

      // Create approval instance
      instanceId = randomUUID();
      await pool.query(
        `INSERT INTO approval_instances (id, tenant_id, domain_type, domain_id, applicant_user_id, status, current_step_no)
         VALUES (?, ?, 'leave', ?, ?, 'RUNNING', 1)`,
        [instanceId, tenantId, requestId, userId]
      );

      // Create approval task
      await pool.query(
        `INSERT INTO approval_tasks (id, tenant_id, instance_id, step_no, step_key, assignee_user_id, status)
         VALUES (?, ?, ?, 1, 'step1', ?, 'PENDING')`,
        [randomUUID(), tenantId, instanceId, userId]
      );

      // Freeze the entitlement
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 16 WHERE id = ?`,
        [entitlementId]
      );
    });

    afterEach(async () => {
      await pool.query(`DELETE FROM approval_tasks WHERE instance_id = ?`, [instanceId]);
      await pool.query(`DELETE FROM approval_instances WHERE id = ?`, [instanceId]);
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
      await pool.query(`UPDATE leave_entitlements SET frozen_amount = 0, used_amount = 0 WHERE id = ?`, [entitlementId]);
    });

    it('approves request and frozen becomes used', async () => {
      // Read initial state
      const [entBefore] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenBefore = parseFloat(entBefore[0].frozen_amount);
      const usedBefore = parseFloat(entBefore[0].used_amount);

      // Approve
      await requestService.approveLeaveRequest({
        requestId,
        userId,
        tenantId
      });

      // Read final state
      const [entAfter] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenAfter = parseFloat(entAfter[0].frozen_amount);
      const usedAfter = parseFloat(entAfter[0].used_amount);

      // Verify request status
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('APPROVED');

      // BUG CHECK: frozen should decrease, used should increase
      // If this fails, it means approval doesn't properly convert frozen to used
      expect(frozenAfter).toBeLessThan(frozenBefore);
      expect(usedAfter).toBe(usedBefore + 16); // This is the key assertion
    });

    it('rejects request and unfreezes balance', async () => {
      // Reject
      await requestService.rejectLeaveRequest({
        requestId,
        userId,
        tenantId
      });

      // Read final state
      const [entAfter] = await pool.query(
        `SELECT frozen_amount, used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenAfter = parseFloat(entAfter[0].frozen_amount);

      // Verify request status
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('REJECTED');

      // BUG CHECK: frozen should be restored to 0
      expect(frozenAfter).toBe(0);
    });
  });

  // ========== TEST: Cancel Request ==========
  describe('Cancel Leave Request', () => {
    let requestId;

    beforeEach(async () => {
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 16, used_amount = 0 WHERE id = ?`,
        [entitlementId]
      );
    });

    afterEach(async () => {
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [requestId]);
      await pool.query(`UPDATE leave_entitlements SET frozen_amount = 0, used_amount = 0 WHERE id = ?`, [entitlementId]);
    });

    it('cancels PENDING request and unfreezes balance', async () => {
      // Create PENDING request with proper deduction_details
      requestId = randomUUID();
      const uid = Number(userId);
      const deductionDetails = JSON.stringify([{ amount: 16, version: 0, entitlementId }]);
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, deduction_details)
         VALUES (?, ?, ?, ?, '2026-06-15', '2026-06-16', 16, 'PENDING', ?)`,
        [requestId, tenantId, uid, leaveTypeId, deductionDetails]
      );

      // Read initial state
      const [entBefore] = await pool.query(
        `SELECT frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenBefore = parseFloat(entBefore[0].frozen_amount);

      // Cancel
      await requestService.cancelMyLeaveRequest({
        requestId,
        userId,
        tenantId
      });

      // Read final state
      const [entAfter] = await pool.query(
        `SELECT frozen_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const frozenAfter = parseFloat(entAfter[0].frozen_amount);

      // Verify request status
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('CANCELLED');

      // BUG CHECK: frozen should be restored
      expect(frozenAfter).toBe(frozenBefore - 16);
    });

    it('cancels APPROVED future request and restores used balance', async () => {
      // Create APPROVED request with future start date and proper deduction_details
      requestId = randomUUID();
      const deductionDetails = JSON.stringify([{ amount: 16, version: 0, entitlementId }]);
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status, deduction_details)
         VALUES (?, ?, ?, ?, '2026-07-01', '2026-07-02', 16, 'APPROVED', ?)`,
        [requestId, tenantId, userId, leaveTypeId, deductionDetails]
      );

      // Set entitlement: used = 16 (the approved request "consumed" it)
      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0, used_amount = 16 WHERE id = ?`,
        [entitlementId]
      );

      // Read initial state
      const [entBefore] = await pool.query(
        `SELECT used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const usedBefore = parseFloat(entBefore[0].used_amount);

      // Cancel
      await requestService.cancelMyLeaveRequest({
        requestId,
        userId,
        tenantId
      });

      // Read final state
      const [entAfter] = await pool.query(
        `SELECT used_amount FROM leave_entitlements WHERE id = ?`,
        [entitlementId]
      );
      const usedAfter = parseFloat(entAfter[0].used_amount);

      // Verify request status
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('CANCELLED');

      // BUG CHECK: used should be restored to 0
      // If this fails, it means cancel doesn't properly restore used balance
      expect(usedAfter).toBe(usedBefore - 16);
    });

    it('cannot cancel APPROVED past request (already started)', async () => {
      // Create APPROVED request with past start date
      requestId = randomUUID();
      await pool.query(
        `INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_time, end_time, duration_hours, status)
         VALUES (?, ?, ?, ?, '2025-01-01', '2025-01-02', 16, 'APPROVED')`,
        [requestId, tenantId, userId, leaveTypeId]
      );

      await pool.query(
        `UPDATE leave_entitlements SET frozen_amount = 0, used_amount = 16 WHERE id = ?`,
        [entitlementId]
      );

      // Cancel should throw because leave already started
      await expect(requestService.cancelMyLeaveRequest({
        requestId,
        userId,
        tenantId
      })).rejects.toThrow();

      // Verify request status unchanged
      const [req] = await pool.query(`SELECT status FROM leave_requests WHERE id = ?`, [requestId]);
      expect(req[0].status).toBe('APPROVED');
    });
  });
});
