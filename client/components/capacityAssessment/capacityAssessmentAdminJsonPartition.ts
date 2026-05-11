/**
 * Splits capacity-assessment admin entity JSON into ui-design §页面 C sections:
 * 基本信息 / 基数 / 步长 / 高级. Unknown keys go to advanced.
 */

export type CapacityAdminJsonEntity =
  | 'templates'
  | 'resource-specs'
  | 'app-services'
  | 'component-types'
  | 'condition-branches'
  | 'calculation-rules';

export type CapacityAdminJsonSections = {
  basic: Record<string, unknown>;
  base: Record<string, unknown>;
  step: Record<string, unknown>;
  advanced: Record<string, unknown>;
};

const TS_KEYS = ['created_at', 'updated_at'] as const;

/** Keys per DB column groups — see server/prisma `cap_*` models. */
const BASIC_BY_ENTITY: Record<CapacityAdminJsonEntity, ReadonlySet<string>> = {
  templates: new Set([
    'id',
    'code',
    'name',
    'description',
    'condition_order',
    'is_default',
    'is_enabled',
    ...TS_KEYS,
  ]),
  'resource-specs': new Set(['id', 'code', 'name', 'description', 'is_default', 'is_enabled', ...TS_KEYS]),
  'app-services': new Set([
    'id',
    'code',
    'display_name',
    'category',
    'is_required',
    'allow_colocation',
    'max_instances_per_host',
    'is_enabled',
    ...TS_KEYS,
  ]),
  'component-types': new Set([
    'id',
    'code',
    'name',
    'category',
    'calc_mode',
    'is_enabled',
    ...TS_KEYS,
  ]),
  'condition-branches': new Set([
    'id',
    'code',
    'name',
    'default_option_key',
    'is_required',
    'is_enabled',
    ...TS_KEYS,
  ]),
  'calculation-rules': new Set([
    'id',
    'name',
    'condition_branch_id',
    'branch_option_key',
    'is_enabled',
    ...TS_KEYS,
  ]),
};

const BASE_BY_ENTITY: Record<CapacityAdminJsonEntity, ReadonlySet<string>> = {
  templates: new Set(['default_app_service_ids', 'default_component_ids']),
  'resource-specs': new Set(['cpu_cores', 'memory_gb', 'storage_gb']),
  'app-services': new Set(['base_cpu', 'base_memory', 'base_storage']),
  'component-types': new Set(['min_cpu', 'min_memory', 'min_storage', 'min_count']),
  'condition-branches': new Set(),
  'calculation-rules': new Set(),
};

const STEP_BY_ENTITY: Record<CapacityAdminJsonEntity, ReadonlySet<string>> = {
  templates: new Set(),
  'resource-specs': new Set(),
  'app-services': new Set([
    'step_cpu',
    'step_memory',
    'step_storage',
    'step_per_users',
    'instance_increment_per_step',
    'round_up',
  ]),
  'component-types': new Set([
    'step_cpu',
    'step_memory',
    'step_storage',
    'step_count',
    'step_per_users',
    'round_up',
  ]),
  'condition-branches': new Set(),
  'calculation-rules': new Set(),
};

export function partitionCapacityAdminEntityJson(
  entity: CapacityAdminJsonEntity,
  row: Record<string, unknown>,
): CapacityAdminJsonSections {
  const basic: Record<string, unknown> = {};
  const base: Record<string, unknown> = {};
  const step: Record<string, unknown> = {};
  const advanced: Record<string, unknown> = {};

  const bk = BASIC_BY_ENTITY[entity];
  const baseK = BASE_BY_ENTITY[entity];
  const stepK = STEP_BY_ENTITY[entity];

  for (const key of Object.keys(row)) {
    if (bk.has(key)) {
      basic[key] = row[key];
    } else if (baseK.has(key)) {
      base[key] = row[key];
    } else if (stepK.has(key)) {
      step[key] = row[key];
    } else {
      advanced[key] = row[key];
    }
  }

  return { basic, base, step, advanced };
}

export function mergeCapacityAdminEntitySections(sections: CapacityAdminJsonSections): Record<string, unknown> {
  return {
    ...sections.basic,
    ...sections.base,
    ...sections.step,
    ...sections.advanced,
  };
}
