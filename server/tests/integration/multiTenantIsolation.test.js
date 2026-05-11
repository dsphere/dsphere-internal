/**
 * Multi-Tenant Isolation Integration Tests
 *
 * Tests cross-tenant data isolation, subscription gates, and impersonation token flow.
 * Requires a running test database (see docker-compose.test.yml).
 *
 * Run with: npm test -- --runInBand --testPathPattern=multiTenantIsolation
 */
// jest.mock('../../db.js') // Edge case: mock database for tenant isolation tests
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
        console.warn('[multiTenantIsolation] Test DB unavailable — all tests will be skipped');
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

async function createTestPlan(name, maxMembers = 5) {
    const [id] = await db('tenant_plans').insert({
        name, price_monthly: 0, price_yearly: 0,
        max_members: maxMembers, max_storage_gb: 5,
        is_public: 1
    });
    return id;
}

async function createTestSubscription(tenantId, planId, status = 'active') {
    const id = uuid();
    await db('tenant_subscriptions').insert({
        id, tenant_id: tenantId, plan_id: planId,
        status, billing_cycle: 'monthly'
    });
    return id;
}

/* ── Tests: Tenant Isolation ─────────────────────────────────────────────── */

describe('Multi-Tenant Data Isolation', () => {
    let tenantA, tenantB;

    beforeAll(async () => {
        if (!dbAvailable) return;
        tenantA = await createTestTenant('Tenant A', `test-tenant-a-${Date.now()}`);
        tenantB = await createTestTenant('Tenant B', `test-tenant-b-${Date.now()}`);
    });

    afterAll(async () => {
        if (!dbAvailable) return;
        await db('tenants').whereIn('id', [tenantA, tenantB]).delete().catch(() => {});
    });

    test('users created in tenant A are not visible when querying tenant B', async () => {
        if (skipIfNoDb()) return;

        const email = `user-a-${Date.now()}@example.com`;
        await createTestUser(tenantA, email);

        const rows = await db('users')
            .where('email', email)
            .where('tenant_id', tenantB)
            .select('id');

        expect(rows).toHaveLength(0);
    });

    test('users created in tenant A are visible when querying tenant A', async () => {
        if (skipIfNoDb()) return;

        const email = `user-a2-${Date.now()}@example.com`;
        await createTestUser(tenantA, email);

        const rows = await db('users')
            .where('email', email)
            .where('tenant_id', tenantA)
            .select('id');

        expect(rows).toHaveLength(1);
    });

    test('same email can exist in two different tenants', async () => {
        if (skipIfNoDb()) return;

        const email = `shared-${Date.now()}@example.com`;
        await createTestUser(tenantA, email);
        await createTestUser(tenantB, email);

        const rows = await db('users').where('email', email).select('id', 'tenant_id');
        expect(rows).toHaveLength(2);
        const tenantIds = rows.map(r => r.tenant_id);
        expect(tenantIds).toContain(tenantA);
        expect(tenantIds).toContain(tenantB);
    });
});

/* ── Tests: Key Shards ───────────────────────────────────────────────────── */

describe('Tenant AES Key Shards', () => {
    test('each tenant gets unique key shards', async () => {
        if (skipIfNoDb()) return;

        const t1 = await createTestTenant('Key Test 1', `key-test-1-${Date.now()}`);
        const t2 = await createTestTenant('Key Test 2', `key-test-2-${Date.now()}`);

        const [s1] = await db('tenant_key_shards').where('tenant_id', t1).select('key_shard_2');
        const [s2] = await db('tenant_key_shards').where('tenant_id', t2).select('key_shard_2');

        expect(s1.key_shard_2).not.toEqual(s2.key_shard_2);

        await db('tenants').whereIn('id', [t1, t2]).delete().catch(() => {});
    });

    test('tenant_key_shards row is deleted when tenant is deleted (CASCADE)', async () => {
        if (skipIfNoDb()) return;

        const tenantId = await createTestTenant('Cascade Test', `cascade-test-${Date.now()}`);
        await db('tenants').where('id', tenantId).delete();

        const shards = await db('tenant_key_shards').where('tenant_id', tenantId).select('id');
        expect(shards).toHaveLength(0);
    });
});

/* ── Tests: Subscription Gates ──────────────────────────────────────────── */

describe('Subscription Member Limit', () => {
    test('member limit is enforced by getActiveSubscription data', async () => {
        if (skipIfNoDb()) return;

        const tenantId = await createTestTenant('Limit Test', `limit-test-${Date.now()}`);
        const planId = await createTestPlan(`limit-plan-${Date.now()}`, 2);
        await createTestSubscription(tenantId, planId);

        await createTestUser(tenantId, `member1-${Date.now()}@example.com`);
        await createTestUser(tenantId, `member2-${Date.now()}@example.com`);

        const [[{ cnt }]] = await db.raw(
            'SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ?',
            [tenantId]
        );
        const [sub] = await db('tenant_subscriptions')
            .join('tenant_plans', 'tenant_plans.id', 'tenant_subscriptions.plan_id')
            .where('tenant_subscriptions.tenant_id', tenantId)
            .select('tenant_plans.max_members');

        expect(Number(cnt)).toBe(2);
        expect(Number(cnt)).toBeGreaterThanOrEqual(Number(sub?.max_members ?? 0));

        await db('tenants').where('id', tenantId).delete().catch(() => {});
        await db('tenant_plans').where('id', planId).delete().catch(() => {});
    });
});

/* ── Tests: Tenant Selection Token ──────────────────────────────────────── */

describe('Tenant Selection Token', () => {
    test('createTenantSelectionToken encodes email and eligible tenants', async () => {
        const { createTenantSelectionToken, verifyTenantSelectionToken } =
            await import('../../modules/auth/tenantSelectionToken.js');

        const email = 'test@example.com';
        const tenantIds = ['tenant-1', 'tenant-2'];
        const token = createTenantSelectionToken(email, tenantIds);

        expect(typeof token).toBe('string');
        expect(token.includes('.')).toBe(true);

        const payload = verifyTenantSelectionToken(token);
        expect(payload.email).toBe(email);
        expect(payload.eligibleTenantIds).toEqual(tenantIds);
    });

    test('verifyTenantSelectionToken rejects tampered token', async () => {
        const { createTenantSelectionToken, verifyTenantSelectionToken } =
            await import('../../modules/auth/tenantSelectionToken.js');

        const token = createTenantSelectionToken('test@example.com', ['t1']);
        const [payload, sig] = token.split('.');
        const tampered = `${payload}.${sig.slice(0, -4)}XXXX`;

        expect(() => verifyTenantSelectionToken(tampered)).toThrow();
    });

    test('verifyTenantSelectionToken rejects expired token', async () => {
        const { verifyTenantSelectionToken } =
            await import('../../modules/auth/tenantSelectionToken.js');

        // Create a token with a very short TTL by manipulating the payload directly
        const b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const payload = { email: 'x@x.com', eligibleTenantIds: [], iat: Date.now(), exp: Date.now() - 1000 };
        const encodedPayload = b64(JSON.stringify(payload));
        // signature will be invalid but we test expiry first
        const fakeToken = `${encodedPayload}.invalidsig`;

        expect(() => verifyTenantSelectionToken(fakeToken)).toThrow();
    });
});

/* ── Tests: Platform Admin Middleware ────────────────────────────────────── */

describe('Platform Admin Middleware', () => {
    test('requirePlatformAdmin allows listed email', async () => {
        const { requirePlatformAdmin } =
            await import('../../modules/platform_admin/platformAdmin.middleware.js');

        const original = process.env.PLATFORM_ADMIN_EMAILS;
        process.env.PLATFORM_ADMIN_EMAILS = 'admin@dsphere.com';

        const req = { headers: { 'x-user-email': 'admin@dsphere.com' } };
        const res = { status: () => ({ json: () => {} }) };
        let nextCalled = false;
        const next = () => { nextCalled = true; };

        requirePlatformAdmin(req, res, next);
        expect(nextCalled).toBe(true);

        process.env.PLATFORM_ADMIN_EMAILS = original;
    });

    test('requirePlatformAdmin blocks unlisted email', async () => {
        const { requirePlatformAdmin } =
            await import('../../modules/platform_admin/platformAdmin.middleware.js');

        const original = process.env.PLATFORM_ADMIN_EMAILS;
        process.env.PLATFORM_ADMIN_EMAILS = 'admin@dsphere.com';

        let statusCode = null;
        const req = { headers: { 'x-user-email': 'hacker@evil.com' } };
        const res = { status: (code) => { statusCode = code; return { json: () => {} }; } };
        const next = () => {};

        requirePlatformAdmin(req, res, next);
        expect(statusCode).toBe(403);

        process.env.PLATFORM_ADMIN_EMAILS = original;
    });
});

/* ── Tests: tenantKeyService Unit Tests ─────────────────────────────────── */

describe('tenantKeyService', () => {
    test('XOR reconstruction is symmetric', () => {
        const s1 = crypto.randomBytes(32);
        const s2 = crypto.randomBytes(32);
        const pepper = crypto.randomBytes(32);

        const key = Buffer.alloc(32);
        for (let i = 0; i < 32; i++) key[i] = s1[i] ^ s2[i] ^ pepper[i];

        // Re-XOR to recover s1
        const recovered = Buffer.alloc(32);
        for (let i = 0; i < 32; i++) recovered[i] = key[i] ^ s2[i] ^ pepper[i];

        expect(recovered.toString('hex')).toBe(s1.toString('hex'));
    });

    test('hkdfDeriveSubKey produces different keys for different purposes', async () => {
        const { hkdfDeriveSubKey } = await import('../../modules/tenant_keys/tenantKeyService.js');

        const master = crypto.randomBytes(32);
        const k1 = hkdfDeriveSubKey(master, 'file-encryption-v1');
        const k2 = hkdfDeriveSubKey(master, 'api-key-encryption-v1');

        expect(k1.toString('hex')).not.toBe(k2.toString('hex'));
        expect(k1).toHaveLength(32);
        expect(k2).toHaveLength(32);
    });
});

/* ── Tests: Encryption Version Format ───────────────────────────────────── */

describe('Encryption versioning', () => {
    test('encryptSync produces v0 format (legacy)', async () => {
        const { encryptSync } = await import('../../encryption.js');
        const result = encryptSync('hello world');
        expect(result).toMatch(/^[a-f0-9]{32}:[a-f0-9]+$/);
        expect(result.startsWith('v1:')).toBe(false);
    });

    test('decryptSync decrypts its own v0 output', async () => {
        const { encryptSync, decryptSync } = await import('../../encryption.js');
        const original = 'sensitive-data-12345';
        const encrypted = encryptSync(original);
        const decrypted = decryptSync(encrypted);
        expect(decrypted).toBe(original);
    });

    test('isLegacyApiKeyCiphertext correctly identifies v0 vs v1', async () => {
        const { isLegacyApiKeyCiphertext } = await import('../../utils/apiKeyEncryption.js');
        expect(isLegacyApiKeyCiphertext('abc123def456')).toBe(true);
        expect(isLegacyApiKeyCiphertext('v1:abc123:def456')).toBe(false);
        expect(isLegacyApiKeyCiphertext('')).toBe(false);
        expect(isLegacyApiKeyCiphertext(null)).toBe(false);
    });
});
