/**
 * 预置条件分支编码（deploy_mode / capacity_tier），便于评估模板按行引用、计算规则按选项命中。
 * 不修改 cap_evaluation_templates.condition_order：默认仍为不强制选择题，兼容现有评估与集成测试。
 * 三向同步：本迁移 + init_v5.sql 种子 INSERT；Prisma 模型无变更。
 */

const BUILTIN_CODES = ['deploy_mode', 'capacity_tier'];

// Default tenant ID for seed data - this should match the default organization tenant
const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';

const DEPLOY_MODE_OPTIONS = [
  {
    key: 'public_cloud',
    label: '公有云',
    description: '托管或公有云交付，资源按平台标准基线评估。',
  },
  {
    key: 'private_cloud',
    label: '私有化',
    description: '客户机房或专有云，常需追加本地组件与网络规则。',
  },
  {
    key: 'hybrid',
    label: '混合云',
    description: '多环境并存，容量按主力部署形态拆分。',
  },
];

const CAPACITY_TIER_OPTIONS = [
  {
    key: 'standard',
    label: '标准',
    description: '常规业务负载，按默认阶梯计算。',
  },
  {
    key: 'high_availability',
    label: '高可用',
    description: '双活/多副本等，可在规则中追加冗余组件。',
  },
  {
    key: 'critical',
    label: '关键业务',
    description: '强 SLA，可结合资源池与规则单独上调。',
  },
];

export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('cap_condition_branches');
  if (!hasTable) return;

  // Check if tenant_id column exists (added later, may not exist in early migrations)
  const hasTenantId = await knex.schema.hasColumn('cap_condition_branches', 'tenant_id');

  async function seedIfMissing(code, name, options) {
    const row = await knex('cap_condition_branches').where({ code }).first();
    if (row) return;
    const insertData = {
      code,
      name,
      options: JSON.stringify(options),
      default_option_key: null,
      is_required: true,
      is_enabled: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    };
    // tenant_id was added later; only include if column exists
    if (hasTenantId) {
      insertData.tenant_id = DEFAULT_TENANT_ID;
    }
    await knex('cap_condition_branches').insert(insertData);
  }

  await seedIfMissing('deploy_mode', '部署形态（预置）', DEPLOY_MODE_OPTIONS);
  await seedIfMissing('capacity_tier', '容量档位（预置）', CAPACITY_TIER_OPTIONS);
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('cap_condition_branches');
  if (!hasTable) return;
  await knex('cap_condition_branches').whereIn('code', BUILTIN_CODES).del();
};
