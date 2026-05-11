/**
 * Migration: Insert feishu extension reply message settings
 * - Default reply messages for @bot: assign owner, add watchers, follow-up, and no-ticket reasons.
 * - Idempotent: insert only if key missing.
 */

const EXTENSION_REPLY_DEFAULTS = [
  { setting_key: 'feishu_reply_no_ticket_missing_chat_id', setting_value: '当前群未绑定工单。原因：无法识别当前群（消息中缺少群聊 ID），请确认在群内发送消息。' },
  { setting_key: 'feishu_reply_no_ticket_group_not_linked', setting_value: '当前群未绑定工单。原因：该群尚未通过工单详情中的「拉群」或「再次拉群」与任一工单关联，请先在系统中为工单创建或关联飞书群后再使用。' },
  { setting_key: 'feishu_reply_assign_owner_success', setting_value: '已将工单负责人变更为 {name}，并已邀请其入群。' },
  { setting_key: 'feishu_reply_assign_owner_no_target', setting_value: '请 @ 要指派的负责人' },
  { setting_key: 'feishu_reply_add_watchers_success', setting_value: '已添加关注人：{names}，并已邀请入群。' },
  { setting_key: 'feishu_reply_add_watchers_no_target', setting_value: '请 @ 要添加的关注人' },
  { setting_key: 'feishu_reply_followup_success', setting_value: '已记录跟进。' },
  { setting_key: 'feishu_reply_followup_no_content', setting_value: '请输入跟进内容。' }
];

export const up = async function (knex) {
  const existing = await knex('system_settings')
    .whereIn('setting_key', EXTENSION_REPLY_DEFAULTS.map((r) => r.setting_key))
    .select('setting_key');
  const existingKeys = new Set(existing.map((r) => r.setting_key));
  const toInsert = EXTENSION_REPLY_DEFAULTS.filter((r) => !existingKeys.has(r.setting_key));
  if (toInsert.length > 0) {
    await knex('system_settings').insert(toInsert);
  }
};

export const down = async function (knex) {
  await knex('system_settings')
    .whereIn('setting_key', EXTENSION_REPLY_DEFAULTS.map((r) => r.setting_key))
    .del();
};
