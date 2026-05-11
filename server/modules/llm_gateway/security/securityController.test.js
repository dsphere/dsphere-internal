import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockHasApiPermissionFromReq = jest.fn(() => true);
const mockGetStats = jest.fn();
const mockListEvents = jest.fn();
const mockGetById = jest.fn();
const mockGetStandards = jest.fn();
const mockGenerateReport = jest.fn();
const mockGetSecurityStatus = jest.fn(() => ({ ok: true }));

jest.unstable_mockModule('../../../config/authz.js', () => ({
    hasApiPermissionFromReq: mockHasApiPermissionFromReq,
}));
jest.unstable_mockModule('./securityDashboardService.js', () => ({
    securityDashboardService: {
        getStats: mockGetStats,
    },
}));
jest.unstable_mockModule('./securityEventService.js', () => ({
    securityEventService: {
        list: mockListEvents,
        getById: mockGetById,
    },
}));
jest.unstable_mockModule('./complianceExportService.js', () => ({
    complianceExportService: {
        getAvailableStandards: mockGetStandards,
        generateReport: mockGenerateReport,
    },
}));
jest.unstable_mockModule('./defenseInDepth.js', () => ({
    securityPipelineOrchestrator: {
        getSecurityStatus: mockGetSecurityStatus,
    },
}));

const { securityController } = await import('./securityController.js');

describe('securityController permission checks', () => {
    const req = () => ({
        auth: { tenantId: 'tenant-1', userId: '12' },
        resolvedTenant: null,
        params: {},
        query: {},
    });
    const res = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        setHeader: jest.fn(),
        send: jest.fn(),
    });

    beforeEach(() => {
        jest.clearAllMocks();
        mockHasApiPermissionFromReq.mockReturnValue(true);
        mockGetStats.mockResolvedValue({ totalEvents: 0 });
        mockGetStandards.mockResolvedValue(['SOC2']);
    });

    it('rejects dashboard stats without SETTINGS READ', async () => {
        mockHasApiPermissionFromReq.mockReturnValue(false);
        const response = res();

        await securityController.getDashboardStats(req(), response);

        expect(response.status).toHaveBeenCalledWith(403);
        expect(response.json).toHaveBeenCalledWith({ error: 'Access denied. Settings read permission required.' });
        expect(mockGetStats).not.toHaveBeenCalled();
    });

    it('rejects compliance standards without SETTINGS READ', async () => {
        mockHasApiPermissionFromReq.mockReturnValue(false);
        const response = res();

        await securityController.getComplianceStandards(req(), response);

        expect(response.status).toHaveBeenCalledWith(403);
        expect(response.json).toHaveBeenCalledWith({ error: 'Access denied. Settings read permission required.' });
        expect(mockGetStandards).not.toHaveBeenCalled();
    });
});
