/**
 * Leave-specific database fixtures for integration tests.
 *
 * Depends on: tests/fixtures/db/index.js
 *
 * Usage:
 *   import leaveFixtures from './leaveFixtures.js';
 *   const { leaveTypeId } = await leaveFixtures.createLeaveType(tenantId);
 *   const { entitlementId } = await leaveFixtures.createLeaveEntitlement(userId, leaveTypeId, tenantId);
 */
import { randomUUID } from 'crypto';
import pool from '../../../db.js';
import { registerForTenant } from './index.js';

// ── Leave Type ────────────────────────────────────────────────────────────────

/**
 * @param {string} tenantId
 * @param {{ name?: string, color?: string, sort_order?: number,
 *           is_allocation_auto?: boolean, requires_approval?: boolean }} overrides
 * @returns {Promise<{ leaveTypeId: string, tenantId: string }>}
 */
export async function createLeaveType(tenantId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO leave_types
           (name, tenant_id, color, sort_order, is_allocation_auto, requires_approval)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            overrides.name || 'Annual Leave',
            tenantId,
            overrides.color || '#3B82F6',
            overrides.sort_order ?? 1,
            overrides.is_allocation_auto ?? false,
            overrides.requires_approval ?? true,
        ]
    );
    const leaveTypeId = String(result.insertId);
    registerForTenant(tenantId, 'leave_types', 'id', leaveTypeId);
    return { leaveTypeId, tenantId };
}

// ── Leave Entitlement ─────────────────────────────────────────────────────────

/**
 * @param {number} userId
 * @param {string} leaveTypeId
 * @param {string} tenantId
 * @param {{ total_amount?: number, used_amount?: number, frozen_amount?: number,
 *           valid_from?: string, valid_to?: string }} overrides
 * @returns {Promise<{ entitlementId: string, tenantId: string }>}
 */
export async function createLeaveEntitlement(userId, leaveTypeId, tenantId, overrides = {}) {
    const now = new Date();
    const from = overrides.valid_from || `${now.getFullYear()}-01-01`;
    const to = overrides.valid_to || `${now.getFullYear()}-12-31`;

    const [result] = await pool.query(
        `INSERT INTO leave_entitlements
           (user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, tenant_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            userId,
            leaveTypeId,
            overrides.total_amount ?? 20.0,
            overrides.used_amount ?? 0.0,
            overrides.frozen_amount ?? 0.0,
            from,
            to,
            tenantId,
        ]
    );
    const entitlementId = String(result.insertId);
    registerForTenant(tenantId, 'leave_entitlements', 'id', entitlementId);
    return { entitlementId, tenantId };
}

// ── Supervisor Chain ─────────────────────────────────────────────────────────

/**
 * Create a supervisor hierarchy chain.
 * @param {string} tenantId
 * @param {Array<string>} names - e.g. ['ceo', 'vp', 'mgr', 'emp']
 * @param {{ team_id?: number }} overrides
 * @returns {Promise<Record<string, number>>} - name → userId map
 */
export async function createSupervisorChain(tenantId, names, overrides = {}) {
    const [teamResult] = await pool.query(
        `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
        ['Chain Test Team', tenantId]
    );
    const teamId = overrides.team_id || Number(teamResult.insertId);
    registerForTenant(tenantId, 'teams', 'id', teamId);

    const ids = {};
    const inserted = [];

    for (let i = 0; i < names.length; i++) {
        const managerId = i > 0 ? inserted[i - 1].insertId : null;
        const [result] = await pool.query(
            `INSERT INTO users (tenant_id, name, email, team_id, manager_id, employee_no)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                tenantId,
                names[i],
                `chain-${names[i]}-${Date.now()}-${randomUUID().slice(0, 6)}@test.com`,
                teamId,
                managerId,
                `EMP-${names[i].toUpperCase().slice(0, 3)}-${randomUUID().slice(0, 4)}`,
            ]
        );
        const userId = Number(result.insertId);
        ids[names[i]] = userId;
        inserted.push(result);
        registerForTenant(tenantId, 'users', 'id', userId);
    }

    return ids;
}

// ── Leave Request ─────────────────────────────────────────────────────────────

/**
 * @param {number} userId
 * @param {string} leaveTypeId
 * @param {string} entitlementId
 * @param {string} tenantId
 * @param {{ status?: string, start_date?: string, end_date?: string,
 *           total_days?: number, frozen_amount?: number }} overrides
 * @returns {Promise<{ requestId: string, tenantId: string }>}
 */
export async function createLeaveRequest(userId, leaveTypeId, entitlementId, tenantId, overrides = {}) {
    const now = new Date();
    const start = overrides.start_date || `${now.getFullYear()}-06-01`;
    const end = overrides.end_date || `${now.getFullYear()}-06-03`;

    const [result] = await pool.query(
        `INSERT INTO leave_requests
           (user_id, leave_type_id, entitlement_id, status, start_date, end_date,
            total_days, frozen_amount, tenant_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            userId,
            leaveTypeId,
            entitlementId,
            overrides.status || 'PENDING',
            start,
            end,
            overrides.total_days || 3,
            overrides.frozen_amount ?? 0,
            tenantId,
        ]
    );
    const requestId = String(result.insertId);
    registerForTenant(tenantId, 'leave_requests', 'id', requestId);
    return { requestId, tenantId };
}

// ── Approval Instance ────────────────────────────────────────────────────────

/**
 * @param {string} requestId
 * @param {string} tenantId
 * @param {{ step_order?: number, status?: string, approver_id?: number }} overrides
 * @returns {Promise<{ instanceId: string }>}
 */
export async function createApprovalInstance(requestId, tenantId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO approval_instances
           (request_id, request_type, tenant_id, status, current_step_order, step_count)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            requestId,
            'leave',
            tenantId,
            overrides.status || 'PENDING',
            overrides.step_order ?? 1,
            overrides.step_count ?? 1,
        ]
    );
    const instanceId = String(result.insertId);
    registerForTenant(tenantId, 'approval_instances', 'id', instanceId);
    return { instanceId };
}

/**
 * @param {string} instanceId
 * @param {string} tenantId
 * @param {{ step_order?: number, approver_id?: number, approver_role?: string, status?: string }} overrides
 * @returns {Promise<{ stepId: string }>}
 */
export async function createApprovalStep(instanceId, tenantId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO approval_steps
           (instance_id, step_order, approver_id, approver_role, status, tenant_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            instanceId,
            overrides.step_order ?? 1,
            overrides.approver_id ?? null,
            overrides.approver_role ?? null,
            overrides.status ?? 'PENDING',
            tenantId,
        ]
    );
    const stepId = String(result.insertId);
    registerForTenant(tenantId, 'approval_steps', 'id', stepId);
    return { stepId };
}
