/**
 * AI Chat Sessions User-Scope Integration Tests
 *
 * Tests that chat sessions and history are strictly isolated at user level.
 * Requires a running test database (see docker-compose.test.yml).
 *
 * Run with: npm test -- --runInBand --testPathPattern=aiChatSessionsUserScope
 */
import knex from 'knex';
import crypto from 'crypto';
import knexConfig from '../../knexfile.js';

const db = knex(knexConfig.test);
let dbAvailable = false;

const uuid = () => crypto.randomUUID();

beforeAll(async () => {
    try {
        await db.raw('SELECT 1');
        dbAvailable = true;
    } catch {
        console.warn('[aiChatSessionsUserScope] Test DB unavailable — all tests will be skipped');
    }
});

afterAll(async () => {
    await db.destroy();
});

const skipIfNoDb = () => {
    if (!dbAvailable) {
        console.warn('Skipping: no test DB');
        return true;
    }
    return false;
};

/* ── Helpers ─────────────────────────────────────────────────────────────── */

async function createTestTenant(name, slug) {
    const id = uuid();
    const shard1 = crypto.randomBytes(32).toString('hex');
    await db('tenants').insert({
        id, name, slug, status: 'active',
        key_shard_1: shard1, key_rotation_version: 0
    });
    const shard2 = crypto.randomBytes(32).toString('hex');
    await db('tenant_key_shards').insert({
        tenant_id: id, rotation_version: 0, key_shard_2: shard2
    });
    return id;
}

async function createTestUser(tenantId, email) {
    const [id] = await db('users').insert({
        name: 'Test User',
        email,
        tenant_id: tenantId
    });
    return id;
}

async function createChatHistory(tenantId, userId, sessionId, role, content) {
    const [id] = await db('chat_history').insert({
        tenant_id: tenantId,
        user_id: userId,
        session_id: sessionId,
        role,
        content,
        provider: 'test-provider',
    });
    return id;
}

async function getChatSessionsForUser(tenantId, userId) {
    const rows = await db('chat_history')
        .select('session_id')
        .count('* as message_count')
        .min('created_at as created_at')
        .max('created_at as updated_at')
        .where('tenant_id', tenantId)
        .andWhere('user_id', userId)
        .whereNotNull('session_id')
        .groupBy('session_id')
        .orderBy('updated_at', 'desc');
    return rows;
}

async function getChatHistoryForSession(tenantId, userId, sessionId) {
    const rows = await db('chat_history')
        .select('role', 'content', 'provider', 'created_at')
        .where('tenant_id', tenantId)
        .andWhere('user_id', userId)
        .andWhere('session_id', sessionId)
        .orderBy('created_at', 'asc');
    return rows;
}

async function terminateSession(tenantId, userId, sessionId) {
    const deleted = await db('chat_history')
        .where('tenant_id', tenantId)
        .andWhere('user_id', userId)
        .andWhere('session_id', sessionId)
        .delete();
    return deleted;
}

/* ── Tests: User-Level Session Isolation ─────────────────────────────────── */

describe('AI Chat Sessions User-Level Isolation', () => {
    let tenantId;
    let userA, userB;
    let sessionA, sessionB;

    beforeAll(async () => {
        if (!dbAvailable) return;
        tenantId = await createTestTenant('Test Tenant', `test-chat-${Date.now()}`);
        userA = await createTestUser(tenantId, `user-a-${Date.now()}@test.com`);
        userB = await createTestUser(tenantId, `user-b-${Date.now()}@test.com`);
        sessionA = `session-a-${Date.now()}`;
        sessionB = `session-b-${Date.now()}`;

        await createChatHistory(tenantId, userA, sessionA, 'user', 'Hello from user A');
        await createChatHistory(tenantId, userA, sessionA, 'assistant', 'Response to user A');
        await createChatHistory(tenantId, userB, sessionB, 'user', 'Hello from user B');
        await createChatHistory(tenantId, userB, sessionB, 'assistant', 'Response to user B');
    });

    afterAll(async () => {
        if (!dbAvailable) return;
        await db('chat_history').where('tenant_id', tenantId).delete().catch(() => {});
        await db('users').where('tenant_id', tenantId).delete().catch(() => {});
        await db('tenant_key_shards').where('tenant_id', tenantId).delete().catch(() => {});
        await db('tenants').where('id', tenantId).delete().catch(() => {});
    });

    test('user A can only see their own sessions', async () => {
        if (skipIfNoDb()) return;

        const sessionsA = await getChatSessionsForUser(tenantId, userA);
        expect(sessionsA.length).toBe(1);
        expect(sessionsA[0].session_id).toBe(sessionA);
        expect(Number(sessionsA[0].message_count)).toBe(2);
    });

    test('user B can only see their own sessions', async () => {
        if (skipIfNoDb()) return;

        const sessionsB = await getChatSessionsForUser(tenantId, userB);
        expect(sessionsB.length).toBe(1);
        expect(sessionsB[0].session_id).toBe(sessionB);
        expect(Number(sessionsB[0].message_count)).toBe(2);
    });

    test('user A cannot access user B session history', async () => {
        if (skipIfNoDb()) return;

        const historyAttempt = await getChatHistoryForSession(tenantId, userA, sessionB);
        expect(historyAttempt.length).toBe(0);
    });

    test('user B cannot access user A session history', async () => {
        if (skipIfNoDb()) return;

        const historyAttempt = await getChatHistoryForSession(tenantId, userB, sessionA);
        expect(historyAttempt.length).toBe(0);
    });

    test('terminating a session only deletes that user data', async () => {
        if (skipIfNoDb()) return;

        const sessionToDelete = `session-delete-${Date.now()}`;
        await createChatHistory(tenantId, userA, sessionToDelete, 'user', 'To be deleted');
        await createChatHistory(tenantId, userA, sessionToDelete, 'assistant', 'Also deleted');

        const beforeCount = await db('chat_history')
            .where('tenant_id', tenantId)
            .andWhere('user_id', userB)
            .count('* as count')
            .first();

        const deleted = await terminateSession(tenantId, userA, sessionToDelete);
        expect(deleted).toBe(2);

        const afterCount = await db('chat_history')
            .where('tenant_id', tenantId)
            .andWhere('user_id', userB)
            .count('* as count')
            .first();
        expect(Number(afterCount.count)).toBe(Number(beforeCount.count));

        const userBSessions = await getChatSessionsForUser(tenantId, userB);
        expect(userBSessions.length).toBe(1);
    });

    test('user A cannot terminate user B session', async () => {
        if (skipIfNoDb()) return;

        const deleted = await terminateSession(tenantId, userA, sessionB);
        expect(deleted).toBe(0);

        const sessionsBAfter = await getChatSessionsForUser(tenantId, userB);
        expect(sessionsBAfter.length).toBe(1);
        expect(sessionsBAfter[0].session_id).toBe(sessionB);
    });
});

/* ── Tests: Cross-Tenant Isolation ───────────────────────────────────────── */

describe('AI Chat Sessions Cross-Tenant Isolation', () => {
    let tenantX, tenantY;
    let userX, userY;
    let sessionX, sessionY;

    beforeAll(async () => {
        if (!dbAvailable) return;
        tenantX = await createTestTenant('Tenant X', `test-chat-x-${Date.now()}`);
        tenantY = await createTestTenant('Tenant Y', `test-chat-y-${Date.now()}`);
        userX = await createTestUser(tenantX, `user-x-${Date.now()}@test.com`);
        userY = await createTestUser(tenantY, `user-y-${Date.now()}@test.com`);
        sessionX = `session-x-${Date.now()}`;
        sessionY = `session-y-${Date.now()}`;

        await createChatHistory(tenantX, userX, sessionX, 'user', 'Hello from tenant X');
        await createChatHistory(tenantY, userY, sessionY, 'user', 'Hello from tenant Y');
    });

    afterAll(async () => {
        if (!dbAvailable) return;
        await db('chat_history').whereIn('tenant_id', [tenantX, tenantY]).delete().catch(() => {});
        await db('users').whereIn('tenant_id', [tenantX, tenantY]).delete().catch(() => {});
        await db('tenant_key_shards').whereIn('tenant_id', [tenantX, tenantY]).delete().catch(() => {});
        await db('tenants').whereIn('id', [tenantX, tenantY]).delete().catch(() => {});
    });

    test('tenant X user cannot see tenant Y sessions', async () => {
        if (skipIfNoDb()) return;

        const sessionsX = await getChatSessionsForUser(tenantX, userX);
        expect(sessionsX.length).toBe(1);
        expect(sessionsX[0].session_id).toBe(sessionX);

        const crossTenantAttempt = await getChatHistoryForSession(tenantX, userX, sessionY);
        expect(crossTenantAttempt.length).toBe(0);
    });

    test('tenant Y user cannot see tenant X sessions', async () => {
        if (skipIfNoDb()) return;

        const sessionsY = await getChatSessionsForUser(tenantY, userY);
        expect(sessionsY.length).toBe(1);
        expect(sessionsY[0].session_id).toBe(sessionY);

        const crossTenantAttempt = await getChatHistoryForSession(tenantY, userY, sessionX);
        expect(crossTenantAttempt.length).toBe(0);
    });

    test('tenant X user cannot terminate tenant Y session', async () => {
        if (skipIfNoDb()) return;

        const deleted = await terminateSession(tenantX, userX, sessionY);
        expect(deleted).toBe(0);

        const sessionsY = await getChatSessionsForUser(tenantY, userY);
        expect(sessionsY.length).toBe(1);
    });
});
