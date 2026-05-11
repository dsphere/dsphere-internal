/**
 * Unit tests for deliveryProcessApi client.
 * Tests URL building, request serialization, response unwrapping.
 * Attachment upload tests use mock FormData (no real filesystem).
 */

import { deliveryProcessApi } from './deliveryProcessApi';

// Mock global.fetch for template CRUD methods (use fetch directly, not api.request)
let mockFetch: jest.Mock;
global.fetch = mockFetch = jest.fn();

// Mock api.request (used by most methods)
jest.mock('@/services/api', () => ({
  api: {
    request: jest.fn(),
    uploadFile: jest.fn(),
  }
}));

import { api } from '@/services/api';

const mockRequest = api.request as jest.MockedFunction<typeof api.request>;
const mockUploadFile = api.uploadFile as jest.MockedFunction<typeof api.uploadFile>;

describe('deliveryProcessApi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.mockResolvedValue({ code: 0, data: {} });
    // Reset global.fetch mock to a fresh default
    global.fetch = mockFetch;
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ code: 0, data: { richTexts: [], documents: [] } })
    });
  });

  // ============================================================
  // getDeliveryPhase
  // ============================================================
  describe('getDeliveryPhase', () => {
    it('should call GET /delivery-center/projects/:projectId/delivery-phase', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { currentStage: 'pre_poc', stages: {} } });
      await deliveryProcessApi.getDeliveryPhase(123);
      expect(mockRequest).toHaveBeenCalledWith('/delivery-center/projects/123/delivery-phase');
    });

    it('should return unwrapped data', async () => {
      const mockData = { currentStage: 'poc', stages: {}, outputs: {}, checklists: {} };
      mockRequest.mockResolvedValue({ code: 0, data: mockData });
      const result = await deliveryProcessApi.getDeliveryPhase(456);
      expect(result).toEqual(mockData);
    });
  });

  // ============================================================
  // updateStageOutput
  // ============================================================
  describe('updateStageOutput', () => {
    it('should PUT to /delivery-center/projects/:projectId/delivery-phase/output with template_id and content', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { success: true } });
      await deliveryProcessApi.updateStageOutput(123, 'pre_poc', { template_id: 5, content: '# Test' });

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/output',
        expect.objectContaining({
          method: 'PUT',
          headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ stage: 'pre_poc', template_id: 5, content: '# Test' })
        })
      );
    });

    it('should send content only when no template_id', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { success: true } });
      await deliveryProcessApi.updateStageOutput(123, 'poc', { content: 'Free text' });

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/output',
        expect.objectContaining({
          body: JSON.stringify({ stage: 'poc', content: 'Free text' })
        })
      );
    });

    it('should return unwrapped response', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { success: true } });
      const result = await deliveryProcessApi.updateStageOutput(1, 'pre_poc', { content: 'x' });
      expect(result).toEqual({ success: true });
    });
  });

  // ============================================================
  // updateChecklist
  // ============================================================
  describe('updateChecklist', () => {
    it('should PUT checklist with stage and items', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { success: true } });
      const items = [{ id: 1, text: 'Check', completed: true, isRequired: true }];
      await deliveryProcessApi.updateChecklist(123, 'pre_poc', items);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/checklist',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ stage: 'pre_poc', items, deleteId: undefined })
        })
      );
    });

    it('should include deleteId when provided', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { success: true } });
      await deliveryProcessApi.updateChecklist(123, 'poc', [], 99);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/checklist',
        expect.objectContaining({
          body: JSON.stringify({ stage: 'poc', items: [], deleteId: 99 })
        })
      );
    });
  });

  // ============================================================
  // advanceStage
  // ============================================================
  describe('advanceStage', () => {
    it('should POST to /delivery-center/projects/:id/delivery-phase/advance', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { currentStage: 'poc' } });
      await deliveryProcessApi.advanceStage(123, 'poc', 'optional note');

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/advance',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ toStage: 'poc', note: 'optional note' })
        })
      );
    });
  });

  // ============================================================
  // completePhase
  // ============================================================
  describe('completePhase', () => {
    it('should POST to /delivery-center/projects/:id/delivery-phase/complete', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: {} });
      await deliveryProcessApi.completePhase(123);
      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/complete',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  // ============================================================
  // exportMarkdown
  // ============================================================
  describe('exportMarkdown', () => {
    it('should GET /delivery-center/projects/:id/delivery-phase/export?format=markdown', async () => {
      mockRequest.mockResolvedValue('# Markdown content');
      await deliveryProcessApi.exportMarkdown(123);
      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/export?format=markdown',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should include stage filter when provided', async () => {
      mockRequest.mockResolvedValue('# POC Export');
      await deliveryProcessApi.exportMarkdown(123, 'poc');
      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/export?format=markdown&stage=poc',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should return string content directly', async () => {
      mockRequest.mockResolvedValue('# Markdown');
      const result = await deliveryProcessApi.exportMarkdown(1);
      expect(typeof result).toBe('string');
    });

    it('should unwrap { data: string } response', async () => {
      mockRequest.mockResolvedValue({ data: '# Markdown' });
      const result = await deliveryProcessApi.exportMarkdown(1);
      expect(result).toBe('# Markdown');
    });
  });

  // ============================================================
  // getTransitions
  // ============================================================
  describe('getTransitions', () => {
    it('should GET transitions with pagination', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: [] });
      await deliveryProcessApi.getTransitions(123, 20, 10);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/transitions?limit=20&offset=10'
      );
    });

    it('should use default limit and offset', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: [] });
      await deliveryProcessApi.getTransitions(123);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/transitions?limit=50&offset=0'
      );
    });
  });

  // ============================================================
  // getPhaseTemplates
  // ============================================================
  describe('getPhaseTemplates', () => {
    it('should GET /api/delivery-phase-templates', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { richTexts: [], documents: [] } })
      });
      await deliveryProcessApi.getPhaseTemplates();

      expect(mockFetch).toHaveBeenCalledWith('/api/delivery-phase-templates');
    });

    it('should include stage query param when provided', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { richTexts: [], documents: [] } })
      });
      await deliveryProcessApi.getPhaseTemplates('poc');

      expect(mockFetch).toHaveBeenCalledWith('/api/delivery-phase-templates?stage=poc');
    });

    it('should return { richTexts, documents }', async () => {
      const mockData = {
        richTexts: [{ id: 1, title: 'Summary', stage: 'poc' }],
        documents: [{ id: 2, title: 'Doc', stage: 'poc' }]
      };
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: mockData })
      });
      const result = await deliveryProcessApi.getPhaseTemplates('poc');
      expect(result).toEqual(mockData);
    });
  });

  // ============================================================
  // createRichTextTemplate
  // ============================================================
  describe('createRichTextTemplate', () => {
    it('should POST to /api/delivery-phase-templates/rich-text', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { id: 1 } })
      });
      await deliveryProcessApi.createRichTextTemplate({
        stage: 'poc',
        title: 'POC Summary',
        sort_order: 1,
        is_required: true,
        placeholder: 'Enter...'
      });

      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe('/api/delivery-phase-templates/rich-text');
      expect(options.method).toBe('POST');
      expect(options.headers['Content-Type']).toBe('application/json');
      const body = JSON.parse(options.body);
      expect(body).toMatchObject({
        stage: 'poc',
        title: 'POC Summary',
        sort_order: 1,
        is_required: true,
        placeholder: 'Enter...'
      });
    });

    it('should return created template', async () => {
      const created = { id: 5, stage: 'pre_poc', title: 'Test', sort_order: 1, is_required: true, placeholder: null };
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: created })
      });
      const result = await deliveryProcessApi.createRichTextTemplate({ stage: 'pre_poc', title: 'Test' });
      expect(result).toEqual(created);
    });
  });

  // ============================================================
  // updateRichTextTemplate
  // ============================================================
  describe('updateRichTextTemplate', () => {
    it('should PUT to /api/delivery-phase-templates/rich-text/:id', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { id: 3 } })
      });
      await deliveryProcessApi.updateRichTextTemplate(3, { title: 'Updated', is_required: false });

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/delivery-phase-templates/rich-text/3',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ title: 'Updated', is_required: false })
        })
      );
    });
  });

  // ============================================================
  // deleteRichTextTemplate
  // ============================================================
  describe('deleteRichTextTemplate', () => {
    it('should DELETE /api/delivery-phase-templates/rich-text/:id', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { deleted: true } })
      });
      await deliveryProcessApi.deleteRichTextTemplate(7);

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/delivery-phase-templates/rich-text/7',
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should throw on non-ok response', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 409 });
      await expect(deliveryProcessApi.deleteRichTextTemplate(7)).rejects.toThrow('DELETE_FAILED');
    });
  });

  // ============================================================
  // createDocumentTemplate
  // ============================================================
  describe('createDocumentTemplate', () => {
    it('should POST with allowed_extensions and max_file_count', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { id: 2 } })
      });
      await deliveryProcessApi.createDocumentTemplate({
        stage: 'poc',
        title: 'Tech Spec',
        sort_order: 2,
        is_required: true,
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      });

      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe('/api/delivery-phase-templates/document');
      expect(options.method).toBe('POST');
      const body = JSON.parse(options.body);
      expect(body).toMatchObject({
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      });
    });
  });

  // ============================================================
  // updateDocumentTemplate
  // ============================================================
  describe('updateDocumentTemplate', () => {
    it('should PUT with partial update', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { id: 4 } })
      });
      await deliveryProcessApi.updateDocumentTemplate(4, { max_file_count: 20 });

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/delivery-phase-templates/document/4',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ max_file_count: 20 })
        })
      );
    });
  });

  // ============================================================
  // deleteDocumentTemplate
  // ============================================================
  describe('deleteDocumentTemplate', () => {
    it('should DELETE /api/delivery-phase-templates/document/:id', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data: { deleted: true } })
      });
      await deliveryProcessApi.deleteDocumentTemplate(8);
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/delivery-phase-templates/document/8',
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should throw on failure', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 404 });
      await expect(deliveryProcessApi.deleteDocumentTemplate(999)).rejects.toThrow('DELETE_FAILED');
    });
  });

  // ============================================================
  // addAttachment
  // ============================================================
  describe('addAttachment', () => {
    it('should POST FormData to /delivery-center/projects/:projectId/delivery-phase/attachment', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { id: 10, name: 'test.pdf' } });

      const formData = new FormData();
      formData.append('file', new Blob(['fake pdf'], { type: 'application/pdf' }), 'test.pdf');
      formData.append('stage', 'poc');
      formData.append('template_id', '5');

      await deliveryProcessApi.addAttachment(123, 'poc', formData);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/attachment',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  // ============================================================
  // deleteAttachment
  // ============================================================
  describe('deleteAttachment', () => {
    it('should DELETE /delivery-center/projects/:projectId/delivery-phase/attachment/:attachmentId', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { deleted: true } });
      await deliveryProcessApi.deleteAttachment(123, 45);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/attachment/45',
        expect.objectContaining({ method: 'DELETE' })
      );
    });
  });

  // ============================================================
  // getAttachmentUrl
  // ============================================================
  describe('getAttachmentUrl', () => {
    it('should GET attachment URL endpoint', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { url: 'https://oss.example.com/signed-url' } });
      await deliveryProcessApi.getAttachmentUrl(123, 45);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/123/delivery-phase/attachments/45/url'
      );
    });
  });

  // ============================================================
  // getChecklistTemplates
  // ============================================================
  describe('getChecklistTemplates', () => {
    it('should GET checklist templates for project 0', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: [] });
      await deliveryProcessApi.getChecklistTemplates();
      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/0/delivery-phase/checklist-templates'
      );
    });
  });

  // ============================================================
  // createChecklistTemplate
  // ============================================================
  describe('createChecklistTemplate', () => {
    it('should POST checklist template', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { id: 1 } });
      await deliveryProcessApi.createChecklistTemplate({ stage: 'poc', title: 'Check 1', isRequired: true, sortOrder: 1 });

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/0/delivery-phase/checklist-templates',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ stage: 'poc', title: 'Check 1', isRequired: true, sortOrder: 1 })
        })
      );
    });
  });

  // ============================================================
  // updateChecklistTemplate
  // ============================================================
  describe('updateChecklistTemplate', () => {
    it('should PUT checklist template', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: { id: 1 } });
      await deliveryProcessApi.updateChecklistTemplate(3, { title: 'Updated' });

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/0/delivery-phase/checklist-templates/3',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ title: 'Updated' })
        })
      );
    });
  });

  // ============================================================
  // deleteChecklistTemplate
  // ============================================================
  describe('deleteChecklistTemplate', () => {
    it('should DELETE checklist template', async () => {
      mockRequest.mockResolvedValue({ code: 0, data: {} });
      await deliveryProcessApi.deleteChecklistTemplate(5);

      expect(mockRequest).toHaveBeenCalledWith(
        '/delivery-center/projects/0/delivery-phase/checklist-templates/5',
        expect.objectContaining({ method: 'DELETE' })
      );
    });
  });

  // ============================================================
  // Response unwrapping edge cases
  // ============================================================
  describe('Response unwrapping', () => {
    it('should unwrap { code: 0, data: ... } responses from fetch-based methods', async () => {
      const data = { id: 1, title: 'Test' };
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ code: 0, data })
      });
      const result = await deliveryProcessApi.createRichTextTemplate({ stage: 'poc', title: 'Test' });
      expect(result).toEqual(data);
    });

    it('should return flat response when no code=0', async () => {
      const flat = { id: 1 };
      mockRequest.mockResolvedValue(flat);
      const result = await deliveryProcessApi.getDeliveryPhase(1);
      expect(result).toEqual(flat);
    });

    it('should handle string export response', async () => {
      const markdown = '# Exported Content';
      mockRequest.mockResolvedValue(markdown);
      const result = await deliveryProcessApi.exportMarkdown(1);
      expect(result).toBe(markdown);
    });
  });
});
