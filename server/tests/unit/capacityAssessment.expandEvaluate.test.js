/**
 * Unit tests for capacityAssessment.expandEvaluate.js
 * Tests expandEvaluateWithTemplateResources
 */
import { describe, expect, test, jest, beforeEach } from '@jest/globals';

// Mock dependencies
const mockPrisma = {
  cap_calculation_rules: { findMany: jest.fn() },
  cap_condition_branches: { findMany: jest.fn() },
  cap_component_types: { findMany: jest.fn() },
  cap_app_services: { findMany: jest.fn() },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.choicesValidation.js', () => ({
  parseConditionOrder: (co) => {
    if (!co) return [];
    if (!Array.isArray(co)) return [];
    return co
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && typeof item.code === 'string') {
          return String(item.code).trim();
        }
        return '';
      })
      .filter(Boolean);
  },
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.engine.js', () => ({
  computeNginxServerCount: jest.fn(),
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.stepSizing.js', () => ({
  computeAppServiceInstanceCount: jest.fn(() => 2),
  computeMysqlLikeVerticalRow: jest.fn(() => ({ cpuCores: 4, memoryGb: 16, storageGb: 200, steps: 2 })),
  computeRedisMemoryGb: jest.fn(() => 32),
  computeTunnelStyleServerCount: jest.fn(() => 3),
  parsePrdBlockFromExtra: jest.fn(() => null),
  TUNNEL_PRD_DEFAULTS: { thresholdUsers: 5000, stepUsers: 2000 },
}));

// Import after mocking
const { expandEvaluateWithTemplateResources } = await import(
  '../../modules/capacity_assessment/capacityAssessment.expandEvaluate.js'
);

describe('capacityAssessment.expandEvaluate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('returns baseResult unchanged for POC input', async () => {
    const baseResult = { groups: [{ id: 'poc' }], meta: { isPoc: true } };
    const template = { id: BigInt(1), code: 'test', condition_order: [] };

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: true }, baseResult);

    expect(result).toBe(baseResult);
    expect(mockPrisma.cap_calculation_rules.findMany).not.toHaveBeenCalled();
  });

  test('returns baseResult unchanged for invalid userCount', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = { id: BigInt(1), code: 'test', condition_order: [] };

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 0 }, baseResult);

    expect(result).toBe(baseResult);
  });

  test('returns baseResult unchanged when no component or appService ids', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 1000 }, baseResult);

    expect(result).toBe(baseResult);
  });

  test('adds component groups from default_component_ids', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [BigInt(10)],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);
    mockPrisma.cap_component_types.findMany.mockResolvedValueOnce([
      {
        id: BigInt(10),
        code: 'redis',
        name: 'Redis',
        calc_mode: 'step',
        min_cpu: 2,
        min_memory: 4,
        min_storage: 50,
        step_per_users: 1000,
        extra_config: null,
      },
    ]);

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 5000 }, baseResult);

    expect(result.groups.length).toBeGreaterThan(0);
    expect(result.meta.expandedResources).toBe(true);
    expect(result.meta.expandedResourceGroupCount).toBeGreaterThanOrEqual(1);
  });

  test('adds appService groups from default_app_service_ids', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [],
      default_app_service_ids: [BigInt(20)],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);
    mockPrisma.cap_app_services.findMany.mockResolvedValueOnce([
      {
        id: BigInt(20),
        code: 'api_gateway',
        display_name: 'API Gateway',
        base_cpu: 2,
        base_memory: 4,
        base_storage: 0,
        step_per_users: 1000,
        instance_increment_per_step: null,
      },
    ]);

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 3000 }, baseResult);

    expect(result.groups.some((g) => g.id === 'app-service-api_gateway')).toBe(true);
  });

  test('skips nginx in component expansion', async () => {
    const baseResult = { groups: [{ id: 'nginx' }], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);

    // Manually trigger the expansion by adding nginx to default_component_ids
    mockPrisma.cap_component_types.findMany.mockResolvedValueOnce([
      {
        id: BigInt(1),
        code: 'nginx',
        name: 'Nginx',
        calc_mode: 'step',
        min_cpu: 4,
        min_memory: 8,
        min_storage: 100,
        extra_config: null,
      },
    ]);

    // This case is tricky since nginx is explicitly skipped
    // Let's verify the function handles it gracefully
    const result = await expandEvaluateWithTemplateResources(
      { ...template, default_component_ids: [BigInt(1)] },
      { isPoc: false, userCount: 5000 },
      baseResult
    );

    // Nginx should not be added again since it already exists
    const nginxGroups = result.groups.filter((g) => g.id === 'nginx');
    expect(nginxGroups.length).toBeLessThanOrEqual(1);
  });

  test('applies calculation rules based on choices', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: ['deploy_mode'],
      default_component_ids: [],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([
      {
        condition_branch_id: BigInt(100),
        branch_option_key: 'private_cloud',
        included_component_ids: [BigInt(5)],
        included_app_service_ids: [],
      },
    ]);
    mockPrisma.cap_condition_branches.findMany.mockResolvedValueOnce([
      { id: BigInt(100), code: 'deploy_mode' },
    ]);
    mockPrisma.cap_component_types.findMany.mockResolvedValueOnce([
      {
        id: BigInt(5),
        code: 'minio',
        name: 'MinIO',
        calc_mode: 'step',
        min_cpu: 4,
        min_memory: 8,
        min_storage: 500,
        step_per_users: 1000,
        extra_config: null,
      },
    ]);

    const result = await expandEvaluateWithTemplateResources(
      template,
      { isPoc: false, userCount: 5000, choices: { deploy_mode: 'private_cloud' } },
      baseResult
    );

    expect(result.groups.some((g) => g.id === 'component-minio')).toBe(true);
  });

  test('does not apply rule when choice does not match branch_option_key', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: ['deploy_mode'],
      default_component_ids: [],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([
      {
        condition_branch_id: BigInt(100),
        branch_option_key: 'private_cloud',
        included_component_ids: [BigInt(5)],
        included_app_service_ids: [],
      },
    ]);
    mockPrisma.cap_condition_branches.findMany.mockResolvedValueOnce([
      { id: BigInt(100), code: 'deploy_mode' },
    ]);

    const result = await expandEvaluateWithTemplateResources(
      template,
      { isPoc: false, userCount: 5000, choices: { deploy_mode: 'public_cloud' } },
      baseResult
    );

    // No expansion should happen since choices don't match
    expect(result.groups).toEqual([]);
  });

  test('handles empty rules array', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [],
      default_app_service_ids: [],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 1000 }, baseResult);

    expect(result).toBe(baseResult);
  });

  test('deduplicates component and appService ids', async () => {
    const baseResult = { groups: [], meta: {} };
    const template = {
      id: BigInt(1),
      code: 'test',
      condition_order: [],
      default_component_ids: [BigInt(1), BigInt(1), BigInt(2)],
      default_app_service_ids: [BigInt(10), BigInt(10)],
    };
    mockPrisma.cap_calculation_rules.findMany.mockResolvedValueOnce([]);
    mockPrisma.cap_component_types.findMany.mockResolvedValueOnce([
      { id: BigInt(1), code: 'c1', name: 'C1', calc_mode: 'step', min_cpu: 1, min_memory: 2, min_storage: 10, extra_config: null },
      { id: BigInt(2), code: 'c2', name: 'C2', calc_mode: 'step', min_cpu: 2, min_memory: 4, min_storage: 20, extra_config: null },
    ]);
    mockPrisma.cap_app_services.findMany.mockResolvedValueOnce([
      { id: BigInt(10), code: 'a1', display_name: 'A1', base_cpu: 1, base_memory: 2, base_storage: 0, step_per_users: 1000 },
    ]);

    const result = await expandEvaluateWithTemplateResources(template, { isPoc: false, userCount: 5000 }, baseResult);

    // Should not have duplicate group IDs
    const groupIds = result.groups.map((g) => g.id);
    const uniqueIds = new Set(groupIds);
    expect(groupIds.length).toBe(uniqueIds.size);
  });
});
