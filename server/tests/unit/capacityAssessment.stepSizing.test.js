import { describe, expect, test } from '@jest/globals';
import {
  computeAppServiceInstanceCount,
  computeMysqlLikeVerticalRow,
  computeRedisMemoryGb,
  computeTunnelStyleServerCount,
  TUNNEL_PRD_DEFAULTS,
} from '../../modules/capacity_assessment/capacityAssessment.stepSizing.js';

function num(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

describe('capacityAssessment.stepSizing', () => {
  test('computeAppServiceInstanceCount PRD §4.3.1 fractional increments', () => {
    const gateway = { step_per_users: 1000, instance_increment_per_step: 0.2, round_up: true };
    expect(computeAppServiceInstanceCount(1000, gateway)).toBe(1);
    expect(computeAppServiceInstanceCount(5000, gateway)).toBe(2);

    const work = { step_per_users: 1000, instance_increment_per_step: 1, round_up: true };
    expect(computeAppServiceInstanceCount(5000, work)).toBe(5);

    const zeroInc = { step_per_users: 1000, instance_increment_per_step: 0, round_up: true };
    expect(computeAppServiceInstanceCount(10000, zeroInc)).toBe(1);
  });

  test('computeMysqlLikeVerticalRow matches PRD §4.4.1 MySQL example (5000 → 8C16G)', () => {
    const row = { min_cpu: 4, min_memory: 8, min_storage: null, step_per_users: 4000 };
    const prd = { stepCpu: 4, stepMemoryGb: 8, stepUsers: 4000 };
    const v = computeMysqlLikeVerticalRow(5000, row, prd, num);
    expect(v.steps).toBe(1);
    expect(v.cpuCores).toBe(8);
    expect(v.memoryGb).toBe(16);
  });

  test('computeRedisMemoryGb matches PRD §4.4.1 example (5000 → 3 GB)', () => {
    const row = { step_per_users: 4000 };
    const prd = { memoryGbBase: 1, memoryGbPerStep: 2, stepUsers: 4000 };
    expect(computeRedisMemoryGb(5000, row, prd)).toBe(3);
  });

  test('computeTunnelStyleServerCount PRD §4.6 defaults', () => {
    const p = { ...TUNNEL_PRD_DEFAULTS };
    expect(computeTunnelStyleServerCount(4000, p)).toBe(2);
    expect(computeTunnelStyleServerCount(4001, p)).toBe(3);
    expect(computeTunnelStyleServerCount(6000, p)).toBe(3);
    expect(computeTunnelStyleServerCount(6001, p)).toBe(4);
  });

  test('handles zero users gracefully', () => {
    const gateway = { step_per_users: 1000, instance_increment_per_step: 0.2, round_up: true };
    expect(computeAppServiceInstanceCount(0, gateway)).toBe(1);
  });

  test('handles null step_per_users', () => {
    const row = { step_per_users: null };
    const prd = { memoryGbBase: 1, memoryGbPerStep: 2, stepUsers: 4000 };
    const result = computeRedisMemoryGb(5000, row, prd);
    expect(result).toBeDefined();
  });
});
