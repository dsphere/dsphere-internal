/**
 * PRD §5.1 全实体示例 + 一条可跑通的「全流程」模板：
 * - ResourceSpec、补充 AppService / ComponentType（含 payg 示例）
 * - ConditionBranch：middleware_mode、file_module（对齐 PRD §4.4–4.5 场景）
 * - CalculationRule：deploy_mode=private_cloud 时合并 api_gateway + redis + mysql
 * - EvaluationTemplate：prd_demo_full（四题顺序 + 默认应用服务/组件 Id）
 * 不修改 private_standard，避免破坏现有集成测试。
 * 三向同步：本迁移 + init_v5.sql 对应 INSERT；Prisma 无结构变更。
 */

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';
const RESOURCE_CODES = ['ecs_4c8g', 'ecs_16c32g', 'ecs_private_middleware'];
const EXTRA_APP_CODES = ['dsphere_gateway', 'ds_pangu_work'];
const EXTRA_COMPONENT_CODES = ['tunnel', 'minio', 'rocketmq'];
const EXTRA_BRANCH_CODES = ['middleware_mode', 'file_module'];
const DEMO_TEMPLATE_CODE = 'prd_demo_full';
const DEMO_RULE_NAME = 'PRD 示例：私有化时合并网关与数据库组件';

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_resource_specs'))) return;

  const specHasTenantId = await knex.schema.hasColumn('cap_resource_specs', 'tenant_id');

  async function seedResource(row) {
    const x = await knex('cap_resource_specs').where({ code: row.code }).first();
    if (x) return;
    const insertData = { ...row, is_default: false, is_enabled: true, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (specHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_resource_specs').insert(insertData);
  }

  await seedResource({
    code: 'ecs_4c8g',
    name: 'ECS 4C8G（示例）',
    cpu_cores: 4,
    memory_gb: 8,
    storage_gb: 100,
    description: 'PRD §4.3.1 最小步长示例',
  });
  await seedResource({
    code: 'ecs_16c32g',
    name: 'ECS 16C32G（示例）',
    cpu_cores: 16,
    memory_gb: 32,
    storage_gb: 500,
    description: 'PRD §4.3.2 私有化应用服务器档示例',
  });
  await seedResource({
    code: 'ecs_private_middleware',
    name: '私有化中间件共享机（示例）',
    cpu_cores: 16,
    memory_gb: 32,
    storage_gb: 500,
    description: 'PRD §4.4 选项 B 共享规格示例',
  });

  if (!(await knex.schema.hasTable('cap_app_services'))) return;

  const appHasTenantId = await knex.schema.hasColumn('cap_app_services', 'tenant_id');

  async function seedApp(row) {
    const x = await knex('cap_app_services').where({ code: row.code }).first();
    if (x) return;
    const insertData = { ...row, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (appHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_app_services').insert(insertData);
  }

  await seedApp({
    code: 'dsphere_gateway',
    display_name: 'dsphere-gateway（PRD §4.3.1）',
    category: 'gateway',
    is_required: true,
    allow_colocation: false,
    max_instances_per_host: 2,
    base_cpu: 4,
    base_memory: 8,
    base_storage: 100,
    step_per_users: 1000,
    instance_increment_per_step: 0.2,
    round_up: true,
    is_enabled: true,
    extra_config: null,
  });
  await seedApp({
    code: 'ds_pangu_work',
    display_name: 'ds-pangu-work（PRD §4.3.1）',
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
  });

  if (!(await knex.schema.hasTable('cap_condition_branches'))) return;

  const branchHasTenantId = await knex.schema.hasColumn('cap_condition_branches', 'tenant_id');

  async function seedBranch(row) {
    const x = await knex('cap_condition_branches').where({ code: row.code }).first();
    if (x) return;
    const insertData = {
      code: row.code,
      name: row.name,
      options: JSON.stringify(row.options),
      default_option_key: row.default_option_key ?? null,
      is_required: true,
      is_enabled: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    };
    if (branchHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_condition_branches').insert(insertData);
  }

  await seedBranch({
    code: 'middleware_mode',
    name: '中间件部署方式（预置）',
    options: [
      { key: 'alicloud_hosted', label: '阿里云托管', description: 'PRD §4.4 选项 A：托管 MySQL/Redis 等' },
      { key: 'private_only', label: '纯私有化', description: 'PRD §4.4 选项 B：自建中间件' },
    ],
    default_option_key: null,
  });
  await seedBranch({
    code: 'file_module',
    name: '文件与对象存储（预置）',
    options: [
      { key: 'imm_oss', label: '阿里云 IMM + OSS', description: 'PRD §4.5：按量计费为主' },
      { key: 'onlyoffice', label: 'OnlyOffice', description: 'PRD §4.5：初始 4C8G100G，按人阶梯' },
      { key: 'minio', label: 'MinIO', description: 'PRD §4.5：私有化对象存储' },
    ],
    default_option_key: null,
  });

  const deployBranch = await knex('cap_condition_branches').where({ code: 'deploy_mode' }).first();
  const apiGw = await knex('cap_app_services').where({ code: 'api_gateway' }).first();
  const redis = await knex('cap_component_types').where({ code: 'redis' }).first();
  const mysql = await knex('cap_component_types').where({ code: 'mysql' }).first();

  if (deployBranch && apiGw && redis && mysql && (await knex.schema.hasTable('cap_calculation_rules'))) {
    const existsRule = await knex('cap_calculation_rules').where({ name: DEMO_RULE_NAME }).first();
    if (!existsRule) {
      const ruleHasTenantId = await knex.schema.hasColumn('cap_calculation_rules', 'tenant_id');
      const insertData = {
        name: DEMO_RULE_NAME,
        condition_branch_id: deployBranch.id,
        branch_option_key: 'private_cloud',
        included_app_service_ids: JSON.stringify([Number(apiGw.id)]),
        included_component_ids: JSON.stringify([Number(redis.id), Number(mysql.id)]),
        overrides: null,
        is_enabled: true,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
      };
      if (ruleHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
      await knex('cap_calculation_rules').insert(insertData);
    }
  }

  const ag = await knex('cap_app_services').where({ code: 'api_gateway' }).first();
  const dg = await knex('cap_app_services').where({ code: 'dsphere_gateway' }).first();
  const nginx = await knex('cap_component_types').where({ code: 'nginx' }).first();
  const redisRow = await knex('cap_component_types').where({ code: 'redis' }).first();

  if (!(await knex.schema.hasTable('cap_evaluation_templates'))) return;
  if (!ag || !dg || !nginx || !redisRow) return;

  const demoTpl = await knex('cap_evaluation_templates').where({ code: DEMO_TEMPLATE_CODE }).first();
  if (demoTpl) return;

  const tplHasTenantId = await knex.schema.hasColumn('cap_evaluation_templates', 'tenant_id');
  const insertData = {
    code: DEMO_TEMPLATE_CODE,
    name: 'PRD 全流程示例（预置）',
    description: '预置：deploy_mode / capacity_tier / middleware_mode / file_module 四题顺序；默认含 API 网关、dsphere-gateway、Nginx、Redis；计算规则见「PRD 示例：私有化时合并网关与数据库组件」。评估时请选满四项条件。',
    condition_order: JSON.stringify(['deploy_mode', 'capacity_tier', 'middleware_mode', 'file_module']),
    default_app_service_ids: JSON.stringify([Number(ag.id), Number(dg.id)]),
    default_component_ids: JSON.stringify([Number(nginx.id), Number(redisRow.id)]),
    is_default: false,
    is_enabled: true,
    created_at: knex.fn.now(),
    updated_at: knex.fn.now(),
  };
  if (tplHasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
  await knex('cap_evaluation_templates').insert(insertData);
};

export const down = async function (knex) {
  if (await knex.schema.hasTable('cap_evaluation_templates')) {
    await knex('cap_evaluation_templates').where({ code: DEMO_TEMPLATE_CODE }).del();
  }
  if (await knex.schema.hasTable('cap_calculation_rules')) {
    await knex('cap_calculation_rules').where({ name: DEMO_RULE_NAME }).del();
  }
  if (await knex.schema.hasTable('cap_condition_branches')) {
    await knex('cap_condition_branches').whereIn('code', EXTRA_BRANCH_CODES).del();
  }
  if (await knex.schema.hasTable('cap_component_types')) {
    await knex('cap_component_types').whereIn('code', EXTRA_COMPONENT_CODES).del();
  }
  if (await knex.schema.hasTable('cap_app_services')) {
    await knex('cap_app_services').whereIn('code', EXTRA_APP_CODES).del();
  }
  if (await knex.schema.hasTable('cap_resource_specs')) {
    await knex('cap_resource_specs').whereIn('code', RESOURCE_CODES).del();
  }
};
