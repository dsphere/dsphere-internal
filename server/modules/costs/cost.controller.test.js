
import { jest } from '@jest/globals';

const mockService = {
    getCredentials: jest.fn(),
    saveCredential: jest.fn(),
    getCostAnalytics: jest.fn(),
    importCosts: jest.fn()
};

jest.unstable_mockModule('./cost.service.js', () => mockService);

const { getCredentials, saveCredential, getCostAnalytics, importCosts } = await import('./cost.controller.js');

describe('Cost Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: {},
            body: {},
            query: {},
            headers: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getCredentials', () => {
        it('should return mapped credentials', async () => {
            req.params.customerId = '1';
            const mockCreds = [{
                id: 1,
                customer_id: 1,
                provider: 'Aliyun',
                access_key_id: 'key1',
                region: 'cn-hangzhou',
                created_at: new Date()
            }];
            mockService.getCredentials.mockResolvedValue(mockCreds);

            await getCredentials(req, res);

            expect(mockService.getCredentials).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([
                expect.objectContaining({
                    id: 1,
                    customerId: 1,
                    provider: 'Aliyun'
                })
            ]);
        });

        it('should handle errors', async () => {
            req.params.customerId = '1';
            mockService.getCredentials.mockRejectedValue(new Error('Fetch failed'));

            await getCredentials(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch credentials' });
        });
    });

    describe('saveCredential', () => {
        it('should save credential', async () => {
            req.params.customerId = '1';
            req.body = { provider: 'Aliyun' };
            req.user = { id: 'user1', username: 'User1' };
            mockService.saveCredential.mockResolvedValue({ success: true });

            await saveCredential(req, res);

            expect(mockService.saveCredential).toHaveBeenCalledWith('1', { provider: 'Aliyun' }, 'user1', 'User1');
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should use default user if not authenticated', async () => {
            req.params.customerId = '1';
            req.body = { provider: 'Aliyun' };
            // no req.user
            mockService.saveCredential.mockResolvedValue({ success: true });

            await saveCredential(req, res);

            expect(mockService.saveCredential).toHaveBeenCalledWith('1', { provider: 'Aliyun' }, '0', 'System');
        });

        it('should handle missing fields error', async () => {
            req.params.customerId = '1';
            mockService.saveCredential.mockRejectedValue(new Error('Missing required fields'));

            await saveCredential(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Missing required fields' });
        });

        it('should handle generic errors', async () => {
            req.params.customerId = '1';
            mockService.saveCredential.mockRejectedValue(new Error('Save failed'));

            await saveCredential(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to save credential' });
        });
    });

    describe('getCostAnalytics', () => {
        it('should return analytics', async () => {
            req.params.customerId = '1';
            req.query = { period: 'month' };
            const mockAnalytics = { totalCost: 100 };
            mockService.getCostAnalytics.mockResolvedValue(mockAnalytics);

            await getCostAnalytics(req, res);

            expect(mockService.getCostAnalytics).toHaveBeenCalledWith('1', { period: 'month' });
            expect(res.json).toHaveBeenCalledWith(mockAnalytics);
        });

        it('should handle errors', async () => {
            req.params.customerId = '1';
            mockService.getCostAnalytics.mockRejectedValue(new Error('Analytics failed'));

            await getCostAnalytics(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch cost analytics' });
        });
    });

    describe('importCosts', () => {
        it('should import costs', async () => {
            req.params.customerId = '1';
            req.body = { items: [] };
            req.user = { id: 'user1', username: 'User1' };
            mockService.importCosts.mockResolvedValue({ success: true });

            await importCosts(req, res);

            expect(mockService.importCosts).toHaveBeenCalledWith('1', { items: [] }, 'user1', 'User1');
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should use default user if not authenticated', async () => {
            req.params.customerId = '1';
            mockService.importCosts.mockResolvedValue({ success: true });

            await importCosts(req, res);

            expect(mockService.importCosts).toHaveBeenCalledWith('1', {}, '0', 'System');
        });

        it('should handle no items error', async () => {
            req.params.customerId = '1';
            mockService.importCosts.mockRejectedValue(new Error('No items to import'));

            await importCosts(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'No items to import' });
        });

        it('should handle generic errors', async () => {
            req.params.customerId = '1';
            mockService.importCosts.mockRejectedValue(new Error('Import failed'));

            await importCosts(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Import failed' });
        });
    });
});
