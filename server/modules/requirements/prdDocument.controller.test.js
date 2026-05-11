import { jest } from '@jest/globals';

const mockStartPRDEvaluationJob = jest.fn();
const mockEvaluatePRDRisk = jest.fn();

jest.unstable_mockModule('./prdDocument.service.js', () => ({
    getAllPRDDocuments: jest.fn(),
    getPRDDocumentById: jest.fn(),
    createPRDDocument: jest.fn(),
    updatePRDDocument: jest.fn(),
    deletePRDDocument: jest.fn(),
    evaluatePRDRisk: mockEvaluatePRDRisk,
    startPRDEvaluationJob: mockStartPRDEvaluationJob,
    getAsyncJobStatus: jest.fn(),
    submitPRDEvaluationFeedback: jest.fn()
}));

const {
    evaluatePRDRisk,
    evaluatePRDRiskAsync
} = await import('./prdDocument.controller.js');

describe('PRD document controller - evaluation jobs', () => {
    let req;
    let res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: { id: 'prd-1' },
            headers: { 'x-user-id': '7' },
            requestId: 'trace-1'
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    test('evaluatePRDRisk starts async job and returns 202', async () => {
        const job = { id: 'job-1', status: 'queued' };
        mockStartPRDEvaluationJob.mockResolvedValue(job);

        await evaluatePRDRisk(req, res);

        expect(mockStartPRDEvaluationJob).toHaveBeenCalledWith('prd-1', '7', { requestId: 'trace-1' });
        expect(res.status).toHaveBeenCalledWith(202);
        expect(res.json).toHaveBeenCalledWith(job);
    });

    test('evaluatePRDRiskAsync starts async job and returns 202', async () => {
        const job = { id: 'job-2', status: 'queued' };
        mockStartPRDEvaluationJob.mockResolvedValue(job);

        await evaluatePRDRiskAsync(req, res);

        expect(mockStartPRDEvaluationJob).toHaveBeenCalledWith('prd-1', '7', { requestId: 'trace-1' });
        expect(res.status).toHaveBeenCalledWith(202);
        expect(res.json).toHaveBeenCalledWith(job);
    });

    test('evaluatePRDRisk returns 500 if job creation fails', async () => {
        mockStartPRDEvaluationJob.mockRejectedValue(new Error('boom'));

        await evaluatePRDRisk(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to start PRD risk evaluation job' });
    });
});
