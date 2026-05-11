/**
 * Seed PRD §4.4.1 / §4.4.2 / §4.5 calculation rules (middleware_mode + file_module).
 * Idempotent by rule `name`.
 */

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';

const RULE_NAMES = [
  'PRD §4.4.1：阿里云托管中间件（全量组件）',
  'PRD §4.4.2：纯私有化中间件（自建栈）',
  'PRD §4.5：文件模块 IMM+OSS',
  'PRD §4.5：文件模块 MinIO',
];

/** Resolves all codes in order; returns null if any code is missing (no partial lists). */
async function idsByCodesStrict(knex, table, codes) {
  const out = [];
  for (const code of codes) {
    const row = await knex(table).where({ code }).first();
    if (!row) return null;
    out.push(Number(row.id));
  }
  return out;
}

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_calculation_rules'))) return;

  const hasTenantId = await knex.schema.hasColumn('cap_calculation_rules', 'tenant_id');

  const mw = await knex('cap_condition_branches').where({ code: 'middleware_mode' }).first();
  const fm = await knex('cap_condition_branches').where({ code: 'file_module' }).first();

  const rules = [];

  if (mw) {
    const alicloud = await idsByCodesStrict(knex, 'cap_component_types', [
      'mysql',
      'redis',
      'rocketmq',
      'imm',
      'selectdb',
      'sls',
    ]);
    if (alicloud) {
      rules.push({
        name: RULE_NAMES[0],
        condition_branch_id: mw.id,
        branch_option_key: 'alicloud_hosted',
        included_app_service_ids: JSON.stringify([]),
        included_component_ids: JSON.stringify(alicloud),
      });
    }

    const privateOnly = await idsByCodesStrict(knex, 'cap_component_types', [
      'mysql',
      'redis',
      'rocketmq',
      'minio',
      'tunnel',
    ]);
    if (privateOnly) {
      rules.push({
        name: RULE_NAMES[1],
        condition_branch_id: mw.id,
        branch_option_key: 'private_only',
        included_app_service_ids: JSON.stringify([]),
        included_component_ids: JSON.stringify(privateOnly),
      });
    }
  }

  if (fm) {
    const immOss = await idsByCodesStrict(knex, 'cap_component_types', ['imm', 'sls']);
    if (immOss) {
      rules.push({
        name: RULE_NAMES[2],
        condition_branch_id: fm.id,
        branch_option_key: 'imm_oss',
        included_app_service_ids: JSON.stringify([]),
        included_component_ids: JSON.stringify(immOss),
      });
    }

    const minioOnly = await idsByCodesStrict(knex, 'cap_component_types', ['minio']);
    if (minioOnly) {
      rules.push({
        name: RULE_NAMES[3],
        condition_branch_id: fm.id,
        branch_option_key: 'minio',
        included_app_service_ids: JSON.stringify([]),
        included_component_ids: JSON.stringify(minioOnly),
      });
    }
  }

  for (const r of rules) {
    const exists = await knex('cap_calculation_rules').where({ name: r.name }).first();
    if (exists) continue;
    const insertData = { ...r, overrides: null, is_enabled: true, created_at: knex.fn.now(), updated_at: knex.fn.now() };
    if (hasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('cap_calculation_rules').insert(insertData);
  }
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('cap_calculation_rules'))) return;
  await knex('cap_calculation_rules').whereIn('name', RULE_NAMES).del();
};
