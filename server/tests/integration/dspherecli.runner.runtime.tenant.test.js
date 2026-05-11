import { randomUUID } from 'crypto';
import pool from '../../db.js';
import {
    upsertRunnerHeartbeat,
    listRunnerAgents,
    getRunnerAgentStatus
} from '../../modules/dsphere_cli/runner/dspherecli.runner.service.js';

// jest.mock('../../modules/dsphere_cli/runner/dspherecli.runner.service.js') // Edge case: mock runner

const SUITE_TAG = `runner-runtime-tenant-${Date.now()}`;
let dbAvailable = false;
let tenantId = null;
let userId = null;
let foreignTenantId = null;
let foreignUserId = null;

const skipIfNoDb = () => !dbAvailable || !tenantId || !userId;

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch {
        dbAvailable = false;
        return;
    }
    tenantId = `t-rr-${Date.now()}`.slice(0, 36);
    const tenantSlug = `rr-slug-${Date.now()}`.slice(0, 100);
    await pool.execute(
        `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
         VALUES (?, ?, ?, ?, 0)`,
        [tenantId, `Runner Runtime Tenant ${SUITE_TAG}`, tenantSlug, 'b'.repeat(64)]
    );
    const [uRes] = await pool.execute(
        'INSERT INTO users (name, email, tenant_id) VALUES (?, ?, ?)',
        [`Runner Runtime User ${SUITE_TAG}`, `${SUITE_TAG}@example.com`, tenantId]
    );
    userId = Number(uRes.insertId);
    foreignTenantId = `t-rr-foreign-${Date.now()}`.slice(0, 36);
    const foreignTenantSlug = `rr-foreign-slug-${Date.now()}`.slice(0, 100);
    await pool.execute(
        `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
         VALUES (?, ?, ?, ?, 0)`,
        [foreignTenantId, `Runner Runtime Foreign Tenant ${SUITE_TAG}`, foreignTenantSlug, 'c'.repeat(64)]
    );
    const [foreignUserRes] = await pool.execute(
        'INSERT INTO users (name, email, tenant_id) VALUES (?, ?, ?)',
        [`Runner Runtime Foreign User ${SUITE_TAG}`, `${SUITE_TAG}.foreign@example.com`, foreignTenantId]
    );
    foreignUserId = Number(foreignUserRes.insertId);
});

afterAll(async () => {
    if (!dbAvailable) return;
    try {
        await pool.execute('DELETE FROM dsphere_cli_runtime WHERE tenant_id = ?', [tenantId]);
    } catch { /* ignore */ }
    try {
        if (foreignTenantId) await pool.execute('DELETE FROM dsphere_cli_runtime WHERE tenant_id = ?', [foreignTenantId]);
    } catch { /* ignore */ }
    try {
        if (userId) await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    } catch { /* ignore */ }
    try {
        if (foreignUserId) await pool.execute('DELETE FROM users WHERE id = ?', [foreignUserId]);
    } catch { /* ignore */ }
    try {
        if (tenantId) await pool.execute('DELETE FROM tenants WHERE id = ?', [tenantId]);
    } catch { /* ignore */ }
    try {
        if (foreignTenantId) await pool.execute('DELETE FROM tenants WHERE id = ?', [foreignTenantId]);
    } catch { /* ignore */ }
});

describe('dsphere_cli_runtime user + tenant enforcement', () => {
    test('upsert/list/status persist and return runtime user_id', async () => {
        if (skipIfNoDb()) return;
        const runtimeId = randomUUID();
        const upserted = await upsertRunnerHeartbeat(
            { runnerAgentId: runtimeId, machineName: 'runtime-box', osType: 'windows' },
            userId,
            tenantId
        );
        expect(upserted.id).toBe(runtimeId);
        expect(String(upserted.userId)).toBe(String(userId));

        const agents = await listRunnerAgents(tenantId);
        const matched = agents.find((a) => a.id === runtimeId);
        expect(matched).toBeDefined();
        expect(String(matched.userId)).toBe(String(userId));

        const status = await getRunnerAgentStatus(tenantId);
        expect(status.online).toBe(true);
        expect(String(status.runner?.userId || '')).toBe(String(userId));
    });

    test('runtime APIs require tenant_id scope', async () => {
        await expect(listRunnerAgents(null)).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
        await expect(getRunnerAgentStatus(null)).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
        await expect(
            upsertRunnerHeartbeat(
                { runnerAgentId: randomUUID(), machineName: 'runtime-box', osType: 'windows' },
                userId || 1,
                null
            )
        ).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
    });

    test('upsert reuses runtime row when mac_address matches', async () => {
        if (skipIfNoDb()) return;
        const firstRuntimeId = randomUUID();
        const secondRuntimeId = randomUUID();
        const macAddress = 'AA-BB-CC-11-22-33';

        const first = await upsertRunnerHeartbeat(
            {
                runnerAgentId: firstRuntimeId,
                machineName: 'runtime-a',
                osType: 'windows',
                macAddress
            },
            userId,
            tenantId
        );
        expect(first.id).toBe(firstRuntimeId);
        expect(first.macAddress).toBe('aa:bb:cc:11:22:33');

        const second = await upsertRunnerHeartbeat(
            {
                runnerAgentId: secondRuntimeId,
                machineName: 'runtime-b',
                osType: 'windows',
                macAddress
            },
            userId,
            tenantId
        );
        // Same MAC should map to one persisted runtime row (first row is reused).
        expect(second.id).toBe(firstRuntimeId);
        expect(second.macAddress).toBe('aa:bb:cc:11:22:33');

        const [rows] = await pool.query(
            `SELECT id
               FROM dsphere_cli_runtime
              WHERE tenant_id = ?
                AND mac_address = ?`,
            [tenantId, 'aa:bb:cc:11:22:33']
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].id).toBe(firstRuntimeId);
    });

    test('runtime list does not leak cross-tenant joined user name', async () => {
        if (skipIfNoDb() || !foreignUserId) return;
        const runtimeId = randomUUID();
        await pool.execute(
            `INSERT INTO dsphere_cli_runtime (id, user_id, machine_name, status, tenant_id, last_heartbeat_at, created_at, updated_at)
             VALUES (?, ?, ?, 'online', ?, NOW(), NOW(), NOW())`,
            [runtimeId, foreignUserId, 'cross-tenant-user-link', tenantId]
        );
        const agents = await listRunnerAgents(tenantId);
        const matched = agents.find((agent) => agent.id === runtimeId);
        expect(matched).toBeDefined();
        expect(matched.userName).toBeNull();
    });

    test('upsert heartbeat rejects user from another tenant', async () => {
        if (skipIfNoDb() || !foreignUserId) return;
        await expect(
            upsertRunnerHeartbeat(
                { runnerAgentId: randomUUID(), machineName: 'runtime-cross-tenant-user', osType: 'windows' },
                foreignUserId,
                tenantId
            )
        ).rejects.toThrow('user not found');
    });
});
