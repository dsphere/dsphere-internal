/**
 * `tenant_email_settings`: one row per tenant (customer registration IMAP only).
 * Notification mail is platform-level and stored in `operation_platform_config`.
 */
export const NOTIFICATION_EMAIL_FIELD_KEYS = [
  'email_from',
  'smtp_host',
  'smtp_port',
  'smtp_user',
  'imap_host',
  'imap_port',
  'email_pass',
  'smtp_pass',
  'imap_pass',
  'from_name',
];

const CUST_REG_EMAIL_FIELD_KEYS = [
  'cust_reg_content_keywords',
  'cust_reg_imap_host',
  'cust_reg_imap_pass',
  'cust_reg_imap_port',
  'cust_reg_imap_user',
  'cust_reg_mail_folder',
  'cust_reg_subject_filter',
];

export const TENANT_EMAIL_SETTINGS_FIELD_KEYS = [
  ...CUST_REG_EMAIL_FIELD_KEYS,
];

export const TENANT_EMAIL_SETTINGS_SECRET_KEYS = new Set([
  'cust_reg_imap_pass',
  'email_pass',
  'smtp_pass',
  'imap_pass',
]);

export const TENANT_EMAIL_SETTINGS_FIELD_SET = new Set(TENANT_EMAIL_SETTINGS_FIELD_KEYS);

export function isTenantEmailSettingsField(key) {
  return typeof key === 'string' && TENANT_EMAIL_SETTINGS_FIELD_SET.has(key);
}
