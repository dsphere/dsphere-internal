import { jest } from '@jest/globals';
import request from 'supertest';

// Mock services
const mockEmailService = {
  sendEmail: jest.fn().mockResolvedValue(true)
};

const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

// We need to mock emailService and auditService BEFORE importing the app
jest.unstable_mockModule('../../emailService.js', () => mockEmailService);
jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

// Import app
const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Auth API Integration', () => {
    let testUserId;

    beforeAll(async () => {
        // Clean up tables
        await pool.query('DELETE FROM login_codes');
        await pool.query('DELETE FROM users WHERE email = ?', ['test_auth@example.com']);
        await pool.query('DELETE FROM roles WHERE name = ?', ['Test Role']);
        
        // Create test user
        const [result] = await pool.query('INSERT INTO users (name, email) VALUES (?, ?)', ['Test Auth User', 'test_auth@example.com']);
        testUserId = result.insertId;
    });

    afterAll(async () => {
        await pool.query('DELETE FROM users WHERE email = ?', ['test_auth@example.com']);
        await pool.end(); 
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /api/auth/send-code', () => {
        test('should send verification code to existing user', async () => {
            const res = await request(app)
                .post('/api/auth/send-code')
                .send({ email: 'test_auth@example.com' });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Verification code sent');
            expect(mockEmailService.sendEmail).toHaveBeenCalled();
            
            // Verify code in DB
            const [rows] = await pool.query('SELECT * FROM login_codes WHERE email = ?', ['test_auth@example.com']);
            expect(rows.length).toBe(1);
            expect(rows[0].code).toHaveLength(6);
        });

        test('should return 404 for non-existent user', async () => {
            const res = await request(app)
                .post('/api/auth/send-code')
                .send({ email: 'nonexistent@example.com' });

            expect(res.status).toBe(404);
            expect(mockEmailService.sendEmail).not.toHaveBeenCalled();
        });
    });

    describe('POST /api/auth/verify-code', () => {
        test('should verify valid code and return user info', async () => {
            // Insert code
            await pool.query(
                'INSERT INTO login_codes (email, code, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE)) ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)',
                ['test_auth@example.com', '123456']
            );

            const res = await request(app)
                .post('/api/auth/verify-code')
                .send({ email: 'test_auth@example.com', code: '123456' });

            if (res.status !== 200) {
                console.log('Verify Code Error:', JSON.stringify(res.body, null, 2));
            }

            expect(res.status).toBe(200);
            expect(res.body.email).toBe('test_auth@example.com');
            expect(res.body.name).toBe('Test Auth User');
            
            // Code should be deleted
            const [rows] = await pool.query('SELECT * FROM login_codes WHERE email = ?', ['test_auth@example.com']);
            expect(rows.length).toBe(0);
        });

        test('should reject invalid code', async () => {
             await pool.query(
                'INSERT INTO login_codes (email, code, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE)) ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)',
                ['test_auth@example.com', '123456']
            );

            const res = await request(app)
                .post('/api/auth/verify-code')
                .send({ email: 'test_auth@example.com', code: '000000' });

            expect(res.status).toBe(400);
        });
    });

    describe('GET /api/auth/me', () => {
        test('should return current user info when authenticated', async () => {
            const res = await request(app)
                .get('/api/auth/me')
                .set('x-user-id', testUserId.toString());

            expect(res.status).toBe(200);
            expect(res.body.email).toBe('test_auth@example.com');
            expect(res.body.name).toBe('Test Auth User');
            // Check default permissions logic
            expect(res.body.pageAccess).toBeDefined();
            expect(Array.isArray(res.body.uiPermissions)).toBe(true);
            expect(Array.isArray(res.body.apiPermissions)).toBe(true);
        });

        test('should return user info with permissions from roles', async () => {
            // Create a role
            const permissions = JSON.stringify(['TEST_PERMISSION']);
            const [roleResult] = await pool.query('INSERT INTO roles (name, permissions) VALUES (?, ?)', ['Test Role', permissions]);
            const roleId = roleResult.insertId;

            // Assign role to user
            await pool.query('UPDATE users SET role_ids = ? WHERE id = ?', [JSON.stringify([roleId]), testUserId]);

            const res = await request(app)
                .get('/api/auth/me')
                .set('x-user-id', testUserId.toString());

            expect(res.status).toBe(200);
            expect(res.body.pageAccess).toContain('TEST_PERMISSION');
            
            // Cleanup role
            await pool.query('DELETE FROM roles WHERE id = ?', [roleId]);
            await pool.query('UPDATE users SET role_ids = NULL WHERE id = ?', [testUserId]);
        });

        test('should return 401 if not authenticated', async () => {
            const res = await request(app)
                .get('/api/auth/me');

            expect(res.status).toBe(401);
        });

        test('should return unauthenticated payload when optional auth check is requested', async () => {
            const res = await request(app)
                .get('/api/auth/me?optional=1');

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ authenticated: false });
        });

        test('should return 404 if user not found', async () => {
            const res = await request(app)
                .get('/api/auth/me')
                .set('x-user-id', '999999');

            expect(res.status).toBe(404);
        });
    });

    describe('PUT /api/auth/signature', () => {
        test('should update signature', async () => {
            const res = await request(app)
                .put('/api/auth/signature')
                .set('x-user-id', testUserId.toString())
                .send({ signature: 'My new signature' });

            expect(res.status).toBe(200);
            expect(res.body.signature).toBe('My new signature');

            // Verify in DB
            const [users] = await pool.query('SELECT signature FROM users WHERE id = ?', [testUserId]);
            expect(users[0].signature).toBe('My new signature');
        });
    });

    describe('PUT /api/auth/language', () => {
        test('should update language preference', async () => {
            const res = await request(app)
                .put('/api/auth/language')
                .set('x-user-id', testUserId.toString())
                .send({ language: 'zh-CN' });

            expect(res.status).toBe(200);
            expect(res.body.language).toBe('zh-CN');

            // Verify in DB
            const [users] = await pool.query('SELECT preferred_language FROM users WHERE id = ?', [testUserId]);
            expect(users[0].preferred_language).toBe('zh-CN');
        });

        test('should return 400 if language is missing', async () => {
            const res = await request(app)
                .put('/api/auth/language')
                .set('x-user-id', testUserId.toString())
                .send({});

            expect(res.status).toBe(400);
        });
    });
});
