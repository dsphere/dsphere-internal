
import { jest } from '@jest/globals';

const mockService = {
    getBusinessPlanRecordsByProject: jest.fn(),
    getBusinessPlanRecordById: jest.fn(),
    createBusinessPlanRecord: jest.fn(),
    updateBusinessPlanRecord: jest.fn(),
    deleteBusinessPlanRecord: jest.fn(),
};

jest.unstable_mockModule('./businessPlan.service.js', () => mockService);

const {
    getBusinessPlanRecords,
    getBusinessPlanRecord,
    createBusinessPlanRecord,
    updateBusinessPlanRecord,
    deleteBusinessPlanRecord
} = await import('./businessPlan.controller.js');

describe('Business Plan Controller', () => {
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

    describe('getBusinessPlanRecords', () => {
        it('should return records', async () => {
            req.params.projectId = '1';
            mockService.getBusinessPlanRecordsByProject.mockResolvedValue([{ id: 1 }]);
            await getBusinessPlanRecords(req, res);
            expect(mockService.getBusinessPlanRecordsByProject).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.getBusinessPlanRecordsByProject.mockRejectedValue(new Error('DB Error'));
            await getBusinessPlanRecords(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('getBusinessPlanRecord', () => {
        it('should return record', async () => {
            req.params.id = '1';
            mockService.getBusinessPlanRecordById.mockResolvedValue({ id: 1 });
            await getBusinessPlanRecord(req, res);
            expect(mockService.getBusinessPlanRecordById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.getBusinessPlanRecordById.mockRejectedValue(new Error('Not Found'));
            await getBusinessPlanRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Not Found' });
        });
    });

    describe('createBusinessPlanRecord', () => {
        it('should create record', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Plan' };
            mockService.createBusinessPlanRecord.mockResolvedValue({ id: 1 });

            await createBusinessPlanRecord(req, res);

            expect(mockService.createBusinessPlanRecord).toHaveBeenCalledWith({ name: 'Plan', projectId: '1' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createBusinessPlanRecord.mockRejectedValue(new Error('DB Error'));
            await createBusinessPlanRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('updateBusinessPlanRecord', () => {
        it('should update record', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockService.updateBusinessPlanRecord.mockResolvedValue({ id: 1 });

            await updateBusinessPlanRecord(req, res);

            expect(mockService.updateBusinessPlanRecord).toHaveBeenCalledWith('1', { name: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.updateBusinessPlanRecord.mockRejectedValue(new Error('DB Error'));
            await updateBusinessPlanRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('deleteBusinessPlanRecord', () => {
        it('should delete record', async () => {
            req.params.id = '1';
            mockService.deleteBusinessPlanRecord.mockResolvedValue({ id: 1 });

            await deleteBusinessPlanRecord(req, res);

            expect(mockService.deleteBusinessPlanRecord).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.deleteBusinessPlanRecord.mockRejectedValue(new Error('DB Error'));
            await deleteBusinessPlanRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });
});
