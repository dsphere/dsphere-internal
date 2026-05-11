/**
 * Unit tests for Delivery Process controller
 * Tests controller layer with mocked service
 */

import { jest } from '@jest/globals';

// Mock the service module
const mockSvc = {
  getDeliveryPhaseFull: jest.fn(),
  updateStageOutput: jest.fn(),
  updateStageChecklist: jest.fn(),
  deleteChecklistItem: jest.fn(),
  advanceStage: jest.fn(),
  completePhase: jest.fn(),
  createStageAttachment: jest.fn(),
  deleteStageAttachment: jest.fn(),
  getRichTextTemplates: jest.fn(),
  getDocumentTemplates: jest.fn(),
  createRichTextTemplate: jest.fn(),
  updateRichTextTemplate: jest.fn(),
  deleteRichTextTemplate: jest.fn(),
  createDocumentTemplate: jest.fn(),
  updateDocumentTemplate: jest.fn(),
  deleteDocumentTemplate: jest.fn(),
  generateMarkdown: jest.fn(),
};

// Create storage mock that can be passed to multer
const mockStorage = {};

// Mock multer - memoryStorage is a named export, multer() constructor is the default
jest.unstable_mockModule('multer', () => {
  const memoryStorage = jest.fn(() => mockStorage);
  const multerFn = jest.fn().mockImplementation(() => ({
    single: jest.fn(() => (req, res, next) => {
      req.file = mockReq.file;
      next();
    })
  }));
  // Attach memoryStorage to multerFn as a property since multer.memoryStorage() is called
  multerFn.memoryStorage = memoryStorage;
  return {
    default: multerFn,
    memoryStorage,
  };
});

// Mock service before importing controller
jest.unstable_mockModule('./deliveryProcess.service.js', () => ({
  ...mockSvc,
}));

// Mock uploadDeliveryPhaseFile
jest.unstable_mockModule('./deliveryProcessApi.js', () => ({
  uploadDeliveryPhaseFile: jest.fn(),
}));

// Import after mocking
const deliveryProcessApi = await import('./deliveryProcessApi.js');
const deliveryProcessController = await import('./deliveryProcess.controller.js');

describe('deliveryProcess.controller', () => {
  let mockReq;
  let mockRes;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {
      params: {},
      query: {},
      body: {},
      auth: { tenantId: 'test-tenant', userId: 1 },
      resolvedTenant: null,
      file: null,
    };
    mockRes = {
      status: jest.fn(() => mockRes),
      json: jest.fn(() => mockRes),
      send: jest.fn(() => mockRes),
      setHeader: jest.fn(() => mockRes),
    };
    mockNext = jest.fn();
  });

  // ============================================================
  // getDeliveryPhase
  // ============================================================
  describe('getDeliveryPhase', () => {
    test('should return 200 with delivery phase data', async () => {
      mockReq.params.projectId = '123';
      const mockData = { projectId: 123, currentStage: 'poc' };
      mockSvc.getDeliveryPhaseFull.mockResolvedValue(mockData);

      await deliveryProcessController.getDeliveryPhase(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: mockData });
    });

    test('should return 404 when delivery phase not found', async () => {
      mockReq.params.projectId = '123';
      mockSvc.getDeliveryPhaseFull.mockResolvedValue(null);

      await deliveryProcessController.getDeliveryPhase(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'Delivery phase not found' });
    });

    test('should return 500 on error', async () => {
      mockReq.params.projectId = '123';
      mockSvc.getDeliveryPhaseFull.mockRejectedValue(new Error('DB_ERROR'));

      await deliveryProcessController.getDeliveryPhase(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'DB_ERROR' });
    });
  });

  // ============================================================
  // updateOutput
  // ============================================================
  describe('updateOutput', () => {
    test('should return 400 when stage or content missing', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' }; // missing content

      await deliveryProcessController.updateOutput(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'stage and content are required' });
    });

    test('should return 200 on success', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', template_id: null, content: 'test content' };
      mockSvc.updateStageOutput.mockResolvedValue({ success: true });

      await deliveryProcessController.updateOutput(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: { success: true } });
    });

    test('should return 400 when ARTIFACT_LOCKED', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', content: 'test' };
      mockSvc.updateStageOutput.mockRejectedValue(new Error('ARTIFACT_LOCKED'));

      await deliveryProcessController.updateOutput(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'ARTIFACT_LOCKED' });
    });

    test('should return 500 on other errors', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', content: 'test' };
      mockSvc.updateStageOutput.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.updateOutput(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // updateChecklist
  // ============================================================
  describe('updateChecklist', () => {
    test('should return 400 when stage or items missing', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' }; // missing items

      await deliveryProcessController.updateChecklist(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'stage and items are required' });
    });

    test('should return 200 on success without deleteId', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', items: [{ text: 'item1' }] };
      mockSvc.updateStageChecklist.mockResolvedValue([]);

      await deliveryProcessController.updateChecklist(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: { success: true } });
    });

    test('should call deleteChecklistItem when deleteId is provided', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', items: [], deleteId: 5 };
      mockSvc.deleteChecklistItem.mockResolvedValue({ deleted: true });
      mockSvc.updateStageChecklist.mockResolvedValue([]);

      await deliveryProcessController.updateChecklist(mockReq, mockRes);

      expect(mockSvc.deleteChecklistItem).toHaveBeenCalledWith(5, 123, 'test-tenant');
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('should return 500 on error', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc', items: [] };
      mockSvc.updateStageChecklist.mockRejectedValue(new Error('DB_ERROR'));

      await deliveryProcessController.updateChecklist(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'DB_ERROR' });
    });
  });

  // ============================================================
  // advanceToNextStage
  // ============================================================
  describe('advanceToNextStage', () => {
    test('should return 400 when toStage missing', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = {};

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'toStage is required' });
    });

    test('should return 200 on success', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { toStage: 'poc' };
      mockSvc.advanceStage.mockResolvedValue({ currentStage: 'poc' });

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: { currentStage: 'poc' } });
    });

    test('should return 400 for INVALID_STAGE', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { toStage: 'invalid' };
      mockSvc.advanceStage.mockRejectedValue(new Error('INVALID_STAGE'));

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_STAGE' });
    });

    test('should return 400 for INVALID_STAGE_DIRECTION', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { toStage: 'poc' };
      mockSvc.advanceStage.mockRejectedValue(new Error('INVALID_STAGE_DIRECTION'));

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_STAGE_DIRECTION' });
    });

    test('should return 400 for MISSING_REQUIRED_ARTIFACTS with missing array', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { toStage: 'poc' };
      const err = new Error('MISSING_REQUIRED_ARTIFACTS');
      err.missing = [{ id: 1, title: 'Required Doc' }];
      mockSvc.advanceStage.mockRejectedValue(err);

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        code: 400,
        message: 'MISSING_REQUIRED_ARTIFACTS',
        missing: [{ id: 1, title: 'Required Doc' }]
      });
    });

    test('should return 500 on other errors', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { toStage: 'poc' };
      mockSvc.advanceStage.mockRejectedValue(new Error('UNKNOWN_ERROR'));

      await deliveryProcessController.advanceToNextStage(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'UNKNOWN_ERROR' });
    });
  });

  // ============================================================
  // completePhase
  // ============================================================
  describe('completePhase', () => {
    test('should return 200 on success', async () => {
      mockReq.params.projectId = '123';
      mockSvc.completePhase.mockResolvedValue({ success: true });

      await deliveryProcessController.completePhase(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: { success: true } });
    });

    test('should return 500 on error', async () => {
      mockReq.params.projectId = '123';
      mockSvc.completePhase.mockRejectedValue(new Error('DB_ERROR'));

      await deliveryProcessController.completePhase(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'DB_ERROR' });
    });
  });

  // ============================================================
  // uploadAttachment
  // ============================================================
  describe('uploadAttachment', () => {
    test('should return 400 when no file provided', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = null;

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'FILE_REQUIRED' });
    });

    test('should return 400 for invalid projectId', async () => {
      mockReq.params.projectId = 'invalid';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_PROJECT_ID' });
    });

    test('should return 400 for invalid stage', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'invalid_stage' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_STAGE' });
    });

    test('should return 200 on success', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = {
        originalname: 'test.pdf',
        buffer: Buffer.from([0x25, 0x50, 0x44, 0x46])
      };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockResolvedValue({
        file_path: '/path/test.pdf',
        file_name: 'test.pdf',
        file_size: 1024,
        file_type: 'pdf'
      });
      mockSvc.createStageAttachment.mockResolvedValue({
        id: 1,
        name: 'test.pdf',
        file_path: '/path/test.pdf',
        file_type: 'pdf',
        file_size: BigInt(1024),
        template_id: null,
        created_at: new Date('2025-01-01T00:00:00Z')
      });

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalled();
      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.code).toBe(0);
      expect(callArg.data.fileSize).toBe(1024);
    });

    test('should return 400 for INVALID_FILE error', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockRejectedValue(new Error('INVALID_FILE_TYPE'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_FILE_TYPE' });
    });

    test('should return 400 for FILE_TOO_LARGE error', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockRejectedValue(new Error('FILE_TOO_LARGE'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'FILE_TOO_LARGE' });
    });

    test('should return 400 for TEMPLATE_NOT_FOUND', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockResolvedValue({
        file_path: '/path/test.pdf',
        file_name: 'test.pdf',
        file_size: 1024,
        file_type: 'pdf'
      });
      mockSvc.createStageAttachment.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'TEMPLATE_NOT_FOUND' });
    });

    test('should return 409 for ARTIFACT_LOCKED', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockResolvedValue({
        file_path: '/path/test.pdf',
        file_name: 'test.pdf',
        file_size: 1024,
        file_type: 'pdf'
      });
      mockSvc.createStageAttachment.mockRejectedValue(new Error('ARTIFACT_LOCKED'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'ARTIFACT_LOCKED' });
    });

    test('should return 400 for MAX_FILE_COUNT_EXCEEDED', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockResolvedValue({
        file_path: '/path/test.pdf',
        file_name: 'test.pdf',
        file_size: 1024,
        file_type: 'pdf'
      });
      mockSvc.createStageAttachment.mockRejectedValue(new Error('MAX_FILE_COUNT_EXCEEDED'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'MAX_FILE_COUNT_EXCEEDED' });
    });

    test('should return 500 for unknown errors', async () => {
      mockReq.params.projectId = '123';
      mockReq.body = { stage: 'poc' };
      mockReq.file = { originalname: 'test.pdf', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46]) };
      deliveryProcessApi.uploadDeliveryPhaseFile.mockRejectedValue(new Error('UNKNOWN'));

      await deliveryProcessController.uploadAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'UPLOAD_FAILED' });
    });
  });

  // ============================================================
  // deleteAttachment
  // ============================================================
  describe('deleteAttachment', () => {
    test('should return 200 on success', async () => {
      mockReq.params.projectId = '123';
      mockReq.params.attachmentId = '456';
      mockSvc.deleteStageAttachment.mockResolvedValue({ deleted: true });

      await deliveryProcessController.deleteAttachment(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({ code: 0, data: { deleted: true } });
    });

    test('should return 409 for ARTIFACT_LOCKED', async () => {
      mockReq.params.projectId = '123';
      mockReq.params.attachmentId = '456';
      mockSvc.deleteStageAttachment.mockRejectedValue(new Error('ARTIFACT_LOCKED'));

      await deliveryProcessController.deleteAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'ARTIFACT_LOCKED' });
    });

    test('should return 404 for ATTACHMENT_NOT_FOUND', async () => {
      mockReq.params.projectId = '123';
      mockReq.params.attachmentId = '456';
      mockSvc.deleteStageAttachment.mockRejectedValue(new Error('ATTACHMENT_NOT_FOUND'));

      await deliveryProcessController.deleteAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'ATTACHMENT_NOT_FOUND' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.params.projectId = '123';
      mockReq.params.attachmentId = '456';
      mockSvc.deleteStageAttachment.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.deleteAttachment(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // getTemplates
  // ============================================================
  describe('getTemplates', () => {
    test('should return 200 with templates', async () => {
      mockReq.query = { stage: 'poc' };
      mockSvc.getRichTextTemplates.mockResolvedValue([{ id: 1, title: 'Rich 1' }]);
      mockSvc.getDocumentTemplates.mockResolvedValue([{ id: 2, title: 'Doc 1' }]);

      await deliveryProcessController.getTemplates(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: {
          richTexts: [{ id: 1, title: 'Rich 1' }],
          documents: [{ id: 2, title: 'Doc 1' }]
        }
      });
    });

    test('should return 400 on error', async () => {
      mockReq.query = {};
      mockSvc.getRichTextTemplates.mockRejectedValue(new Error('DB_ERROR'));

      await deliveryProcessController.getTemplates(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'DB_ERROR' });
    });
  });

  // ============================================================
  // createRichTextTemplate
  // ============================================================
  describe('createRichTextTemplate', () => {
    test('should return 400 when stage or title missing', async () => {
      mockReq.body = { stage: 'poc' }; // missing title

      await deliveryProcessController.createRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'STAGE_AND_TITLE_REQUIRED' });
    });

    test('should return 200 on success', async () => {
      mockReq.body = { stage: 'poc', title: 'Test Template' };
      mockSvc.createRichTextTemplate.mockResolvedValue({ id: 1, title: 'Test Template' });

      await deliveryProcessController.createRichTextTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { id: 1, title: 'Test Template' }
      });
    });

    test('should return 409 for DUPLICATE_SORT_ORDER', async () => {
      mockReq.body = { stage: 'poc', title: 'Test' };
      mockSvc.createRichTextTemplate.mockRejectedValue(new Error('DUPLICATE_SORT_ORDER'));

      await deliveryProcessController.createRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    });

    test('should return 400 for INVALID_STAGE', async () => {
      mockReq.body = { stage: 'invalid', title: 'Test' };
      mockSvc.createRichTextTemplate.mockRejectedValue(new Error('INVALID_STAGE'));

      await deliveryProcessController.createRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_STAGE' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.body = { stage: 'poc', title: 'Test' };
      mockSvc.createRichTextTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.createRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // updateRichTextTemplate
  // ============================================================
  describe('updateRichTextTemplate', () => {
    test('should return 200 on success', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateRichTextTemplate.mockResolvedValue({ id: 123, title: 'Updated' });

      await deliveryProcessController.updateRichTextTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { id: 123, title: 'Updated' }
      });
    });

    test('should return 404 for TEMPLATE_NOT_FOUND', async () => {
      mockReq.params.id = '999';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateRichTextTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));

      await deliveryProcessController.updateRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    });

    test('should return 409 for DUPLICATE_SORT_ORDER', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateRichTextTemplate.mockRejectedValue(new Error('DUPLICATE_SORT_ORDER'));

      await deliveryProcessController.updateRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateRichTextTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.updateRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // deleteRichTextTemplate
  // ============================================================
  describe('deleteRichTextTemplate', () => {
    test('should return 200 on success', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteRichTextTemplate.mockResolvedValue({ deleted: true });

      await deliveryProcessController.deleteRichTextTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { deleted: true }
      });
    });

    test('should return 404 for TEMPLATE_NOT_FOUND', async () => {
      mockReq.params.id = '999';
      mockSvc.deleteRichTextTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));

      await deliveryProcessController.deleteRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    });

    test('should return 409 for TEMPLATE_IN_USE', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteRichTextTemplate.mockRejectedValue(new Error('TEMPLATE_IN_USE'));

      await deliveryProcessController.deleteRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'TEMPLATE_IN_USE' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteRichTextTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.deleteRichTextTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // createDocumentTemplate
  // ============================================================
  describe('createDocumentTemplate', () => {
    test('should return 400 when stage or title missing', async () => {
      mockReq.body = { stage: 'poc' }; // missing title

      await deliveryProcessController.createDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'STAGE_AND_TITLE_REQUIRED' });
    });

    test('should return 200 on success', async () => {
      mockReq.body = { stage: 'poc', title: 'Test Doc', allowed_extensions: 'pdf', max_file_count: 5 };
      mockSvc.createDocumentTemplate.mockResolvedValue({ id: 1, title: 'Test Doc' });

      await deliveryProcessController.createDocumentTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { id: 1, title: 'Test Doc' }
      });
    });

    test('should return 400 for INVALID_EXTENSION', async () => {
      mockReq.body = { stage: 'poc', title: 'Test', allowed_extensions: 'exe' };
      mockSvc.createDocumentTemplate.mockRejectedValue(new Error('INVALID_EXTENSION'));

      await deliveryProcessController.createDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'INVALID_EXTENSION' });
    });

    test('should return 409 for DUPLICATE_SORT_ORDER', async () => {
      mockReq.body = { stage: 'poc', title: 'Test' };
      mockSvc.createDocumentTemplate.mockRejectedValue(new Error('DUPLICATE_SORT_ORDER'));

      await deliveryProcessController.createDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.body = { stage: 'poc', title: 'Test' };
      mockSvc.createDocumentTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.createDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // updateDocumentTemplate
  // ============================================================
  describe('updateDocumentTemplate', () => {
    test('should return 200 on success', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateDocumentTemplate.mockResolvedValue({ id: 123, title: 'Updated' });

      await deliveryProcessController.updateDocumentTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { id: 123, title: 'Updated' }
      });
    });

    test('should return 404 for TEMPLATE_NOT_FOUND', async () => {
      mockReq.params.id = '999';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateDocumentTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));

      await deliveryProcessController.updateDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    });

    test('should return 409 for DUPLICATE_SORT_ORDER', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateDocumentTemplate.mockRejectedValue(new Error('DUPLICATE_SORT_ORDER'));

      await deliveryProcessController.updateDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.params.id = '123';
      mockReq.body = { title: 'Updated' };
      mockSvc.updateDocumentTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.updateDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // deleteDocumentTemplate
  // ============================================================
  describe('deleteDocumentTemplate', () => {
    test('should return 200 on success', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteDocumentTemplate.mockResolvedValue({ deleted: true });

      await deliveryProcessController.deleteDocumentTemplate(mockReq, mockRes);

      expect(mockRes.json).toHaveBeenCalledWith({
        code: 0,
        data: { deleted: true }
      });
    });

    test('should return 404 for TEMPLATE_NOT_FOUND', async () => {
      mockReq.params.id = '999';
      mockSvc.deleteDocumentTemplate.mockRejectedValue(new Error('TEMPLATE_NOT_FOUND'));

      await deliveryProcessController.deleteDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    });

    test('should return 409 for TEMPLATE_IN_USE', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteDocumentTemplate.mockRejectedValue(new Error('TEMPLATE_IN_USE'));

      await deliveryProcessController.deleteDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(409);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 409, message: 'TEMPLATE_IN_USE' });
    });

    test('should return 400 for other errors', async () => {
      mockReq.params.id = '123';
      mockSvc.deleteDocumentTemplate.mockRejectedValue(new Error('OTHER_ERROR'));

      await deliveryProcessController.deleteDocumentTemplate(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'OTHER_ERROR' });
    });
  });

  // ============================================================
  // exportMarkdown
  // ============================================================
  describe('exportMarkdown', () => {
    test('should return 400 for non-markdown format', async () => {
      mockReq.params.projectId = '123';
      mockReq.query = { format: 'json' };

      await deliveryProcessController.exportMarkdown(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 400, message: 'UNSUPPORTED_FORMAT' });
    });

    test('should return 200 with markdown content', async () => {
      mockReq.params.projectId = '123';
      mockReq.query = { format: 'markdown' };
      mockSvc.getDeliveryPhaseFull.mockResolvedValue({ currentStage: 'poc' });
      mockSvc.generateMarkdown.mockReturnValue('# Markdown content');

      await deliveryProcessController.exportMarkdown(mockReq, mockRes);

      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'text/markdown;charset=utf-8');
      expect(mockRes.send).toHaveBeenCalledWith('# Markdown content');
    });

    test('should return 404 when delivery phase not found', async () => {
      mockReq.params.projectId = '123';
      mockReq.query = { format: 'markdown' };
      mockSvc.getDeliveryPhaseFull.mockResolvedValue(null);

      await deliveryProcessController.exportMarkdown(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 404, message: 'Delivery phase not found' });
    });

    test('should return 500 on error', async () => {
      mockReq.params.projectId = '123';
      mockReq.query = { format: 'markdown' };
      mockSvc.getDeliveryPhaseFull.mockRejectedValue(new Error('DB_ERROR'));

      await deliveryProcessController.exportMarkdown(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({ code: 500, message: 'DB_ERROR' });
    });
  });
});
