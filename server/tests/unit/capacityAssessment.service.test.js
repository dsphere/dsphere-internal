/**
 * Unit tests for capacityAssessment.service.js
 * Tests evaluateRequest, listTemplates, getTemplateById, getTemplateDetailForPublic, getSnapshotForAutoFill
 */
import { describe, expect, test, jest, beforeEach } from '@jest/globals';

// Mock all dependencies before importing the service
const mockPrisma = {
  cap_condition_branches: {
    findMany: jest.fn(),
  },
  cap_saved_assessments: {
    findUnique: jest.fn(),
  },
};

const mockFindEnabledEvaluationTemplateForEvaluate = jest.fn();
const mockListTemplatesCached = jest.fn();
const mockGetEnabledTemplateByIdCached = jest.fn();
const mockEvaluateCapacity = jest.fn();
const mockExpandEvaluateWithTemplateResources = jest.fn();
const mockLoadNginxEvaluateProfile = jest.fn();
const mockValidateEvaluateChoices = jest.fn();
const mockParseConditionOrder = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.configCache.js', () => ({
  findEnabledEvaluationTemplateForEvaluate: mockFindEnabledEvaluationTemplateForEvaluate,
  listTemplatesCached: mockListTemplatesCached,
  getEnabledTemplateByIdCached: mockGetEnabledTemplateByIdCached,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.engine.js', () => ({
  evaluateCapacity: mockEvaluateCapacity,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.expandEvaluate.js', () => ({
  expandEvaluateWithTemplateResources: mockExpandEvaluateWithTemplateResources,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.nginxProfile.js', () => ({
  loadNginxEvaluateProfile: mockLoadNginxEvaluateProfile,
}));

jest.unstable_mockModule('../../modules/capacity_assessment/capacityAssessment.choicesValidation.js', () => ({
  parseConditionOrder: mockParseConditionOrder,
  validateEvaluateChoices: mockValidateEvaluateChoices,
}));

// Import after mocking
const { evaluateRequest, listTemplates, getTemplateById, getTemplateDetailForPublic, getSnapshotForAutoFill } =
  await import('../../modules/capacity_assessment/capacityAssessment.service.js');

describe('capacityAssessment.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('evaluateRequest', () => {
    test('throws error when neither templateCode nor templateId provided', async () => {
      await expect(evaluateRequest({ input: {} })).rejects.toThrow('templateCode or templateId required');
    });

    test('throws error with 400 status when templateCode is empty string', async () => {
      try {
        await evaluateRequest({ templateCode: '', input: {} });
        expect(true).toBe(false); // should not reach here
      } catch (e) {
        expect(e.message).toBe('templateCode or templateId required');
        expect(e.code).toBe('CAP_TEMPLATE_INVALID');
        expect(e.statusCode).toBe(400);
      }
    });

    test('throws error when templateId is invalid BigInt', async () => {
      try {
        await evaluateRequest({ templateId: 'not-a-bigint', input: {} });
        expect(true).toBe(false);
      } catch (e) {
        expect(e.message).toBe('Invalid templateId');
        expect(e.code).toBe('CAP_TEMPLATE_INVALID');
        expect(e.statusCode).toBe(400);
      }
    });

    test('throws error when template not found by id', async () => {
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(null);
      try {
        await evaluateRequest({ templateId: '123', input: {} });
        expect(true).toBe(false);
      } catch (e) {
        expect(e.message).toBe('Template not found or disabled');
        expect(e.code).toBe('CAP_TEMPLATE_INVALID');
        expect(e.statusCode).toBe(400);
      }
    });

    test('throws error when template not found by code', async () => {
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(null);
      try {
        await evaluateRequest({ templateCode: 'nonexistent', input: {} });
        expect(true).toBe(false);
      } catch (e) {
        expect(e.message).toBe('Template not found or disabled');
        expect(e.code).toBe('CAP_TEMPLATE_INVALID');
        expect(e.statusCode).toBe(400);
      }
    });

    test('evaluates POC request without choice validation', async () => {
      const mockTemplate = {
        id: BigInt(1),
        code: 'test_template',
        condition_order: [],
        updated_at: new Date(),
      };
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(mockTemplate);
      mockEvaluateCapacity.mockReturnValueOnce({
        groups: [{ id: 'poc', rows: [{ cpuCores: 8 }] }],
        meta: { isPoc: true },
        configVersion: 1,
      });
      mockExpandEvaluateWithTemplateResources.mockReturnValueOnce({
        groups: [{ id: 'poc', rows: [{ cpuCores: 8 }] }],
        meta: { isPoc: true },
        configVersion: 1,
      });

      const result = await evaluateRequest({ templateId: '1', input: { isPoc: true } });

      expect(result.meta.isPoc).toBe(true);
      expect(mockValidateEvaluateChoices).not.toHaveBeenCalled();
    });

    test('validates choices for non-POC request with condition_order', async () => {
      const mockTemplate = {
        id: BigInt(1),
        code: 'test_template',
        condition_order: ['deploy_mode'],
        updated_at: new Date(),
      };
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(mockTemplate);
      mockParseConditionOrder.mockReturnValueOnce(['deploy_mode']);
      mockPrisma.cap_condition_branches.findMany.mockResolvedValueOnce([
        { code: 'deploy_mode', is_required: true, options: [{ key: 'cloud', label: 'Cloud' }] },
      ]);
      mockValidateEvaluateChoices.mockReturnValueOnce(undefined);
      mockLoadNginxEvaluateProfile.mockResolvedValueOnce(null);
      mockEvaluateCapacity.mockReturnValueOnce({
        groups: [{ id: 'nginx', rows: [{ serverCount: 1 }] }],
        meta: { isPoc: false, userCount: 1000 },
        configVersion: 1,
      });
      mockExpandEvaluateWithTemplateResources.mockReturnValueOnce({
        groups: [{ id: 'nginx', rows: [{ serverCount: 1 }] }],
        meta: { isPoc: false, userCount: 1000 },
        configVersion: 1,
      });

      const result = await evaluateRequest({
        templateId: '1',
        input: { isPoc: false, userCount: 1000, choices: { deploy_mode: 'cloud' } },
      });

      expect(result.meta.isPoc).toBe(false);
      expect(mockValidateEvaluateChoices).toHaveBeenCalled();
    });

    test('propagates CAP_INPUT_USER_COUNT error with 400 status', async () => {
      const mockTemplate = {
        id: BigInt(1),
        code: 'test_template',
        condition_order: [],
        updated_at: new Date(),
      };
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(mockTemplate);
      const userCountError = new Error('userCount must be positive');
      userCountError.code = 'CAP_INPUT_USER_COUNT';
      mockEvaluateCapacity.mockImplementationOnce(() => {
        throw userCountError;
      });

      try {
        await evaluateRequest({ templateId: '1', input: { isPoc: false, userCount: 0 } });
        expect(true).toBe(false);
      } catch (e) {
        expect(e.code).toBe('CAP_INPUT_USER_COUNT');
        expect(e.statusCode).toBe(400);
      }
    });

    test('uses configVersion from updated_at', async () => {
      const now = new Date();
      const mockTemplate = {
        id: BigInt(123),
        code: 'test_template',
        condition_order: [],
        updated_at: now,
      };
      mockFindEnabledEvaluationTemplateForEvaluate.mockResolvedValueOnce(mockTemplate);
      mockEvaluateCapacity.mockReturnValueOnce({
        groups: [],
        meta: {},
        configVersion: now.getTime(),
      });
      mockExpandEvaluateWithTemplateResources.mockReturnValueOnce({
        groups: [],
        meta: {},
        configVersion: now.getTime(),
      });

      await evaluateRequest({ templateId: '123', input: { isPoc: true } });

      expect(mockEvaluateCapacity).toHaveBeenCalledWith(
        expect.objectContaining({
          template: expect.objectContaining({ id: BigInt(123) }),
          configVersion: now.getTime(),
        })
      );
    });
  });

  describe('listTemplates', () => {
    test('delegates to listTemplatesCached', async () => {
      const mockTemplates = [
        { id: BigInt(1), code: 't1', name: 'Template 1' },
        { id: BigInt(2), code: 't2', name: 'Template 2' },
      ];
      mockListTemplatesCached.mockResolvedValueOnce(mockTemplates);

      const result = await listTemplates();

      expect(mockListTemplatesCached).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockTemplates);
    });
  });

  describe('getTemplateById', () => {
    test('delegates to getEnabledTemplateByIdCached', async () => {
      const mockTemplate = { id: BigInt(1), code: 'test', name: 'Test' };
      mockGetEnabledTemplateByIdCached.mockResolvedValueOnce(mockTemplate);

      const result = await getTemplateById('1', null);

      expect(mockGetEnabledTemplateByIdCached).toHaveBeenCalledWith('1', null);
      expect(result).toEqual(mockTemplate);
    });
  });

  describe('getTemplateDetailForPublic', () => {
    test('returns null when template not found', async () => {
      mockGetEnabledTemplateByIdCached.mockResolvedValueOnce(null);

      const result = await getTemplateDetailForPublic('999', null);

      expect(result).toBeNull();
    });

    test('returns empty conditionBranches when condition_order is empty', async () => {
      const mockTemplate = { id: BigInt(1), code: 'test', condition_order: [] };
      mockGetEnabledTemplateByIdCached.mockResolvedValueOnce(mockTemplate);

      const result = await getTemplateDetailForPublic('1', null);

      expect(result).toEqual({ template: mockTemplate, conditionBranches: [] });
      expect(mockPrisma.cap_condition_branches.findMany).not.toHaveBeenCalled();
    });

    test('returns ordered conditionBranches matching condition_order', async () => {
      const mockTemplate = {
        id: BigInt(1),
        code: 'test',
        condition_order: ['deploy_mode', 'capacity_tier'],
      };
      mockGetEnabledTemplateByIdCached.mockResolvedValueOnce(mockTemplate);
      mockParseConditionOrder.mockReturnValueOnce(['deploy_mode', 'capacity_tier']);
      mockPrisma.cap_condition_branches.findMany.mockResolvedValueOnce([
        { code: 'capacity_tier', name: 'Capacity Tier', options: [], is_required: true, default_option_key: 'std' },
        { code: 'deploy_mode', name: 'Deploy Mode', options: [], is_required: true, default_option_key: 'cloud' },
      ]);

      const result = await getTemplateDetailForPublic('1', 'tenant123');

      expect(result).not.toBeNull();
      expect(result.template).toEqual(mockTemplate);
      expect(result.conditionBranches).toHaveLength(2);
      expect(result.conditionBranches[0].code).toBe('deploy_mode');
      expect(result.conditionBranches[1].code).toBe('capacity_tier');
    });

    test('filters conditionBranches by tenantId when provided', async () => {
      const mockTemplate = { id: BigInt(1), code: 'test', condition_order: ['deploy_mode'] };
      mockGetEnabledTemplateByIdCached.mockResolvedValueOnce(mockTemplate);
      mockParseConditionOrder.mockReturnValueOnce(['deploy_mode']);
      mockPrisma.cap_condition_branches.findMany.mockResolvedValueOnce([
        { code: 'deploy_mode', name: 'Deploy Mode', options: [], is_required: true, default_option_key: 'cloud' },
      ]);

      await getTemplateDetailForPublic('1', 'tenant123');

      expect(mockPrisma.cap_condition_branches.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tenant_id: 'tenant123' }) })
      );
    });
  });

  describe('getSnapshotForAutoFill', () => {
    test('returns null when snapshot not found', async () => {
      mockPrisma.cap_saved_assessments.findUnique.mockResolvedValueOnce(null);

      const result = await getSnapshotForAutoFill(999, null);

      expect(result).toBeNull();
    });

    test('returns cpu, memory, disk and result from snapshot', async () => {
      const mockSnapshot = {
        evaluate_input: { cpu: 8, memory: 16, disk: 100 },
        evaluate_result: { groups: [{ id: 'nginx' }] },
      };
      mockPrisma.cap_saved_assessments.findUnique.mockResolvedValueOnce(mockSnapshot);

      const result = await getSnapshotForAutoFill(1, 'tenant123');

      expect(result).toEqual({
        cpu: 8,
        memory: 16,
        disk: 100,
        result: { groups: [{ id: 'nginx' }] },
      });
    });

    test('queries with tenant_id when provided', async () => {
      mockPrisma.cap_saved_assessments.findUnique.mockResolvedValueOnce(null);

      await getSnapshotForAutoFill(1, 'tenant123');

      expect(mockPrisma.cap_saved_assessments.findUnique).toHaveBeenCalledWith({
        where: { id: 1, tenant_id: 'tenant123' },
      });
    });
  });
});
