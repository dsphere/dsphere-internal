/**
 * PRD-aligned step / instance sizing helpers for expandEvaluate (app services + component types).
 * Nginx ladder stays in {@link ./capacityAssessment.engine.js#computeNginxServerCount}.
 */

/**
 * PRD §4.3.1：≤step_per_users 人为 1 个基准实例；超出部分按每 step_per_users 人一段，
 * 每段增加 instance_increment_per_step（可小数），再按 round_up 取整。
 *
 * @param {number} userCount
 * @param {{ step_per_users?: unknown, instance_increment_per_step?: unknown, round_up?: unknown }} row
 * @returns {number}
 */
export function computeAppServiceInstanceCount(userCount, row) {
  const u = Math.floor(Number(userCount));
  if (!Number.isFinite(u) || u < 1) return 1;
  const spu = Math.max(1, Math.floor(Number(row.step_per_users) || 1000));
  const inc = Number(row.instance_increment_per_step ?? 0);
  if (u <= spu) return 1;
  const bands = Math.ceil((u - spu) / spu);
  const raw = 1 + bands * inc;
  if (row.round_up === false) return raw;
  return Math.ceil(raw - 1e-12);
}

/** @param {unknown} extraRaw */
export function parsePrdBlockFromExtra(extraRaw) {
  const extra = extraRaw && typeof extraRaw === 'object' && !Array.isArray(extraRaw) ? extraRaw : {};
  const prd = /** @type {Record<string, unknown>} */ (extra).prd;
  return prd && typeof prd === 'object' && !Array.isArray(prd) ? prd : null;
}

/**
 * PRD §4.4.1 MySQL 类：≤1000 基线；之后每 stepUsers 人一档，CPU/内存按 step 递增；台数固定为 1（纵向扩容）。
 * extra_config.prd：stepCpu, stepMemoryGb?, stepUsers, baseThresholdUsers?
 *
 * @returns {{ steps: number, cpuCores: number|null, memoryGb: number|null, storageGb: number|null }}
 */
export function computeMysqlLikeVerticalRow(userCount, row, prd, numFn) {
  const u = Math.floor(Number(userCount));
  const threshold = prd.baseThresholdUsers != null ? Math.max(1, Math.floor(Number(prd.baseThresholdUsers))) : 1000;
  const stepUsers = Math.max(1, Math.floor(Number(prd.stepUsers ?? row.step_per_users ?? 4000)));
  const steps = u <= threshold ? 0 : Math.ceil((u - threshold) / stepUsers);
  const stepCpu = Number(prd.stepCpu ?? prd.stepCpuPerStep ?? 0);
  const stepMem = prd.stepMemoryGb != null ? Number(prd.stepMemoryGb) : stepCpu;
  const minCpu = numFn(row.min_cpu);
  const minMem = numFn(row.min_memory);
  const minSto = numFn(row.min_storage);
  return {
    steps,
    cpuCores: minCpu != null ? minCpu + steps * stepCpu : null,
    memoryGb: minMem != null ? minMem + steps * stepMem : null,
    storageGb: minSto,
  };
}

/**
 * PRD §4.4.1 Redis：内存 = memoryGbBase + ceil((u−threshold)/stepUsers)×memoryGbPerStep
 *
 * @returns {number}
 */
export function computeRedisMemoryGb(userCount, row, prd) {
  const u = Math.floor(Number(userCount));
  const threshold = prd.baseThresholdUsers != null ? Math.max(1, Math.floor(Number(prd.baseThresholdUsers))) : 1000;
  const stepUsers = Math.max(1, Math.floor(Number(prd.stepUsers ?? row.step_per_users ?? 4000)));
  const steps = u <= threshold ? 0 : Math.ceil((u - threshold) / stepUsers);
  const base = Number(prd.memoryGbBase ?? 1);
  const per = Number(prd.memoryGbPerStep ?? 0);
  return base + steps * per;
}

/** PRD §4.6 TUNNEL 默认：≤4000 人 2 台，之后每 2000 人 +1 台。可用 extra_config.prd 覆盖。 */
export const TUNNEL_PRD_DEFAULTS = { thresholdUsers: 4000, stepUsers: 2000, baseServerCount: 2 };

/**
 * @param {number} userCount
 * @param {{ thresholdUsers?: unknown, stepUsers?: unknown, baseServerCount?: unknown }} prd
 */
export function computeTunnelStyleServerCount(userCount, prd) {
  const u = Math.floor(Number(userCount));
  const threshold = Math.max(1, Math.floor(Number(prd.thresholdUsers ?? TUNNEL_PRD_DEFAULTS.thresholdUsers)));
  const step = Math.max(1, Math.floor(Number(prd.stepUsers ?? TUNNEL_PRD_DEFAULTS.stepUsers)));
  const base = Math.max(1, Math.floor(Number(prd.baseServerCount ?? TUNNEL_PRD_DEFAULTS.baseServerCount)));
  if (u <= threshold) return base;
  return base + Math.ceil((u - threshold) / step);
}
