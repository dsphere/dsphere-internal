/**
 * Unit tests for delivery phase controller.
 */

import { jest } from '@jest/globals';

const mockDeliveryPhaseService = {
    setStageToMaintenance: jest.fn(),
    getPhaseOverview: jest.fn(),
    saveOutputs: jest.fn(),
    getChecklistByStage: jest.fn(),
    upsertChecklist: jest.fn(),
    advanceStage: jest.fn(),
    buildExportMarkdown: jest.fn(),
    getTransitions: jest.fn(),
    completeDeliveryPhase: jest.fn(),
    addAttachment: jest.fn(),
    deleteAttachment: jest.fn(),
    getAttachmentUrl: jest.fn(),
    listChecklistTemplates: jest.fn(),
    createChecklistTemplate: jest.fn(),
    updateChecklistTemplate: jest.fn(),
    deleteChecklistTemplate: jest.fn(),
};

const mockRequireSalesProjectAccessOr404 = jest.fn();
const mockHasApiPermissionFromReq = jest.fn();

jest.unstable_mockModule('./deliveryPhase.service.js', () => mockDeliveryPhaseService);
jest.unstable_mockModule('./projectAccess.js', () => ({
    requireSalesProjectAccessOr404: mockRequireSalesProjectAccessOr404,
}));
jest.unstable_mockModule('../../config/authz.js', () => ({
    hasApiPermissionFromReq: mockHasApiPermissionFromReq,
}));

const controller = await import('./deliveryPhase.controller.js');

describe('deliveryPhase.controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        mockHasApiPermissionFromReq.mockReturnValue(true);
        mockRequireSalesProjectAccessOr404.mockResolvedValue(true);
        req = {
            params: { projectId: '123', attachmentId: 'att1', templateId: 'tpl1' },
            body: {},
            query: {},
            auth: { userId: 'user1', tenantId: 'tenant-1' },
            resolvedTenant: { id: 'tenant-1' },
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis(),
            setHeader: jest.fn(),
            send: jest.fn(),
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        console.error.mockRestore();
    });

    // ===== putStage =====

    describe('putStage', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
            expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
        });

        it('returns 400 when stage is not maintenance', async () => {
            req.body = { stage: 'invalid' };
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Only stage=maintenance is supported' });
        });

        it('calls service and returns overview on success', async () => {
            req.body = { stage: 'maintenance' };
            const overview = { id: 1, currentStage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockResolvedValue(overview);
            await controller.putStage(req, res);
            expect(mockDeliveryPhaseService.setStageToMaintenance).toHaveBeenCalledWith('123', 'user1', null, 'tenant-1');
            expect(res.json).toHaveBeenCalledWith(overview);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            req.body = { stage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'PROJECT_NOT_FOUND' });
        });

        it('handles DELIVERY_PHASE_NOT_FOUND error', async () => {
            req.body = { stage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockRejectedValue(new Error('DELIVERY_PHASE_NOT_FOUND'));
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'DELIVERY_PHASE_NOT_FOUND' });
        });

        it('handles ALREADY_MAINTENANCE error', async () => {
            req.body = { stage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockRejectedValue(new Error('ALREADY_MAINTENANCE'));
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'ALREADY_MAINTENANCE' });
        });

        it('handles PHASE_COMPLETED error', async () => {
            req.body = { stage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'PHASE_COMPLETED' });
        });

        it('handles generic error with 500', async () => {
            req.body = { stage: 'maintenance' };
            mockDeliveryPhaseService.setStageToMaintenance.mockRejectedValue(new Error('SOME_ERROR'));
            await controller.putStage(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'INTERNAL_ERROR' });
        });
    });

    // ===== getDeliveryPhase =====

    describe('getDeliveryPhase', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.getDeliveryPhase(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns overview on success', async () => {
            const overview = { id: 1, currentStage: 'poc' };
            mockDeliveryPhaseService.getPhaseOverview.mockResolvedValue(overview);
            await controller.getDeliveryPhase(req, res);
            expect(res.json).toHaveBeenCalledWith(overview);
        });

        it('returns 404 when overview is null', async () => {
            mockDeliveryPhaseService.getPhaseOverview.mockResolvedValue(null);
            await controller.getDeliveryPhase(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'PROJECT_NOT_FOUND' });
        });

        it('handles generic error with 500', async () => {
            mockDeliveryPhaseService.getPhaseOverview.mockRejectedValue(new Error('DB_ERROR'));
            await controller.getDeliveryPhase(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'INTERNAL_ERROR' });
        });
    });

    // ===== putOutputs =====

    describe('putOutputs', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when stage or outputs missing', async () => {
            req.body = { stage: 'pre_poc' };
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'stage and outputs required' });

            req.body = { outputs: {} };
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(400);

            req.body = { stage: 'pre_poc', outputs: 'not-an-object' };
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('calls service on success', async () => {
            req.body = { stage: 'pre_poc', outputs: { requirements_summary: 'x' } };
            const result = { id: 1 };
            mockDeliveryPhaseService.saveOutputs.mockResolvedValue(result);
            await controller.putOutputs(req, res);
            expect(mockDeliveryPhaseService.saveOutputs).toHaveBeenCalledWith('123', 'pre_poc', { requirements_summary: 'x' }, 'tenant-1');
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { stage: 'invalid', outputs: {} };
            mockDeliveryPhaseService.saveOutputs.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'INVALID_STAGE' });
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            req.body = { stage: 'pre_poc', outputs: {} };
            mockDeliveryPhaseService.saveOutputs.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles PHASE_COMPLETED error', async () => {
            req.body = { stage: 'pre_poc', outputs: {} };
            mockDeliveryPhaseService.saveOutputs.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.putOutputs(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });
    });

    // ===== getChecklist =====

    describe('getChecklist', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.getChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when stage query missing', async () => {
            req.query = {};
            await controller.getChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'stage query required' });
        });

        it('returns checklist on success', async () => {
            req.query = { stage: 'pre_poc' };
            const items = [{ id: 1, text: 'item' }];
            mockDeliveryPhaseService.getChecklistByStage.mockResolvedValue(items);
            await controller.getChecklist(req, res);
            expect(res.json).toHaveBeenCalledWith(items);
        });

        it('handles INVALID_STAGE error', async () => {
            req.query = { stage: 'invalid' };
            mockDeliveryPhaseService.getChecklistByStage.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.getChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    // ===== putChecklist =====

    describe('putChecklist', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.putChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when stage missing', async () => {
            req.body = {};
            await controller.putChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'stage required' });
        });

        it('calls service on success', async () => {
            req.body = { stage: 'pre_poc', items: [{ id: 1 }] };
            const result = { updated: true };
            mockDeliveryPhaseService.upsertChecklist.mockResolvedValue(result);
            await controller.putChecklist(req, res);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { stage: 'invalid' };
            mockDeliveryPhaseService.upsertChecklist.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.putChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            req.body = { stage: 'pre_poc' };
            mockDeliveryPhaseService.upsertChecklist.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.putChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles PHASE_COMPLETED error', async () => {
            req.body = { stage: 'pre_poc' };
            mockDeliveryPhaseService.upsertChecklist.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.putChecklist(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });
    });

    // ===== advance =====

    describe('advance', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when toStage missing', async () => {
            req.body = {};
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'toStage required' });
        });

        it('calls service on success', async () => {
            req.body = { toStage: 'poc', note: 'test', force: true };
            const overview = { id: 1, currentStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockResolvedValue(overview);
            await controller.advance(req, res);
            expect(mockDeliveryPhaseService.advanceStage).toHaveBeenCalledWith('123', 'poc', 'user1', 'test', true, 'tenant-1');
            expect(res.json).toHaveBeenCalledWith(overview);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { toStage: 'invalid' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            req.body = { toStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles DELIVERY_PHASE_NOT_FOUND error', async () => {
            req.body = { toStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('DELIVERY_PHASE_NOT_FOUND'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles CHECKLIST_REQUIRED error', async () => {
            req.body = { toStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('CHECKLIST_REQUIRED'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles CONFLICT_STAGE error', async () => {
            req.body = { toStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('CONFLICT_STAGE'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(409);
        });

        it('handles PHASE_COMPLETED error', async () => {
            req.body = { toStage: 'poc' };
            mockDeliveryPhaseService.advanceStage.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.advance(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });
    });

    // ===== exportMarkdown =====

    describe('exportMarkdown', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.exportMarkdown(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when format is not markdown', async () => {
            req.query = { format: 'pdf' };
            await controller.exportMarkdown(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Only format=markdown supported' });
        });

        it('exports markdown on success', async () => {
            req.query = { format: 'markdown', stage: 'poc' };
            const markdown = '# Delivery Phase\nContent';
            mockDeliveryPhaseService.buildExportMarkdown.mockResolvedValue(markdown);
            await controller.exportMarkdown(req, res);
            expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/markdown; charset=utf-8');
            expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="delivery-phase-123.md"');
            expect(res.send).toHaveBeenCalledWith(markdown);
        });

        it('returns 404 when markdown is null', async () => {
            req.query = { format: 'markdown' };
            mockDeliveryPhaseService.buildExportMarkdown.mockResolvedValue(null);
            await controller.exportMarkdown(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles generic error with 500', async () => {
            req.query = { format: 'markdown' };
            mockDeliveryPhaseService.buildExportMarkdown.mockRejectedValue(new Error('DB_ERROR'));
            await controller.exportMarkdown(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
        });
    });

    // ===== getTransitions =====

    describe('getTransitions', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.getTransitions(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns transitions on success', async () => {
            const result = { rows: [], count: 0 };
            mockDeliveryPhaseService.getTransitions.mockResolvedValue(result);
            await controller.getTransitions(req, res);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('returns 404 when result is null', async () => {
            mockDeliveryPhaseService.getTransitions.mockResolvedValue(null);
            await controller.getTransitions(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles generic error with 500', async () => {
            mockDeliveryPhaseService.getTransitions.mockRejectedValue(new Error('DB_ERROR'));
            await controller.getTransitions(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
        });

        it('parses limit and offset from query', async () => {
            req.query = { limit: '10', offset: '20' };
            mockDeliveryPhaseService.getTransitions.mockResolvedValue({ rows: [], count: 0 });
            await controller.getTransitions(req, res);
            expect(mockDeliveryPhaseService.getTransitions).toHaveBeenCalledWith('123', 10, 20, 'tenant-1');
        });
    });

    // ===== completePhase =====

    describe('completePhase', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.completePhase(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('calls service on success', async () => {
            const overview = { id: 1, status: 'completed' };
            mockDeliveryPhaseService.completeDeliveryPhase.mockResolvedValue(overview);
            await controller.completePhase(req, res);
            expect(res.json).toHaveBeenCalledWith(overview);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.completeDeliveryPhase.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.completePhase(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles DELIVERY_PHASE_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.completeDeliveryPhase.mockRejectedValue(new Error('DELIVERY_PHASE_NOT_FOUND'));
            await controller.completePhase(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles ALREADY_COMPLETED error', async () => {
            mockDeliveryPhaseService.completeDeliveryPhase.mockRejectedValue(new Error('ALREADY_COMPLETED'));
            await controller.completePhase(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles STAGE_MUST_BE_PROD error', async () => {
            mockDeliveryPhaseService.completeDeliveryPhase.mockRejectedValue(new Error('STAGE_MUST_BE_PROD'));
            await controller.completePhase(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    // ===== postAttachment =====

    describe('postAttachment', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 400 when required fields missing', async () => {
            req.body = { stage: 'pre_poc' };
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'stage, name and filePath required' });
        });

        it('calls service on success with filePath', async () => {
            req.body = { stage: 'pre_poc', name: 'doc.pdf', filePath: '/path/doc.pdf' };
            const result = { id: 1 };
            mockDeliveryPhaseService.addAttachment.mockResolvedValue(result);
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('calls service on success with file_path alias', async () => {
            req.body = { stage: 'pre_poc', name: 'doc.pdf', file_path: '/path/doc.pdf' };
            const result = { id: 1 };
            mockDeliveryPhaseService.addAttachment.mockResolvedValue(result);
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(201);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { stage: 'invalid', name: 'doc.pdf', filePath: '/path/doc.pdf' };
            mockDeliveryPhaseService.addAttachment.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            req.body = { stage: 'pre_poc', name: 'doc.pdf', filePath: '/path/doc.pdf' };
            mockDeliveryPhaseService.addAttachment.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles PHASE_COMPLETED error', async () => {
            req.body = { stage: 'pre_poc', name: 'doc.pdf', filePath: '/path/doc.pdf' };
            mockDeliveryPhaseService.addAttachment.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('handles NAME_AND_FILE_PATH_REQUIRED error', async () => {
            req.body = { stage: 'pre_poc' };
            mockDeliveryPhaseService.addAttachment.mockRejectedValue(new Error('NAME_AND_FILE_PATH_REQUIRED'));
            await controller.postAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    // ===== deleteAttachment =====

    describe('deleteAttachment', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.deleteAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('calls service on success', async () => {
            mockDeliveryPhaseService.deleteAttachment.mockResolvedValue();
            await controller.deleteAttachment(req, res);
            expect(res.json).toHaveBeenCalledWith({ deleted: true });
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.deleteAttachment.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.deleteAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles PHASE_COMPLETED error', async () => {
            mockDeliveryPhaseService.deleteAttachment.mockRejectedValue(new Error('PHASE_COMPLETED'));
            await controller.deleteAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('handles INVALID_ATTACHMENT_ID error', async () => {
            mockDeliveryPhaseService.deleteAttachment.mockRejectedValue(new Error('INVALID_ATTACHMENT_ID'));
            await controller.deleteAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles ATTACHMENT_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.deleteAttachment.mockRejectedValue(new Error('ATTACHMENT_NOT_FOUND'));
            await controller.deleteAttachment(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });
    });

    // ===== getAttachmentUrl =====

    describe('getAttachmentUrl', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.getAttachmentUrl(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('calls service on success', async () => {
            const result = { url: 'https://example.com/signed' };
            mockDeliveryPhaseService.getAttachmentUrl.mockResolvedValue(result);
            await controller.getAttachmentUrl(req, res);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('handles PROJECT_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.getAttachmentUrl.mockRejectedValue(new Error('PROJECT_NOT_FOUND'));
            await controller.getAttachmentUrl(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles INVALID_ATTACHMENT_ID error', async () => {
            mockDeliveryPhaseService.getAttachmentUrl.mockRejectedValue(new Error('INVALID_ATTACHMENT_ID'));
            await controller.getAttachmentUrl(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles ATTACHMENT_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.getAttachmentUrl.mockRejectedValue(new Error('ATTACHMENT_NOT_FOUND'));
            await controller.getAttachmentUrl(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it('handles SIGNED_URL_UNAVAILABLE error', async () => {
            mockDeliveryPhaseService.getAttachmentUrl.mockRejectedValue(new Error('SIGNED_URL_UNAVAILABLE'));
            await controller.getAttachmentUrl(req, res);
            expect(res.status).toHaveBeenCalledWith(503);
        });
    });

    // ===== getChecklistTemplates =====

    describe('getChecklistTemplates', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.getChecklistTemplates(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 403 when permission denied', async () => {
            mockHasApiPermissionFromReq.mockReturnValue(false);
            await controller.getChecklistTemplates(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'FORBIDDEN' });
        });

        it('returns templates on success', async () => {
            const rows = [{ id: 1, title: 'Template' }];
            mockDeliveryPhaseService.listChecklistTemplates.mockResolvedValue(rows);
            await controller.getChecklistTemplates(req, res);
            expect(res.json).toHaveBeenCalledWith(rows);
        });

        it('handles generic error with 500', async () => {
            mockDeliveryPhaseService.listChecklistTemplates.mockRejectedValue(new Error('DB_ERROR'));
            await controller.getChecklistTemplates(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
        });
    });

    // ===== postChecklistTemplate =====

    describe('postChecklistTemplate', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.postChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 403 when permission denied', async () => {
            mockHasApiPermissionFromReq.mockReturnValue(false);
            await controller.postChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('calls service on success', async () => {
            req.body = { stage: 'pre_poc', title: 'New Template' };
            const created = { id: 1 };
            mockDeliveryPhaseService.createChecklistTemplate.mockResolvedValue(created);
            await controller.postChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(created);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { stage: 'invalid' };
            mockDeliveryPhaseService.createChecklistTemplate.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.postChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles TITLE_REQUIRED error', async () => {
            req.body = { stage: 'pre_poc' };
            mockDeliveryPhaseService.createChecklistTemplate.mockRejectedValue(new Error('TITLE_REQUIRED'));
            await controller.postChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    // ===== putChecklistTemplate =====

    describe('putChecklistTemplate', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 403 when permission denied', async () => {
            mockHasApiPermissionFromReq.mockReturnValue(false);
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('calls service on success', async () => {
            req.body = { title: 'Updated' };
            const updated = { id: 'tpl1' };
            mockDeliveryPhaseService.updateChecklistTemplate.mockResolvedValue(updated);
            await controller.putChecklistTemplate(req, res);
            expect(res.json).toHaveBeenCalledWith(updated);
        });

        it('handles INVALID_STAGE error', async () => {
            req.body = { stage: 'invalid' };
            mockDeliveryPhaseService.updateChecklistTemplate.mockRejectedValue(new Error('INVALID_STAGE'));
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles TITLE_REQUIRED error', async () => {
            req.body = {};
            mockDeliveryPhaseService.updateChecklistTemplate.mockRejectedValue(new Error('TITLE_REQUIRED'));
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles INVALID_TEMPLATE_ID error', async () => {
            req.body = {};
            mockDeliveryPhaseService.updateChecklistTemplate.mockRejectedValue(new Error('INVALID_TEMPLATE_ID'));
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles TEMPLATE_NOT_FOUND error', async () => {
            req.body = {};
            mockDeliveryPhaseService.updateChecklistTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));
            await controller.putChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });
    });

    // ===== deleteChecklistTemplate =====

    describe('deleteChecklistTemplate', () => {
        it('returns 401 when no userId', async () => {
            req.auth = {};
            await controller.deleteChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        it('returns 403 when permission denied', async () => {
            mockHasApiPermissionFromReq.mockReturnValue(false);
            await controller.deleteChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('calls service on success', async () => {
            mockDeliveryPhaseService.deleteChecklistTemplate.mockResolvedValue();
            await controller.deleteChecklistTemplate(req, res);
            expect(res.json).toHaveBeenCalledWith({ deleted: true });
        });

        it('handles INVALID_TEMPLATE_ID error', async () => {
            mockDeliveryPhaseService.deleteChecklistTemplate.mockRejectedValue(new Error('INVALID_TEMPLATE_ID'));
            await controller.deleteChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('handles TEMPLATE_NOT_FOUND error', async () => {
            mockDeliveryPhaseService.deleteChecklistTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));
            await controller.deleteChecklistTemplate(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
        });
    });

    // ===== requireSalesProjectAccessOr404 false case =====

    describe('requireSalesProjectAccessOr404 returns false', () => {
        it('putStage returns early when access denied', async () => {
            mockRequireSalesProjectAccessOr404.mockResolvedValue(false);
            req.body = { stage: 'maintenance' };
            await controller.putStage(req, res);
            expect(res.json).not.toHaveBeenCalled();
        });

        it('getDeliveryPhase returns early when access denied', async () => {
            mockRequireSalesProjectAccessOr404.mockResolvedValue(false);
            await controller.getDeliveryPhase(req, res);
            expect(res.json).not.toHaveBeenCalled();
        });

        it('advance returns early when access denied', async () => {
            mockRequireSalesProjectAccessOr404.mockResolvedValue(false);
            req.body = { toStage: 'poc' };
            await controller.advance(req, res);
            expect(res.json).not.toHaveBeenCalled();
        });
    });
});
