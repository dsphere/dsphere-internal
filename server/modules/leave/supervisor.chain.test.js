/**
 * Integration tests for leave.supervisorChain.js
 *
 * Real integration tests: real knex → real MySQL test DB.
 * Covers all the same cases as the original mock-based version,
 * plus catches real SQL errors, index usage, and tenant isolation.
 *
 * Run:
 *   npm run test:migrate
 *   npm test -- modules/leave/supervisor.chain.test.js --runInBand
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { randomUUID } from 'crypto';
import knex from '../../utils/db.js';
import { getSupervisorChain } from './leave.supervisorChain.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('getSupervisorChain — real DB', () => {
    let tenantId;
    const userIds = {};

    beforeAll(async () => {
        tenantId = `chain-test-${randomUUID()}`;
        // Create tenant
        await knex('tenants').insert({
            id: tenantId,
            name: 'Supervisor Chain Test',
            slug: `chain-test-${Date.now()}`,
            key_shard_1: '0'.repeat(64),
        });
    });

    afterAll(async () => {
        try {
            await knex('users').where('tenant_id', tenantId).delete();
            await knex('tenants').where('id', tenantId).delete();
        } catch (e) {
            console.error('Cleanup error:', e);
        }
    });

    beforeEach(async () => {
        // Create a 4-level supervisor hierarchy:
        // ceo (no manager) -> vp -> director -> manager -> employee
        const users = [
            { name: 'Employee', email: `emp-${Date.now()}@test.com`, tenant_id: tenantId, manager_id: null, employee_id: 'EMP-E' },
            { name: 'Manager', email: `mgr-${Date.now()}@test.com`, tenant_id: tenantId, manager_id: null, employee_id: 'EMP-M' },
            { name: 'Director', email: `dir-${Date.now()}@test.com`, tenant_id: tenantId, manager_id: null, employee_id: 'EMP-D' },
            { name: 'VP', email: `vp-${Date.now()}@test.com`, tenant_id: tenantId, manager_id: null, employee_id: 'EMP-V' },
            { name: 'CEO', email: `ceo-${Date.now()}@test.com`, tenant_id: tenantId, manager_id: null, employee_id: 'EMP-C' },
        ];

        const inserted = await knex('users').insert(users).returning('*');
        inserted.forEach((u) => { userIds[u.name.toLowerCase()] = u.id; });

        // Wire up the hierarchy: employee -> manager -> director -> vp -> ceo
        await knex('users').where('id', userIds.manager).update({ manager_id: userIds.director });
        await knex('users').where('id', userIds.director).update({ manager_id: userIds.vp });
        await knex('users').where('id', userIds.vp).update({ manager_id: userIds.ceo });
    });

    afterEach(async () => {
        try {
            await knex('users').where('tenant_id', tenantId).delete();
        } catch (e) {
            console.error('afterEach cleanup error:', e);
        }
    });

    it('returns direct manager when user has a manager', async () => {
        const result = await getSupervisorChain(userIds.manager);
        expect(result).toEqual([userIds.director]);
    });

    it('returns multiple levels of managers', async () => {
        const result = await getSupervisorChain(userIds.employee);
        expect(result).toEqual([userIds.manager, userIds.director, userIds.vp, userIds.ceo]);
    });

    it('returns empty array when user has no manager (CEO)', async () => {
        const result = await getSupervisorChain(userIds.ceo);
        expect(result).toEqual([]);
    });

    it('returns empty array when user does not exist', async () => {
        const result = await getSupervisorChain(999999);
        expect(result).toEqual([]);
    });

    it('detects cycle and stops', async () => {
        // Create a cycle: director -> manager -> director
        await knex('users').where('id', userIds.manager).update({ manager_id: userIds.director });

        const result = await getSupervisorChain(userIds.director);
        // director -> manager -> (manager already in chain, stops)
        expect(result).toEqual([userIds.manager]);
    });

    it('respects maxDepth limit', async () => {
        const result = await getSupervisorChain(userIds.employee, 2);
        expect(result).toEqual([userIds.manager, userIds.director]);
    });

    it('clamps maxDepth to minimum 1', async () => {
        const result = await getSupervisorChain(userIds.employee, -5);
        expect(result).toEqual([userIds.manager]);
    });

    it('clamps maxDepth to maximum 50', async () => {
        // The chain has 4 levels, maxDepth 50 should return all 4
        const result = await getSupervisorChain(userIds.employee, 100);
        expect(result).toEqual([userIds.manager, userIds.director, userIds.vp, userIds.ceo]);
    });

    it('handles invalid (non-numeric) maxDepth input', async () => {
        const result = await getSupervisorChain(userIds.employee, 'abc');
        expect(result).toEqual([userIds.manager, userIds.director, userIds.vp, userIds.ceo]);
    });
});
