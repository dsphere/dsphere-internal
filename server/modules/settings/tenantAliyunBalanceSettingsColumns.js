/**
 * `tenant_aliyun_balance_settings`: one row per tenant (Aliyun balance alert rules/state/schedule + commodity code map).
 * Column names match former `system_settings` keys / EAV `setting_key` values.
 */
export const ALIYUN_BALANCE_ALERT_RULES_KEY = 'aliyun_balance_alert_rules_json';
export const ALIYUN_BALANCE_ALERT_STATE_KEY = 'aliyun_balance_alert_state_json';
export const ALIYUN_BALANCE_ALERT_SCHEDULE_KEY = 'aliyun_balance_alert_schedule_json';
export const ALIYUN_BALANCE_ALERT_LAST_RUN_KEY = 'aliyun_balance_alert_last_run_json';
export const ALIYUN_COMMODITY_MAP_KEY = 'aliyun_commodity_map_json';

export const TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS = [
  ALIYUN_BALANCE_ALERT_RULES_KEY,
  ALIYUN_BALANCE_ALERT_STATE_KEY,
  ALIYUN_BALANCE_ALERT_SCHEDULE_KEY,
  ALIYUN_BALANCE_ALERT_LAST_RUN_KEY,
  ALIYUN_COMMODITY_MAP_KEY,
];

export const TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET = new Set(TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_KEYS);

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isTenantAliyunBalanceSettingsField(key) {
  return typeof key === 'string' && TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET.has(key);
}
