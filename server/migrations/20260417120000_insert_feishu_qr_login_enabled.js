/**
 * 飞书扫码登录开关（默认关闭，需在集成页显式开启）
 */
export const up = async function (knex) {
  const row = await knex('system_settings').where({ setting_key: 'feishu_qr_login_enabled' }).first();
  if (!row) {
    await knex('system_settings').insert({
      setting_key: 'feishu_qr_login_enabled',
      setting_value: 'false'
    });
  }
};

export const down = async function (knex) {
  await knex('system_settings').where({ setting_key: 'feishu_qr_login_enabled' }).del();
};
