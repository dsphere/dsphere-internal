
import { jest } from '@jest/globals';

const mockService = {
    getAuditLogs: jest.fn(),
};

jest.unstable_mockModule('./audit.service.js', () => mockService);

const { getAuditLogs } = await import('./audit.controller.js');

describe('Audit Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            query: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getAuditLogs', () => {
        it('should return logs', async () => {
            mockService.getAuditLogs.mockResolvedValue([{ id: 1 }]);
            await getAuditLogs(req, res);
            expect(mockService.getAuditLogs).toHaveBeenCalledWith(100);
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should use provided limit', async () => {
            req.query.limit = 50;
            mockService.getAuditLogs.mockResolvedValue([]);
            await getAuditLogs(req, res);
            expect(mockService.getAuditLogs).toHaveBeenCalledWith(50);
        });

        it('should handle errors', async () => {
            mockService.getAuditLogs.mockRejectedValue(new Error('DB Error'));
            await getAuditLogs(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch audit logs' });
        });
    });
});
