
import { jest } from '@jest/globals';

const mockService = {
    getDeploymentRecordsByProject: jest.fn(),
    getDeploymentRecordById: jest.fn(),
    createDeploymentRecord: jest.fn(),
    updateDeploymentRecord: jest.fn(),
    deleteDeploymentRecord: jest.fn(),
};

jest.unstable_mockModule('./deploymentRecord.service.js', () => mockService);

const {
    getDeploymentRecords,
    getDeploymentRecord,
    createDeploymentRecord,
    updateDeploymentRecord,
    deleteDeploymentRecord
} = await import('./deploymentRecord.controller.js');

describe('Deployment Record Controller', () => {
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

    describe('getDeploymentRecords', () => {
        it('should return records', async () => {
            req.params.projectId = '1';
            mockService.getDeploymentRecordsByProject.mockResolvedValue([{ id: 1 }]);
            await getDeploymentRecords(req, res);
            expect(mockService.getDeploymentRecordsByProject).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.getDeploymentRecordsByProject.mockRejectedValue(new Error('DB Error'));
            await getDeploymentRecords(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('getDeploymentRecord', () => {
        it('should return record', async () => {
            req.params.id = '1';
            mockService.getDeploymentRecordById.mockResolvedValue({ id: 1 });
            await getDeploymentRecord(req, res);
            expect(mockService.getDeploymentRecordById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.getDeploymentRecordById.mockRejectedValue(new Error('Not Found'));
            await getDeploymentRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Not Found' });
        });
    });

    describe('createDeploymentRecord', () => {
        it('should create record', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Record' };
            mockService.createDeploymentRecord.mockResolvedValue({ id: 1 });

            await createDeploymentRecord(req, res);

            expect(mockService.createDeploymentRecord).toHaveBeenCalledWith({ name: 'Record', projectId: '1' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createDeploymentRecord.mockRejectedValue(new Error('DB Error'));
            await createDeploymentRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('updateDeploymentRecord', () => {
        it('should update record', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockService.updateDeploymentRecord.mockResolvedValue({ id: 1 });

            await updateDeploymentRecord(req, res);

            expect(mockService.updateDeploymentRecord).toHaveBeenCalledWith('1', { name: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.updateDeploymentRecord.mockRejectedValue(new Error('DB Error'));
            await updateDeploymentRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('deleteDeploymentRecord', () => {
        it('should delete record', async () => {
            req.params.id = '1';
            mockService.deleteDeploymentRecord.mockResolvedValue({ id: 1 });

            await deleteDeploymentRecord(req, res);

            expect(mockService.deleteDeploymentRecord).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.deleteDeploymentRecord.mockRejectedValue(new Error('DB Error'));
            await deleteDeploymentRecord(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });
});
