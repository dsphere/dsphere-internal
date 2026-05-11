/**
 * Appends evaluate result groups from `cap_app_services` / `cap_component_types` referenced by the template
 * and by enabled calculation rules whose branch option matches `input.choices`.
 * POC mode: no expansion (POC-only result).
 *
 * @param {import('@prisma/client').cap_evaluation_templates} template
 * @param {{ isPoc?: boolean, userCount?: number, choices?: Record<string, string> }} input
 * @param {ReturnType<typeof import('./capacityAssessment.engine.js').evaluateCapacity>} baseResult
 */
import prisma from '../../utils/prisma.js';
import { parseConditionOrder } from './capacityAssessment.choicesValidation.js';
import { computeNginxServerCount } from './capacityAssessment.engine.js';
import {
  computeAppServiceInstanceCount,
  computeMysqlLikeVerticalRow,
  computeRedisMemoryGb,
  computeTunnelStyleServerCount,
  parsePrdBlockFromExtra,
  TUNNEL_PRD_DEFAULTS,
} from './capacityAssessment.stepSizing.js';

/** @param {unknown} v */
function num(v) {
  if (v == null) return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'object' && v !== null && typeof /** @type {{ toFixed?: unknown }} */ (v).toFixed === 'function') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** @param {unknown} raw */
function parseIdList(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const x of raw) {
    if (typeof x === 'bigint') {
      out.push(x);
    } else if (typeof x === 'number' && Number.isFinite(x)) {
      try {
        out.push(BigInt(Math.floor(x)));
      } catch {
        /* ignore */
      }
    } else if (typeof x === 'string' && x.trim() !== '') {
      try {
        out.push(BigInt(x.trim()));
      } catch {
        /* ignore */
      }
    }
  }
  return out;
}

/**
 * 无 PRD 的通用 step 组件：用同一数值作首段上限与步长（与旧行为一致，避免误用于 MySQL 等纵向阶梯）。
 * @param {number} userCount
 * @param {number | null | undefined} stepPerUsers
 */
function genericStepServerCount(userCount, stepPerUsers) {
  const spu = Math.max(1, Math.floor(Number(stepPerUsers) || 1000));
  return computeNginxServerCount(userCount, { thresholdUsers: spu, stepUsers: spu });
}

/**
 * @param {import('@prisma/client').cap_evaluation_templates} template
 * @param {{ isPoc?: boolean, userCount?: number, choices?: Record<string, string> }} input
 * @param {ReturnType<typeof import('./capacityAssessment.engine.js').evaluateCapacity>} baseResult
 */
export async function expandEvaluateWithTemplateResources(template, input, baseResult) {
  if (input?.isPoc === true) {
    return baseResult;
  }

  const userCount = Number(input?.userCount);
  if (!Number.isFinite(userCount) || userCount < 1) {
    return baseResult;
  }

  const orderCodes = [...new Set(parseConditionOrder(template.condition_order))];
  const choices = input?.choices && typeof input.choices === 'object' && !Array.isArray(input.choices) ? input.choices : {};

  /** @type {bigint[]} */
  let componentIds = parseIdList(template.default_component_ids);
  /** @type {bigint[]} */
  let appServiceIds = parseIdList(template.default_app_service_ids);

  const rules = await prisma.cap_calculation_rules.findMany({
    where: { is_enabled: true },
    select: {
      condition_branch_id: true,
      branch_option_key: true,
      included_app_service_ids: true,
      included_component_ids: true,
    },
  });

  if (rules.length > 0) {
    const branches = await prisma.cap_condition_branches.findMany({
      where: { id: { in: rules.map((r) => r.condition_branch_id) } },
      select: { id: true, code: true },
    });
    const branchIdToCode = new Map(branches.map((b) => [b.id, b.code]));

    for (const rule of rules) {
      const code = branchIdToCode.get(rule.condition_branch_id);
      if (!code || !orderCodes.includes(code)) continue;
      const picked = choices[code];
      if (picked == null || String(picked).trim() !== String(rule.branch_option_key).trim()) continue;
      componentIds = componentIds.concat(parseIdList(rule.included_component_ids));
      appServiceIds = appServiceIds.concat(parseIdList(rule.included_app_service_ids));
    }
  }

  const uniqComponent = [...new Set(componentIds.map((id) => id.toString()))].map((s) => BigInt(s));
  const uniqApp = [...new Set(appServiceIds.map((id) => id.toString()))].map((s) => BigInt(s));

  if (uniqComponent.length === 0 && uniqApp.length === 0) {
    return baseResult;
  }

  const [components, appServices] = await Promise.all([
    uniqComponent.length
      ? prisma.cap_component_types.findMany({
          where: { id: { in: uniqComponent }, is_enabled: true },
        })
      : [],
    uniqApp.length
      ? prisma.cap_app_services.findMany({
          where: { id: { in: uniqApp }, is_enabled: true },
        })
      : [],
  ]);

  const existingGroupIds = new Set((baseResult.groups || []).map((g) => g.id));
  /** @type {Array<{ id: string, title: string, rows: Array<Record<string, unknown>> }>} */
  const extraGroups = [];

  for (const row of components) {
    const code = String(row.code || '');
    if (code === 'nginx') {
      continue;
    }
    const gid = `component-${code}`;
    if (existingGroupIds.has(gid)) continue;
    existingGroupIds.add(gid);

    const calcMode = String(row.calc_mode || 'step').trim() || 'step';
    if (calcMode === 'payg') {
      extraGroups.push({
        id: gid,
        title: String(row.name || code),
        rows: [
          {
            role: String(row.name || code),
            cpuCores: null,
            memoryGb: null,
            storageGb: null,
            serverCount: null,
            note: '按量计费（cap_component_types）',
            calcMode: 'payg',
            payg: true,
          },
        ],
      });
      continue;
    }

    const prd = parsePrdBlockFromExtra(row.extra_config);

    if (prd && (prd.stepCpu != null || prd.stepCpuPerStep != null) && prd.stepUsers != null) {
      const v = computeMysqlLikeVerticalRow(userCount, row, prd, num);
      extraGroups.push({
        id: gid,
        title: String(row.name || code),
        rows: [
          {
            role: String(row.name || code),
            cpuCores: v.cpuCores,
            memoryGb: v.memoryGb,
            storageGb: v.storageGb,
            serverCount: 1,
            note: `PRD 纵向 · steps=${v.steps}（cap_component_types · ${code}）`,
            calcMode,
            payg: false,
          },
        ],
      });
      continue;
    }

    if (prd && prd.memoryGbBase != null && prd.memoryGbPerStep != null) {
      const memGb = computeRedisMemoryGb(userCount, row, prd);
      extraGroups.push({
        id: gid,
        title: String(row.name || code),
        rows: [
          {
            role: String(row.name || code),
            cpuCores: null,
            memoryGb: memGb,
            storageGb: num(row.min_storage),
            serverCount: 1,
            note: `PRD Redis 内存阶梯（cap_component_types · ${code}）`,
            calcMode,
            payg: false,
          },
        ],
      });
      continue;
    }

    const tunnelPrd =
      code === 'tunnel'
        ? { ...TUNNEL_PRD_DEFAULTS, ...(prd || {}) }
        : prd && prd.baseServerCount != null && prd.thresholdUsers != null
          ? prd
          : null;
    if (tunnelPrd) {
      const serverCount = computeTunnelStyleServerCount(userCount, tunnelPrd);
      extraGroups.push({
        id: gid,
        title: String(row.name || code),
        rows: [
          {
            role: String(row.name || code),
            cpuCores: num(row.min_cpu),
            memoryGb: num(row.min_memory),
            storageGb: num(row.min_storage),
            serverCount,
            note: `PRD 横向台数 · threshold=${String(tunnelPrd.thresholdUsers)} · step=${String(tunnelPrd.stepUsers)}（${code}）`,
            calcMode,
            payg: false,
          },
        ],
      });
      continue;
    }

    const spu = row.step_per_users != null ? num(row.step_per_users) : 1000;
    const serverCount = genericStepServerCount(userCount, spu);

    extraGroups.push({
      id: gid,
      title: String(row.name || code),
      rows: [
        {
          role: String(row.name || code),
          cpuCores: num(row.min_cpu),
          memoryGb: num(row.min_memory),
          storageGb: num(row.min_storage),
          serverCount,
          note: `cap_component_types · 通用阶梯 step_per_users=${spu ?? 1000}`,
          calcMode: calcMode,
          payg: false,
        },
      ],
    });
  }

  for (const row of appServices) {
    const code = String(row.code || '');
    const gid = `app-service-${code}`;
    if (existingGroupIds.has(gid)) continue;
    existingGroupIds.add(gid);

    const calcMode = 'step';
    const spu = row.step_per_users != null ? num(row.step_per_users) : 1000;
    const serverCount = computeAppServiceInstanceCount(userCount, row);

    extraGroups.push({
      id: gid,
      title: String(row.display_name || code),
      rows: [
        {
          role: String(row.display_name || code),
          cpuCores: num(row.base_cpu),
          memoryGb: num(row.base_memory),
          storageGb: num(row.base_storage),
          serverCount,
          note: `cap_app_services · PRD §4.3.1 · step_per_users=${spu ?? 1000} · instance_increment=${String(row.instance_increment_per_step ?? '')}`,
          calcMode,
          payg: false,
        },
      ],
    });
  }

  return {
    ...baseResult,
    groups: [...(baseResult.groups || []), ...extraGroups],
    meta: {
      ...(baseResult.meta || {}),
      expandedResources: extraGroups.length > 0,
      expandedResourceGroupCount: extraGroups.length,
    },
  };
}
