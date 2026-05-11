import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';

const KEY_NAMES = {
    fromName: 'notification_mail_from_name',
    fromEmail: 'notification_mail_email_from',
    smtpHost: 'notification_mail_smtp_host',
    smtpPort: 'notification_mail_smtp_port',
    smtpUser: 'notification_mail_smtp_user',
    smtpPassCipher: 'notification_mail_smtp_pass_ciphertext',
};

const ALL_KEYS = Object.values(KEY_NAMES);
const DEFAULTS = {
    from_name: '',
    email_from: '',
    smtp_host: '',
    smtp_port: '587',
    smtp_user: '',
    smtp_pass: '',
};

const normalizeText = (value) => String(value || '').trim();

export async function getPlatformNotificationMailSettings() {
    const placeholders = ALL_KEYS.map(() => '?').join(', ');
    const [rows] = await pool.execute(
        `SELECT key_name, value
         FROM operation_platform_config
         WHERE key_name IN (${placeholders})`,
        ALL_KEYS
    );
    const valueByKey = new Map((rows || []).map((row) => [String(row.key_name), String(row.value || '')]));
    const smtpPassCipher = valueByKey.get(KEY_NAMES.smtpPassCipher) || '';
    const smtpPass = smtpPassCipher ? normalizeText(await decrypt(smtpPassCipher, null)) : '';
    return {
        from_name: normalizeText(valueByKey.get(KEY_NAMES.fromName) || ''),
        email_from: normalizeText(valueByKey.get(KEY_NAMES.fromEmail) || ''),
        smtp_host: normalizeText(valueByKey.get(KEY_NAMES.smtpHost) || ''),
        smtp_port: normalizeText(valueByKey.get(KEY_NAMES.smtpPort) || '') || DEFAULTS.smtp_port,
        smtp_user: normalizeText(valueByKey.get(KEY_NAMES.smtpUser) || ''),
        smtp_pass: smtpPass,
    };
}

export async function updatePlatformNotificationMailSettings(payload = {}) {
    const next = {
        from_name: normalizeText(payload.from_name),
        email_from: normalizeText(payload.email_from),
        smtp_host: normalizeText(payload.smtp_host),
        smtp_port: normalizeText(payload.smtp_port) || DEFAULTS.smtp_port,
        smtp_user: normalizeText(payload.smtp_user),
        smtp_pass: normalizeText(payload.smtp_pass),
    };

    const smtpPassCipher = next.smtp_pass ? await encrypt(next.smtp_pass, null) : '';
    const rowsToSave = [
        [KEY_NAMES.fromName, next.from_name],
        [KEY_NAMES.fromEmail, next.email_from],
        [KEY_NAMES.smtpHost, next.smtp_host],
        [KEY_NAMES.smtpPort, next.smtp_port],
        [KEY_NAMES.smtpUser, next.smtp_user],
        [KEY_NAMES.smtpPassCipher, smtpPassCipher],
    ];

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        for (const [keyName, value] of rowsToSave) {
             
            await conn.execute(
                `INSERT INTO operation_platform_config (key_name, value)
                 VALUES (?, ?)
                 ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()`,
                [keyName, value]
            );
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    return getPlatformNotificationMailSettings();
}
