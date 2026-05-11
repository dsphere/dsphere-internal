/**
 * PRD §4.3.1 / 《数影容量评估系统-PRD》表「1000 人以下实例数」所列应用服务预置。
 * instance_increment_per_step 对齐同节「每 1000 人新增实例数」；allow_colocation 对齐「特例允许合部署」列表。
 * 与 init_v5.sql 中 cap_app_services 种子一致；已存在的 code 跳过插入。
 */

const NEW_CODES = [
  'ds_pangu_auth',
  'ds_pangu_bizlog',
  'ds_pangu_dump',
  'ds_pangu_sell',
  'ds_pangu_operation',
  'ds_pangu_sensitive',
  'ds_pangu_console',
];

/** @type {Array<Record<string, unknown>>} */
const ROWS = [
  {
    code: 'ds_pangu_auth',
    display_name: 'ds-pangu-auth（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: false,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 1,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_bizlog',
    display_name: 'ds-pangu-bizlog（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0.5,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_dump',
    display_name: 'ds-pangu-dump（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0.1,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_sell',
    display_name: 'ds-pangu-sell（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_operation',
    display_name: 'ds-pangu-operation（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_sensitive',
    display_name: 'ds-pangu-sensitive（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0.5,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
  {
    code: 'ds_pangu_console',
    display_name: 'ds-pangu-console（PRD §4.3.1）',
    category: 'application',
    is_required: true,
    allow_colocation: false,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  },
];

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_app_services'))) return;

  for (const row of ROWS) {
    const x = await knex('cap_app_services').where({ code: row.code }).first();
    if (x) continue;
    await knex('cap_app_services').insert({
      ...row,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('cap_app_services'))) return;
  await knex('cap_app_services').whereIn('code', NEW_CODES).del();
};
