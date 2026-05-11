/**
 * Migration: Insert feishu ticket reminder settings
 * - feishu_reminder_enabled: default 'false'
 * - feishu_reminder_times: default '11:00,17:00' (weekday 11:00 and 17:00)
 * Only Admin can update these via settings. Idempotent: insert only if missing.
 */

export const up = async function (knex) {
  const existing = await knex('system_settings')
    .whereIn('setting_key', ['feishu_reminder_enabled', 'feishu_reminder_times', 'feishu_reminder_text'])
    .select('setting_key');
  const existingKeys = new Set(existing.map(r => r.setting_key));
  const toInsert = [];
  if (!existingKeys.has('feishu_reminder_enabled')) {
    toInsert.push({ setting_key: 'feishu_reminder_enabled', setting_value: 'false' });
  }
  if (!existingKeys.has('feishu_reminder_times')) {
    toInsert.push({ setting_key: 'feishu_reminder_times', setting_value: '11:00,17:00' });
  }
  if (!existingKeys.has('feishu_reminder_text')) {
    toInsert.push({ setting_key: 'feishu_reminder_text', setting_value: '怎么样啦？' });
  }
  if (toInsert.length > 0) {
    await knex('system_settings').insert(toInsert);
  }
};

export const down = async function (knex) {
  await knex('system_settings')
    .whereIn('setting_key', ['feishu_reminder_enabled', 'feishu_reminder_times', 'feishu_reminder_text'])
    .del();
};
