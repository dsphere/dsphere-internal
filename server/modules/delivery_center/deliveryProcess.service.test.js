/**
 * Unit tests for Delivery Process service
 * Tests service layer logic with mocked prisma
 */

import { jest } from '@jest/globals';

// Mock prisma
const mockPrisma = {
  $transaction: jest.fn((ops) => Promise.all(ops)),
  project_delivery_phase: {
    findUnique: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
  },
  project_delivery_phase_outputs: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
  },
  project_delivery_phase_checklist: {
    findMany: jest.fn(),
    deleteMany: jest.fn(),
    delete: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  },
  project_delivery_phase_transitions: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  project_delivery_phase_attachments: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
    count: jest.fn(),
  },
  project_delivery_phase_rich_text_templates: {
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
  project_delivery_phase_document_templates: {
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

const deliveryProcessService = await import('../../modules/delivery_center/deliveryProcess.service.js');

describe('deliveryProcess.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // validateStage (module-local, tested via functions that use it)
  // ============================================================

  describe('validateStage behavior', () => {
    test('createRichTextTemplate throws INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.createRichTextTemplate('tenant-1', {
          stage: 'invalid_stage',
          title: 'Test'
        })
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('createDocumentTemplate throws INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.createDocumentTemplate('tenant-1', {
          stage: 'invalid_stage',
          title: 'Test'
        })
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('updateStageOutput throws INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.updateStageOutput(1, 'tenant-1', 'invalid_stage', { content: 'test' })
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('updateStageChecklist throws INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'invalid_stage', [])
      ).rejects.toThrow('INVALID_STAGE');
    });
  });

  // ============================================================
  // getDeliveryPhaseFull
  // ============================================================
  describe('getDeliveryPhaseFull', () => {
    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.getDeliveryPhaseFull('abc', 'tenant-1')
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should return null when phase not found', async () => {
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(null);

      const result = await deliveryProcessService.getDeliveryPhaseFull(1, 'tenant-1');
      expect(result).toBeNull();
    });

    test('should return full phase data with all related records', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc',
        created_at: new Date(),
      };
      const mockOutputs = [
        { id: 1, stage: 'poc', output_key: 'markdown_doc', content_text: '# Doc' }
      ];
      const mockChecklists = [{ id: 1, stage: 'poc', text: 'Task 1', completed: false }];
      const mockTransitions = [{ id: 1, from_stage: 'pre_poc', to_stage: 'poc' }];
      const mockAttachments = [{ id: 1, name: 'test.pdf', file_path: '/path/test.pdf' }];

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue(mockOutputs);
      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue(mockChecklists);
      mockPrisma.project_delivery_phase_transitions.findMany.mockResolvedValue(mockTransitions);
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue(mockAttachments);

      const result = await deliveryProcessService.getDeliveryPhaseFull(1, 'tenant-1');

      expect(result).toHaveProperty('currentStage', 'poc');
      expect(result).toHaveProperty('outputs');
      expect(result).toHaveProperty('checklists');
      expect(result).toHaveProperty('transitions');
      expect(result).toHaveProperty('attachments');
      expect(result.outputs.poc).toHaveProperty('markdown_doc', '# Doc');
    });

    test('should include rich_text template outputs with correct key format', async () => {
      const mockPhase = { project_id: 1, tenant_id: 'tenant-1', current_stage: 'poc' };
      const mockOutputs = [
        { id: 1, stage: 'poc', output_key: 'rich_text_123', content_text: 'Template content', template_id: 123, is_from_template: true }
      ];

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue(mockOutputs);
      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_transitions.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue([]);

      const result = await deliveryProcessService.getDeliveryPhaseFull(1, 'tenant-1');

      expect(result.outputs.poc).toHaveProperty('rich_text_123', 'Template content');
    });
  });

  // ============================================================
  // updateStageOutput
  // ============================================================
  describe('updateStageOutput', () => {
    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.updateStageOutput('abc', 'tenant-1', 'poc', { content: 'test' })
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND when phase does not exist and template_id is provided', async () => {
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', { template_id: 1, content: 'test' })
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });

    test('should throw ARTIFACT_LOCKED when updating output in a previous stage', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'pre_prod'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      // Target stage (poc) index is less than current stage (pre_prod), so it's locked

      await expect(
        deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', { template_id: 1, content: 'test' })
      ).rejects.toThrow('ARTIFACT_LOCKED');
    });

    test('should throw ARTIFACT_LOCKED when output already exists with is_from_template=true', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };
      const mockExisting = {
        id: 1,
        project_id: 1,
        stage: 'poc',
        template_id: 1,
        is_from_template: true
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_outputs.findFirst.mockResolvedValue(mockExisting);

      await expect(
        deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', { template_id: 1, content: 'test' })
      ).rejects.toThrow('ARTIFACT_LOCKED');
    });

    test('should create new free-form output when none exists', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      // First findFirst (line 202) returns null - no existing output
      mockPrisma.project_delivery_phase_outputs.findFirst.mockResolvedValue(null);
      mockPrisma.project_delivery_phase_outputs.create.mockResolvedValue({
        id: 1,
        project_id: 1,
        stage: 'poc',
        output_key: 'rich_text_free',
        content_text: 'Free form content'
      });

      await deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', {
        template_id: null,
        content: 'Free form content'
      });

      expect(mockPrisma.project_delivery_phase_outputs.create).toHaveBeenCalled();
    });

    test('should update existing output when output already exists', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };
      const mockExisting = {
        id: 5,
        project_id: 1,
        stage: 'poc',
        output_key: 'rich_text_free',
        content_text: 'Old content',
        template_id: null,
        is_from_template: false
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_outputs.findFirst.mockResolvedValue(mockExisting);
      mockPrisma.project_delivery_phase_outputs.update.mockResolvedValue({
        ...mockExisting,
        content_text: 'Updated content'
      });

      await deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', {
        template_id: null,
        content: 'Updated content'
      });

      expect(mockPrisma.project_delivery_phase_outputs.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          content_text: 'Updated content',
          template_id: null,
          is_from_template: false,
          updated_at: expect.any(Date)
        }
      });
    });

    test('should create template-based output when none exists', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      // First findFirst (line 192) - locking check, returns null (not locked)
      // Second findFirst (line 202) - check existing, returns null (no existing output)
      mockPrisma.project_delivery_phase_outputs.findFirst.mockResolvedValue(null);
      mockPrisma.project_delivery_phase_outputs.create.mockResolvedValue({
        id: 1,
        project_id: 1,
        stage: 'poc',
        output_key: 'rich_text_5',
        content_text: 'Template content'
      });

      await deliveryProcessService.updateStageOutput(1, 'tenant-1', 'poc', {
        template_id: 5,
        content: 'Template content'
      });

      expect(mockPrisma.project_delivery_phase_outputs.create).toHaveBeenCalled();
    });
  });

  // ============================================================
  // updateStageChecklist
  // ============================================================
  describe('updateStageChecklist', () => {
    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'invalid_stage', [])
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.updateStageChecklist('abc', 'tenant-1', 'poc', [])
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should update existing checklist item when id > 0', async () => {
      const mockChecklistItems = [
        { id: 1, title: 'Updated Task', is_completed: 1, is_required: 1 }
      ];

      mockPrisma.project_delivery_phase_checklist.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue(mockChecklistItems);

      const result = await deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'poc', [
        { id: 1, text: 'Updated Task', completed: true, isRequired: true }
      ]);

      expect(mockPrisma.project_delivery_phase_checklist.updateMany).toHaveBeenCalledWith({
        where: { id: 1, project_id: 1, stage: 'poc', tenant_id: 'tenant-1' },
        data: expect.objectContaining({
          title: 'Updated Task',
          is_completed: true,
          is_required: true,
          completed_at: expect.any(Date)
        })
      });
      expect(result).toHaveLength(1);
    });

    test('should create new checklist item when id is not provided', async () => {
      const mockCreated = { id: 10, title: 'New Task', is_completed: 0, is_required: 1 };
      const mockChecklistItems = [mockCreated];

      mockPrisma.project_delivery_phase_checklist.create.mockResolvedValue(mockCreated);
      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue(mockChecklistItems);

      const result = await deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'poc', [
        { text: 'New Task', completed: false, isRequired: true }
      ]);

      expect(mockPrisma.project_delivery_phase_checklist.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenant_id: 'tenant-1',
          project_id: 1,
          stage: 'poc',
          title: 'New Task',
          is_required: true,
          is_completed: false
        })
      });
      expect(result).toHaveLength(1);
    });

    test('should ignore item with negative id (frontend temp id)', async () => {
      const mockChecklistItems = [];

      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue(mockChecklistItems);

      // Negative id without text should be ignored (neither update nor create)
      const result = await deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'poc', [
        { id: -1, completed: false }
      ]);

      expect(mockPrisma.project_delivery_phase_checklist.create).not.toHaveBeenCalled();
      expect(mockPrisma.project_delivery_phase_checklist.updateMany).not.toHaveBeenCalled();
      expect(result).toHaveLength(0);
    });

    test('should not create item if text is empty', async () => {
      const mockChecklistItems = [];

      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue(mockChecklistItems);

      const result = await deliveryProcessService.updateStageChecklist(1, 'tenant-1', 'poc', [
        { text: '' }
      ]);

      expect(mockPrisma.project_delivery_phase_checklist.create).not.toHaveBeenCalled();
      expect(result).toHaveLength(0);
    });
  });

  // ============================================================
  // deleteChecklistItem
  // ============================================================
  describe('deleteChecklistItem', () => {
    test('should throw INVALID_ITEM_ID for non-numeric itemId', async () => {
      await expect(
        deliveryProcessService.deleteChecklistItem('abc', 1, 'tenant-1')
      ).rejects.toThrow('INVALID_ITEM_ID');
    });

    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.deleteChecklistItem(1, 'abc', 'tenant-1')
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw CHECKLIST_ITEM_NOT_FOUND when item does not exist', async () => {
      mockPrisma.project_delivery_phase_checklist.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        deliveryProcessService.deleteChecklistItem(999, 1, 'tenant-1')
      ).rejects.toThrow('CHECKLIST_ITEM_NOT_FOUND');
    });

    test('should delete checklist item and return success', async () => {
      mockPrisma.project_delivery_phase_checklist.deleteMany.mockResolvedValue({ count: 1 });

      const result = await deliveryProcessService.deleteChecklistItem(1, 1, 'tenant-1');

      expect(result).toEqual({ deleted: true });
      expect(mockPrisma.project_delivery_phase_checklist.deleteMany).toHaveBeenCalledWith({
        where: { id: 1, project_id: 1, tenant_id: 'tenant-1' }
      });
    });
  });

  // ============================================================
  // advanceStage
  // ============================================================
  describe('advanceStage', () => {
    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.advanceStage('abc', 'tenant-1', 1, 'poc')
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND when phase does not exist', async () => {
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.advanceStage(1, 'tenant-1', 1, 'poc')
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });

    test('should throw INVALID_STAGE for invalid target stage', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      // Mock no required templates to not block advance

      await expect(
        deliveryProcessService.advanceStage(1, 'tenant-1', 1, 'invalid_stage')
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('should throw INVALID_STAGE_DIRECTION when going backwards', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'pre_prod'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_document_templates.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue([]);

      await expect(
        deliveryProcessService.advanceStage(1, 'tenant-1', 1, 'poc')
      ).rejects.toThrow('INVALID_STAGE_DIRECTION');
    });

    test('should throw MISSING_REQUIRED_ARTIFACTS when required templates not satisfied', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'pre_poc'
      };
      const mockRequiredTemplate = { id: 1, stage: 'pre_poc', title: 'Required', is_required: true };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue([mockRequiredTemplate]);
      mockPrisma.project_delivery_phase_document_templates.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue([]); // No output for required template
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue([]);

      await expect(
        deliveryProcessService.advanceStage(1, 'tenant-1', 1, 'poc')
      ).rejects.toThrow('MISSING_REQUIRED_ARTIFACTS');
    });

    test('should advance stage when all requirements are satisfied', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'pre_poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_document_templates.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase.update.mockResolvedValue({ ...mockPhase, current_stage: 'poc' });
      mockPrisma.project_delivery_phase_transitions.create.mockResolvedValue({ id: 1 });

      // Mock getDeliveryPhaseFull return
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValueOnce(mockPhase); // First call in advanceStage
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValueOnce({ ...mockPhase, current_stage: 'poc' }); // Call in getDeliveryPhaseFull
      mockPrisma.project_delivery_phase_outputs.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_checklist.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_transitions.findMany.mockResolvedValue([]);
      mockPrisma.project_delivery_phase_attachments.findMany.mockResolvedValue([]);

      const result = await deliveryProcessService.advanceStage(1, 'tenant-1', 1, 'poc');
      expect(result).toHaveProperty('currentStage');
    });
  });

  // ============================================================
  // completePhase
  // ============================================================
  describe('completePhase', () => {
    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.completePhase('abc', 'tenant-1')
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND when phase does not exist', async () => {
      mockPrisma.project_delivery_phase.findUnique.mockImplementation(() => Promise.resolve(null));

      await expect(
        deliveryProcessService.completePhase(1, 'tenant-1')
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });

    test('should mark phase as completed', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'prod'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase.update.mockResolvedValue({
        ...mockPhase,
        phase_completed_at: new Date()
      });

      const result = await deliveryProcessService.completePhase(1, 'tenant-1');
      expect(result).toEqual({ success: true });
      expect(mockPrisma.project_delivery_phase.update).toHaveBeenCalled();
    });
  });

  // ============================================================
  // createRichTextTemplate
  // ============================================================
  describe('createRichTextTemplate', () => {
    test('should throw TITLE_REQUIRED when title is empty', async () => {
      await expect(
        deliveryProcessService.createRichTextTemplate('tenant-1', {
          stage: 'poc',
          title: '   '
        })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should throw TITLE_REQUIRED when title is missing', async () => {
      await expect(
        deliveryProcessService.createRichTextTemplate('tenant-1', {
          stage: 'poc'
        })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should create rich text template', async () => {
      const mockTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        title: 'Test Template',
        sort_order: 1,
        is_required: false,
        placeholder: null
      };

      mockPrisma.project_delivery_phase_rich_text_templates.create.mockResolvedValue(mockTemplate);

      const result = await deliveryProcessService.createRichTextTemplate('tenant-1', {
        stage: 'poc',
        title: 'Test Template',
        sort_order: 1,
        is_required: false
      });

      expect(result).toEqual(mockTemplate);
      expect(mockPrisma.project_delivery_phase_rich_text_templates.create).toHaveBeenCalledWith({
        data: {
          tenant_id: 'tenant-1',
          stage: 'poc',
          title: 'Test Template',
          sort_order: 1,
          is_required: false,
          placeholder: null
        }
      });
    });

    test('should throw DUPLICATE_SORT_ORDER on duplicate', async () => {
      const dupError = new Error('Duplicate entry');
      dupError.code = 'ER_DUP_ENTRY';
      mockPrisma.project_delivery_phase_rich_text_templates.create.mockRejectedValue(dupError);

      await expect(
        deliveryProcessService.createRichTextTemplate('tenant-1', {
          stage: 'poc',
          title: 'Test',
          sort_order: 1
        })
      ).rejects.toThrow('DUPLICATE_SORT_ORDER');
    });
  });

  // ============================================================
  // updateRichTextTemplate
  // ============================================================
  describe('updateRichTextTemplate', () => {
    test('should throw TEMPLATE_NOT_FOUND when template does not exist', async () => {
      mockPrisma.project_delivery_phase_rich_text_templates.findFirst.mockResolvedValue(null);

      await expect(
        deliveryProcessService.updateRichTextTemplate('tenant-1', 999, { title: 'Updated' })
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should update rich text template', async () => {
      const mockTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        title: 'Original'
      };
      const mockUpdated = { ...mockTemplate, title: 'Updated' };

      mockPrisma.project_delivery_phase_rich_text_templates.findFirst.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_rich_text_templates.update.mockResolvedValue(mockUpdated);

      const result = await deliveryProcessService.updateRichTextTemplate('tenant-1', 1, { title: 'Updated' });
      expect(result.title).toBe('Updated');
    });

    test('should throw DUPLICATE_SORT_ORDER on ER_DUP_ENTRY during update', async () => {
      const mockTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        title: 'Original'
      };
      const dupError = new Error('Duplicate entry');
      dupError.code = 'ER_DUP_ENTRY';

      mockPrisma.project_delivery_phase_rich_text_templates.findFirst.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_rich_text_templates.update.mockRejectedValue(dupError);

      await expect(
        deliveryProcessService.updateRichTextTemplate('tenant-1', 1, { sort_order: 2 })
      ).rejects.toThrow('DUPLICATE_SORT_ORDER');
    });
  });

  // ============================================================
  // deleteRichTextTemplate
  // ============================================================
  describe('deleteRichTextTemplate', () => {
    test('should throw TEMPLATE_NOT_FOUND when template does not exist', async () => {
      mockPrisma.project_delivery_phase_rich_text_templates.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.deleteRichTextTemplate('tenant-1', 999)
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should delete rich text template', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1' };

      mockPrisma.project_delivery_phase_rich_text_templates.findUnique.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_rich_text_templates.delete.mockResolvedValue(mockTemplate);

      const result = await deliveryProcessService.deleteRichTextTemplate('tenant-1', 1);
      expect(result).toEqual({ deleted: true });
    });
  });

  // ============================================================
  // getRichTextTemplates
  // ============================================================
  describe('getRichTextTemplates', () => {
    test('should return all templates for tenant', async () => {
      const mockTemplates = [
        { id: 1, stage: 'poc', title: 'Template 1' },
        { id: 2, stage: 'poc', title: 'Template 2' }
      ];

      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue(mockTemplates);

      const result = await deliveryProcessService.getRichTextTemplates('tenant-1');
      expect(result).toEqual(mockTemplates);
    });

    test('should filter by stage', async () => {
      const mockTemplates = [{ id: 1, stage: 'poc', title: 'POC Template' }];

      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue(mockTemplates);

      const result = await deliveryProcessService.getRichTextTemplates('tenant-1', { stage: 'poc' });
      expect(result).toEqual(mockTemplates);
      expect(mockPrisma.project_delivery_phase_rich_text_templates.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ stage: 'poc', tenant_id: 'tenant-1' })
        })
      );
    });
  });

  // ============================================================
  // createDocumentTemplate
  // ============================================================
  describe('createDocumentTemplate', () => {
    test('should throw TITLE_REQUIRED when title is empty', async () => {
      await expect(
        deliveryProcessService.createDocumentTemplate('tenant-1', {
          stage: 'poc',
          title: ''
        })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should throw INVALID_EXTENSION for disallowed extension', async () => {
      await expect(
        deliveryProcessService.createDocumentTemplate('tenant-1', {
          stage: 'poc',
          title: 'Test',
          allowed_extensions: 'exe,bat'
        })
      ).rejects.toThrow('INVALID_EXTENSION');
    });

    test('should create document template', async () => {
      const mockTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        title: 'Test Doc',
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      };

      mockPrisma.project_delivery_phase_document_templates.create.mockResolvedValue(mockTemplate);

      const result = await deliveryProcessService.createDocumentTemplate('tenant-1', {
        stage: 'poc',
        title: 'Test Doc',
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      });

      expect(result).toEqual(mockTemplate);
    });

    test('should throw DUPLICATE_SORT_ORDER on ER_DUP_ENTRY', async () => {
      const dupError = new Error('Duplicate entry');
      dupError.code = 'ER_DUP_ENTRY';
      mockPrisma.project_delivery_phase_document_templates.create.mockRejectedValue(dupError);

      await expect(
        deliveryProcessService.createDocumentTemplate('tenant-1', {
          stage: 'poc',
          title: 'Test',
          sort_order: 1
        })
      ).rejects.toThrow('DUPLICATE_SORT_ORDER');
    });
  });

  // ============================================================
  // updateDocumentTemplate
  // ============================================================
  describe('updateDocumentTemplate', () => {
    test('should throw TEMPLATE_NOT_FOUND when template does not exist', async () => {
      mockPrisma.project_delivery_phase_document_templates.findFirst.mockResolvedValue(null);

      await expect(
        deliveryProcessService.updateDocumentTemplate('tenant-1', 999, { title: 'Updated' })
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should throw TITLE_REQUIRED when title is empty string', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1', title: 'Original' };
      mockPrisma.project_delivery_phase_document_templates.findFirst.mockResolvedValue(mockTemplate);

      await expect(
        deliveryProcessService.updateDocumentTemplate('tenant-1', 1, { title: '   ' })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should throw INVALID_EXTENSION for disallowed extension in allowed_extensions', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1', title: 'Original' };
      mockPrisma.project_delivery_phase_document_templates.findFirst.mockResolvedValue(mockTemplate);

      await expect(
        deliveryProcessService.updateDocumentTemplate('tenant-1', 1, { allowed_extensions: 'exe,bat' })
      ).rejects.toThrow('INVALID_EXTENSION');
    });

    test('should update document template', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1', title: 'Original', allowed_extensions: 'pdf' };
      const mockUpdated = { ...mockTemplate, title: 'Updated' };

      mockPrisma.project_delivery_phase_document_templates.findFirst.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_document_templates.update.mockResolvedValue(mockUpdated);

      const result = await deliveryProcessService.updateDocumentTemplate('tenant-1', 1, { title: 'Updated' });
      expect(result.title).toBe('Updated');
    });

    test('should throw DUPLICATE_SORT_ORDER on ER_DUP_ENTRY during update', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1', title: 'Original' };
      const dupError = new Error('Duplicate entry');
      dupError.code = 'ER_DUP_ENTRY';

      mockPrisma.project_delivery_phase_document_templates.findFirst.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_document_templates.update.mockRejectedValue(dupError);

      await expect(
        deliveryProcessService.updateDocumentTemplate('tenant-1', 1, { sort_order: 2 })
      ).rejects.toThrow('DUPLICATE_SORT_ORDER');
    });
  });

  // ============================================================
  // deleteDocumentTemplate
  // ============================================================
  describe('deleteDocumentTemplate', () => {
    test('should throw TEMPLATE_NOT_FOUND when template does not exist', async () => {
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.deleteDocumentTemplate('tenant-1', 999)
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should throw TEMPLATE_NOT_FOUND when tenant does not match', async () => {
      const mockTemplate = { id: 1, tenant_id: 'other-tenant' };
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(mockTemplate);

      await expect(
        deliveryProcessService.deleteDocumentTemplate('tenant-1', 1)
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should throw TEMPLATE_IN_USE when template has attachments', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1' };
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_attachments.findFirst.mockResolvedValue({ id: 1 }); // Template in use

      await expect(
        deliveryProcessService.deleteDocumentTemplate('tenant-1', 1)
      ).rejects.toThrow('TEMPLATE_IN_USE');
    });

    test('should delete document template', async () => {
      const mockTemplate = { id: 1, tenant_id: 'tenant-1' };

      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(mockTemplate);
      mockPrisma.project_delivery_phase_attachments.findFirst.mockResolvedValue(null); // Not in use
      mockPrisma.project_delivery_phase_document_templates.delete.mockResolvedValue(mockTemplate);

      const result = await deliveryProcessService.deleteDocumentTemplate('tenant-1', 1);
      expect(result).toEqual({ deleted: true });
    });
  });

  // ============================================================
  // getDocumentTemplates
  // ============================================================
  describe('getDocumentTemplates', () => {
    test('should return all document templates for tenant', async () => {
      const mockTemplates = [{ id: 1, stage: 'poc', title: 'Doc 1' }];

      mockPrisma.project_delivery_phase_document_templates.findMany.mockResolvedValue(mockTemplates);

      const result = await deliveryProcessService.getDocumentTemplates('tenant-1');
      expect(result).toEqual(mockTemplates);
    });
  });

  // ============================================================
  // getTemplatesForStage
  // ============================================================
  describe('getTemplatesForStage', () => {
    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.getTemplatesForStage('tenant-1', 'invalid')
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('should return richText and documents for stage with type field added', async () => {
      const mockRichText = [{ id: 1, stage: 'poc', title: 'Rich 1' }];
      const mockDocs = [{ id: 1, stage: 'poc', title: 'Doc 1' }];

      mockPrisma.project_delivery_phase_rich_text_templates.findMany.mockResolvedValue(mockRichText);
      mockPrisma.project_delivery_phase_document_templates.findMany.mockResolvedValue(mockDocs);

      const result = await deliveryProcessService.getTemplatesForStage('tenant-1', 'poc');
      expect(result).toHaveProperty('richText');
      expect(result).toHaveProperty('documents');
      expect(result.richText[0]).toHaveProperty('type', 'rich_text');
      expect(result.documents[0]).toHaveProperty('type', 'document');
    });
  });

  // ============================================================
  // createStageAttachment
  // ============================================================
  describe('createStageAttachment', () => {
    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.createStageAttachment('abc', 'tenant-1', 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf'
        })
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND when template_id provided but phase does not exist', async () => {
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf',
          template_id: 1
        })
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });

    test('should create stage attachment', async () => {
      const mockPhase = { project_id: 1, tenant_id: 'tenant-1' };
      const mockAttachment = {
        id: 1,
        project_id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        name: 'test.pdf',
        file_path: '/path/test.pdf'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_attachments.create.mockResolvedValue(mockAttachment);

      const result = await deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
        name: 'test.pdf',
        file_path: '/path/test.pdf'
      });

      expect(result).toEqual(mockAttachment);
    });

    test('should throw ARTIFACT_LOCKED when target stage is before current stage', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'pre_prod'  // Current stage is ahead of target stage 'poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);

      await expect(
        deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf',
          template_id: 1
        })
      ).rejects.toThrow('ARTIFACT_LOCKED');
    });

    test('should throw TEMPLATE_NOT_FOUND when template does not exist', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf',
          template_id: 999
        })
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should throw INVALID_FILE_TYPE when file extension is not allowed', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };
      const mockDocTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(mockDocTemplate);

      await expect(
        deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
          name: 'test.exe',
          file_path: '/path/test.exe',
          file_type: 'exe',
          template_id: 1
        })
      ).rejects.toThrow('INVALID_FILE_TYPE');
    });

    test('should throw MAX_FILE_COUNT_EXCEEDED when attachment limit reached', async () => {
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc'
      };
      const mockDocTemplate = {
        id: 1,
        tenant_id: 'tenant-1',
        allowed_extensions: 'pdf',
        max_file_count: 2
      };

      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);
      mockPrisma.project_delivery_phase_document_templates.findUnique.mockResolvedValue(mockDocTemplate);
      mockPrisma.project_delivery_phase_attachments.count.mockResolvedValue(2); // Already at max

      await expect(
        deliveryProcessService.createStageAttachment(1, 'tenant-1', 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf',
          file_type: 'pdf',
          template_id: 1
        })
      ).rejects.toThrow('MAX_FILE_COUNT_EXCEEDED');
    });
  });

  // ============================================================
  // deleteStageAttachment
  // ============================================================
  describe('deleteStageAttachment', () => {
    test('should throw ATTACHMENT_NOT_FOUND when attachment does not exist', async () => {
      mockPrisma.project_delivery_phase_attachments.findUnique.mockResolvedValue(null);

      await expect(
        deliveryProcessService.deleteStageAttachment(1, 'tenant-1', 999)
      ).rejects.toThrow('ATTACHMENT_NOT_FOUND');
    });

    test('should throw FORBIDDEN when attachment belongs to different project', async () => {
      const mockAttachment = {
        id: 1,
        project_id: 2, // Different project
        tenant_id: 'tenant-1',
        stage: 'poc'
      };

      mockPrisma.project_delivery_phase_attachments.findUnique.mockResolvedValue(mockAttachment);

      await expect(
        deliveryProcessService.deleteStageAttachment(1, 'tenant-1', 1)
      ).rejects.toThrow('FORBIDDEN');
    });

    test('should throw ARTIFACT_LOCKED when deleting attachment from previous stage', async () => {
      const mockAttachment = {
        id: 1,
        project_id: 1,
        tenant_id: 'tenant-1',
        stage: 'pre_poc',
        is_from_template: true
      };
      const mockPhase = {
        project_id: 1,
        tenant_id: 'tenant-1',
        current_stage: 'poc' // Current stage is ahead of attachment stage
      };

      mockPrisma.project_delivery_phase_attachments.findUnique.mockResolvedValue(mockAttachment);
      mockPrisma.project_delivery_phase.findUnique.mockResolvedValue(mockPhase);

      await expect(
        deliveryProcessService.deleteStageAttachment(1, 'tenant-1', 1)
      ).rejects.toThrow('ARTIFACT_LOCKED');
    });

    test('should delete stage attachment', async () => {
      const mockAttachment = {
        id: 1,
        project_id: 1,
        tenant_id: 'tenant-1',
        stage: 'poc',
        is_from_template: false
      };

      mockPrisma.project_delivery_phase_attachments.findUnique.mockResolvedValue(mockAttachment);
      mockPrisma.project_delivery_phase_attachments.delete.mockResolvedValue(mockAttachment);

      const result = await deliveryProcessService.deleteStageAttachment(1, 'tenant-1', 1);
      expect(result).toEqual({ deleted: true });
    });
  });

  // ============================================================
  // generateMarkdown
  // ============================================================
  describe('generateMarkdown', () => {
    test('should generate markdown with delivery phase export header', () => {
      const data = {
        currentStage: 'poc',
        stages: {
          pre_poc: { enteredAt: '2024-01-01', completedAt: '2024-01-02' },
          poc: { enteredAt: '2024-01-03', completedAt: null }
        },
        outputs: {
          pre_poc: { markdown_doc: '# Pre-POC Doc' },
          poc: { markdown_doc: '# POC Doc' }
        },
        checklists: {
          pre_poc: [{ text: 'Task 1', completed: true }],
          poc: [{ text: 'Task 2', completed: false }]
        },
        transitions: [],
        attachments: []
      };

      const markdown = deliveryProcessService.generateMarkdown(data);

      expect(markdown).toContain('# Delivery Phase Export');
      expect(markdown).toContain('Pre-POC');
      expect(markdown).toContain('POC');
    });

    test('should generate markdown for specific stage only', () => {
      const data = {
        currentStage: 'poc',
        stages: {
          pre_poc: { enteredAt: '2024-01-01' },
          poc: { enteredAt: '2024-01-03' }
        },
        outputs: {
          pre_poc: { markdown_doc: '# Pre-POC' },
          poc: { markdown_doc: '# POC' }
        },
        checklists: { pre_poc: [], poc: [] },
        transitions: [],
        attachments: []
      };

      const markdown = deliveryProcessService.generateMarkdown(data, 'poc');

      expect(markdown).toContain('# POC');
      expect(markdown).not.toContain('# Pre-POC');
    });

    test('should include transitions history in markdown when transitions exist', () => {
      const data = {
        currentStage: 'poc',
        stages: {
          pre_poc: { enteredAt: '2024-01-01' },
          poc: { enteredAt: '2024-01-03' }
        },
        outputs: { pre_poc: {}, poc: {} },
        checklists: { pre_poc: [], poc: [] },
        transitions: [
          { id: 1, fromStage: 'pre_poc', toStage: 'poc', createdAt: '2024-01-03T10:00:00', createdBy: 'user@example.com' }
        ],
        attachments: []
      };

      const markdown = deliveryProcessService.generateMarkdown(data);

      expect(markdown).toContain('## Stage Transitions');
      expect(markdown).toContain('| From | To | Date | User |');
      expect(markdown).toContain('| Pre-POC | POC |');
      expect(markdown).toContain('user@example.com');
    });
  });
});
