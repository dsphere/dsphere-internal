/**
 * `tenant_ticket_settings`: one row per tenant (prod issue / ticket automation toggles and defaults).
 * Column names match former `system_settings` keys / EAV `setting_key` values.
 */
export const TENANT_TICKET_SETTINGS_FIELD_KEYS = [
  'ticket_automation_enabled',
  'ticket_automation_default_customer_id',
  'ticket_automation_default_assignee_id',
  'ticket_automation_dedup_window_minutes',
  'ticket_automation_frequency_threshold',
  'ticket_automation_system_user_id',
  'ticket_automation_poll_interval_minutes',
  'ticket_automation_global_watcher_user_ids',
];

export const TENANT_TICKET_SETTINGS_FIELD_SET = new Set(TENANT_TICKET_SETTINGS_FIELD_KEYS);

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isTenantTicketSettingsField(key) {
  return typeof key === 'string' && TENANT_TICKET_SETTINGS_FIELD_SET.has(key);
}
