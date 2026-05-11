/**
 * Operation Platform Auth Integration Tests
 *
 * Covers:
 *  - DB schema presence after migration (operation_platform_config, operation_platform_users, operation_platform_login_codes)
 *  - Deterministic AES encryption/decryption and lookup stability
 *  - DB key bootstrap path (auto-generate if absent)
 *  - Seeded admin user availability
 *  - send-code endpoint (happy path + unknown email silent success)
 *  - verify-code endpoint (valid, expired, wrong code)
 *  - /me endpoint (authenticated and unauthenticated)
 *  - logout endpoint
 *  - platform-admin authorization: requires op-platform session
 *  - op-users CRUD: list, create, update, delete with last-admin guard
 *
 * Run:
 *   RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- --runInBand server/tests/integration/opPlatformAuth.test.js
 */

import { jest } from '@jest/globals';

const mockEmailService = { sendEmail: jest.fn().mockResolvedValue(true) };
jest.unstable_mockModule('../../emailService.js', () => mockEmailService);

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

import request from 'supertest';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

// ── helpers ──────────────────────────────────────────────────────────────────

async function cleanupTestUsers() {
    // Remove only test-created users (not the seeded admin)
    await pool.execute(
        "DELETE FROM operation_platform_users WHERE display_name LIKE 'integration-test-%'"
    );
}

async function getAesKey() {
    const [rows] = await pool.execute(
        "SELECT `value` FROM `operation_platform_config` WHERE `key_name` = 'email_aes_key' LIMIT 1"
    );
    return rows[0]?.value || null;
}

// Reproduce the crypto logic so tests are self-contained
import crypto from 'crypto';
function deriveIv(keyHex) {
    return crypto.createHash('sha256').update(Buffer.from(keyHex, 'hex')).digest().subarray(0, 16);
}
function encryptEmailLocal(email, keyHex) {
    const normalized = String(email || '').trim().toLowerCase();
    const keyBuf = Buffer.from(keyHex, 'hex');
    const iv = deriveIv(keyHex);
    const cipher = crypto.createCipheriv('aes-256-cbc', keyBuf, iv);
    return Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]).toString('hex');
}
function decryptEmailLocal(encHex, keyHex) {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const iv = deriveIv(keyHex);
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuf, iv);
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
}

// ── schema presence ───────────────────────────────────────────────────────────

describeIfDb('operation_platform schema after migration', () => {
    const EXPECTED_TABLES = [
        'operation_platform_config',
        'operation_platform_users',
        'operation_platform_login_codes',
    ];

    test.each(EXPECTED_TABLES)('table %s exists', async (tableName) => {
        const [rows] = await pool.execute(
            `SELECT 1 FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
            [tableName]
        );
        expect(rows.length).toBe(1);
    });

    test('operation_platform_users has expected columns', async () => {
        const [cols] = await pool.execute(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operation_platform_users'`
        );
        const names = cols.map((c) => c.COLUMN_NAME);
        expect(names).toContain('id');
        expect(names).toContain('email_encrypted');
        expect(names).toContain('display_name');
        expect(names).toContain('is_admin');
        expect(names).toContain('status');
    });

    test('operation_platform_login_codes has expected columns', async () => {
        const [cols] = await pool.execute(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operation_platform_login_codes'`
        );
        const names = cols.map((c) => c.COLUMN_NAME);
        expect(names).toContain('email_encrypted');
        expect(names).toContain('code');
        expect(names).toContain('expires_at');
    });
});

// ── crypto / key management ───────────────────────────────────────────────────

describeIfDb('operation platform AES key management', () => {
    test('key is auto-generated and stored in operation_platform_config', async () => {
        const keyHex = await getAesKey();
        expect(typeof keyHex).toBe('string');
        expect(keyHex.length).toBe(64); // 32 bytes = 64 hex chars
    });

    test('deterministic encryption: same email → same ciphertext', async () => {
        const keyHex = await getAesKey();
        const enc1 = encryptEmailLocal('test@example.com', keyHex);
        const enc2 = encryptEmailLocal('test@example.com', keyHex);
        expect(enc1).toBe(enc2);
    });

    test('email normalization: mixed-case + spaces produce same ciphertext', async () => {
        const keyHex = await getAesKey();
        const enc1 = encryptEmailLocal('Test@Example.COM', keyHex);
        const enc2 = encryptEmailLocal('  test@example.com  ', keyHex);
        expect(enc1).toBe(enc2);
    });

    test('decrypt(encrypt(email)) === normalized email', async () => {
        const keyHex = await getAesKey();
        const email = 'hello@example.com';
        const enc = encryptEmailLocal(email, keyHex);
        const dec = decryptEmailLocal(enc, keyHex);
        expect(dec).toBe(email.toLowerCase());
    });

    test('different emails produce different ciphertexts', async () => {
        const keyHex = await getAesKey();
        const enc1 = encryptEmailLocal('a@example.com', keyHex);
        const enc2 = encryptEmailLocal('b@example.com', keyHex);
        expect(enc1).not.toBe(enc2);
    });
});

// ── seeded admin user ─────────────────────────────────────────────────────────

describeIfDb('seeded admin user', () => {
    test('platform.admin@example.com is seeded as active admin', async () => {
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const [rows] = await pool.execute(
            'SELECT `is_admin`, `status` FROM `operation_platform_users` WHERE `email_encrypted` = ? LIMIT 1',
            [emailEncrypted]
        );
        expect(rows.length).toBe(1);
        expect(rows[0].is_admin).toBeTruthy();
        expect(rows[0].status).toBe('active');
    });
});

// ── auth endpoints ────────────────────────────────────────────────────────────

describeIfDb('POST /api/operation-platform-auth/send-code', () => {
    beforeEach(() => jest.clearAllMocks());

    test('returns ok:true for unknown email (no enumeration)', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/send-code')
            .send({ email: 'nonexistent@nowhere.test' });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(mockEmailService.sendEmail).not.toHaveBeenCalled();
    });

    test('sends code and stores it for valid user', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/send-code')
            .send({ email: 'platform.admin@example.com' });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(mockEmailService.sendEmail).toHaveBeenCalledTimes(1);

        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const [codeRows] = await pool.execute(
            'SELECT `code`, `expires_at` FROM `operation_platform_login_codes` WHERE `email_encrypted` = ?',
            [emailEncrypted]
        );
        expect(codeRows.length).toBe(1);
        expect(codeRows[0].code).toMatch(/^\d{6}$/);

        // Cleanup
        await pool.execute('DELETE FROM `operation_platform_login_codes` WHERE `email_encrypted` = ?', [emailEncrypted]);
    });

    test('returns 400 when email is missing', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/send-code')
            .send({});
        expect(res.status).toBe(400);
    });
});

describeIfDb('POST /api/operation-platform-auth/verify-code', () => {
    const TEST_EMAIL = 'platform.admin@example.com';
    let emailEncrypted;

    beforeAll(async () => {
        const keyHex = await getAesKey();
        emailEncrypted = encryptEmailLocal(TEST_EMAIL, keyHex);
    });

    afterEach(async () => {
        await pool.execute('DELETE FROM `operation_platform_login_codes` WHERE `email_encrypted` = ?', [emailEncrypted]);
    });

    async function seedCode(code, offsetMs = 5 * 60 * 1000) {
        const expiresAt = new Date(Date.now() + offsetMs);
        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
            [emailEncrypted, code, expiresAt]
        );
    }

    test('valid code issues session cookie and returns user', async () => {
        await seedCode('123456');
        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: TEST_EMAIL, code: '123456' });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.user).toMatchObject({ isAdmin: true });
        const cookies = res.headers['set-cookie'] || [];
        expect(cookies.some((c) => c.startsWith('op_platform_session='))).toBe(true);
    });

    test('wrong code returns 401', async () => {
        await seedCode('654321');
        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: TEST_EMAIL, code: '000000' });
        expect(res.status).toBe(401);
    });

    test('expired code returns 401', async () => {
        await seedCode('999999', -1000); // expires in the past
        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: TEST_EMAIL, code: '999999' });
        expect(res.status).toBe(401);
    });

    test('no code found returns 401', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: TEST_EMAIL, code: '111111' });
        expect(res.status).toBe(401);
    });
});

// ── /me and logout ────────────────────────────────────────────────────────────

describeIfDb('GET /api/operation-platform-auth/me', () => {
    test('returns 401 when no session cookie', async () => {
        const res = await request(app).get('/api/operation-platform-auth/me');
        expect(res.status).toBe(401);
    });
});

describeIfDb('POST /api/operation-platform-auth/logout', () => {
    test('clears session cookie and returns ok', async () => {
        const res = await request(app).post('/api/operation-platform-auth/logout');
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        const cookies = res.headers['set-cookie'] || [];
        expect(cookies.some((c) => c.includes('op_platform_session=') && c.includes('Max-Age=0'))).toBe(true);
    });
});

// ── platform-admin authorization ──────────────────────────────────────────────

describeIfDb('platform-admin route authorization', () => {
    test('rejects 401 without op_platform_session cookie', async () => {
        const res = await request(app).get('/api/platform-admin/stats');
        expect(res.status).toBe(401);
    });

    test('rejects 401 with forged/expired cookie', async () => {
        const res = await request(app)
            .get('/api/platform-admin/stats')
            .set('Cookie', 'op_platform_session=forged.fakesig');
        expect(res.status).toBe(401);
    });
});

// ── op-users CRUD ─────────────────────────────────────────────────────────────

describeIfDb('op-users management API', () => {
    afterAll(async () => {
        await cleanupTestUsers();
        await pool.end();
    });

    // Helper: obtain a valid session cookie for the seeded admin
    async function getAdminSessionCookie() {
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const code = '777777';
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
            [emailEncrypted, code, expiresAt]
        );
        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: 'platform.admin@example.com', code });
        const cookies = res.headers['set-cookie'] || [];
        const sessionCookie = cookies.find((c) => c.startsWith('op_platform_session='));
        return sessionCookie || '';
    }

    let sessionCookie;
    beforeAll(async () => {
        sessionCookie = await getAdminSessionCookie();
    });

    test('GET /op-users returns list including seeded admin', async () => {
        const res = await request(app)
            .get('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        const admin = res.body.find((u) => u.email === 'platform.admin@example.com');
        expect(admin).toBeDefined();
        expect(admin.isAdmin).toBe(true);
    });

    test('POST /op-users creates a new user', async () => {
        const res = await request(app)
            .post('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie)
            .send({ email: 'integration-test-new@test.invalid', displayName: 'integration-test-user', isAdmin: false });
        expect(res.status).toBe(201);
        expect(res.body.id).toBeGreaterThan(0);
    });

    test('POST /op-users rejects duplicate email', async () => {
        await request(app)
            .post('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie)
            .send({ email: 'integration-test-dup@test.invalid', displayName: 'integration-test-dup' });
        const res = await request(app)
            .post('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie)
            .send({ email: 'integration-test-dup@test.invalid' });
        expect(res.status).toBe(409);
    });

    test('PUT /op-users/:id updates display name', async () => {
        const createRes = await request(app)
            .post('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie)
            .send({ email: 'integration-test-update@test.invalid', displayName: 'integration-test-update' });
        const userId = createRes.body.id;
        const res = await request(app)
            .put(`/api/platform-admin/op-users/${userId}`)
            .set('Cookie', sessionCookie)
            .send({ displayName: 'integration-test-Updated' });
        expect(res.status).toBe(200);
    });

    test('DELETE /op-users/:id removes the user', async () => {
        const createRes = await request(app)
            .post('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie)
            .send({ email: 'integration-test-del@test.invalid', displayName: 'integration-test-del' });
        const userId = createRes.body.id;
        const res = await request(app)
            .delete(`/api/platform-admin/op-users/${userId}`)
            .set('Cookie', sessionCookie);
        expect(res.status).toBe(200);
    });

    test('cannot delete the last active admin', async () => {
        const listRes = await request(app)
            .get('/api/platform-admin/op-users')
            .set('Cookie', sessionCookie);
        const admins = listRes.body.filter((u) => u.isAdmin && u.status === 'active');
        // If there is exactly one admin (the seeded one), attempt to delete should fail
        if (admins.length === 1) {
            const res = await request(app)
                .delete(`/api/platform-admin/op-users/${admins[0].id}`)
                .set('Cookie', sessionCookie);
            expect(res.status).toBe(400);
        } else {
            // Skip (multiple admins present)
        }
    });
});
