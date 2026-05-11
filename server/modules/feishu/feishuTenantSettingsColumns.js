/**
 * `feishu_tenant_settings` is one row per tenant: each setting is a real column (not EAV, not a JSON blob).
 * Keys match former `system_settings` / EAV `setting_key` names.
 */
export const FEISHU_TENANT_SETTING_FIELD_KEYS = [
  'feishu_app_id',
  'feishu_app_secret',
  'feishu_encrypt_key',
  'feishu_verification_token',
  'feishu_card_template_id',
  'feishu_progress_template_id',
  'feishu_bot_enabled',
  'feishu_qr_login_enabled',
  'feishu_use_long_connection',
  'feishu_bot_user_id',
  'feishu_reminder_enabled',
  'feishu_reminder_times',
  'feishu_reminder_text',
  'feishu_reminder_active_hours',
  'feishu_button_card_enabled',
  'feishu_reply_as_followup_enabled',
  'feishu_send_welcome_card',
  'feishu_reply_no_ticket_missing_chat_id',
  'feishu_reply_no_ticket_group_not_linked',
  'feishu_reply_assign_owner_success',
  'feishu_reply_assign_owner_no_target',
  'feishu_reply_add_watchers_success',
  'feishu_reply_add_watchers_no_target',
  'feishu_reply_followup_success',
  'feishu_reply_followup_no_content',
  'feishu_sales_group_chat_ids',
  'feishu_iteration_group_reply',
  'feishu_sales_group_reply',
  'feishu_unknown_group_reply',
  'feishu_automation_project_enabled',
  'feishu_automation_iteration_enabled',
  'feishu_automation_personal_digest_enabled',
  'feishu_automation_health_snapshot_enabled',
  'feishu_automation_realtime_alerts_enabled',
  'feishu_project_progress_interval_default',
  'feishu_automation_timezone',
  'feishu_personal_digest_channel',
  'feishu_rd_digest_group_chat_id',
  'feishu_project_progress_template_id',
  'feishu_project_start_template_id',
  'feishu_project_push_time',
  'feishu_iteration_push_time',
  'feishu_personal_digest_push_time',
  'feishu_personal_digest_template_id',
  'feishu_project_ai_weekly_enabled',
  'feishu_project_ai_weekly_cooldown_sec',
  'feishu_project_ai_weekly_push_time',
  'feishu_ai_encrypt_key',
  'feishu_ai_verification_token',
];

export const FEISHU_TENANT_SETTING_FIELD_SET = new Set(FEISHU_TENANT_SETTING_FIELD_KEYS);

export function isFeishuTenantSettingField(key) {
  return typeof key === 'string' && FEISHU_TENANT_SETTING_FIELD_SET.has(key);
}
