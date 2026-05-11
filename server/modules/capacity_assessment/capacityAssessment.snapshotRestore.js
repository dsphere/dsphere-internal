/**
 * Replace all cap_* config rows from a publish snapshot (same shape as buildFullSnapshot).
 * Used by POST /admin/versions/:id/rollback — destructive; run inside a transaction.
 */
import { Prisma } from '@prisma/client';

function bigInt(v) {
  if (v == null || v === '') return undefined;
  return BigInt(String(v));
}

function dec(v) {
  if (v === null || v === undefined || v === '') return null;
  return new Prisma.Decimal(String(v));
}

function decReq(v, fallback = '0') {
  const d = dec(v);
  return d ?? new Prisma.Decimal(fallback);
}

function parseDate(v) {
  if (v == null) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function mapResourceSpec(row) {
  const id = bigInt(row.id);
  if (id == null) throw new Error('resource_specs row missing id');
  return {
    id,
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    cpu_cores: dec(row.cpu_cores),
    memory_gb: dec(row.memory_gb),
    storage_gb: dec(row.storage_gb),
    is_default: Boolean(row.is_default),
    description: row.description != null ? String(row.description) : null,
    is_enabled: row.is_enabled !== false,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

function mapAppService(row) {
  const id = bigInt(row.id);
  if (id == null) throw new Error('app_services row missing id');
  return {
    id,
    code: String(row.code ?? ''),
    display_name: String(row.display_name ?? ''),
    category: row.category != null ? String(row.category) : null,
    is_required: row.is_required !== false,
    allow_colocation: Boolean(row.allow_colocation),
    max_instances_per_host: Number(row.max_instances_per_host) || 2,
    base_cpu: dec(row.base_cpu),
    base_memory: dec(row.base_memory),
    base_storage: dec(row.base_storage),
    step_cpu: dec(row.step_cpu),
    step_memory: dec(row.step_memory),
    step_storage: dec(row.step_storage),
    step_per_users: Number(row.step_per_users) || 1000,
    instance_increment_per_step: decReq(row.instance_increment_per_step, '0'),
    round_up: row.round_up !== false,
    is_enabled: row.is_enabled !== false,
    extra_config: row.extra_config ?? undefined,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

function mapComponentType(row) {
  const id = bigInt(row.id);
  if (id == null) throw new Error('component_types row missing id');
  return {
    id,
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    category: row.category != null ? String(row.category) : null,
    calc_mode: String(row.calc_mode ?? 'step'),
    min_cpu: dec(row.min_cpu),
    min_memory: dec(row.min_memory),
    min_storage: dec(row.min_storage),
    min_count: dec(row.min_count),
    step_cpu: dec(row.step_cpu),
    step_memory: dec(row.step_memory),
    step_storage: dec(row.step_storage),
    step_count: dec(row.step_count),
    step_per_users: row.step_per_users != null ? Number(row.step_per_users) : null,
    round_up: row.round_up !== false,
    is_enabled: row.is_enabled !== false,
    extra_config: row.extra_config ?? undefined,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

function mapConditionBranch(row) {
  const id = bigInt(row.id);
  if (id == null) throw new Error('condition_branches row missing id');
  return {
    id,
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    options: row.options != null ? row.options : [],
    default_option_key: row.default_option_key != null ? String(row.default_option_key) : null,
    is_required: row.is_required !== false,
    is_enabled: row.is_enabled !== false,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

function mapCalculationRule(row) {
  const id = bigInt(row.id);
  const condition_branch_id = bigInt(row.condition_branch_id);
  if (id == null) throw new Error('calculation_rules row missing id');
  if (condition_branch_id == null) throw new Error('calculation_rules row missing condition_branch_id');
  return {
    id,
    name: String(row.name ?? ''),
    condition_branch_id,
    branch_option_key: String(row.branch_option_key ?? ''),
    included_app_service_ids: row.included_app_service_ids ?? undefined,
    included_component_ids: row.included_component_ids ?? undefined,
    overrides: row.overrides ?? undefined,
    is_enabled: row.is_enabled !== false,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

function mapEvaluationTemplate(row) {
  const id = bigInt(row.id);
  if (id == null) throw new Error('evaluation_templates row missing id');
  return {
    id,
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    description: row.description != null ? String(row.description) : null,
    condition_order: row.condition_order != null ? row.condition_order : [],
    default_app_service_ids: row.default_app_service_ids ?? undefined,
    default_component_ids: row.default_component_ids ?? undefined,
    is_default: Boolean(row.is_default),
    is_enabled: row.is_enabled !== false,
    created_at: parseDate(row.created_at),
    updated_at: parseDate(row.updated_at),
  };
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {Record<string, unknown>} snapshot
 */
export async function applySnapshotInTransaction(tx, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    const e = new Error('Invalid snapshot');
    e.statusCode = 400;
    e.code = 'CAP_SNAPSHOT_INVALID';
    throw e;
  }

  const resource_specs = Array.isArray(snapshot.resource_specs) ? snapshot.resource_specs : [];
  const app_services = Array.isArray(snapshot.app_services) ? snapshot.app_services : [];
  const component_types = Array.isArray(snapshot.component_types) ? snapshot.component_types : [];
  const condition_branches = Array.isArray(snapshot.condition_branches) ? snapshot.condition_branches : [];
  const calculation_rules = Array.isArray(snapshot.calculation_rules) ? snapshot.calculation_rules : [];
  const evaluation_templates = Array.isArray(snapshot.evaluation_templates) ? snapshot.evaluation_templates : [];

  await tx.cap_calculation_rules.deleteMany();
  await tx.cap_evaluation_templates.deleteMany();
  await tx.cap_condition_branches.deleteMany();
  await tx.cap_component_types.deleteMany();
  await tx.cap_app_services.deleteMany();
  await tx.cap_resource_specs.deleteMany();

  for (const row of resource_specs) {
    await tx.cap_resource_specs.create({ data: mapResourceSpec(row) });
  }
  for (const row of app_services) {
    await tx.cap_app_services.create({ data: mapAppService(row) });
  }
  for (const row of component_types) {
    await tx.cap_component_types.create({ data: mapComponentType(row) });
  }
  for (const row of condition_branches) {
    await tx.cap_condition_branches.create({ data: mapConditionBranch(row) });
  }
  for (const row of calculation_rules) {
    await tx.cap_calculation_rules.create({ data: mapCalculationRule(row) });
  }
  for (const row of evaluation_templates) {
    await tx.cap_evaluation_templates.create({ data: mapEvaluationTemplate(row) });
  }
}
