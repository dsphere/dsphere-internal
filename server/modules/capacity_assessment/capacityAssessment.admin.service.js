import prisma from '../../utils/prisma.js';
import { invalidateCapacityConfigCache } from './capacityAssessment.configCache.js';
import { serializeRow, serializeRows } from './capacityAssessment.serialize.js';
import { applySnapshotInTransaction } from './capacityAssessment.snapshotRestore.js';

function parseBigIntId(id) {
  try {
    return BigInt(String(id).trim());
  } catch {
    return null;
  }
}

function dec(v) {
  if (v === null || v === undefined || v === '') return null;
  return v;
}

/** New unique `code` for duplicated rows (suffix fits within maxLen). */
function makeDuplicateCode(originalCode, maxLen) {
  const raw = String(originalCode || 'item').trim();
  const stripped = raw.replace(/_c[a-z0-9]+$/i, '').replace(/_copy(_[a-z0-9]+)?$/i, '') || 'item';
  const suffix = `_c${Date.now().toString(36)}`;
  const maxBase = Math.max(1, maxLen - suffix.length);
  const base = stripped.slice(0, maxBase);
  return (base + suffix).slice(0, maxLen);
}

function truncateLabel(s, maxLen) {
  const t = String(s ?? '').trim();
  if (t.length <= maxLen) return t;
  return t.slice(0, maxLen);
}

async function buildFullSnapshot(tenantId) {
  const [
    resource_specs,
    app_services,
    component_types,
    condition_branches,
    calculation_rules,
    evaluation_templates,
  ] = await Promise.all([
    prisma.cap_resource_specs.findMany({ where: { tenant_id: tenantId } }),
    prisma.cap_app_services.findMany({ where: { tenant_id: tenantId } }),
    prisma.cap_component_types.findMany({ where: { tenant_id: tenantId } }),
    prisma.cap_condition_branches.findMany({ where: { tenant_id: tenantId } }),
    prisma.cap_calculation_rules.findMany({ where: { tenant_id: tenantId } }),
    prisma.cap_evaluation_templates.findMany({ where: { tenant_id: tenantId } }),
  ]);
  return {
    resource_specs: serializeRows(resource_specs),
    app_services: serializeRows(app_services),
    component_types: serializeRows(component_types),
    condition_branches: serializeRows(condition_branches),
    calculation_rules: serializeRows(calculation_rules),
    evaluation_templates: serializeRows(evaluation_templates),
  };
}

/** @param {{ summary?: string|null, createdByUserId?: number|null, tenantId?: string|null }} opts */
export async function publishVersion(opts = {}) {
  const tenantId = opts.tenantId || null;
  const snapshot = await buildFullSnapshot(tenantId);
  const agg = await prisma.cap_config_versions.aggregate({
    _max: { version_no: true },
    where: { tenant_id: tenantId },
  });
  const nextNo = (agg._max.version_no ?? 0) + 1;
  const summary = opts.summary != null ? String(opts.summary).trim().slice(0, 512) : null;
  const created_by = opts.createdByUserId != null ? Number(opts.createdByUserId) : null;
  const row = await prisma.cap_config_versions.create({
    data: {
      version_no: nextNo,
      snapshot,
      summary: summary || null,
      created_by: Number.isFinite(created_by) ? created_by : null,
      tenant_id: tenantId,
    },
    include: { users: { select: { id: true, name: true, email: true } } },
  });
  return mapVersionRow(row);
}

function mapVersionRow(row) {
  const base = serializeRow(row);
  if (row.users) {
    base.createdByUser = { id: row.users.id, name: row.users.name, email: row.users.email };
  }
  delete base.users;
  return base;
}

/** @param {{ page?: number, pageSize?: number, tenantId?: string|null }} q */
export async function listVersions(q = {}) {
  const tenantId = q.tenantId || null;
  const p = Math.max(1, Number(q.page) || 1);
  const ps = Math.min(200, Math.max(1, Number(q.pageSize) || 50));
  const skip = (p - 1) * ps;
  const where = tenantId ? { tenant_id: tenantId } : {};
  const [total, rows] = await prisma.$transaction([
    prisma.cap_config_versions.count({ where }),
    prisma.cap_config_versions.findMany({
      where,
      orderBy: { version_no: 'desc' },
      skip,
      take: ps,
      select: {
        id: true,
        version_no: true,
        summary: true,
        created_at: true,
        created_by: true,
        users: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);
  return {
    total,
    page: p,
    pageSize: ps,
    versions: rows.map((r) => {
      const v = serializeRow({
        id: r.id,
        version_no: r.version_no,
        summary: r.summary,
        created_at: r.created_at,
        created_by: r.created_by,
      });
      if (r.users) v.createdByUser = { id: r.users.id, name: r.users.name, email: r.users.email };
      return v;
    }),
  };
}

export async function getVersionById(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_config_versions.findFirst({
    where,
    include: { users: { select: { id: true, name: true, email: true } } },
  });
  if (!row) return null;
  const base = mapVersionRow(row);
  return base;
}

/**
 * Replace all cap_* tables from the snapshot stored on this version row (destructive).
 * @param {string|number|bigint} versionId — `cap_config_versions.id`
 */
export async function rollbackToVersion(versionId, tenantId) {
  const bid = parseBigIntId(versionId);
  if (bid == null) {
    const e = new Error('Invalid version id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const ver = await prisma.cap_config_versions.findFirst({
    where: { id: bid, tenant_id: tenantId },
  });
  if (!ver) {
    const e = new Error('Version not found');
    e.statusCode = 404;
    e.code = 'CAP_NOT_FOUND';
    throw e;
  }
  if (ver.snapshot == null || typeof ver.snapshot !== 'object') {
    const e = new Error('This version has no snapshot; cannot rollback');
    e.statusCode = 400;
    e.code = 'CAP_SNAPSHOT_MISSING';
    throw e;
  }
  await prisma.$transaction(
    async (tx) => {
      await applySnapshotInTransaction(tx, /** @type {Record<string, unknown>} */ (ver.snapshot));
    },
    { timeout: 120000 },
  );
  invalidateCapacityConfigCache();
  return {
    ok: true,
    restoredFromVersionNo: ver.version_no,
    restoredFromVersionId: String(ver.id),
  };
}

/**
 * @param {unknown} body
 * @returns {Record<string, unknown>}
 */
function normalizeSnapshotForImport(body) {
  if (!body || typeof body !== 'object') {
    const e = new Error('Import body must be a JSON object');
    e.statusCode = 400;
    e.code = 'CAP_IMPORT_BODY';
    throw e;
  }
  let raw = /** @type {Record<string, unknown>} */ (body);
  if (raw.snapshot != null && typeof raw.snapshot === 'object') {
    raw = /** @type {Record<string, unknown>} */ (raw.snapshot);
  }
  const { export_meta, ...snapshot } = raw;
  void export_meta;
  return snapshot;
}

function assertImportSnapshotUsable(snapshot) {
  const et = snapshot.evaluation_templates;
  if (!Array.isArray(et) || et.length === 0) {
    const e = new Error('Import snapshot must include at least one evaluation template');
    e.statusCode = 400;
    e.code = 'CAP_IMPORT_NO_TEMPLATES';
    throw e;
  }
}

/** Full snapshot for JSON export (same tables as publish, plus export_meta). */
export async function exportFullConfigSnapshot(tenantId) {
  const snapshot = await buildFullSnapshot(tenantId || null);
  return {
    export_meta: {
      exported_at: new Date().toISOString(),
      schema: 'cap_capacity_config_v1',
    },
    ...snapshot,
  };
}

/**
 * Replace all cap_* rows from an exported / publish-shaped snapshot (destructive).
 * @param {unknown} body — top-level snapshot or `{ snapshot: { … } }`
 */
export async function importFullConfigSnapshot(body) {
  const snapshot = normalizeSnapshotForImport(body);
  assertImportSnapshotUsable(snapshot);
  await prisma.$transaction(
    async (tx) => {
      await applySnapshotInTransaction(tx, snapshot);
    },
    { timeout: 120000 },
  );
  invalidateCapacityConfigCache();
  return { ok: true };
}

// --- resource_specs ---

export async function listResourceSpecs(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_resource_specs.findMany({ where, orderBy: { id: 'asc' } });
  return serializeRows(rows);
}

export async function getResourceSpec(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_resource_specs.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createResourceSpec(body, tenantId) {
  const row = await prisma.cap_resource_specs.create({
    data: {
      code: String(body.code || '').trim(),
      name: String(body.name || '').trim(),
      cpu_cores: dec(body.cpu_cores),
      memory_gb: dec(body.memory_gb),
      storage_gb: dec(body.storage_gb),
      is_default: Boolean(body.is_default),
      description: body.description != null ? String(body.description) : null,
      is_enabled: body.is_enabled !== false,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function updateResourceSpec(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_resource_specs.update({
    where,
    data: {
      ...(body.code != null ? { code: String(body.code).trim() } : {}),
      ...(body.name != null ? { name: String(body.name).trim() } : {}),
      ...(body.cpu_cores !== undefined ? { cpu_cores: dec(body.cpu_cores) } : {}),
      ...(body.memory_gb !== undefined ? { memory_gb: dec(body.memory_gb) } : {}),
      ...(body.storage_gb !== undefined ? { storage_gb: dec(body.storage_gb) } : {}),
      ...(body.is_default !== undefined ? { is_default: Boolean(body.is_default) } : {}),
      ...(body.description !== undefined ? { description: body.description != null ? String(body.description) : null } : {}),
      ...(body.is_enabled !== undefined ? { is_enabled: Boolean(body.is_enabled) } : {}),
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteResourceSpec(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_resource_specs.delete({ where });
  invalidateCapacityConfigCache();
}

// --- app_services ---

export async function listAppServices(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_app_services.findMany({ where, orderBy: { id: 'asc' } });
  return serializeRows(rows);
}

export async function getAppService(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_app_services.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createAppService(body, tenantId) {
  const row = await prisma.cap_app_services.create({
    data: {
      code: String(body.code || '').trim(),
      display_name: String(body.display_name || '').trim(),
      category: body.category != null ? String(body.category) : null,
      is_required: body.is_required !== false,
      allow_colocation: Boolean(body.allow_colocation),
      max_instances_per_host: Number(body.max_instances_per_host) || 2,
      base_cpu: dec(body.base_cpu),
      base_memory: dec(body.base_memory),
      base_storage: dec(body.base_storage),
      step_cpu: dec(body.step_cpu),
      step_memory: dec(body.step_memory),
      step_storage: dec(body.step_storage),
      step_per_users: Number(body.step_per_users) || 1000,
      instance_increment_per_step: body.instance_increment_per_step != null ? body.instance_increment_per_step : 0,
      round_up: body.round_up !== false,
      is_enabled: body.is_enabled !== false,
      extra_config: body.extra_config ?? undefined,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

const APP_SERVICE_FIELDS = [
  'code',
  'display_name',
  'category',
  'is_required',
  'allow_colocation',
  'max_instances_per_host',
  'base_cpu',
  'base_memory',
  'base_storage',
  'step_cpu',
  'step_memory',
  'step_storage',
  'step_per_users',
  'instance_increment_per_step',
  'round_up',
  'is_enabled',
  'extra_config',
];

export async function updateAppService(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const data = {};
  for (const f of APP_SERVICE_FIELDS) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (Object.keys(data).length === 0) {
    const e = new Error('No fields to update');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_app_services.update({
    where,
    data,
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteAppService(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_app_services.delete({ where });
  invalidateCapacityConfigCache();
}

// --- component_types ---

export async function listComponentTypes(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_component_types.findMany({ where, orderBy: { id: 'asc' } });
  return serializeRows(rows);
}

export async function getComponentType(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_component_types.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createComponentType(body, tenantId) {
  const row = await prisma.cap_component_types.create({
    data: {
      code: String(body.code || '').trim(),
      name: String(body.name || '').trim(),
      category: body.category != null ? String(body.category) : null,
      calc_mode: String(body.calc_mode || 'step').trim(),
      min_cpu: dec(body.min_cpu),
      min_memory: dec(body.min_memory),
      min_storage: dec(body.min_storage),
      min_count: dec(body.min_count),
      step_cpu: dec(body.step_cpu),
      step_memory: dec(body.step_memory),
      step_storage: dec(body.step_storage),
      step_count: dec(body.step_count),
      step_per_users: body.step_per_users != null ? Number(body.step_per_users) : null,
      round_up: body.round_up !== false,
      is_enabled: body.is_enabled !== false,
      extra_config: body.extra_config ?? undefined,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

const COMPONENT_TYPE_FIELDS = [
  'code',
  'name',
  'category',
  'calc_mode',
  'min_cpu',
  'min_memory',
  'min_storage',
  'min_count',
  'step_cpu',
  'step_memory',
  'step_storage',
  'step_count',
  'step_per_users',
  'round_up',
  'is_enabled',
  'extra_config',
];

export async function updateComponentType(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const data = {};
  for (const f of COMPONENT_TYPE_FIELDS) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (Object.keys(data).length === 0) {
    const e = new Error('No fields to update');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_component_types.update({
    where,
    data,
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteComponentType(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_component_types.delete({ where });
  invalidateCapacityConfigCache();
}

// --- condition_branches ---

export async function listConditionBranches(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_condition_branches.findMany({ where, orderBy: { id: 'asc' } });
  return serializeRows(rows);
}

export async function getConditionBranch(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_condition_branches.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createConditionBranch(body, tenantId) {
  const row = await prisma.cap_condition_branches.create({
    data: {
      code: String(body.code || '').trim(),
      name: String(body.name || '').trim(),
      options: body.options != null ? body.options : [],
      default_option_key: body.default_option_key != null ? String(body.default_option_key) : null,
      is_required: body.is_required !== false,
      is_enabled: body.is_enabled !== false,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

const CONDITION_BRANCH_FIELDS = ['code', 'name', 'options', 'default_option_key', 'is_required', 'is_enabled'];

export async function updateConditionBranch(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const data = {};
  for (const f of CONDITION_BRANCH_FIELDS) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (Object.keys(data).length === 0) {
    const e = new Error('No fields to update');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_condition_branches.update({
    where,
    data,
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteConditionBranch(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_condition_branches.delete({ where });
  invalidateCapacityConfigCache();
}

// --- calculation_rules ---

export async function listCalculationRules(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_calculation_rules.findMany({ where, orderBy: { id: 'asc' } });
  return serializeRows(rows);
}

export async function getCalculationRule(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_calculation_rules.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createCalculationRule(body, tenantId) {
  const branchId = parseBigIntId(body.condition_branch_id);
  if (branchId == null) {
    const e = new Error('condition_branch_id required');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const branchWhere = tenantId ? { id: branchId, tenant_id: tenantId } : { id: branchId };
  const branch = await prisma.cap_condition_branches.findFirst({ where: branchWhere, select: { id: true } });
  if (!branch) {
    const e = new Error('condition_branch_id not found or not accessible');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const row = await prisma.cap_calculation_rules.create({
    data: {
      name: String(body.name || '').trim(),
      condition_branch_id: branchId,
      branch_option_key: String(body.branch_option_key || '').trim(),
      included_app_service_ids: body.included_app_service_ids ?? undefined,
      included_component_ids: body.included_component_ids ?? undefined,
      overrides: body.overrides ?? undefined,
      is_enabled: body.is_enabled !== false,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

const CALC_RULE_FIELDS = [
  'name',
  'condition_branch_id',
  'branch_option_key',
  'included_app_service_ids',
  'included_component_ids',
  'overrides',
  'is_enabled',
];

export async function updateCalculationRule(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const data = {};
  for (const f of CALC_RULE_FIELDS) {
    if (body[f] === undefined) continue;
    if (f === 'condition_branch_id') {
      const cb = parseBigIntId(body.condition_branch_id);
      if (cb == null) {
        const e = new Error('Invalid condition_branch_id');
        e.statusCode = 400;
        e.code = 'CAP_VALIDATION';
        throw e;
      }
      const branch = await prisma.cap_condition_branches.findFirst({
        where: { id: cb, tenant_id: tenantId },
        select: { id: true },
      });
      if (!branch) {
        const e = new Error('condition_branch_id not found or not accessible');
        e.statusCode = 400;
        e.code = 'CAP_VALIDATION';
        throw e;
      }
      data.condition_branch_id = cb;
    } else {
      data[f] = body[f];
    }
  }
  if (Object.keys(data).length === 0) {
    const e = new Error('No fields to update');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_calculation_rules.update({
    where,
    data,
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteCalculationRule(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_calculation_rules.delete({ where });
  invalidateCapacityConfigCache();
}

// --- evaluation_templates (admin: include disabled) ---

export async function listTemplatesAdmin(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const rows = await prisma.cap_evaluation_templates.findMany({
    where,
    orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
  });
  return serializeRows(rows);
}

export async function getTemplateAdmin(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) return null;
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_evaluation_templates.findFirst({ where });
  return row ? serializeRow(row) : null;
}

export async function createEvaluationTemplate(body, tenantId) {
  const row = await prisma.cap_evaluation_templates.create({
    data: {
      code: String(body.code || '').trim(),
      name: String(body.name || '').trim(),
      description: body.description != null ? String(body.description) : null,
      condition_order: body.condition_order != null ? body.condition_order : [],
      default_app_service_ids: body.default_app_service_ids ?? undefined,
      default_component_ids: body.default_component_ids ?? undefined,
      is_default: Boolean(body.is_default),
      is_enabled: body.is_enabled !== false,
      tenant_id: tenantId || null,
    },
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

const EVAL_TEMPLATE_FIELDS = [
  'code',
  'name',
  'description',
  'condition_order',
  'default_app_service_ids',
  'default_component_ids',
  'is_default',
  'is_enabled',
];

export async function updateEvaluationTemplate(id, body, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const data = {};
  for (const f of EVAL_TEMPLATE_FIELDS) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (Object.keys(data).length === 0) {
    const e = new Error('No fields to update');
    e.statusCode = 400;
    e.code = 'CAP_VALIDATION';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  const row = await prisma.cap_evaluation_templates.update({
    where,
    data,
  });
  invalidateCapacityConfigCache();
  return serializeRow(row);
}

export async function deleteEvaluationTemplate(id, tenantId) {
  const bid = parseBigIntId(id);
  if (bid == null) {
    const e = new Error('Invalid id');
    e.statusCode = 400;
    e.code = 'CAP_INVALID_ID';
    throw e;
  }
  const where = tenantId ? { id: bid, tenant_id: tenantId } : { id: bid };
  await prisma.cap_evaluation_templates.delete({ where });
  invalidateCapacityConfigCache();
}

// --- duplicate (P1-2) — new row, new `code` where applicable, labels suffixed with (copy) ---

export async function duplicateResourceSpec(id, tenantId) {
  const row = await getResourceSpec(id, tenantId);
  if (!row) return null;
  const code = makeDuplicateCode(row.code, 64);
  const name = truncateLabel(`${String(row.name)} (copy)`, 255);
  return createResourceSpec({
    code,
    name,
    cpu_cores: row.cpu_cores,
    memory_gb: row.memory_gb,
    storage_gb: row.storage_gb,
    is_default: false,
    description: row.description,
    is_enabled: row.is_enabled !== false,
  }, tenantId);
}

export async function duplicateAppService(id, tenantId) {
  const row = await getAppService(id, tenantId);
  if (!row) return null;
  const code = makeDuplicateCode(row.code, 128);
  const display_name = truncateLabel(`${String(row.display_name)} (copy)`, 255);
  return createAppService({
    code,
    display_name,
    category: row.category,
    is_required: row.is_required !== false,
    allow_colocation: Boolean(row.allow_colocation),
    max_instances_per_host: Number(row.max_instances_per_host) || 2,
    base_cpu: row.base_cpu,
    base_memory: row.base_memory,
    base_storage: row.base_storage,
    step_cpu: row.step_cpu,
    step_memory: row.step_memory,
    step_storage: row.step_storage,
    step_per_users: row.step_per_users,
    instance_increment_per_step: row.instance_increment_per_step,
    round_up: row.round_up !== false,
    is_enabled: row.is_enabled !== false,
    extra_config: row.extra_config,
  }, tenantId);
}

export async function duplicateComponentType(id, tenantId) {
  const row = await getComponentType(id, tenantId);
  if (!row) return null;
  const code = makeDuplicateCode(row.code, 64);
  const name = truncateLabel(`${String(row.name)} (copy)`, 255);
  return createComponentType({
    code,
    name,
    category: row.category,
    calc_mode: row.calc_mode,
    min_cpu: row.min_cpu,
    min_memory: row.min_memory,
    min_storage: row.min_storage,
    min_count: row.min_count,
    step_cpu: row.step_cpu,
    step_memory: row.step_memory,
    step_storage: row.step_storage,
    step_count: row.step_count,
    step_per_users: row.step_per_users,
    round_up: row.round_up !== false,
    is_enabled: row.is_enabled !== false,
    extra_config: row.extra_config,
  }, tenantId);
}

export async function duplicateConditionBranch(id, tenantId) {
  const row = await getConditionBranch(id, tenantId);
  if (!row) return null;
  const code = makeDuplicateCode(row.code, 64);
  const name = truncateLabel(`${String(row.name)} (copy)`, 255);
  return createConditionBranch({
    code,
    name,
    options: row.options != null ? row.options : [],
    default_option_key: row.default_option_key,
    is_required: row.is_required !== false,
    is_enabled: row.is_enabled !== false,
  }, tenantId);
}

export async function duplicateCalculationRule(id, tenantId) {
  const row = await getCalculationRule(id, tenantId);
  if (!row) return null;
  const name = truncateLabel(`${String(row.name)} (copy)`, 255);
  return createCalculationRule({
    name,
    condition_branch_id: row.condition_branch_id,
    branch_option_key: row.branch_option_key,
    included_app_service_ids: row.included_app_service_ids,
    included_component_ids: row.included_component_ids,
    overrides: row.overrides,
    is_enabled: row.is_enabled !== false,
  }, tenantId);
}

export async function duplicateEvaluationTemplate(id, tenantId) {
  const row = await getTemplateAdmin(id, tenantId);
  if (!row) return null;
  const code = makeDuplicateCode(row.code, 64);
  const name = truncateLabel(`${String(row.name)} (copy)`, 255);
  return createEvaluationTemplate({
    code,
    name,
    description: row.description,
    condition_order: row.condition_order != null ? row.condition_order : [],
    default_app_service_ids: row.default_app_service_ids,
    default_component_ids: row.default_component_ids,
    is_default: false,
    is_enabled: row.is_enabled !== false,
  }, tenantId);
}

/** Lightweight row counts for admin UI (banners, setup wizard). */
export async function getAdminReadinessCounts(tenantId) {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const [
    resource_specs,
    app_services,
    component_types,
    condition_branches,
    calculation_rules,
    evaluation_templates,
  ] = await Promise.all([
    prisma.cap_resource_specs.count({ where }),
    prisma.cap_app_services.count({ where }),
    prisma.cap_component_types.count({ where }),
    prisma.cap_condition_branches.count({ where }),
    prisma.cap_calculation_rules.count({ where }),
    prisma.cap_evaluation_templates.count({ where }),
  ]);
  return {
    resource_specs,
    app_services,
    component_types,
    condition_branches,
    calculation_rules,
    evaluation_templates,
  };
}

/**
 * @param {string} entity — resource-specs | app-services | component-types | condition-branches | calculation-rules | templates
 */
export async function duplicateAdminEntity(entity, id, tenantId) {
  const e = String(entity || '').trim();
  switch (e) {
    case 'resource-specs':
      return duplicateResourceSpec(id, tenantId);
    case 'app-services':
      return duplicateAppService(id, tenantId);
    case 'component-types':
      return duplicateComponentType(id, tenantId);
    case 'condition-branches':
      return duplicateConditionBranch(id, tenantId);
    case 'calculation-rules':
      return duplicateCalculationRule(id, tenantId);
    case 'templates':
      return duplicateEvaluationTemplate(id, tenantId);
    default: {
      const err = new Error('Unknown entity');
      err.statusCode = 400;
      err.code = 'CAP_ENTITY_UNKNOWN';
      throw err;
    }
  }
}
