/**
 * Platform Fixes Verification Tests
 *
 * Verifies the following fixes:
 * 1. Debug bypass endpoints (bypass-verify, send-code-debug) are removed
 * 2. Wallet balances listPlatformWalletBalances works without tenant_id requirement
 * 3. Password change via PUT /operation-platform-auth/op-password works
 * 4. Duplicate /api/auth/op-password endpoint is removed
 * 5. Email verification code login flow works end-to-end
 *
 * Run:
 *   RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- --runInBand server/tests/integration/platformFixesVerification.test.js
 */

import { jest } from '@jest/globals';
import crypto from 'crypto';
import request from 'supertest';

const mockEmailService = { sendEmail: jest.fn().mockResolvedValue(true) };
jest.unstable_mockModule('../../emailService.js', () => mockEmailService);

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

// ── helpers ──────────────────────────────────────────────────────────────────

async function getAesKey() {
    const [rows] = await pool.execute(
        "SELECT `value` FROM `operation_platform_config` WHERE `key_name` = 'email_aes_key' LIMIT 1"
    );
    return rows[0]?.value || null;
}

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

async function getAdminSessionCookie() {
    const keyHex = await getAesKey();
    const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
    const code = '888888';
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

// ── Fix 1: Debug bypass endpoints removed ─────────────────────────────────────

describeIfDb('Fix 1: Debug bypass endpoints are removed', () => {
    test('DELETE /api/operation-platform-auth/bypass-verify does NOT exist (404)', async () => {
        const res = await request(app)
            .delete('/api/operation-platform-auth/bypass-verify')
            .send({ email: 'test@test.com', code: '123456' });
        expect(res.status).toBe(404);
    });

    test('POST /api/operation-platform-auth/send-code-debug does NOT exist (404)', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/send-code-debug')
            .send({ email: 'test@test.com' });
        expect(res.status).toBe(404);
    });

    test('POST /api/operation-platform-auth/bypass-verify does NOT exist (404)', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/bypass-verify')
            .send({ email: 'test@test.com', code: '123456' });
        expect(res.status).toBe(404);
    });
});

// ── Fix 2: Wallet balances listPlatformWalletBalances works without tenant_id ──

describeIfDb('Fix 2: Wallet balances accessible without tenant_id restriction', () => {
    test('GET /api/wallet/platform-balances returns 200 with valid session', async () => {
        const sessionCookie = await getAdminSessionCookie();
        const res = await request(app)
            .get('/api/wallet/platform-balances')
            .set('Cookie', sessionCookie);
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('rows');
        expect(res.body).toHaveProperty('total');
        expect(res.body).toHaveProperty('page');
        expect(res.body).toHaveProperty('pageSize');
        expect(Array.isArray(res.body.rows)).toBe(true);
    });

    test('GET /api/wallet/platform-balances returns 401 without session', async () => {
        const res = await request(app)
            .get('/api/wallet/platform-balances');
        expect(res.status).toBe(401);
    });

    test('GET /api/wallet/platform-balances supports pagination params', async () => {
        const sessionCookie = await getAdminSessionCookie();
        const res = await request(app)
            .get('/api/wallet/platform-balances?page=1&pageSize=10')
            .set('Cookie', sessionCookie);
        expect(res.status).toBe(200);
        expect(res.body.page).toBe(1);
        expect(res.body.pageSize).toBe(10);
    });

    test('GET /api/wallet/platform-balances supports search param', async () => {
        const sessionCookie = await getAdminSessionCookie();
        const res = await request(app)
            .get('/api/wallet/platform-balances?search=default')
            .set('Cookie', sessionCookie);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.rows)).toBe(true);
    });
});

// ── Fix 3: Password change via PUT /op-password works ─────────────────────────

describeIfDb('Fix 3: Password change endpoint works correctly', () => {
    const TEST_EMAIL = 'password-change-test@example.test';
    let testUserId;
    let sessionCookie;

    beforeAll(async () => {
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal(TEST_EMAIL, keyHex);

        // Create test user with password hash
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.createHash('sha256').update('oldpassword123' + salt).digest('hex');

        const [result] = await pool.execute(
            `INSERT INTO operation_platform_users (email_encrypted, display_name, is_admin, status, password_hash, salt)
             VALUES (?, 'password-change-test', 0, 'active', ?, ?)`,
            [emailEncrypted, hash, salt]
        );
        testUserId = result.insertId;

        // Get session for this user
        const code = '999999';
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
            [emailEncrypted, code, expiresAt]
        );
        const verifyRes = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: TEST_EMAIL, code });
        const cookies = verifyRes.headers['set-cookie'] || [];
        sessionCookie = cookies.find((c) => c.startsWith('op_platform_session='));
    });

    afterAll(async () => {
        if (testUserId) {
            const keyHex = await getAesKey();
            const emailEncrypted = encryptEmailLocal(TEST_EMAIL, keyHex);
            await pool.execute('DELETE FROM operation_platform_users WHERE email_encrypted = ?', [emailEncrypted]);
            await pool.execute('DELETE FROM operation_platform_login_codes WHERE email_encrypted = ?', [emailEncrypted]);
        }
    });

    test('PUT /api/operation-platform-auth/op-password changes password successfully', async () => {
        const newPassword = 'newSecurePassword123!';
        const res = await request(app)
            .put('/api/operation-platform-auth/op-password')
            .set('Cookie', sessionCookie)
            .send({ password: newPassword });

        expect(res.status).toBe(200);
        expect(res.body.message).toBeTruthy();

        // Verify password was actually changed in DB
        const [rows] = await pool.execute(
            'SELECT password_hash, salt FROM operation_platform_users WHERE id = ?',
            [testUserId]
        );
        expect(rows.length).toBe(1);
        const newHash = crypto.createHash('sha256').update(newPassword + rows[0].salt).digest('hex');
        expect(rows[0].password_hash).toBe(newHash);
    });

    test('PUT /api/operation-platform-auth/op-password requires authentication', async () => {
        const res = await request(app)
            .put('/api/operation-platform-auth/op-password')
            .send({ password: 'somepassword123' });
        expect(res.status).toBe(401);
    });

    test('PUT /api/operation-platform-auth/op-password rejects short password', async () => {
        const res = await request(app)
            .put('/api/operation-platform-auth/op-password')
            .set('Cookie', sessionCookie)
            .send({ password: 'short' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('8 characters');
    });

    test('PUT /api/operation-platform-auth/op-password requires password field', async () => {
        const res = await request(app)
            .put('/api/operation-platform-auth/op-password')
            .set('Cookie', sessionCookie)
            .send({});
        expect(res.status).toBe(400);
    });
});

// ── Fix 4: Duplicate /api/auth/op-password is removed ─────────────────────────

describeIfDb('Fix 4: Duplicate /api/auth/op-password is removed', () => {
    test('PUT /api/auth/op-password does NOT exist (404)', async () => {
        const res = await request(app)
            .put('/api/auth/op-password')
            .set('x-user-id', '1')
            .set('x-tenant-id', 'test-tenant')
            .send({ password: 'somepassword123' });
        expect(res.status).toBe(404);
    });
});

// ── Fix 5: Email verification code login flow ──────────────────────────────────

describeIfDb('Fix 5: Email verification code login flow works', () => {
    beforeEach(() => jest.clearAllMocks());

    test('send-code stores 6-digit code in database', async () => {
        const res = await request(app)
            .post('/api/operation-platform-auth/send-code')
            .send({ email: 'platform.admin@example.com' });

        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(mockEmailService.sendEmail).toHaveBeenCalledTimes(1);

        // Verify code was stored
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const [codeRows] = await pool.execute(
            'SELECT code FROM operation_platform_login_codes WHERE email_encrypted = ?',
            [emailEncrypted]
        );
        expect(codeRows.length).toBe(1);
        expect(codeRows[0].code).toMatch(/^\d{6}$/);

        // Cleanup
        await pool.execute('DELETE FROM operation_platform_login_codes WHERE email_encrypted = ?', [emailEncrypted]);
    });

    test('verify-code with valid code returns user and session cookie', async () => {
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const testCode = '654321';
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
            [emailEncrypted, testCode, expiresAt]
        );

        const res = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: 'platform.admin@example.com', code: testCode });

        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.user).toMatchObject({ isAdmin: true });
        const cookies = res.headers['set-cookie'] || [];
        expect(cookies.some((c) => c.startsWith('op_platform_session='))).toBe(true);

        // Cleanup
        await pool.execute('DELETE FROM operation_platform_login_codes WHERE email_encrypted = ?', [emailEncrypted]);
    });

    test('verify-code consumes code (single-use)', async () => {
        const keyHex = await getAesKey();
        const emailEncrypted = encryptEmailLocal('platform.admin@example.com', keyHex);
        const testCode = '111222';
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)`,
            [emailEncrypted, testCode, expiresAt]
        );

        // First use - should succeed
        const res1 = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: 'platform.admin@example.com', code: testCode });
        expect(res1.status).toBe(200);

        // Second use - code is consumed, should fail
        const res2 = await request(app)
            .post('/api/operation-platform-auth/verify-code')
            .send({ email: 'platform.admin@example.com', code: testCode });
        expect(res2.status).toBe(401);

        // Cleanup
        await pool.execute('DELETE FROM operation_platform_login_codes WHERE email_encrypted = ?', [emailEncrypted]);
    });
});

// ── Cleanup ───────────────────────────────────────────────────────────────────

afterAll(async () => {
    await pool.end();
});
