/**
 * 数影容量评估：为 `cap_component_types` 写入 `nginx` 种子行（与 init_v5 一致）。
 * 引擎非 POC 路径用该行的 min_* 与 extra_config.nginxLadder 驱动结果。
 */

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';

export const up = async function (knex) {
  const has = await knex('cap_component_types').where({ code: 'nginx' }).first();
  if (has) return;

  const hasTenantId = await knex.schema.hasColumn('cap_component_types', 'tenant_id');
  const insertData = {
    code: 'nginx',
    name: 'Nginx',
    category: 'network',
    calc_mode: 'step',
    min_cpu: 4,
    min_memory: 8,
    min_storage: 100,
    round_up: true,
    is_enabled: true,
    extra_config: { nginxLadder: { thresholdUsers: 8000, stepUsers: 4000 } },
    created_at: knex.fn.now(),
    updated_at: knex.fn.now(),
  };
  if (hasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;

  await knex('cap_component_types').insert(insertData);
};

export const down = async function (knex) {
  await knex('cap_component_types').where({ code: 'nginx' }).delete();
};
