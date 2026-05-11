/**
 * `system_settings`: one row per `tenant_id`, explicit `LONGTEXT` columns (no EAV).
 * Excludes settings stored in `feishu_tenant_settings`, `tenant_email_settings`,
 * `tenant_ticket_settings`, `tenant_aliyun_balance_settings`, `tenant_mcp_settings`, `tenant_oss_settings` / `tenant_custom_oss_storage`, and removed legacy keys
 * `technical_vibe_coding_rules`, `invoice_parsing_model`.
 */
export const WIDE_SYSTEM_SETTINGS_TEXT_KEYS = [
  'site_name',
  'maintenance_mode',
  'product_modules',
  'company_name',
  'company_short_name',
  'company_tax_id',
  'company_address',
  'company_phone',
  'company_email',
  'company_website',
  'company_logo',
  'prd_risk_model',
  'access_denial_automation_enabled',
  'access_denial_system_log_enabled',
  'access_denial_feishu_chat_id',
  'access_denial_create_ticket_and_group',
  'access_denial_cooldown_seconds',
  'default_product_line_id',
];

export const WIDE_SYSTEM_SETTINGS_KEY_SET = new Set(WIDE_SYSTEM_SETTINGS_TEXT_KEYS);

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isWideSystemSettingsColumn(key) {
  return typeof key === 'string' && WIDE_SYSTEM_SETTINGS_KEY_SET.has(key);
}

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isWideSystemSettingsModelUseCaseColumn(key) {
  return key === 'prd_risk_model';
}
