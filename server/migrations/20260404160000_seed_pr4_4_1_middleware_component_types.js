/**
 * PRD §4.4.1 选项 A「阿里云托管中间件」表：MySQL / Redis / RocketMQ / IMM / SelectDB / SLS。
 * - 新增：imm、selectdb、sls（按 code 幂等插入）
 * - 对齐：mysql、redis、rocketmq 的名称与阶梯字段（与 init_v5.sql 一致）
 * extra_config 存 PRD 说明；引擎仍以 min_* + step_per_users 展示为主。
 */

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';
const NEW_CODES = ['imm', 'selectdb', 'sls'];

const MYSQL_EXTRA = JSON.stringify({
  prd: { section: '4.4.1', stepCpu: 4, stepMemoryGb: 8, stepUsers: 4000 },
});

const REDIS_EXTRA = JSON.stringify({
  prd: { section: '4.4.1', memoryGbBase: 1, memoryGbPerStep: 2, rwSplit: true, stepUsers: 4000 },
});

const SELECTDB_EXTRA = JSON.stringify({
  prd: { section: '4.4.1', note: '后续支持', stepCpuPerStep: 8, stepUsers: 4000 },
});

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_component_types'))) return;

  const hasTenantId = await knex.schema.hasColumn('cap_component_types', 'tenant_id');

  async function seedIfMissing(row) {
    const x = await knex('cap_component_types').where({ code: row.code }).first();
    if (x) return;
    const insertData = { ...row, round_up: true, is_enabled: true, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (hasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_component_types').insert(insertData);
  }

  await seedIfMissing({
    code: 'imm',
    name: '阿里云 IMM（PRD §4.4.1·按量）',
    category: 'media',
    calc_mode: 'payg',
    min_cpu: null,
    min_memory: null,
    min_storage: null,
    step_per_users: null,
    extra_config: null,
  });

  await seedIfMissing({
    code: 'selectdb',
    name: 'SelectDB（PRD §4.4.1）',
    category: 'database',
    calc_mode: 'step',
    min_cpu: 8,
    min_memory: 16,
    min_storage: null,
    step_per_users: 4000,
    extra_config: SELECTDB_EXTRA,
  });

  await seedIfMissing({
    code: 'sls',
    name: '阿里云 SLS（PRD §4.4.1·按量）',
    category: 'logging',
    calc_mode: 'payg',
    min_cpu: null,
    min_memory: null,
    min_storage: null,
    step_per_users: null,
    extra_config: null,
  });

  const hasMysql = await knex('cap_component_types').where({ code: 'mysql' }).first();
  if (hasMysql) {
    await knex('cap_component_types').where({ code: 'mysql' }).update({
      name: 'MySQL（PRD §4.4.1 托管）',
      min_cpu: 4,
      min_memory: 8,
      min_storage: null,
      step_per_users: 4000,
      extra_config: MYSQL_EXTRA,
      updated_at: knex.fn.now(),
    });
  }

  const hasRedis = await knex('cap_component_types').where({ code: 'redis' }).first();
  if (hasRedis) {
    await knex('cap_component_types').where({ code: 'redis' }).update({
      name: 'Redis（PRD §4.4.1 托管·内存阶梯）',
      min_cpu: null,
      min_memory: 1,
      min_storage: null,
      step_per_users: 4000,
      extra_config: REDIS_EXTRA,
      updated_at: knex.fn.now(),
    });
  }

  const hasRmq = await knex('cap_component_types').where({ code: 'rocketmq' }).first();
  if (hasRmq) {
    await knex('cap_component_types').where({ code: 'rocketmq' }).update({
      name: 'RocketMQ（PRD §4.4.1·按量）',
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('cap_component_types'))) return;
  await knex('cap_component_types').whereIn('code', NEW_CODES).del();
};
