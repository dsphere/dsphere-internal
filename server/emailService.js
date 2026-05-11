import nodemailer from 'nodemailer';
import pool from './db.js';
import { decrypt } from './encryption.js';

const normalize = (value) => String(value || '').trim();
const hasRequiredSmtpConfig = (settings = {}) =>
  Boolean(normalize(settings.smtp_host) && normalize(settings.smtp_user) && normalize(settings.smtp_pass));

export const sendEmail = async (to, subject, html) => {
  // 1. Try to fetch settings from platform-level config (global for all tenants).
  let dbSettings = {};
  try {
    const keyNames = [
      'notification_mail_smtp_host',
      'notification_mail_smtp_port',
      'notification_mail_smtp_user',
      'notification_mail_smtp_pass_ciphertext',
      'notification_mail_from_name',
      'notification_mail_email_from',
    ];
    const placeholders = keyNames.map(() => '?').join(', ');
    const [rows] = await pool.query(
      `SELECT key_name, value
       FROM operation_platform_config
       WHERE key_name IN (${placeholders})`,
      keyNames
    );
    const valueByKey = new Map((rows || []).map((row) => [String(row.key_name), String(row.value || '')]));
    const smtpPassCipher = normalize(valueByKey.get('notification_mail_smtp_pass_ciphertext') || '');
    if (smtpPassCipher) {
      dbSettings.smtp_pass = normalize(await decrypt(smtpPassCipher, null) || '');
    }
    dbSettings.smtp_host = normalize(valueByKey.get('notification_mail_smtp_host') || '');
    dbSettings.smtp_port = normalize(valueByKey.get('notification_mail_smtp_port') || '');
    dbSettings.smtp_user = normalize(valueByKey.get('notification_mail_smtp_user') || '');
    dbSettings.from_name = normalize(valueByKey.get('notification_mail_from_name') || '');
    dbSettings.email_from = normalize(valueByKey.get('notification_mail_email_from') || '');
  } catch {
    console.warn('Warning: Could not fetch operation_platform_config notification mail settings.');
  }

  // 2. Legacy fallback: keep supporting old tenant_email_settings config during migration.
  if (!dbSettings.smtp_host || !dbSettings.smtp_user || !dbSettings.smtp_pass) {
    try {
      const [rows] = await pool.query('SELECT * FROM `tenant_email_settings` ORDER BY `tenant_id` ASC LIMIT 1');
      if (Array.isArray(rows) && rows[0]) {
        const row = rows[0];
        const tid = row.tenant_id;
        const keys = [
          'smtp_host', 'smtp_port', 'smtp_user', 'email_pass', 'smtp_pass', 'imap_pass',
          'from_name', 'email_from'
        ];
        for (const k of keys) {
          let v = row[k];
          if (v == null || String(v).trim() === '') continue;
          if (k === 'email_pass' || k === 'smtp_pass' || k === 'imap_pass') {
            v = await decrypt(String(v), tid);
          }
          if (v != null && String(v).trim() !== '' && !dbSettings[k]) {
            dbSettings[k] = String(v);
          }
        }
      }
    } catch {
      // If DB fails, we continue to env var config below.
      console.warn('Warning: Could not fetch tenant_email_settings from DB for email configuration.');
    }
  }

  // 3. Resolve SMTP source.
  // Prefer the complete DB config so Operation Platform can use the settings
  // maintained in operation_platform_config without being partially overridden
  // by stale/partial environment variables.
  const envSettings = {
    smtp_host: normalize(process.env.SMTP_HOST),
    smtp_port: normalize(process.env.SMTP_PORT),
    smtp_user: normalize(process.env.SMTP_USER),
    smtp_pass: normalize(process.env.SMTP_PASS),
    from_name: normalize(process.env.SMTP_FROM_NAME),
    email_from: normalize(process.env.SMTP_FROM_EMAIL),
  };
  const useDbSmtp = hasRequiredSmtpConfig(dbSettings);
  const useEnvSmtp = hasRequiredSmtpConfig(envSettings);
  const smtpSource = useDbSmtp
    ? dbSettings
    : (useEnvSmtp
      ? envSettings
      : {
          smtp_host: envSettings.smtp_host || dbSettings.smtp_host,
          smtp_port: envSettings.smtp_port || dbSettings.smtp_port,
          smtp_user: envSettings.smtp_user || dbSettings.smtp_user,
          smtp_pass: envSettings.smtp_pass || dbSettings.smtp_pass,
          from_name: envSettings.from_name || dbSettings.from_name,
          email_from: envSettings.email_from || dbSettings.email_from,
        });

  // 4. Merge final configuration
  const config = {
    host: smtpSource.smtp_host || '',
    port: smtpSource.smtp_port || '587',
    user: smtpSource.smtp_user || '',
    pass: smtpSource.smtp_pass || dbSettings.email_pass || '',
    fromName: smtpSource.from_name || dbSettings.from_name || 'DSphere Internal',
    fromEmail: smtpSource.email_from || dbSettings.email_from
  };

  // Default fromEmail to user if not specified
  if (!config.fromEmail) {
    config.fromEmail = config.user;
  }

  // 5. Validate Configuration
  if (!config.host || !config.user || !config.pass) {
    console.log('---------------------------------------------------');
    console.log(`[Mock Email Service]`);
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Content: ${html}`);
    console.log('---------------------------------------------------');
    console.log('Configure SMTP in .env file or System Settings to send real emails.');
    return;
  }

  // 6. Create Transporter
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: parseInt(config.port),
    secure: config.port === '465', // true for 465, false for other ports
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 10000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS || 10000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 15000),
    auth: {
      user: config.user,
      pass: config.pass,
    },
    tls: {
      rejectUnauthorized: false // Often needed for development/self-signed certs
    }
  });

  // 7. Send Email
  try {
    const sendPromise = transporter.sendMail({
      from: `"${config.fromName}" <${config.fromEmail}>`,
      to,
      subject,
      html,
    });
    const timeoutMs = Number(process.env.SMTP_SEND_TIMEOUT_MS || 20000);
    const info = await Promise.race([
      sendPromise,
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error(`SMTP send timeout after ${timeoutMs}ms`)), timeoutMs);
      })
    ]);
    console.log('Message sent: %s', info.messageId);
  } catch (error) {
    console.error('Error sending email:', error);
    throw error;
  }
};
