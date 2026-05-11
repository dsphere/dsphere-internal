/**
 * 将 feishu_reminder_active_hours 默认改为 8 小时（原为 24）
 */

export const up = async function (knex) {
  await knex('system_settings')
    .where('setting_key', 'feishu_reminder_active_hours')
    .update({ setting_value: '8' });
  // 若不存在则插入默认 8（兼容未跑过 20260317120000 的环境）
  const existing = await knex('system_settings')
    .where('setting_key', 'feishu_reminder_active_hours')
    .select('setting_key')
    .first();
  if (!existing) {
    await knex('system_settings').insert({
      setting_key: 'feishu_reminder_active_hours',
      setting_value: '8'
    });
  }
};

export const down = async function (knex) {
  await knex('system_settings')
    .where('setting_key', 'feishu_reminder_active_hours')
    .update({ setting_value: '24' });
};
