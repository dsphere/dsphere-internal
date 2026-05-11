/**
 * 预置应用服务（cap_app_services）与补充组件类型（cap_component_types：Redis / MySQL）；
 * 若库中尚无 `nginx` 行则一并插入（与 init_v5 一致，便于仅跑迁移的环境）。
 * 不修改评估模板默认值，避免固定 Id 与集成测试冲突。
 * 三向同步：本迁移 + init_v5.sql；Prisma 无结构变更。
 */

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';
const APP_CODES = ['api_gateway', 'biz_worker'];
const COMPONENT_CODES_NEW = ['redis', 'mysql'];
const NGINX_CODE = 'nginx';

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_app_services'))) return;

  const hasTenantId = await knex.schema.hasColumn('cap_app_services', 'tenant_id');

  async function seedApp(row) {
    const x = await knex('cap_app_services').where({ code: row.code }).first();
    if (x) return;
    const insertData = { ...row, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (hasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_app_services').insert(insertData);
  }

  await seedApp({
    code: 'api_gateway',
    display_name: 'API 网关（预置）',
    category: 'gateway',
    is_required: true,
    allow_colocation: false,
    max_instances_per_host: 2,
    base_cpu: 2.0,
    base_memory: 4.0,
    base_storage: 50.0,
    step_per_users: 1000,
    instance_increment_per_step: 0,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  });

  await seedApp({
    code: 'biz_worker',
    display_name: '业务 Worker（预置）',
    category: 'application',
    is_required: true,
    allow_colocation: true,
    max_instances_per_host: 4,
    base_cpu: 4.0,
    base_memory: 8.0,
    base_storage: 100.0,
    step_per_users: 1000,
    instance_increment_per_step: 0,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  });

  if (!(await knex.schema.hasTable('cap_component_types'))) return;

  const compHasTenantId = await knex.schema.hasColumn('cap_component_types', 'tenant_id');

  async function seedComponent(row) {
    const x = await knex('cap_component_types').where({ code: row.code }).first();
    if (x) return;
    const insertData = { ...row, round_up: true, is_enabled: true, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (compHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_component_types').insert(insertData);
  }

  await seedComponent({
    code: NGINX_CODE,
    name: 'Nginx',
    category: 'network',
    calc_mode: 'step',
    min_cpu: 4.0,
    min_memory: 8.0,
    min_storage: 100.0,
    extra_config: { nginxLadder: { thresholdUsers: 8000, stepUsers: 4000 } },
  });

  await seedComponent({
    code: 'redis',
    name: 'Redis（预置）',
    category: 'cache',
    calc_mode: 'step',
    min_cpu: 2.0,
    min_memory: 8.0,
    min_storage: 50.0,
    step_per_users: 2000,
    extra_config: null,
  });

  await seedComponent({
    code: 'mysql',
    name: 'MySQL（预置）',
    category: 'database',
    calc_mode: 'step',
    min_cpu: 4.0,
    min_memory: 16.0,
    min_storage: 200.0,
    step_per_users: 1500,
    extra_config: null,
  });
};

export const down = async function (knex) {
  if (await knex.schema.hasTable('cap_app_services')) {
    await knex('cap_app_services').whereIn('code', APP_CODES).del();
  }
  if (await knex.schema.hasTable('cap_component_types')) {
    await knex('cap_component_types').whereIn('code', COMPONENT_CODES_NEW).del();
  }
};
