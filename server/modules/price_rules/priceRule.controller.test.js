import { jest } from '@jest/globals';

const mockGetAllPriceRules = jest.fn();
const mockSavePriceRules = jest.fn();
const mockHasPagePermissionFromReq = jest.fn(() => true);

jest.unstable_mockModule('../../config/authz.js', () => ({
    hasPagePermissionFromReq: mockHasPagePermissionFromReq,
}));

jest.unstable_mockModule('./priceRule.service.js', () => ({
    getAllPriceRules: mockGetAllPriceRules,
    savePriceRules: mockSavePriceRules
}));

const { getAllPriceRules, savePriceRules } = await import('./priceRule.controller.js');

describe('PriceRule Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        mockHasPagePermissionFromReq.mockImplementation(() => true);
        req = {
            headers: {},
            body: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('getAllPriceRules', () => {
        test('should return rules successfully', async () => {
            const rules = { agentRules: {} };
            mockGetAllPriceRules.mockResolvedValue(rules);

            await getAllPriceRules(req, res);

            expect(mockGetAllPriceRules).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(rules);
        });

        test('should return 403 without price rules page permission', async () => {
            mockHasPagePermissionFromReq.mockImplementation(() => false);

            await getAllPriceRules(req, res);

            expect(mockGetAllPriceRules).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Forbidden: Quotes price rules page permission required',
            });
        });

        test('should handle errors', async () => {
            const error = new Error('Service error');
            mockGetAllPriceRules.mockRejectedValue(error);

            await getAllPriceRules(req, res);

            expect(console.error).toHaveBeenCalledWith(error);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch price rules' });
        });
    });

    describe('savePriceRules', () => {
        test('should save rules successfully with default user', async () => {
            const result = { success: true };
            mockSavePriceRules.mockResolvedValue(result);
            req.body = { agentRules: {} };

            await savePriceRules(req, res);

            expect(mockSavePriceRules).toHaveBeenCalledWith(req.body, '0', 'System');
            expect(res.json).toHaveBeenCalledWith(result);
        });

        test('should return 403 without price rules page permission', async () => {
            mockHasPagePermissionFromReq.mockImplementation(() => false);
            req.body = { agentRules: {} };

            await savePriceRules(req, res);

            expect(mockSavePriceRules).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(403);
        });

        test('should save rules successfully with user from header', async () => {
            const result = { success: true };
            mockSavePriceRules.mockResolvedValue(result);
            req.body = { agentRules: {} };
            req.headers['x-user-name'] = 'TestUser';

            await savePriceRules(req, res);

            expect(mockSavePriceRules).toHaveBeenCalledWith(req.body, '0', 'TestUser');
            expect(res.json).toHaveBeenCalledWith(result);
        });

        test('should handle errors', async () => {
            const error = new Error('Service error');
            mockSavePriceRules.mockRejectedValue(error);

            await savePriceRules(req, res);

            expect(console.error).toHaveBeenCalledWith(error);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to save price rules' });
        });
    });
});
