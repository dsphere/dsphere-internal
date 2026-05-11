
import { jest } from '@jest/globals';

const mockService = {
    getPOCTrialsByProject: jest.fn(),
    getPOCTrialById: jest.fn(),
    createPOCTrial: jest.fn(),
    updatePOCTrial: jest.fn(),
    deletePOCTrial: jest.fn(),
};

jest.unstable_mockModule('./pocTrial.service.js', () => mockService);

const {
    getPOCTrials,
    getPOCTrial,
    createPOCTrial,
    updatePOCTrial,
    deletePOCTrial
} = await import('./pocTrial.controller.js');

describe('POC Trial Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: {},
            body: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getPOCTrials', () => {
        it('should return trials', async () => {
            req.params.projectId = '1';
            mockService.getPOCTrialsByProject.mockResolvedValue([{ id: 1 }]);
            await getPOCTrials(req, res);
            expect(mockService.getPOCTrialsByProject).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.getPOCTrialsByProject.mockRejectedValue(new Error('DB Error'));
            await getPOCTrials(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('getPOCTrial', () => {
        it('should return trial', async () => {
            req.params.id = '1';
            mockService.getPOCTrialById.mockResolvedValue({ id: 1 });
            await getPOCTrial(req, res);
            expect(mockService.getPOCTrialById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.getPOCTrialById.mockRejectedValue(new Error('Not Found'));
            await getPOCTrial(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Not Found' });
        });
    });

    describe('createPOCTrial', () => {
        it('should create trial', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Trial' };
            mockService.createPOCTrial.mockResolvedValue({ id: 1 });

            await createPOCTrial(req, res);

            expect(mockService.createPOCTrial).toHaveBeenCalledWith({ name: 'Trial', projectId: '1' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createPOCTrial.mockRejectedValue(new Error('DB Error'));
            await createPOCTrial(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('updatePOCTrial', () => {
        it('should update trial', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockService.updatePOCTrial.mockResolvedValue({ id: 1 });

            await updatePOCTrial(req, res);

            expect(mockService.updatePOCTrial).toHaveBeenCalledWith('1', { name: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.updatePOCTrial.mockRejectedValue(new Error('DB Error'));
            await updatePOCTrial(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('deletePOCTrial', () => {
        it('should delete trial', async () => {
            req.params.id = '1';
            mockService.deletePOCTrial.mockResolvedValue({ id: 1 });

            await deletePOCTrial(req, res);

            expect(mockService.deletePOCTrial).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.deletePOCTrial.mockRejectedValue(new Error('DB Error'));
            await deletePOCTrial(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });
});
