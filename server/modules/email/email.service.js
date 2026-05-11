import nodemailer from 'nodemailer';
import imaps from 'imap-simple';
import { encryptApiKey, decryptApiKey, isLegacyApiKeyCiphertext } from '../../utils/apiKeyEncryption.js';
import pool from '../../db.js';
import { uploadToOSS } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';
import { decodeEmailContent } from './emailDecoder.js';
import fetch from 'node-fetch';
import { parseInvoiceImage, parseInvoiceText } from '../../services/invoiceParser.js';
import * as invoiceService from '../invoices/invoice.service.js';

const DEFAULT_INVOICE_AUTOMATION = {
    enabled: false,
    autoParse: true,
    senderIncludes: '',
    subjectIncludes: ''
};
const DEFAULT_MAIL_AUTO_SYNC = {
    enabled: true,
    intervalMinutes: 2
};
const legacyEmailPasswordReencryptInFlight = new Set();
const legacyEmailPasswordReencryptDone = new Set();
const folderSyncInFlightByUser = new Map();
const folderSyncLastRunAtByUser = new Map();
const FOLDER_SYNC_COOLDOWN_MS = 5000;
const MAILBOX_SYNC_KEYS_PREF_KEY = 'mailboxSyncKeys';

const parseUserPreferences = (raw) => {
    try {
        if (!raw) return {};
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
        return {};
    }
};

const normalizeInvoiceAutomation = (raw) => ({
    enabled: Boolean(raw?.enabled),
    autoParse: raw?.autoParse !== false,
    senderIncludes: String(raw?.senderIncludes || '').trim(),
    subjectIncludes: String(raw?.subjectIncludes || '').trim()
});
const normalizeMailAutoSync = (raw) => {
    const intervalMinutes = Number(raw?.intervalMinutes);
    const allowedIntervals = [1, 2, 5, 10];
    return {
        enabled: Boolean(raw?.enabled),
        intervalMinutes: allowedIntervals.includes(intervalMinutes) ? intervalMinutes : DEFAULT_MAIL_AUTO_SYNC.intervalMinutes
    };
};

const isUnknownInvoiceFolderColumnError = (error) => {
    const message = String(error?.message || '').toLowerCase();
    return message.includes('unknown column') && message.includes('invoice_folder_path');
};

const getUserInvoiceAutomationSettings = async (userId) => {
    const [rows] = await pool.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const preferences = parseUserPreferences(rows?.[0]?.preferences);
    const merged = { ...DEFAULT_INVOICE_AUTOMATION, ...(preferences?.invoiceEmailAutomation || {}) };
    return normalizeInvoiceAutomation(merged);
};

const saveUserInvoiceAutomationSettings = async (userId, automation) => {
    const [rows] = await pool.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const current = parseUserPreferences(rows?.[0]?.preferences);
    const merged = {
        ...current,
        invoiceEmailAutomation: normalizeInvoiceAutomation(automation)
    };
    await pool.query('UPDATE users SET preferences = ? WHERE id = ?', [JSON.stringify(merged), userId]);
    return merged.invoiceEmailAutomation;
};
const getUserMailAutoSyncSettings = async (userId) => {
    const [rows] = await pool.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const preferences = parseUserPreferences(rows?.[0]?.preferences);
    const merged = { ...DEFAULT_MAIL_AUTO_SYNC, ...(preferences?.mailAutoSync || {}) };
    return normalizeMailAutoSync(merged);
};
const saveUserMailAutoSyncSettings = async (userId, mailAutoSync) => {
    const [rows] = await pool.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const current = parseUserPreferences(rows?.[0]?.preferences);
    const merged = {
        ...current,
        mailAutoSync: normalizeMailAutoSync(mailAutoSync)
    };
    await pool.query('UPDATE users SET preferences = ? WHERE id = ?', [JSON.stringify(merged), userId]);
    return merged.mailAutoSync;
};

const normalizeContentType = (contentType, filename = '') => {
    const ct = String(contentType || '').trim().toLowerCase();
    if (ct) return ct;
    const lower = String(filename || '').toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.bmp')) return 'image/bmp';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    return 'application/octet-stream';
};

const parseInvoiceAttachmentIfNeeded = async (attachment, automation, tenantId = null) => {
    if (!automation.autoParse) return {};
    const fileName = String(attachment.filename || '').trim();
    const fileType = normalizeContentType(attachment.content_type, fileName);
    const isImage = fileType.startsWith('image/');
    const isPdf = fileType.includes('pdf');
    if (!isImage && !isPdf) return {};
    const response = await fetch(String(attachment.oss_url || '').trim());
    if (!response.ok) throw new Error(`Failed to download attachment for parsing: ${response.status}`);
    const arrayBuffer = await response.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuffer);
    if (isImage) {
        return await parseInvoiceImage(fileBuffer, fileName, fileType, tenantId);
    }
    return await parseInvoiceText(fileBuffer, fileName, attachment.oss_url || null, '', tenantId);
};

const buildInvoiceNotes = (parsedData = {}) => [
    `Type: ${parsedData.type || '-'}`,
    `Invoice Number: ${parsedData.invoiceNumber || '-'}`,
    `Date: ${parsedData.date || '-'}`,
    `Amount: ${parsedData.amount ?? '-'}`,
    `Seller: ${parsedData.seller || '-'}`,
    `City: ${parsedData.city || '-'}`
].join('\n');

const shouldTreatParseAsSuccess = (parsedData = {}) => {
    const normalizedType = String(parsedData.type || '').toLowerCase();
    const isReceiptLike = normalizedType.includes('receipt') || normalizedType.includes('收据') || normalizedType.includes('小票');
    const hasValidAmount = Boolean(parsedData.amount && Number(parsedData.amount) > 0);
    const hasInvoiceNumber = Boolean(String(parsedData.invoiceNumber || '').trim());
    const hasDate = Boolean(String(parsedData.date || '').trim());
    return isReceiptLike ? (hasValidAmount && hasDate) : (hasValidAmount && hasInvoiceNumber);
};

const getTenantIdForUser = async (userId, queryExecutor = pool) => {
    const [rows] = await queryExecutor.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!rows?.length) {
        throw new Error('User not found');
    }
    return rows[0]?.tenant_id || null;
};

const sanitizeProfileName = (value, fallback = 'Default') => {
    const name = String(value || '').trim();
    return name ? name.slice(0, 255) : fallback;
};

const mapUserConfigRowToApi = (row, invoiceAutomation, mailAutoSync) => ({
    id: row.id,
    profileName: row.profile_name,
    isDefault: !!row.is_default,
    imapHost: row.imap_host,
    imapPort: row.imap_port,
    imapUser: row.imap_user,
    imapTls: !!row.imap_tls,
    smtpHost: row.smtp_host,
    smtpPort: row.smtp_port,
    smtpUser: row.smtp_user,
    smtpTls: !!row.smtp_tls,
    emailAddress: row.email_address,
    senderName: row.sender_name,
    hasImapPassword: Boolean(row.imap_password),
    hasSmtpPassword: Boolean(row.smtp_password),
    invoiceFolder: row.invoice_folder_path,
    invoiceAutomation,
    mailAutoSync
});

const clearUserMailboxData = async (queryExecutor, tenantId, userId) => {
    await queryExecutor.query(
        `DELETE ea FROM email_attachments ea
         INNER JOIN emails e ON e.id = ea.email_id
         WHERE e.tenant_id <=> ? AND e.user_id = ?`,
        [tenantId, userId]
    );
    await queryExecutor.query(
        `DELETE eml FROM email_message_labels eml
         INNER JOIN emails e ON e.id = eml.email_id
         WHERE e.tenant_id <=> ? AND e.user_id = ?`,
        [tenantId, userId]
    );
    await queryExecutor.query('DELETE FROM email_folder_sync_state WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);
    await queryExecutor.query('DELETE FROM email_provider_labels WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);
    await queryExecutor.query('DELETE FROM email_threads WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);
    await queryExecutor.query('DELETE FROM user_email_folders WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);
    await queryExecutor.query('DELETE FROM emails WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);
};

const makeLegacyReencryptKey = (tenantId, userId) => `${String(tenantId || 'null')}:${String(userId)}`;
const clampStringForDb = (value, maxLength) => {
    const text = String(value || '');
    if (!Number.isFinite(maxLength) || maxLength <= 0) return text;
    return text.length > maxLength ? text.slice(0, maxLength) : text;
};
const normalizeMailboxSyncKeyPart = (value) => String(value || '').trim().toLowerCase();
const buildMailboxSyncKeyFromConfig = (configRow) => {
    const host = normalizeMailboxSyncKeyPart(configRow?.imap_host);
    const user = normalizeMailboxSyncKeyPart(configRow?.imap_user || configRow?.email_address);
    if (!host || !user) return null;
    return `${host}|${user}`;
};
const getKnownMailboxSyncKeys = async (userId, queryExecutor = pool) => {
    const [rows] = await queryExecutor.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const preferences = parseUserPreferences(rows?.[0]?.preferences);
    const keys = Array.isArray(preferences?.[MAILBOX_SYNC_KEYS_PREF_KEY]) ? preferences[MAILBOX_SYNC_KEYS_PREF_KEY] : [];
    return new Set(
        keys
            .map((item) => normalizeMailboxSyncKeyPart(item))
            .filter(Boolean)
    );
};
const markMailboxSyncKeyKnown = async (userId, mailboxSyncKey, queryExecutor = pool) => {
    const normalizedKey = normalizeMailboxSyncKeyPart(mailboxSyncKey);
    if (!normalizedKey) return;
    const [rows] = await queryExecutor.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const preferences = parseUserPreferences(rows?.[0]?.preferences);
    const currentKeys = Array.isArray(preferences?.[MAILBOX_SYNC_KEYS_PREF_KEY]) ? preferences[MAILBOX_SYNC_KEYS_PREF_KEY] : [];
    const nextSet = new Set(
        currentKeys
            .map((item) => normalizeMailboxSyncKeyPart(item))
            .filter(Boolean)
    );
    nextSet.add(normalizedKey);
    const nextPreferences = {
        ...preferences,
        [MAILBOX_SYNC_KEYS_PREF_KEY]: Array.from(nextSet).slice(-20)
    };
    await queryExecutor.query('UPDATE users SET preferences = ? WHERE id = ?', [JSON.stringify(nextPreferences), userId]);
};

const migrateLegacyEmailProfilePasswords = async (tenantId, userId, queryExecutor = pool) => {
    const [rows] = await queryExecutor.query(
        `SELECT id, imap_password, smtp_password
         FROM user_email_configs
         WHERE tenant_id <=> ? AND user_id = ?`,
        [tenantId, userId]
    );
    for (const row of rows || []) {
        const updates = [];
        const values = [];

        if (isLegacyApiKeyCiphertext(row?.imap_password)) {
            const plainImapPassword = await decryptApiKey(row.imap_password, tenantId);
            if (plainImapPassword) {
                const encryptedImapPassword = await encryptApiKey(plainImapPassword, tenantId);
                if (encryptedImapPassword) {
                    updates.push('imap_password=?');
                    values.push(encryptedImapPassword);
                }
            }
        }

        if (isLegacyApiKeyCiphertext(row?.smtp_password)) {
            const plainSmtpPassword = await decryptApiKey(row.smtp_password, tenantId);
            if (plainSmtpPassword) {
                const encryptedSmtpPassword = await encryptApiKey(plainSmtpPassword, tenantId);
                if (encryptedSmtpPassword) {
                    updates.push('smtp_password=?');
                    values.push(encryptedSmtpPassword);
                }
            }
        }

        if (!updates.length) continue;
        await queryExecutor.query(
            `UPDATE user_email_configs
             SET ${updates.join(', ')}
             WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
            [...values, tenantId, userId, row.id]
        );
    }
};

const triggerLegacyEmailProfilePasswordReencrypt = (tenantId, userId) => {
    if (!tenantId || !userId) return;
    const key = makeLegacyReencryptKey(tenantId, userId);
    if (legacyEmailPasswordReencryptDone.has(key) || legacyEmailPasswordReencryptInFlight.has(key)) return;

    legacyEmailPasswordReencryptInFlight.add(key);
    void (async () => {
        try {
            await migrateLegacyEmailProfilePasswords(tenantId, userId);
            legacyEmailPasswordReencryptDone.add(key);
        } catch (error) {
            console.warn(
                `[Email Credential Migration] Legacy v0->v1 re-encrypt failed for user ${userId}:`,
                error?.message || error
            );
        } finally {
            legacyEmailPasswordReencryptInFlight.delete(key);
        }
    })();
};

const buildConfigUpdatePayload = ({ config, tenantId, encryptedPassword, includeInvoiceFolderPath = true }) => {
    const {
        profileName,
        imapHost,
        imapPort,
        imapTls,
        smtpHost,
        smtpPort,
        smtpTls,
        emailAddress,
        senderName,
        invoiceFolder
    } = config;

    const updates = ['tenant_id=?'];
    const values = [tenantId];

    if (profileName !== undefined) { updates.push('profile_name=?'); values.push(sanitizeProfileName(profileName)); }
    if (imapHost !== undefined) { updates.push('imap_host=?'); values.push(imapHost); }
    if (imapPort !== undefined) { updates.push('imap_port=?'); values.push(imapPort); }
    if (emailAddress !== undefined) { updates.push('imap_user=?'); values.push(emailAddress); }
    if (encryptedPassword) {
        updates.push('imap_password=?');
        values.push(encryptedPassword);
    }
    if (imapTls !== undefined) { updates.push('imap_tls=?'); values.push(imapTls); }

    if (smtpHost !== undefined) { updates.push('smtp_host=?'); values.push(smtpHost); }
    if (smtpPort !== undefined) { updates.push('smtp_port=?'); values.push(smtpPort); }
    if (emailAddress !== undefined) { updates.push('smtp_user=?'); values.push(emailAddress); }
    if (encryptedPassword) {
        updates.push('smtp_password=?');
        values.push(encryptedPassword);
    }
    if (smtpTls !== undefined) { updates.push('smtp_tls=?'); values.push(smtpTls); }
    if (emailAddress !== undefined) { updates.push('email_address=?'); values.push(emailAddress); }
    if (senderName !== undefined) { updates.push('sender_name=?'); values.push(senderName); }
    if (includeInvoiceFolderPath && invoiceFolder !== undefined) { updates.push('invoice_folder_path=?'); values.push(invoiceFolder); }

    return { updates, values };
};

const getUserConfigRowById = async (userId, configId, queryExecutor = pool) => {
    const tenantId = await getTenantIdForUser(userId, queryExecutor);
    const [rows] = await queryExecutor.query(
        `SELECT *
         FROM user_email_configs
         WHERE tenant_id <=> ? AND user_id = ? AND id = ?
         LIMIT 1`,
        [tenantId, userId, configId]
    );
    return rows[0] || null;
};

export const getActiveUserConfigRow = async (userId, queryExecutor = pool) => {
    const tenantId = await getTenantIdForUser(userId, queryExecutor);
    triggerLegacyEmailProfilePasswordReencrypt(tenantId, userId);
    const [rows] = await queryExecutor.query(
        `SELECT *
         FROM user_email_configs
         WHERE tenant_id <=> ? AND user_id = ?
         ORDER BY is_default DESC, updated_at DESC, id DESC
         LIMIT 1`,
        [tenantId, userId]
    );
    return rows[0] || null;
};

export const listUserConfigs = async (userId) => {
    const tenantId = await getTenantIdForUser(userId);
    const [rows] = await pool.query(
        `SELECT *
         FROM user_email_configs
         WHERE tenant_id <=> ? AND user_id = ?
         ORDER BY is_default DESC, updated_at DESC, id DESC`,
        [tenantId, userId]
    );
    const invoiceAutomation = await getUserInvoiceAutomationSettings(userId);
    const mailAutoSync = await getUserMailAutoSyncSettings(userId);
    return rows.map((row) => mapUserConfigRowToApi(row, invoiceAutomation, mailAutoSync));
};

export const switchUserConfig = async (userId, configId) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const tenantId = await getTenantIdForUser(userId, connection);
        const [activeRows] = await connection.query(
            `SELECT id, imap_host, imap_user, email_address
             FROM user_email_configs
             WHERE tenant_id <=> ? AND user_id = ?
             ORDER BY is_default DESC, updated_at DESC, id DESC
             LIMIT 1`,
            [tenantId, userId]
        );
        const previousActiveRow = activeRows[0] || null;

        const [targetRows] = await connection.query(
            `SELECT id, imap_host, imap_user, email_address
             FROM user_email_configs
             WHERE tenant_id <=> ? AND user_id = ? AND id = ?
             LIMIT 1`,
            [tenantId, userId, configId]
        );
        if (!targetRows.length) {
            throw new Error('Email profile not found.');
        }

        await connection.query(
            'UPDATE user_email_configs SET is_default = 0 WHERE tenant_id <=> ? AND user_id = ?',
            [tenantId, userId]
        );
        await connection.query(
            'UPDATE user_email_configs SET is_default = 1 WHERE tenant_id <=> ? AND user_id = ? AND id = ?',
            [tenantId, userId, configId]
        );
        const previousMailboxSyncKey = buildMailboxSyncKeyFromConfig(previousActiveRow);
        const targetMailboxSyncKey = buildMailboxSyncKeyFromConfig(targetRows[0]);
        if (previousMailboxSyncKey && targetMailboxSyncKey && previousMailboxSyncKey !== targetMailboxSyncKey) {
            await clearUserMailboxData(connection, tenantId, userId);
        }

        await connection.commit();
        if (targetMailboxSyncKey) {
            const knownMailboxSyncKeys = await getKnownMailboxSyncKeys(userId);
            if (knownMailboxSyncKeys.has(targetMailboxSyncKey)) {
                return { success: true, activeConfigId: Number(configId) };
            }
        }
        const [[folderCountRow]] = await pool.query(
            'SELECT COUNT(*) AS total FROM user_email_folders WHERE tenant_id <=> ? AND user_id = ?',
            [tenantId, userId]
        );
        const [[emailCountRow]] = await pool.query(
            'SELECT COUNT(*) AS total FROM emails WHERE tenant_id <=> ? AND user_id = ?',
            [tenantId, userId]
        );
        const hasMailboxCache = Number(folderCountRow?.total || 0) > 0 && Number(emailCountRow?.total || 0) > 0;
        if (hasMailboxCache) {
            if (targetMailboxSyncKey) {
                await markMailboxSyncKeyKnown(userId, targetMailboxSyncKey);
            }
            return { success: true, activeConfigId: Number(configId) };
        }
        // Warm up mailbox immediately after switch using encrypted credentials
        // already stored for the selected profile, so users don't have to re-enter password.
        try {
            await syncFolders(userId);
            await fetchInboxEmails(userId, 30, true);
            if (targetMailboxSyncKey) {
                await markMailboxSyncKeyKnown(userId, targetMailboxSyncKey);
            }
        } catch (warmupError) {
            console.warn(
                `[Email Profile Switch] Warm-up skipped for user ${userId}, profile ${configId}:`,
                warmupError?.message || warmupError
            );
        }
        return { success: true, activeConfigId: Number(configId) };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const createUserConfig = async (userId, config) => {
    const {
        imapHost,
        imapPort,
        imapTls,
        smtpHost,
        smtpPort,
        smtpTls,
        emailAddress,
        senderName,
        emailPassword,
        profileName,
        isDefault,
        invoiceFolder,
        invoiceAutomation,
        mailAutoSync
    } = config;

    if (!imapHost || !smtpHost || !emailAddress) {
        throw new Error('Hosts and email address are required');
    }

    const tenantId = await getTenantIdForUser(userId);
    const encryptedPassword = emailPassword ? await encryptApiKey(emailPassword, tenantId) : null;

    const [[countRow]] = await pool.query(
        'SELECT COUNT(*) AS total FROM user_email_configs WHERE tenant_id <=> ? AND user_id = ?',
        [tenantId, userId]
    );
    const shouldBeDefault = Boolean(isDefault) || Number(countRow?.total || 0) === 0;
    if (shouldBeDefault) {
        await pool.query(
            'UPDATE user_email_configs SET is_default = 0 WHERE tenant_id <=> ? AND user_id = ?',
            [tenantId, userId]
        );
    }

    const buildInsertPayload = (includeInvoiceFolderPath = true) => {
        const columns = [
            'tenant_id',
            'user_id',
            'profile_name',
            'is_default',
            'imap_host',
            'imap_port',
            'imap_user',
            'imap_password',
            'imap_tls',
            'smtp_host',
            'smtp_port',
            'smtp_user',
            'smtp_password',
            'smtp_tls',
            'email_address',
            'sender_name'
        ];
        const values = [
            tenantId,
            userId,
            sanitizeProfileName(profileName, `Profile ${Date.now()}`),
            shouldBeDefault ? 1 : 0,
            imapHost,
            imapPort || 993,
            emailAddress,
            encryptedPassword,
            imapTls,
            smtpHost,
            smtpPort || 465,
            emailAddress,
            encryptedPassword,
            smtpTls,
            emailAddress,
            senderName
        ];
        if (includeInvoiceFolderPath) {
            columns.push('invoice_folder_path');
            values.push(invoiceFolder);
        }
        return { columns, values };
    };

    const insertPayload = buildInsertPayload(true);
    let createdId;
    try {
        const [result] = await pool.query(
            `INSERT INTO user_email_configs (${insertPayload.columns.join(', ')})
             VALUES (${insertPayload.columns.map(() => '?').join(', ')})`,
            insertPayload.values
        );
        createdId = result.insertId;
    } catch (error) {
        if (!isUnknownInvoiceFolderColumnError(error)) {
            throw error;
        }
        const fallbackInsertPayload = buildInsertPayload(false);
        const [result] = await pool.query(
            `INSERT INTO user_email_configs (${fallbackInsertPayload.columns.join(', ')})
             VALUES (${fallbackInsertPayload.columns.map(() => '?').join(', ')})`,
            fallbackInsertPayload.values
        );
        createdId = result.insertId;
    }

    if (invoiceAutomation && typeof invoiceAutomation === 'object') {
        await saveUserInvoiceAutomationSettings(userId, invoiceAutomation);
    }
    if (mailAutoSync && typeof mailAutoSync === 'object') {
        await saveUserMailAutoSyncSettings(userId, mailAutoSync);
    }

    return await getUserConfigRowById(userId, createdId);
};

export const updateUserConfig = async (userId, configId, config) => {
    const tenantId = await getTenantIdForUser(userId);
    const existing = await getUserConfigRowById(userId, configId);
    if (!existing) {
        throw new Error('Email profile not found.');
    }

    const encryptedPassword = config.emailPassword ? await encryptApiKey(config.emailPassword, tenantId) : null;
    const updatePayload = buildConfigUpdatePayload({
        config,
        tenantId,
        encryptedPassword,
        includeInvoiceFolderPath: true
    });

    if (updatePayload.updates.length > 0) {
        try {
            await pool.query(
                `UPDATE user_email_configs
                 SET ${updatePayload.updates.join(', ')}
                 WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
                [...updatePayload.values, tenantId, userId, configId]
            );
        } catch (error) {
            if (!isUnknownInvoiceFolderColumnError(error) || config.invoiceFolder === undefined) {
                throw error;
            }
            const fallbackPayload = buildConfigUpdatePayload({
                config,
                tenantId,
                encryptedPassword,
                includeInvoiceFolderPath: false
            });
            if (fallbackPayload.updates.length > 0) {
                await pool.query(
                    `UPDATE user_email_configs
                     SET ${fallbackPayload.updates.join(', ')}
                     WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
                    [...fallbackPayload.values, tenantId, userId, configId]
                );
            }
        }
    }

    if (config.invoiceAutomation && typeof config.invoiceAutomation === 'object') {
        await saveUserInvoiceAutomationSettings(userId, config.invoiceAutomation);
    }
    if (config.mailAutoSync && typeof config.mailAutoSync === 'object') {
        await saveUserMailAutoSyncSettings(userId, config.mailAutoSync);
    }

    if (config.isDefault === true && !existing.is_default) {
        await switchUserConfig(userId, configId);
    }

    return await getUserConfigRowById(userId, configId);
};

export const deleteUserConfig = async (userId, configId) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const tenantId = await getTenantIdForUser(userId, connection);

        const [targetRows] = await connection.query(
            `SELECT id, is_default
             FROM user_email_configs
             WHERE tenant_id <=> ? AND user_id = ? AND id = ?
             LIMIT 1`,
            [tenantId, userId, configId]
        );
        if (!targetRows.length) {
            throw new Error('Email profile not found.');
        }

        const wasDefault = Number(targetRows[0].is_default || 0) === 1;
        const [deleteResult] = await connection.query(
            'DELETE FROM user_email_configs WHERE tenant_id <=> ? AND user_id = ? AND id = ?',
            [tenantId, userId, configId]
        );

        let fallbackConfigId = null;
        if (wasDefault) {
            const [remainingRows] = await connection.query(
                `SELECT id
                 FROM user_email_configs
                 WHERE tenant_id <=> ? AND user_id = ?
                 ORDER BY updated_at DESC, id DESC
                 LIMIT 1`,
                [tenantId, userId]
            );
            if (remainingRows.length > 0) {
                fallbackConfigId = Number(remainingRows[0].id);
                await connection.query(
                    'UPDATE user_email_configs SET is_default = 0 WHERE tenant_id <=> ? AND user_id = ?',
                    [tenantId, userId]
                );
                await connection.query(
                    'UPDATE user_email_configs SET is_default = 1 WHERE tenant_id <=> ? AND user_id = ? AND id = ?',
                    [tenantId, userId, fallbackConfigId]
                );
            }
        }

        await clearUserMailboxData(connection, tenantId, userId);

        await connection.commit();
        return {
            deleted: Number(deleteResult?.affectedRows || 0) > 0,
            switchedToConfigId: fallbackConfigId
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const saveUserConfig = async (userId, config) => {
    const activeConfig = await getActiveUserConfigRow(userId);
    if (!activeConfig) {
        await createUserConfig(userId, { ...config, profileName: config.profileName || 'Default', isDefault: true });
        return;
    }
    await updateUserConfig(userId, activeConfig.id, config);
};

export const getUserConfig = async (userId) => {
    const row = await getActiveUserConfigRow(userId);
    if (!row) return null;
    const invoiceAutomation = await getUserInvoiceAutomationSettings(userId);
    const mailAutoSync = await getUserMailAutoSyncSettings(userId);
    return mapUserConfigRowToApi(row, invoiceAutomation, mailAutoSync);
};

export const disconnectUserMailbox = async (userId, configId = null) => {
    let targetId = configId;
    if (!targetId) {
        const activeConfig = await getActiveUserConfigRow(userId);
        targetId = activeConfig?.id || null;
    }
    if (!targetId) {
        return { removedConfig: false, clearedMailboxData: true };
    }

    const result = await deleteUserConfig(userId, targetId);
    const [rows] = await pool.query('SELECT preferences FROM users WHERE id = ? LIMIT 1', [userId]);
    const currentPreferences = parseUserPreferences(rows?.[0]?.preferences);
    const nextPreferences = { ...currentPreferences };
    delete nextPreferences.mailAutoSync;
    delete nextPreferences.invoiceEmailAutomation;
    await pool.query('UPDATE users SET preferences = ? WHERE id = ?', [JSON.stringify(nextPreferences), userId]);

    return {
        removedConfig: result.deleted,
        clearedMailboxData: true
    };
};

export const testConnection = async (config) => {
    let imapSuccess = false;
    let smtpSuccess = false;
    let errorMsg = '';

    // Use emailAddress as username and emailPassword as password for both IMAP and SMTP
    const username = config.emailAddress;
    const password = config.emailPassword;

    // Test IMAP
    try {
        if (config.imapHost) {
            const imapConfig = {
                imap: {
                    user: username,
                    password: password,
                    host: config.imapHost,
                    port: parseInt(config.imapPort),
                    tls: config.imapTls,
                    authTimeout: 30000,  // 30 seconds
                    connTimeout: 30000,  // 30 seconds for connection
                    tlsOptions: { rejectUnauthorized: false }
                }
            };
            const connection = await imaps.connect(imapConfig);
            await connection.end();
            imapSuccess = true;
        }
    } catch (error) {
        console.error('IMAP connection error:', error);
        const _port = config.imapPort;
        let hint = '';
        if (error.message.includes('Timed out') || error.message.includes('timeout')) {
            hint = ' Check: 1) Firewall/network access, 2) Correct host/port, 3) Port 993 requires SSL, port 143 uses STARTTLS';
        }
        errorMsg += `IMAP Error: ${error.message}${hint}. `;
    }

    // Test SMTP
    try {
        if (config.smtpHost) {
            const transporter = nodemailer.createTransport({
                host: config.smtpHost,
                port: parseInt(config.smtpPort),
                secure: parseInt(config.smtpPort) === 465,
                auth: {
                    user: username,
                    pass: password
                },
                tls: {
                    rejectUnauthorized: false
                }
            });
            await transporter.verify();
            smtpSuccess = true;
        }
    } catch (error) {
        errorMsg += `SMTP Error: ${error.message}.`;
    }

    if (imapSuccess && smtpSuccess) {
        return { success: true };
    } else {
        return { success: false, error: errorMsg || 'Connection failed' };
    }
};

/**
 * Fetch emails from user's inbox and store in database
 * @param {number} userId - User ID
 * @param {number} limit - Maximum number of emails to fetch (default: 50)
 * @param {boolean} forceRefresh - Force fetch from IMAP even if we have cached emails
 * @returns {Promise<Array>} Array of email objects
 */
export const fetchInboxEmails = async (userId, limit = 50, forceRefresh = false) => {
    const tenantId = await getTenantIdForUser(userId);
    const config = await getActiveUserConfigRow(userId);
    if (!config) {
        throw new Error('Email configuration not found. Please configure your email settings first.');
    }
    const targetFolder = String(config.invoice_folder_path || 'INBOX').trim() || 'INBOX';
    const readCachedEmails = async () => {
        const [dbEmails] = await pool.query(
            `SELECT * FROM emails 
             WHERE tenant_id <=> ? AND user_id = ? AND folder_path = ? 
             ORDER BY email_date DESC 
             LIMIT ?`,
            [tenantId, userId, targetFolder, limit]
        );

        return dbEmails.map(email => ({
            uid: email.uid,
            messageId: email.message_id,
            from: email.from_address,
            to: email.to_address,
            subject: email.subject,
            date: email.email_date,
            body: email.body,
            flags: (() => {
                try {
                    if (!email.flags) return [];
                    if (typeof email.flags === 'object') return email.flags;

                    let safeFlags = email.flags;
                    if (safeFlags.includes('"\\') && !safeFlags.includes('"\\\\')) {
                        safeFlags = safeFlags.replace(/"\\/g, '"\\\\');
                    }

                    return JSON.parse(safeFlags);
                } catch (e) {
                    console.warn(`[SafeParse] Failed to parse flags for email ${email.uid} ("${email.flags}"): ${e.message}`);
                    return [];
                }
            })(),
            isRead: !!email.is_read,
            hasAttachments: !!email.has_attachments
        }));
    };

    // First, try to get emails from database
    if (!forceRefresh) {
        // Return DB results even if empty - don't fallback to IMAP unless forced
        return await readCachedEmails();
    }

    // If no cached emails or force refresh, fetch from IMAP
    const imapPassword = config.imap_password ? await decryptApiKey(config.imap_password, tenantId) : null;

    if (!imapPassword) {
        throw new Error('IMAP password not configured');
    }

    const imapConfig = {
        imap: {
            user: String(config.imap_user || config.email_address || '').trim(),
            password: imapPassword,
            host: config.imap_host,
            port: parseInt(config.imap_port),
            tls: !!config.imap_tls,
            authTimeout: 30000,
            connTimeout: 30000,
            tlsOptions: { rejectUnauthorized: false }
        }
    };

    let connection;
    try {
        connection = await imaps.connect(imapConfig);
        // console.log('Connection ID:', connection.id);
        await connection.openBox(targetFolder);

        const searchCriteria = ['ALL'];
        const fetchOptions = {
            bodies: ['HEADER', 'TEXT', ''],  // Fetch headers, text, and all parts (HTML will be in full body)
            struct: true,
            markSeen: false
        };

        const messages = await connection.search(searchCriteria, fetchOptions);

        // Sort by date (newest first) and limit
        const sortedMessages = messages
            .sort((a, b) => {
                const dateA = new Date(a.parts?.find(p => p.which === 'HEADER')?.body?.date?.[0] || 0);
                const dateB = new Date(b.parts?.find(p => p.which === 'HEADER')?.body?.date?.[0] || 0);
                return dateB - dateA;
            })
            .slice(0, limit);

        // Parse and store emails
        const emails = [];
        for (const message of sortedMessages) {
            const header = message.parts?.find(part => part.which === 'HEADER')?.body || {};

            // Extract email body - prefer HTML, fallback to plain text
            let htmlBody = '';
            let textBody = '';

            // Get all parts
            const allParts = message.parts || [];

            // Track MIME parts for charset detection
            let htmlMimePart = '';
            let textMimePart = '';

            // Find HTML and text parts - use proper IMAP structure
            for (const part of allParts) {
                if (part.which === 'TEXT') {
                    textBody = part.body || '';
                } else if (part.which === '') {
                    // This is the full raw body
                    const fullBody = part.body || '';

                    if (typeof fullBody === 'string' && fullBody.length > 0) {
                        // Try multiple strategies to extract HTML

                        // Strategy 1: Look for complete HTML document
                        let htmlMatch = fullBody.match(/<!DOCTYPE html[\s\S]*?<\/html>/i);
                        if (!htmlMatch) {
                            htmlMatch = fullBody.match(/<html[\s\S]*?<\/html>/i);
                        }
                        if (htmlMatch) {
                            htmlBody = htmlMatch[0];
                            htmlMimePart = fullBody; // Save full body as MIME part for charset detection
                        }

                        // Strategy 2: If no complete HTML, try MIME multipart parsing
                        if (!htmlBody) {
                            // Find the HTML part in multipart message
                            // Look for Content-Type: text/html and extract everything until next boundary
                            const parts = fullBody.split(/--[^\r\n]+/);
                            for (const mimePart of parts) {
                                if (/Content-Type:\s*text\/html/i.test(mimePart)) {
                                    // Extract content after headers (double newline)
                                    const contentMatch = mimePart.match(/\r?\n\r?\n([\s\S]+)/);
                                    if (contentMatch) {
                                        htmlBody = contentMatch[1].trim();
                                        htmlMimePart = mimePart; // Save MIME part for charset detection
                                        break;
                                    }
                                }
                                // Also try to get plain text if not found yet
                                if (!textBody && /Content-Type:\s*text\/plain/i.test(mimePart)) {
                                    const contentMatch = mimePart.match(/\r?\n\r?\n([\s\S]+)/);
                                    if (contentMatch) {
                                        textBody = contentMatch[1].trim();
                                        textMimePart = mimePart; // Save MIME part for charset detection
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Get the full MIME part for context (fallback)
            const fullBodyPart = allParts.find(p => p.which === '')?.body || '';

            // Extract charset from MIME parts
            // Only consider charset if it's part of a Content-Type header (avoid matching body content)
            let htmlCharset = null;
            if (htmlMimePart && /Content-Type:/i.test(htmlMimePart)) {
                htmlCharset = htmlMimePart.match(/charset=["']?([^"'\s;]+)/i);
            }

            let _textCharset = null;
            if (textMimePart && /Content-Type:/i.test(textMimePart)) {
                _textCharset = textMimePart.match(/charset=["']?([^"'\s;]+)/i);
            }

            // If no charset in MIME part, try to find it in HTML meta tag
            if (!htmlCharset && htmlBody) {
                htmlCharset = htmlBody.match(/<meta[^>]+charset=["']?([^"'\s>]+)/i);
                if (htmlCharset) {
                    // Add charset to MIME part for decoder
                    htmlMimePart = `Content-Type: text/html; charset=${htmlCharset[1]}\r\n\r\n` + htmlMimePart;
                }
            }

            // Decode using specific MIME parts for accurate charset detection
            htmlBody = decodeEmailContent(htmlBody, htmlMimePart || fullBodyPart);
            textBody = decodeEmailContent(textBody, textMimePart || fullBodyPart);

            // Use HTML if available, otherwise plain text
            const body = htmlBody || textBody || '';

            // Helper to recursively check for attachments
            const hasAttachmentsRecursive = (parts) => {
                if (!parts) return false;
                return parts.some(part => {
                    if (part.disposition?.type === 'attachment') return true;
                    if (part.parts?.length > 0) return hasAttachmentsRecursive(part.parts);
                    return false;
                });
            };

            const emailData = {
                uid: message.attributes.uid,
                messageId: clampStringForDb(header['message-id']?.[0] || '', 500),
                from: clampStringForDb(header.from?.[0] || '', 500),
                to: clampStringForDb(header.to?.[0] || '', 500),
                subject: clampStringForDb(header.subject?.[0] || '(No Subject)', 1000),
                date: header.date?.[0] || new Date().toISOString(),
                body: body,
                flags: message.attributes.flags || [],
                isRead: message.attributes.flags?.includes('\\Seen') || false,
                hasAttachments: hasAttachmentsRecursive(message.attributes.struct) || false
            };

            // Store in database (INSERT IGNORE to avoid duplicates)
            let emailId;
            try {
                const [result] = await pool.query(
                    `INSERT INTO emails 
                    (tenant_id, user_id, uid, message_id, from_address, to_address, subject, body, email_date, is_read, has_attachments, flags, folder_path)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                    id = LAST_INSERT_ID(id),
                    is_read = VALUES(is_read),
                    flags = VALUES(flags),
                    updated_at = CURRENT_TIMESTAMP`,
                    [
                        tenantId,
                        userId,
                        emailData.uid,
                        emailData.messageId,
                        emailData.from,
                        emailData.to,
                        emailData.subject,
                        emailData.body,
                        new Date(emailData.date),
                        emailData.isRead ? 1 : 0,
                        emailData.hasAttachments ? 1 : 0,
                        JSON.stringify(emailData.flags),
                        clampStringForDb(targetFolder, 500)
                    ]
                );
                emailId = result.insertId;
            } catch (dbError) {
                console.error('Error storing email in database:', dbError);
                // Continue even if one email fails to store
                emails.push(emailData);
                continue;
            }

            // Process attachments if any
            if (emailData.hasAttachments && message.attributes.struct) {
                try {
                    await processEmailAttachments(connection, message, emailId, userId);
                } catch (attachError) {
                    console.error(`Error processing attachments for email ${emailId}:`, attachError);
                    // Continue even if attachment processing fails
                }
            }

            emails.push(emailData);
        }

        await connection.end();
        return emails;

    } catch (error) {
        if (connection) {
            try {
                await connection.end();
            } catch {
                // Ignore cleanup errors
            }
        }
        if (forceRefresh) {
            const transientProviderError = /try again later|temporar|throttl|rate limit/i.test(String(error?.message || ''));
            if (transientProviderError) {
                console.warn('[Email Inbox Fetch] Provider temporarily unavailable during refresh, reusing cached inbox emails.');
                return await readCachedEmails();
            }
        }
        console.error('Error fetching inbox emails:', error);
        throw new Error(`Failed to fetch emails: ${error.message}`);
    }
};

/**
 * Process and upload email attachments to OSS
 * @param {object} connection - IMAP connection
 * @param {object} message - Email message object
 * @param {number} emailId - Database email ID
 * @param {number} userId - User ID
 */
const processEmailAttachments = async (connection, message, emailId, userId) => {
    const struct = message.attributes.struct;

    const [[quotaUser]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [userId]);
    const attachmentTenantId = quotaUser?.tenant_id ? String(quotaUser.tenant_id) : null;

    // Find all attachment parts
    const attachmentParts = [];
    const findAttachments = (parts, partIdPrefix = '') => {
        parts.forEach((part, index) => {
            const currentPartNumber = partIdPrefix ? `${partIdPrefix}.${index + 1}` : `${index + 1}`;
            // console.log('Checking part:', currentPartNumber, part.type, part.subtype, part.disposition);

            // Check if this part is an attachment
            if (part.disposition && part.disposition.type && part.disposition.type.toUpperCase() === 'ATTACHMENT') {
                const filename = part.disposition.params?.filename ||
                    part.params?.name ||
                    `attachment_${currentPartNumber}`;

                // console.log(`Found attachment: ${filename} at ${currentPartNumber}`);
                attachmentParts.push({
                    partNumber: currentPartNumber,
                    filename: filename,
                    contentType: part.type + '/' + part.subtype,
                    size: part.size
                });
            }

            // Recursively check sub-parts
            if (part.parts && part.parts.length > 0) {
                findAttachments(part.parts, currentPartNumber);
            }
        });
    };

    findAttachments(struct);
    // console.log(`Total attachments found: ${attachmentParts.length}`);

    if (attachmentParts.length === 0) {
        return;
    }

    // Fetch and upload each attachment
    for (const attachment of attachmentParts) {
        // console.log(`Processing attachment: ${attachment.filename}`);
        try {
            // Fetch the attachment content
            const parts = await connection.getPartData(message, attachment.partNumber);

            if (!parts || parts.length === 0) {
                console.warn(`No data found for attachment ${attachment.filename}`);
                continue;
            }

            const attachmentBuffer = Buffer.from(parts, 'base64');

            // Upload to OSS
            try {
                await throwIfStorageQuotaExceeded(attachmentTenantId, attachmentBuffer.length);
                const { url, path } = await uploadToOSS(
                    attachmentBuffer,
                    attachment.filename,
                    `email-attachments/${userId}`,
                    attachmentTenantId
                );

                // Store attachment metadata in database
                await pool.query(
                    `INSERT INTO email_attachments 
                    (tenant_id, email_id, filename, content_type, size, oss_path, oss_url)
                    VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        attachmentTenantId,
                        emailId,
                        attachment.filename,
                        attachment.contentType,
                        attachment.size || attachmentBuffer.length,
                        path,
                        url
                    ]
                );


            } catch (ossError) {
                console.error(`Failed to upload attachment ${attachment.filename} to OSS:`, ossError.message);
                // Continue with next attachment even if one fails
            }
        } catch (fetchError) {
            console.error(`Error fetching attachment ${attachment.filename}:`, fetchError.message);
            // Continue with next attachment
        }
    }
};

/**
 * Send an email via SMTP
 * @param {number} userId - User ID
 * @param {Object} emailData - Email data (to, cc, bcc, subject, body, isHtml, attachments)
 * @returns {Promise<Object>} Result with success status and messageId
 */
export const sendEmail = async (userId, emailData) => {
    const { to, cc, bcc, subject, body, isHtml = true, attachments = [] } = emailData;
    const normalizeRecipients = (value) => {
        if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
        if (typeof value === 'string') {
            return value.split(',').map((item) => item.trim()).filter(Boolean);
        }
        return [];
    };
    const toRecipients = normalizeRecipients(to);
    const ccRecipients = normalizeRecipients(cc);
    const bccRecipients = normalizeRecipients(bcc);
    if (toRecipients.length === 0) {
        throw new Error('At least one recipient is required.');
    }

    const tenantId = await getTenantIdForUser(userId);
    const config = await getActiveUserConfigRow(userId);
    if (!config) {
        throw new Error('Email configuration not found. Please configure your email settings first.');
    }
    const smtpPassword = await decryptApiKey(config.smtp_password, tenantId);
    if (!smtpPassword) {
        throw new Error('SMTP password is not configured. Please update email settings.');
    }
    const smtpPort = Number(config.smtp_port) || 465;
    const senderAddress = String(config.email_address || config.smtp_user || '').trim();
    const senderName = String(config.sender_name || '').trim();

    // Create SMTP transporter
    const transporter = nodemailer.createTransport({
        host: config.smtp_host,
        port: smtpPort,
        secure: config.smtp_tls === 1 || smtpPort === 465,
        auth: {
            user: config.smtp_user,
            pass: smtpPassword
        },
        connectionTimeout: 30000,
        greetingTimeout: 30000,
        socketTimeout: 30000,
        tls: {
            rejectUnauthorized: false
        }
    });

    // Prepare email options
    const mailOptions = {
        from: senderName && senderAddress ? `${senderName} <${senderAddress}>` : (senderAddress || config.smtp_user),
        to: toRecipients.join(', '),
        subject: subject || '(No Subject)',
    };

    // Add CC and BCC if provided
    if (ccRecipients.length > 0) {
        mailOptions.cc = ccRecipients.join(', ');
    }
    if (bccRecipients.length > 0) {
        mailOptions.bcc = bccRecipients.join(', ');
    }

    // Set body content
    if (isHtml) {
        mailOptions.html = body;
    } else {
        mailOptions.text = body;
    }

    // Add attachments if provided
    if (attachments && attachments.length > 0) {
        mailOptions.attachments = attachments.map(att => ({
            filename: att.filename,
            content: att.content, // Buffer or base64 string
            contentType: att.contentType,
            encoding: att.encoding || 'base64'
        }));
    }

    try {
        // Send email
        const info = await transporter.sendMail(mailOptions);
        console.log(`[Email Send] Successfully sent email to ${toRecipients.length} recipients, MessageID: ${info.messageId}`);

        return {
            success: true,
            messageId: info.messageId,
            response: info.response
        };
    } catch (error) {
        console.error('[Email Send] Failed to send email:', error.message);
        throw new Error(`Failed to send email: ${error.message}`);
    }
};

/**
 * Synchronize email folders from IMAP server
 * Fetches the folder/mailbox structure and stores it in the database
 */
export const syncFolders = async (userId) => {
    const lockKey = String(userId || '');
    const existingSync = folderSyncInFlightByUser.get(lockKey);
    if (existingSync) {
        return await existingSync;
    }
    const lastRunAt = Number(folderSyncLastRunAtByUser.get(lockKey) || 0);
    const now = Date.now();
    if (lastRunAt > 0 && now - lastRunAt < FOLDER_SYNC_COOLDOWN_MS) {
        return await getUserFolders(userId);
    }

    const syncTask = (async () => {
        try {
            console.log(`[Email Folder Sync] Starting folder synchronization for user ${userId}`);
            const tenantId = await getTenantIdForUser(userId);
            const config = await getActiveUserConfigRow(userId);
            if (!config) {
                throw new Error('Email configuration not found');
            }
            const imapUser = String(config.imap_user || config.email_address || '').trim();
            if (!config.imap_host || !imapUser) {
                throw new Error('Active profile is missing IMAP host or mailbox. Please update email settings.');
            }
            const imapPassword = config.imap_password ? await decryptApiKey(config.imap_password, tenantId) : null;
            if (!imapPassword) {
                throw new Error('Active profile is missing IMAP password. Please update email settings.');
            }
            const imapConfig = {
                imap: {
                    user: imapUser,
                    password: imapPassword,
                    host: config.imap_host,
                    port: config.imap_port,
                    tls: config.imap_tls === 1,
                    tlsOptions: { rejectUnauthorized: false },
                    authTimeout: 10000
                }
            };

            // Connect to IMAP server
            const connection = await imaps.connect(imapConfig);

            // Get list of all mailboxes/folders
            const boxes = await connection.getBoxes();

            // Parse folder structure
            const folders = parseFolderStructure(boxes);

            console.log(`[Email Folder Sync] Found ${folders.length} folders`);

            // Close connection
            connection.end();

            // Store folders in database
            await storeFolders(userId, tenantId, folders);

            console.log(`[Email Folder Sync] Successfully synchronized ${folders.length} folders for user ${userId}`);
            folderSyncLastRunAtByUser.set(lockKey, Date.now());

            return folders;
        } catch (error) {
            const transientProviderError = /try again later|temporar|throttl|rate limit/i.test(String(error?.message || ''));
            if (transientProviderError) {
                try {
                    const cachedFolders = await getUserFolders(userId);
                    if (Array.isArray(cachedFolders) && cachedFolders.length > 0) {
                        console.warn('[Email Folder Sync] Provider temporarily unavailable, reusing cached folders.');
                        folderSyncLastRunAtByUser.set(lockKey, Date.now());
                        return cachedFolders;
                    }
                    console.warn('[Email Folder Sync] Provider temporarily unavailable and no cached folders. Returning empty folder list.');
                    folderSyncLastRunAtByUser.set(lockKey, Date.now());
                    return [];
                } catch {
                    console.warn('[Email Folder Sync] Provider temporarily unavailable. Returning empty folder list.');
                    folderSyncLastRunAtByUser.set(lockKey, Date.now());
                    return [];
                }
            }
            console.error('[Email Folder Sync] Failed to synchronize folders:', error.message);
            throw new Error(`Failed to synchronize folders: ${error.message}`);
        }
    })();

    folderSyncInFlightByUser.set(lockKey, syncTask);
    try {
        return await syncTask;
    } finally {
        if (folderSyncInFlightByUser.get(lockKey) === syncTask) {
            folderSyncInFlightByUser.delete(lockKey);
        }
    }
};

/**
 * Parse IMAP folder structure into flat array
 */
function parseFolderStructure(boxes, parentPath = '', result = []) {
    for (const [name, box] of Object.entries(boxes)) {
        const fullPath = parentPath ? `${parentPath}/${name}` : name;

        // Determine folder type based on attributes and name
        let folderType = 'custom';
        const lowerName = name.toLowerCase();
        const attributes = box.attribs || [];

        if (attributes.includes('\\Inbox') || lowerName === 'inbox') {
            folderType = 'inbox';
        } else if (attributes.includes('\\Sent') || lowerName === 'sent' || lowerName.includes('sent')) {
            folderType = 'sent';
        } else if (attributes.includes('\\Trash') || lowerName === 'trash' || lowerName.includes('trash') || lowerName.includes('deleted')) {
            folderType = 'trash';
        } else if (attributes.includes('\\Drafts') || lowerName === 'drafts' || lowerName.includes('draft')) {
            folderType = 'drafts';
        } else if (attributes.includes('\\Junk') || lowerName === 'spam' || lowerName === 'junk') {
            folderType = 'spam';
        } else if (attributes.includes('\\Archive') || lowerName === 'archive') {
            folderType = 'archive';
        }

        result.push({
            name: name,
            fullPath: fullPath,
            type: folderType,
            delimiter: box.delimiter || '/',
            attributes: attributes,
            hasChildren: box.children && Object.keys(box.children).length > 0
        });

        // Recursively parse children
        if (box.children && Object.keys(box.children).length > 0) {
            parseFolderStructure(box.children, fullPath, result);
        }
    }

    return result;
}

/**
 * Store folders in database
 */
async function storeFolders(userId, tenantId, folders) {
    // Delete existing folders for this user
    await pool.query('DELETE FROM user_email_folders WHERE tenant_id <=> ? AND user_id = ?', [tenantId, userId]);

    // Insert new folders
    if (folders.length > 0) {
        const values = folders.map(folder => [
            tenantId,
            userId,
            folder.name,
            folder.fullPath,
            folder.type,
            folder.delimiter,
            JSON.stringify(folder.attributes),
            folder.hasChildren ? 1 : 0
        ]);

        await pool.query(
            `INSERT INTO user_email_folders 
            (tenant_id, user_id, folder_name, folder_path, folder_type, delimiter, attributes, has_children) 
            VALUES ?`,
            [values]
        );
    }
}

/**
 * Get user's email folders from database
 */
export const getUserFolders = async (userId) => {
    const tenantId = await getTenantIdForUser(userId);
    const [rows] = await pool.query(
        `SELECT id, folder_name, folder_path, folder_type, delimiter, attributes, has_children, created_at 
         FROM user_email_folders 
         WHERE tenant_id <=> ? AND user_id = ? 
         ORDER BY 
            CASE folder_type
                WHEN 'inbox' THEN 1
                WHEN 'sent' THEN 2
                WHEN 'drafts' THEN 3
                WHEN 'trash' THEN 4
                WHEN 'spam' THEN 5
                WHEN 'archive' THEN 6
                ELSE 7
            END,
            folder_path ASC`,
        [tenantId, userId]
    );

    if (!Array.isArray(rows)) {
        console.error('getUserFolders: rows is not an array', rows);
        return [];
    }

    return rows.map(row => ({
        id: row.id,
        name: row.folder_name,
        path: row.folder_path,
        type: row.folder_type,
        delimiter: row.delimiter,
        attributes: JSON.parse(row.attributes || '[]'),
        hasChildren: row.has_children === 1,
        createdAt: row.created_at
    }));
};

/**
 * Run invoice monitoring for current user and auto-import attachments as invoices.
 */
export const runInvoiceMonitor = async (userId, options = {}) => {
    const maxEmails = Math.max(1, Math.min(Number(options?.limit) || 30, 100));
    const tenantId = await getTenantIdForUser(userId);
    const cfg = await getActiveUserConfigRow(userId);
    if (!cfg) {
        throw new Error('Email configuration not found. Please configure your invoice email first.');
    }
    const folderPath = String(cfg.invoice_folder_path || 'INBOX').trim() || 'INBOX';
    const automation = await getUserInvoiceAutomationSettings(userId);
    if (!automation.enabled) {
        return {
            success: true,
            skipped: true,
            reason: 'Invoice monitoring is disabled for this user.'
        };
    }

    // Force refresh to ingest latest emails + attachments in selected invoice folder.
    await fetchInboxEmails(userId, maxEmails, true);

    const [attachments] = await pool.query(
        `SELECT 
            ea.id,
            ea.email_id,
            ea.filename,
            ea.content_type,
            ea.size,
            ea.oss_path,
            ea.oss_url,
            e.subject,
            e.from_address,
            e.folder_path
        FROM email_attachments ea
        INNER JOIN emails e ON e.id = ea.email_id
        WHERE e.tenant_id <=> ? AND e.user_id = ? AND e.folder_path = ?
        ORDER BY ea.created_at DESC
        LIMIT ?`,
        [tenantId, userId, folderPath, maxEmails * 5]
    );

    let inspected = 0;
    let imported = 0;
    let parsed = 0;
    let skipped = 0;
    const errors = [];
    const senderFilter = String(automation.senderIncludes || '').toLowerCase();
    const subjectFilter = String(automation.subjectIncludes || '').toLowerCase();

    for (const att of attachments || []) {
        inspected += 1;
        try {
            const fileName = String(att.filename || '').trim();
            const _lowerName = fileName.toLowerCase();
            const contentType = normalizeContentType(att.content_type, fileName);
            const isInvoiceLikeFile = contentType.startsWith('image/') || contentType.includes('pdf');
            if (!isInvoiceLikeFile) {
                skipped += 1;
                continue;
            }
            const fromAddr = String(att.from_address || '').toLowerCase();
            const subject = String(att.subject || '').toLowerCase();
            if (senderFilter && !fromAddr.includes(senderFilter)) {
                skipped += 1;
                continue;
            }
            if (subjectFilter && !subject.includes(subjectFilter)) {
                skipped += 1;
                continue;
            }

            const filePath = String(att.oss_path || '').trim();
            const fileUrl = String(att.oss_url || '').trim();
            if (!filePath || !fileUrl) {
                skipped += 1;
                continue;
            }

            const existing = await pool.query(
                'SELECT id FROM invoices WHERE tenant_id <=> ? AND user_id = ? AND file_path = ? LIMIT 1',
                [tenantId, userId, filePath]
            );
            const existingRows = existing?.[0] || [];
            if (existingRows.length > 0) {
                skipped += 1;
                continue;
            }

            let parsedData = {};
            let parseFailed = false;
            if (automation.autoParse) {
                parsedData = await parseInvoiceAttachmentIfNeeded(att, automation, tenantId);
                parseFailed = !shouldTreatParseAsSuccess(parsedData);
                if (!parseFailed) parsed += 1;
            }

            await invoiceService.createInvoice({
                tenant_id: tenantId,
                user_id: Number(userId),
                file_name: fileName || `email-attachment-${att.id}`,
                file_path: filePath,
                file_url: fileUrl,
                file_type: contentType,
                file_size: att.size || null,
                md5: null,
                amount: parsedData.amount ?? null,
                invoice_date: parsedData.date || null,
                invoice_number: parsedData.invoiceNumber || null,
                seller: parsedData.seller || null,
                invoice_type: parsedData.type || null,
                city: parsedData.city || null,
                category: null,
                subcategory: null,
                parse_failed: parseFailed,
                notes: automation.autoParse ? buildInvoiceNotes(parsedData) : null
            });
            imported += 1;
        } catch (error) {
            errors.push(String(error?.message || error));
        }
    }

    return {
        success: true,
        folderPath,
        automation,
        summary: {
            inspected,
            imported,
            parsed,
            skipped,
            errors: errors.length
        },
        errors: errors.slice(0, 20)
    };
};

// Export folder sync functions
export {
    syncFolderEmails,
    syncAllFolders,
    getFolderEmails,
    getMailboxEmails,
    getEmailLabels,
    setEmailLabels,
    getThreadEmails,
    getCategoryEmails,
    batchEmailAction,
    syncProviderMetadata,
    getFolderSyncStatus,
    setEmailReadStatus,
    setEmailStarStatus,
    moveEmailToFolder,
    moveEmailToTrash
} from './folderSync.service.js';
