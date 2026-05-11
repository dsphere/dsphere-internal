import { jest } from '@jest/globals';

const mockCreate = jest.fn();
const mockFindMany = jest.fn();
const mockCount = jest.fn();

const mockPrisma = {
  access_permission_denials: {
    create: mockCreate,
    findMany: mockFindMany,
    count: mockCount,
  },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

const scheduleAccessDenialAutomation = jest.fn();
jest.unstable_mockModule('./accessPermissionDenialAutomation.service.js', () => ({
  scheduleAccessDenialAutomation,
}));

const { logAccessPermissionDenial, getAccessPermissionDenials, DENIAL_KIND } = await import(
  './accessPermissionDenial.service.js'
);

describe('accessPermissionDenial.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('logAccessPermissionDenial', () => {
    it('creates row with normalized targets JSON', async () => {
      mockCreate.mockResolvedValue({ id: 1 });
      await logAccessPermissionDenial({
        userId: '42',
        userName: 'U',
        denialKind: DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS,
        normalizedTargets: ['DASHBOARD'],
        httpMethod: 'GET',
        path: '/api/reports/my-stats',
        ipAddress: '127.0.0.1',
      });
      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          user_id: '42',
          user_name: 'U',
          denial_kind: DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS,
          required_permission: '["DASHBOARD"]',
          module_code: 'DASHBOARD',
          http_method: 'GET',
          path: '/api/reports/my-stats',
          page_uri: null,
          ip_address: '127.0.0.1',
        }),
      });
      expect(scheduleAccessDenialAutomation).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: '42',
          userName: 'U',
          denialKind: DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS,
          normalizedTargets: ['DASHBOARD'],
          httpMethod: 'GET',
          path: '/api/reports/my-stats',
          pageUri: null,
          ipAddress: '127.0.0.1',
        })
      );
    });

    it('persists pageUri when provided', async () => {
      mockCreate.mockResolvedValue({ id: 2 });
      await logAccessPermissionDenial({
        userId: '1',
        userName: null,
        denialKind: DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS,
        normalizedTargets: ['API_SETTINGS_READ'],
        httpMethod: 'GET',
        path: '/api/ai-config',
        pageUri: '/settings?tab=ai',
        ipAddress: null,
      });
      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          page_uri: '/settings?tab=ai',
        }),
      });
      expect(scheduleAccessDenialAutomation).toHaveBeenCalledWith(
        expect.objectContaining({ pageUri: '/settings?tab=ai' })
      );
    });

    it('swallows prisma errors', async () => {
      mockCreate.mockRejectedValue(new Error('db'));
      await expect(
        logAccessPermissionDenial({
          userId: '1',
          userName: null,
          denialKind: DENIAL_KIND.MISSING_PAGE_ACCESS,
          normalizedTargets: ['TICKETS'],
          httpMethod: 'GET',
          path: '/x',
          ipAddress: null,
        })
      ).resolves.toBeUndefined();
      expect(scheduleAccessDenialAutomation).not.toHaveBeenCalled();
    });
  });

  describe('getAccessPermissionDenials', () => {
    it('returns paginated data', async () => {
      mockFindMany.mockResolvedValue([
        {
          id: 1,
          user_id: '1',
          user_name: null,
          denial_kind: 'INSUFFICIENT_PAGE_ACCESS',
          required_permission: '["DASHBOARD"]',
          module_code: 'DASHBOARD',
          http_method: 'GET',
          path: '/api/reports/my-stats',
          page_uri: '/capacity-assessment?tab=rules',
          ip_address: null,
          created_at: new Date('2026-01-01'),
        },
      ]);
      mockCount.mockResolvedValue(1);
      const result = await getAccessPermissionDenials({ page: 1, pageSize: 20 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].denialKind).toBe('INSUFFICIENT_PAGE_ACCESS');
      expect(result.data[0].requiredPermission).toBe('["DASHBOARD"]');
      expect(result.data[0].pageUri).toBe('/capacity-assessment?tab=rules');
      expect(result.pagination.total).toBe(1);
    });
  });
});
