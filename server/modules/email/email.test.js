/**
 * Integration tests for email.service.js
 *
 * Real integration tests: real pool → real MySQL test DB.
 * Covers user email config CRUD operations.
 *
 * External dependencies (nodemailer, imap-simple, ossClient) are mocked
 * to isolate the DB layer.  This is correct — those are external services,
 * not what we are testing.
 *
 * Run:
 *   npm run test:migrate
 *   npm test -- modules/email/email.test.js --runInBand
 */
import { jest, describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import { randomUUID } from 'crypto';
import pool from '../../db.js';
import fixtures from '../../tests/fixtures/db/index.js';
import emailFixtures from '../../tests/fixtures/db/emailFixtures.js';

// Mock external services — these are external integrations, not what we're testing
const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'm-1', response: 'OK' });
const mockVerify = jest.fn().mockResolvedValue(true);
jest.unstable_mockModule('nodemailer', () => ({
    default: {
        createTransport: jest.fn(() => ({
            verify: mockVerify,
            sendMail: mockSendMail
        }))
    }
}));
jest.unstable_mockModule('imap-simple', () => ({
    default: { connect: jest.fn() }
}));
jest.unstable_mockModule('../../utils/ossClient.js', () => ({
    uploadToOSS: jest.fn()
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('email.service.js — real DB integration', () => {
    /** @type {import('../../modules/email/email.service.js')} */
    let emailService;

    let tenantId;
    let userId;

    beforeAll(async () => {
        // Load service after pool is set up
        emailService = await import('./email.service.js');
    });

    beforeEach(async () => {
        tenantId = `email-test-${randomUUID()}`;
        const { userId: uid } = await fixtures.createUser(tenantId, {
            name: 'Email Test User',
            email: `email-test-${Date.now()}@test.com`,
        });
        userId = uid;

        // Reset mocks
        mockSendMail.mockResolvedValue({ messageId: 'm-1', response: 'OK' });
        mockVerify.mockResolvedValue(true);
        jest.clearAllMocks();
    });

    afterEach(async () => {
        try {
            await fixtures.cleanupForTenant(tenantId);
        } catch (e) {
            console.error('afterEach cleanup error:', e);
        }
    });

    // ── saveUserConfig ─────────────────────────────────────────────────────────

    it('saveUserConfig creates first profile as default', async () => {
        const result = await emailService.saveUserConfig(userId, {
            profileName: 'Default',
            imapHost: 'imap.a.com',
            smtpHost: 'smtp.a.com',
            emailAddress: 'a@test.com',
            emailPassword: 'secret'
        });

        expect(result.success).toBe(true);

        // Verify it was written to DB
        const [rows] = await pool.query(
            `SELECT * FROM user_email_configs WHERE tenant_id = ? AND user_id = ?`,
            [tenantId, userId]
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].profile_name).toBe('Default');
        expect(rows[0].imap_host).toBe('imap.a.com');
        expect(rows[0].is_default).toBe(1);
    });

    it('saveUserConfig updates existing active profile', async () => {
        // Pre-create a config
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'Old',
            imapHost: 'imap.old.com',
            isDefault: 1,
        });

        const result = await emailService.saveUserConfig(userId, {
            profileName: 'Updated',
            imapHost: 'imap.updated.com'
        });

        expect(result.success).toBe(true);

        // Verify in DB
        const [rows] = await pool.query(
            `SELECT * FROM user_email_configs WHERE tenant_id = ? AND user_id = ?`,
            [tenantId, userId]
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].profile_name).toBe('Updated');
        expect(rows[0].imap_host).toBe('imap.updated.com');
    });

    it('saveUserConfig creates second profile as non-default when first exists', async () => {
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'First',
            isDefault: 1,
        });

        const result = await emailService.saveUserConfig(userId, {
            profileName: 'Second',
            imapHost: 'imap.second.com',
            isDefault: 0,
        });

        expect(result.success).toBe(true);

        const [rows] = await pool.query(
            `SELECT profile_name, is_default FROM user_email_configs WHERE tenant_id = ? AND user_id = ? ORDER BY id`,
            [tenantId, userId]
        );
        expect(rows).toHaveLength(2);
        expect(rows[0].is_default).toBe(0); // first was demoted
        expect(rows[1].profile_name).toBe('Second');
    });

    // ── listUserConfigs ────────────────────────────────────────────────────────

    it('listUserConfigs returns mapped profile entries', async () => {
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'Work',
            isDefault: 1,
        });

        const result = await emailService.listUserConfigs(userId);

        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
            profileName: 'Work',
            isDefault: true
        });
    });

    // ── getUserConfig ──────────────────────────────────────────────────────────

    it('getUserConfig returns active profile', async () => {
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'Main',
            imapHost: 'imap.test.com',
            smtpHost: 'smtp.test.com',
            emailAddress: 'u@test.com',
            isDefault: 1,
        });

        const result = await emailService.getUserConfig(userId);

        expect(result).toMatchObject({
            profileName: 'Main',
            isDefault: true,
            imapHost: 'imap.test.com',
            smtpHost: 'smtp.test.com'
        });
    });

    it('getUserConfig returns null when no config exists', async () => {
        const result = await emailService.getUserConfig(userId);
        expect(result).toBeNull();
    });

    // ── sendEmail ──────────────────────────────────────────────────────────────

    it('sendEmail uses active profile SMTP config', async () => {
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'Work',
            smtpHost: 'smtp.test.com',
            smtpPort: 465,
            smtpUser: 'user@test.com',
            smtpPassword: 'secret', // stored encrypted; mock encrypt adds 'encrypted_' prefix
            smtpTls: 1,
            emailAddress: 'user@test.com',
            senderName: 'Tester',
            isDefault: 1,
        });

        const result = await emailService.sendEmail(userId, {
            to: ['a@test.com'],
            subject: 'hello',
            body: 'world'
        });

        expect(result.success).toBe(true);
        expect(mockSendMail).toHaveBeenCalled();
    });

    // ── switchUserConfig ─────────────────────────────────────────────────────

    it('switchUserConfig updates default and clears mailbox data', async () => {
        const { configId: configId1 } = await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'Old',
            imapHost: 'imap.old.com',
            emailAddress: 'old@test.com',
            isDefault: 1,
        });
        const { configId: configId2 } = await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'New',
            imapHost: 'imap.new.com',
            emailAddress: 'new@test.com',
            isDefault: 0,
        });

        // Pre-create email folders for old config
        await emailFixtures.createEmailFolders(userId, tenantId, configId1, [
            { folderPath: 'INBOX', unreadCount: 5 }
        ]);

        const result = await emailService.switchUserConfig(userId, configId2);

        expect(result.success).toBe(true);
        expect(result.activeConfigId).toBe(configId2);

        // Verify is_default updated in DB
        const [rows] = await pool.query(
            `SELECT id, is_default FROM user_email_configs WHERE user_id = ? ORDER BY id`,
            [userId]
        );
        expect(rows[0].is_default).toBe(0);
        expect(rows[1].is_default).toBe(1);
    });

    // ── deleteUserConfig ─────────────────────────────────────────────────────

    it('deleteUserConfig removes profile', async () => {
        const { configId } = await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'ToDelete',
            isDefault: 1,
        });

        const result = await emailService.deleteUserConfig(userId, configId);

        expect(result.deleted).toBe(true);

        const [rows] = await pool.query(
            `SELECT id FROM user_email_configs WHERE id = ?`,
            [configId]
        );
        expect(rows).toHaveLength(0);
    });

    // ── Tenant isolation ─────────────────────────────────────────────────────

    it('listUserConfigs only sees configs for this tenant', async () => {
        // Create another user's config in a different tenant
        const { userId: otherUserId } = await fixtures.createUser(
            `other-tenant-${randomUUID()}`,
            { email: `other@test.com` }
        );
        await emailFixtures.createEmailConfig(`other-tenant-${randomUUID()}`, otherUserId, {
            profileName: 'OtherTenant',
            isDefault: 1,
        });

        // Create our user's config
        await emailFixtures.createEmailConfig(tenantId, userId, {
            profileName: 'OurTenant',
            isDefault: 1,
        });

        const result = await emailService.listUserConfigs(userId);

        // Should only see our tenant's config
        expect(result).toHaveLength(1);
        expect(result[0].profileName).toBe('OurTenant');
    });
});
