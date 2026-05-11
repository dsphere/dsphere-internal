/**
 * Shared database fixtures for integration tests.
 *
 * All fixtures return { id, ...metadata } and register themselves
 * for auto-cleanup via cleanupForTenant().
 *
 * Usage:
 *   import fixtures from './index.js';
 *   const { tenantId } = await fixtures.createTenant();
 *   const { userId } = await fixtures.createUser(tenantId, { name: 'Bob' });
 *   // ... run test ...
 *   await fixtures.cleanupForTenant(tenantId);
 */
import { randomUUID } from 'crypto';
import pool from '../../../db.js';

/**
 * @typedef {{ tenantId: string, slug: string }} TenantFixture
 * @typedef {{ userId: number, tenantId: string }} UserFixture
 * @typedef {{ leaveTypeId: string, tenantId: string }} LeaveTypeFixture
 */

const registeredCleanup = new Map(); // tenantId → array of { table, idCol, id }

function register(tenantId, table, idCol, id) {
    if (!registeredCleanup.has(tenantId)) {
        registeredCleanup.set(tenantId, []);
    }
    registeredCleanup.get(tenantId).push({ table, idCol, id });
}

// ── Tenant ───────────────────────────────────────────────────────────────────

/**
 * Create a tenant for testing.
 * @returns {Promise<{ tenantId: string }>}
 */
export async function createTenant(overrides = {}) {
    const tenantId = overrides.id || randomUUID();
    await pool.query(
        `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
        [
            tenantId,
            overrides.name || 'Test Tenant',
            overrides.slug || `test-${Date.now()}-${randomUUID().slice(0, 8)}`,
            '0'.repeat(64),
        ]
    );
    register(tenantId, 'tenants', 'id', tenantId);
    return { tenantId };
}

// ── User ─────────────────────────────────────────────────────────────────────

/**
 * Create a user within a tenant.
 * @param {string} tenantId
 * @param {{ name?: string, email?: string, manager_id?: number, employee_no?: string, team_id?: number }} overrides
 * @returns {Promise<{ userId: number, tenantId: string }>}
 */
export async function createUser(tenantId, overrides = {}) {
    const email = overrides.email || `test-${randomUUID()}@test.com`;
    const [result] = await pool.query(
        `INSERT INTO users (tenant_id, name, email, team_id, manager_id, employee_no, preferences)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            tenantId,
            overrides.name || 'Test User',
            email,
            overrides.team_id || null,
            overrides.manager_id || null,
            overrides.employee_no || `EMP-${randomUUID().slice(0, 6)}`,
            JSON.stringify(overrides.preferences || {}),
        ]
    );
    const userId = Number(result.insertId);
    register(tenantId, 'users', 'id', userId);
    return { userId, tenantId };
}

/**
 * Create a team within a tenant.
 * @returns {Promise<{ teamId: number, tenantId: string }>}
 */
export async function createTeam(tenantId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
        [overrides.name || 'Test Team', tenantId]
    );
    const teamId = Number(result.insertId);
    register(tenantId, 'teams', 'id', teamId);
    return { teamId, tenantId };
}

// ── Leave ────────────────────────────────────────────────────────────────────

/**
 * Create a leave type within a tenant.
 * @returns {Promise<{ leaveTypeId: string, tenantId: string }>}
 */
export async function createLeaveType(tenantId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO leave_types (name, tenant_id, color, sort_order, is_allocation_auto, requires_approval)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            overrides.name || 'Annual Leave',
            tenantId,
            overrides.color || '#3B82F6',
            overrides.sort_order || 1,
            overrides.is_allocation_auto ?? false,
            overrides.requires_approval ?? true,
        ]
    );
    const leaveTypeId = String(result.insertId);
    register(tenantId, 'leave_types', 'id', leaveTypeId);
    return { leaveTypeId, tenantId };
}

/**
 * Create a leave entitlement for a user.
 * @returns {Promise<{ entitlementId: string, tenantId: string }>}
 */
export async function createLeaveEntitlement(userId, leaveTypeId, overrides = {}) {
    const now = new Date();
    const from = overrides.valid_from || now.toISOString().slice(0, 10);
    const to = overrides.valid_to || new Date(now.getFullYear() + 1, now.getMonth(), now.getDate()).toISOString().slice(0, 10);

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
            overrides.tenant_id,
        ]
    );
    const entitlementId = String(result.insertId);
    if (overrides.tenant_id) {
        register(overrides.tenant_id, 'leave_entitlements', 'id', entitlementId);
    }
    return { entitlementId, tenantId: overrides.tenant_id };
}

// ── Cleanup ───────────────────────────────────────────────────────────────────

/**
 * Clean up all test data registered for a tenant.
 * Handles foreign-key ordering automatically.
 */
/**
 * Register a specific row for auto-cleanup (used by specialized fixture modules).
 * @param {string} tenantId
 * @param {string} table
 * @param {string} idCol
 * @param {number|string} id
 */
export function registerForTenant(tenantId, table, idCol, id) {
    register(tenantId, table, idCol, id);
}

export async function cleanupForTenant(tenantId) {
    const items = registeredCleanup.get(tenantId) || [];
    // Reverse order to respect FK constraints
    const ordered = [...items].reverse();
    for (const { table, idCol, id } of ordered) {
        try {
            await pool.query(`DELETE FROM ${table} WHERE ${idCol} = ?`, [id]);
        } catch (e) {
            // Ignore FK violation — some tables share the same id space
            if (!e.message.includes('foreign key')) {
                console.error(`Cleanup error on ${table}.${idCol}=${id}: ${e.message}`);
            }
        }
    }
    registeredCleanup.delete(tenantId);
}
