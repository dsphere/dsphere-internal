/**
 * Email-specific database fixtures for integration tests.
 *
 * Depends on: tests/fixtures/db/index.js (createUser, createTenant)
 *
 * Usage:
 *   import emailFixtures from './emailFixtures.js';
 *   const config = await emailFixtures.createEmailConfig(tenantId, userId, {
 *     profileName: 'Work', imapHost: 'imap.gmail.com', ...
 *   });
 */
import { randomUUID } from 'crypto';
import pool from '../../../db.js';
import { registerForTenant } from './index.js';

/**
 * Create an email config for a user.
 * @param {string} tenantId
 * @param {number} userId
 * @param {{ profileName?: string, imapHost?: string, smtpHost?: string,
 *           emailAddress?: string, emailPassword?: string,
 *           isDefault?: boolean, imapTls?: number, smtpTls?: number }} overrides
 * @returns {Promise<{ configId: number, tenantId: string, userId: number }>}
 */
export async function createEmailConfig(tenantId, userId, overrides = {}) {
    const [result] = await pool.query(
        `INSERT INTO user_email_configs
           (tenant_id, user_id, profile_name, imap_host, imap_port, imap_user, imap_password,
            imap_tls, smtp_host, smtp_port, smtp_user, smtp_password, smtp_tls,
            email_address, sender_name, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            tenantId,
            userId,
            overrides.profileName || 'Default',
            overrides.imapHost || 'imap.test.com',
            overrides.imapPort || 993,
            overrides.imapUser || `user-${randomUUID()}@test.com`,
            overrides.emailPassword ? `encrypted_${overrides.emailPassword}` : 'encrypted_test',
            overrides.imapTls ?? 1,
            overrides.smtpHost || 'smtp.test.com',
            overrides.smtpPort || 465,
            overrides.smtpUser || overrides.emailAddress || `user-${randomUUID()}@test.com`,
            overrides.smtpPassword ? `encrypted_${overrides.smtpPassword}` : 'encrypted_test',
            overrides.smtpTls ?? 1,
            overrides.emailAddress || `user-${randomUUID()}@test.com`,
            overrides.senderName || 'Test User',
            overrides.isDefault ?? 1,
        ]
    );
    const configId = Number(result.insertId);
    registerForTenant(tenantId, 'user_email_configs', 'id', configId);
    return { configId, tenantId, userId };
}

/**
 * Create email folders for a user/config.
 * @param {number} userId
 * @param {string} tenantId
 * @param {number} configId
 * @param {Array<{ folderPath: string, unreadCount?: number }>} folders
 */
export async function createEmailFolders(userId, tenantId, configId, folders = []) {
    const ids = [];
    for (const folder of folders) {
        const [result] = await pool.query(
            `INSERT INTO user_email_folders
               (tenant_id, user_id, config_id, folder_path, unread_count, total_count)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                tenantId,
                userId,
                configId,
                folder.folderPath || 'INBOX',
                folder.unreadCount ?? 0,
                folder.totalCount ?? 0,
            ]
        );
        ids.push(Number(result.insertId));
    }
    return ids;
}
