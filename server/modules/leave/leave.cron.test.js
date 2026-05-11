/**
 * Integration tests for leave.cron.js — processExpiredLeaveEntitlements
 *
 * Real integration tests: real knex → real MySQL test DB.
 * Verifies the actual SQL CASE/WHEN batch update and audit log creation.
 *
 * Run:
 *   npm run test:migrate
 *   npm test -- modules/leave/leave.cron.test.js --runInBand
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { randomUUID } from 'crypto';
import knex from '../../utils/db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('processExpiredLeaveEntitlements — real DB', () => {
    let leaveCron;
    let tenantId;
    let userId;
    let leaveTypeId;
    let leaveTypeId2;
    const entitlementIds = [];

    beforeAll(async () => {
        const mod = await import('./leave.cron.js');
        leaveCron = mod;
        tenantId = `cron-test-${randomUUID()}`;

        await knex('tenants').insert({
            id: tenantId,
            name: 'Cron Test Tenant',
            slug: `cron-test-${Date.now()}`,
            key_shard_1: '0'.repeat(64),
        });

        const [userResult] = await knex('users').insert({
            name: 'Cron Test User',
            email: `cron-${Date.now()}@test.com`,
            tenant_id: tenantId,
            employee_id: 'EMP-CRON',
        });
        userId = userResult.id;

        const [ltResult] = await knex('leave_types').insert({
            name: 'Annual Leave',
            tenant_id: tenantId,
            color: '#3B82F6',
            sort_order: 1,
            is_allocation_auto: false,
        });
        leaveTypeId = ltResult.id;

        const [ltResult2] = await knex('leave_types').insert({
            name: 'Sick Leave',
            tenant_id: tenantId,
            color: '#EF4444',
            sort_order: 2,
            is_allocation_auto: false,
        });
        leaveTypeId2 = ltResult2.id;
    });

    afterAll(async () => {
        try {
            await knex('leave_entitlements').whereIn('id', entitlementIds).delete();
            await knex('leave_audit_logs').whereIn('target_id', entitlementIds).delete();
            await knex('leave_types').where('id', leaveTypeId).delete();
            await knex('leave_types').where('id', leaveTypeId2).delete();
            await knex('users').where('id', userId).delete();
            await knex('tenants').where('id', tenantId).delete();
        } catch (e) {
            console.error('Cleanup error:', e);
        }
    });

    beforeEach(() => {
        entitlementIds.length = 0;
    });

    afterEach(async () => {
        try {
            // Clean up entitlements created in this test
            if (entitlementIds.length > 0) {
                await knex('leave_entitlements').whereIn('id', entitlementIds).delete();
                await knex('leave_audit_logs').whereIn('target_id', entitlementIds).delete();
            }
        } catch (e) {
            console.error('afterEach cleanup error:', e);
        }
    });

    // ── T-010: 过期额度部分清零，保留已用部分 ─────────────────────────────────

    it('T-010: total=10, used=2, frozen=0, remaining=8 => newTotal=2', async () => {
        // Arrange: create expired entitlement with valid_to in the past
        const [ent] = await knex('leave_entitlements').insert({
            user_id: userId,
            leave_type_id: leaveTypeId,
            total_amount: 10.0,
            used_amount: 2.0,
            frozen_amount: 0.0,
            valid_from: '2024-01-01',
            valid_to: '2025-12-31', // already expired
            tenant_id: tenantId,
        }).returning('*');
        entitlementIds.push(ent.id);

        // Act
        const result = await leaveCron.processExpiredLeaveEntitlements();

        // Assert
        expect(result.processed).toBe(1);

        const [row] = await knex('leave_entitlements').where('id', ent.id);
        // remaining = 10 - 2 - 0 = 8; newTotal = 10 - 8 = 2
        expect(Number(row.total_amount)).toBe(2.0);

        const [log] = await knex('leave_audit_logs').where('target_id', ent.id);
        expect(log.action_type).toBe('ENTITLEMENT_EXPIRE');
        expect(log.before_state.total_amount).toBe(10.0);
        expect(log.after_state.total_amount).toBe(2.0);
        expect(log.after_state.expired_amount).toBe(8.0);
    });

    // ── T-011: 有冻结额度时过期 ─────────────────────────────────────────────

    it('T-011: total=10, used=2, frozen=3, remaining=5 => newTotal=5', async () => {
        const [ent] = await knex('leave_entitlements').insert({
            user_id: userId,
            leave_type_id: leaveTypeId,
            total_amount: 10.0,
            used_amount: 2.0,
            frozen_amount: 3.0,
            valid_from: '2024-01-01',
            valid_to: '2025-12-31',
            tenant_id: tenantId,
        }).returning('*');
        entitlementIds.push(ent.id);

        const result = await leaveCron.processExpiredLeaveEntitlements();

        expect(result.processed).toBe(1);
        const [row] = await knex('leave_entitlements').where('id', ent.id);
        // remaining = 10 - 2 - 3 = 5; newTotal = 10 - 5 = 5
        expect(Number(row.total_amount)).toBe(5.0);

        const [log] = await knex('leave_audit_logs').where('target_id', ent.id);
        expect(log.after_state.total_amount).toBe(5.0);
        expect(log.after_state.expired_amount).toBe(5.0);
    });

    // ── T-012: 零余额不处理 ────────────────────────────────────────────────

    it('T-012: remaining=0 (fully used) => not processed', async () => {
        // total=10, used=10, frozen=0 => remaining=0, should be filtered out
        const [ent] = await knex('leave_entitlements').insert({
            user_id: userId,
            leave_type_id: leaveTypeId,
            total_amount: 10.0,
            used_amount: 10.0,
            frozen_amount: 0.0,
            valid_from: '2024-01-01',
            valid_to: '2025-12-31',
            tenant_id: tenantId,
        }).returning('*');
        entitlementIds.push(ent.id); // not added to delete list since not processed

        const result = await leaveCron.processExpiredLeaveEntitlements();

        expect(result.processed).toBe(0);

        // Verify total_amount unchanged
        const [row] = await knex('leave_entitlements').where('id', ent.id);
        expect(Number(row.total_amount)).toBe(10.0);

        // No audit log
        const [log] = await knex('leave_audit_logs').where('target_id', ent.id);
        expect(log).toBeUndefined();
    });

    // ── T-013: 未过期不处理 ────────────────────────────────────────────────

    it('T-013: valid_to in future => not processed', async () => {
        const [ent] = await knex('leave_entitlements').insert({
            user_id: userId,
            leave_type_id: leaveTypeId,
            total_amount: 10.0,
            used_amount: 2.0,
            frozen_amount: 0.0,
            valid_from: '2026-01-01',
            valid_to: '2027-12-31', // not yet expired
            tenant_id: tenantId,
        }).returning('*');
        entitlementIds.push(ent.id);

        const result = await leaveCron.processExpiredLeaveEntitlements();

        expect(result.processed).toBe(0);

        const [row] = await knex('leave_entitlements').where('id', ent.id);
        expect(Number(row.total_amount)).toBe(10.0); // unchanged
    });

    // ── T-014: 审计日志记录正确 ────────────────────────────────────────────

    it('T-014: audit log records before_state, after_state, expired_amount', async () => {
        const [ent] = await knex('leave_entitlements').insert({
            user_id: userId,
            leave_type_id: leaveTypeId,
            total_amount: 20.0,
            used_amount: 5.0,
            frozen_amount: 3.0,
            valid_from: '2024-01-01',
            valid_to: '2025-12-31',
            tenant_id: tenantId,
        }).returning('*');
        entitlementIds.push(ent.id);

        await leaveCron.processExpiredLeaveEntitlements();

        const [log] = await knex('leave_audit_logs').where({ target_id: ent.id, action_type: 'ENTITLEMENT_EXPIRE' });
        expect(log).toBeDefined();
        expect(log.before_state.total_amount).toBe(20.0);
        expect(log.after_state.total_amount).toBe(12.0); // 20 - (20-5-3) = 20-12 = 12
        expect(log.after_state.expired_amount).toBe(12.0); // remaining = 20-5-3 = 12
        expect(log.operated_by).toBe(0);
        expect(log.reason).toContain('auto expiry');
    });
});
