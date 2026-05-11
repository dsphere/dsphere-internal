/**
 * Add system_timezone configuration to operation_platform_config
 * Default: Asia/Shanghai
 */

const KEY_NAME = 'system_timezone';
const DEFAULT_TIMEZONE = 'Asia/Shanghai';

export const up = async function up(knex) {
  const existing = await knex('operation_platform_config')
    .select('key_name')
    .where('key_name', KEY_NAME)
    .first();

  if (!existing) {
    await knex('operation_platform_config').insert({
      key_name: KEY_NAME,
      value: DEFAULT_TIMEZONE,
    });
  }
};

export const down = async function down(knex) {
  await knex('operation_platform_config')
    .where('key_name', KEY_NAME)
    .del();
};
