/**
 * 1) 工单飞书群「活跃」判断：记录群内发言，用于提醒前过滤活跃群
 *    - feishu_group_chat_activity: chat_id + sender_open_id + sent_at
 * 2) 提醒配置：feishu_reminder_active_hours（前 N 小时内负责人发过消息则视为活跃，不提醒），默认 24
 */

export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('feishu_group_chat_activity');
  if (!hasTable) {
    await knex.schema.createTable('feishu_group_chat_activity', (table) => {
      table.increments('id').primary();
      table.string('chat_id', 64).notNullable();
      table.string('sender_open_id', 64).notNullable();
      table.timestamp('sent_at').notNullable();
      table.index(['chat_id', 'sender_open_id', 'sent_at']);
    });
  }

  const existing = await knex('system_settings')
    .where('setting_key', 'feishu_reminder_active_hours')
    .select('setting_key')
    .first();
  if (!existing) {
    await knex('system_settings').insert({
      setting_key: 'feishu_reminder_active_hours',
      setting_value: '24'
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('feishu_group_chat_activity');
  await knex('system_settings').where('setting_key', 'feishu_reminder_active_hours').del();
};
