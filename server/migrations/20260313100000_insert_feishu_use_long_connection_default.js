/**
 * Migration: 飞书配置默认项
 * - feishu_use_long_connection: 默认 'true'（启用长连接）
 * - feishu_bot_user_id: 可选，空字符串占位，便于设置页维护
 * Idempotent: insert only if key missing.
 */

const DEFAULTS = [
  { setting_key: 'feishu_use_long_connection', setting_value: 'true' },
  { setting_key: 'feishu_bot_user_id', setting_value: '' }
];

export const up = async function (knex) {
  const existing = await knex('system_settings')
    .whereIn('setting_key', DEFAULTS.map((r) => r.setting_key))
    .select('setting_key');
  const existingKeys = new Set(existing.map((r) => r.setting_key));
  const toInsert = DEFAULTS.filter((r) => !existingKeys.has(r.setting_key));
  if (toInsert.length > 0) {
    await knex('system_settings').insert(toInsert);
  }
};

export const down = async function (knex) {
  await knex('system_settings')
    .whereIn('setting_key', DEFAULTS.map((r) => r.setting_key))
    .del();
};
