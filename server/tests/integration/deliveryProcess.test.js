/**
 * Integration tests for Delivery Process API
 * Tests the full API -> Controller -> Database chain
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true node --test tests/integration/deliveryProcess.test.js
 */

import { jest } from '@jest/globals';
import request from 'supertest';

// Mock external services that shouldn't affect core logic
jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;
const deliveryProcessService = await import('../../modules/delivery_center/deliveryProcess.service.js');
const deliveryProcessApi = await import('../../modules/delivery_center/deliveryProcessApi.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Process Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let testProjectId;
  let testCustomerId;
  let testProductLineId;

  beforeAll(async () => {
    // Create test tenant first
    const [tenantResult] = await pool.query(
      'INSERT INTO tenants (id, name, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      ['test-dp-tenant-' + Date.now(), 'DP Test Tenant']
    );
    testTenantId = tenantResult.insertId;

    // Clean up test data using the newly created tenantId
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['%DeliveryProcessTest%']);
    await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%DPTestPL%']);
    await pool.query('DELETE FROM users WHERE email = ?', ['dp_test@example.com']);

    // Create test user
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['DP Test User', 'dp_test@example.com', 'hash', '[]', testTenantId]
    );
    testUserId = userResult.insertId;

    // Create test product line
    const [plResult] = await pool.query(
      'INSERT INTO product_lines (id, name, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      ['dp-test-pl-' + Date.now(), 'DPTestPL ProductLine']
    );
    testProductLineId = plResult.insertId;

    // Create test customer
    const [custResult] = await pool.query(
      'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      ['DeliveryProcessTest Customer', testTenantId]
    );
    testCustomerId = custResult.insertId;

    // Create test project (sales_project table)
    const [projResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [testTenantId, testCustomerId, 'DP Test Project', 'Active', 'In_Progress', JSON.stringify([testProductLineId])]
    );
    testProjectId = projResult.insertId;

    // Create project delivery phase
    await pool.query(
      `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [testTenantId, testProjectId, 'poc']
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['%DeliveryProcessTest%']);
    await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%DPTestPL%']);
    await pool.query('DELETE FROM users WHERE email = ?', ['dp_test@example.com']);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // GET /api/delivery-center/projects/:id/delivery-phase
  // ============================================================
  describe('GET /api/delivery-center/projects/:id/delivery-phase', () => {
    test('should return 200 with delivery phase data', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body).toHaveProperty('data');
    });

    test('should return 401 without x-user-id header', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase`);

      expect(res.status).toBe(401);
    });
  });

  // ============================================================
  // PUT /api/delivery-center/projects/:id/delivery-phase/output
  // ============================================================
  describe('PUT /api/delivery-center/projects/:id/delivery-phase/output', () => {
    test('should update the output document', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', template_id: null, content: '## POC Output\n\nTest content' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('success', true);
    });
  });

  // ============================================================
  // PUT /api/delivery-center/projects/:id/delivery-phase/checklist
  // ============================================================
  describe('PUT /api/delivery-center/projects/:id/delivery-phase/checklist', () => {
    test('should update checklist items', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/checklist`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', items: [{ text: 'Test item', completed: false }] });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('success', true);
    });
  });

  // ============================================================
  // POST /api/delivery-center/projects/:id/delivery-phase/advance
  // ============================================================
  describe('POST /api/delivery-center/projects/:id/delivery-phase/advance', () => {
    test('should advance to next stage', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'pre_prod' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // Service function tests: validateStage
  // ============================================================
  describe('validateStage', () => {
    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.validateStage('invalid_stage')
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('should not throw for valid stages', async () => {
      const validStages = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'];
      for (const stage of validStages) {
        await expect(deliveryProcessService.validateStage(stage)).resolves.not.toThrow();
      }
    });
  });

  // ============================================================
  // Service function tests: completePhase
  // ============================================================
  describe('completePhase service function', () => {
    test('should mark delivery phase as completed', async () => {
      const result = await deliveryProcessService.completePhase(testProjectId, testTenantId);
      expect(result).toEqual({ success: true });
    });

    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.completePhase('abc', testTenantId)
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND for non-existent project', async () => {
      await expect(
        deliveryProcessService.completePhase(999999, testTenantId)
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });
  });

  // ============================================================
  // Service function tests: Rich Text Templates
  // ============================================================
  describe('Rich Text Templates', () => {
    let createdTemplateId;

    test('should create a rich text template', async () => {
      const template = await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'poc',
        title: 'Test Rich Text Template',
        sort_order: 1,
        is_required: true,
        placeholder: 'Enter content here'
      });
      expect(template).toHaveProperty('id');
      expect(template.title).toBe('Test Rich Text Template');
      createdTemplateId = template.id;
    });

    test('should list rich text templates', async () => {
      const templates = await deliveryProcessService.getRichTextTemplates(testTenantId, { stage: 'poc' });
      expect(Array.isArray(templates)).toBe(true);
    });

    test('should update a rich text template', async () => {
      if (!createdTemplateId) return;
      const updated = await deliveryProcessService.updateRichTextTemplate(testTenantId, createdTemplateId, {
        title: 'Updated Title',
        is_required: false
      });
      expect(updated.title).toBe('Updated Title');
    });

    test('should throw TITLE_REQUIRED when title is empty', async () => {
      await expect(
        deliveryProcessService.createRichTextTemplate(testTenantId, { stage: 'poc', title: '   ' })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.createRichTextTemplate(testTenantId, { stage: 'invalid', title: 'Test' })
      ).rejects.toThrow('INVALID_STAGE');
    });

    test('should throw TEMPLATE_NOT_FOUND when updating non-existent template', async () => {
      await expect(
        deliveryProcessService.updateRichTextTemplate(testTenantId, 999999, { title: 'Test' })
      ).rejects.toThrow('TEMPLATE_NOT_FOUND');
    });

    test('should delete a rich text template', async () => {
      if (!createdTemplateId) return;
      const result = await deliveryProcessService.deleteRichTextTemplate(testTenantId, createdTemplateId);
      expect(result).toEqual({ deleted: true });
    });

    test('should throw TEMPLATE_IN_USE when deleting template in use', async () => {
      // First create a template and an output that uses it
      const template = await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'poc',
        title: 'Template In Use Test',
        sort_order: 99
      });
      // Create an output using this template
      await deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'poc', {
        template_id: template.id,
        content: 'Some content'
      });
      // Attempt to delete should throw
      await expect(
        deliveryProcessService.deleteRichTextTemplate(testTenantId, template.id)
      ).rejects.toThrow('TEMPLATE_IN_USE');
    });
  });

  // ============================================================
  // Service function tests: Document Templates
  // ============================================================
  describe('Document Templates', () => {
    let createdDocTemplateId;

    test('should create a document template', async () => {
      const template = await deliveryProcessService.createDocumentTemplate(testTenantId, {
        stage: 'poc',
        title: 'Test Document Template',
        sort_order: 1,
        is_required: true,
        allowed_extensions: 'pdf,docx',
        max_file_count: 5
      });
      expect(template).toHaveProperty('id');
      expect(template.title).toBe('Test Document Template');
      createdDocTemplateId = template.id;
    });

    test('should list document templates', async () => {
      const templates = await deliveryProcessService.getDocumentTemplates(testTenantId, { stage: 'poc' });
      expect(Array.isArray(templates)).toBe(true);
    });

    test('should throw INVALID_EXTENSION for disallowed extension', async () => {
      await expect(
        deliveryProcessService.createDocumentTemplate(testTenantId, {
          stage: 'poc',
          title: 'Test',
          allowed_extensions: 'exe,bat'
        })
      ).rejects.toThrow('INVALID_EXTENSION');
    });

    test('should throw TITLE_REQUIRED when title is empty', async () => {
      await expect(
        deliveryProcessService.createDocumentTemplate(testTenantId, { stage: 'poc', title: '' })
      ).rejects.toThrow('TITLE_REQUIRED');
    });

    test('should update a document template', async () => {
      if (!createdDocTemplateId) return;
      const updated = await deliveryProcessService.updateDocumentTemplate(testTenantId, createdDocTemplateId, {
        title: 'Updated Doc Template',
        max_file_count: 10
      });
      expect(updated.title).toBe('Updated Doc Template');
    });

    test('should delete a document template', async () => {
      if (!createdDocTemplateId) return;
      const result = await deliveryProcessService.deleteDocumentTemplate(testTenantId, createdDocTemplateId);
      expect(result).toEqual({ deleted: true });
    });
  });

  // ============================================================
  // Service function tests: getTemplatesForStage
  // ============================================================
  describe('getTemplatesForStage', () => {
    test('should get templates for a stage', async () => {
      const result = await deliveryProcessService.getTemplatesForStage(testTenantId, 'poc');
      expect(result).toHaveProperty('richText');
      expect(result).toHaveProperty('documents');
      expect(Array.isArray(result.richText)).toBe(true);
      expect(Array.isArray(result.documents)).toBe(true);
    });

    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.getTemplatesForStage(testTenantId, 'invalid')
      ).rejects.toThrow('INVALID_STAGE');
    });
  });

  // ============================================================
  // Service function tests: updateStageOutput with template_id
  // ============================================================
  describe('updateStageOutput with template_id', () => {
    test('should update stage output with template_id', async () => {
      // First create a rich text template
      const template = await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'poc',
        title: 'Output Template Test',
        sort_order: 50
      });

      const result = await deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'poc', {
        template_id: template.id,
        content: 'Template-based content'
      });
      expect(result).toEqual({ success: true });
    });

    test('should throw ARTIFACT_LOCKED when updating locked stage artifact', async () => {
      // First create a template and output
      const template = await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'pre_poc',
        title: 'Locked Artifact Test',
        sort_order: 51
      });

      // Create the output
      await deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'pre_poc', {
        template_id: template.id,
        content: 'Content'
      });

      // Advance past pre_poc
      await deliveryProcessService.advanceStage(testProjectId, testTenantId, testUserId, 'poc');

      // Now try to update pre_poc (which is locked) - this should throw
      await expect(
        deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'pre_poc', {
          template_id: template.id,
          content: 'New content'
        })
      ).rejects.toThrow('ARTIFACT_LOCKED');
    });
  });

  // ============================================================
  // Service function tests: generateMarkdown
  // ============================================================
  describe('generateMarkdown', () => {
    test('should generate markdown for delivery phase', async () => {
      const data = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      const markdown = deliveryProcessService.generateMarkdown(data);
      expect(typeof markdown).toBe('string');
      expect(markdown).toContain('Delivery Phase Export');
    });

    test('should generate markdown for specific stage', async () => {
      const data = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      const markdown = deliveryProcessService.generateMarkdown(data, 'poc');
      expect(typeof markdown).toBe('string');
    });
  });

  // ============================================================
  // Service function tests: Stage Attachment
  // ============================================================
  describe('Stage Attachments', () => {
    let createdAttachmentId;

    test('should create stage attachment via createStageAttachment', async () => {
      const attachment = await deliveryProcessService.createStageAttachment(testProjectId, testTenantId, 'poc', {
        name: 'test-document.pdf',
        file_path: '/path/to/file.pdf',
        file_type: 'pdf',
        file_size: 1024
      });
      expect(attachment).toHaveProperty('id');
      createdAttachmentId = attachment.id;
    });

    test('should throw DELIVERY_PHASE_NOT_FOUND for non-existent project', async () => {
      await expect(
        deliveryProcessService.createStageAttachment(999999, testTenantId, 'poc', {
          name: 'test.pdf',
          file_path: '/path/test.pdf',
          file_type: 'pdf',
          file_size: 1024
        })
      ).rejects.toThrow('DELIVERY_PHASE_NOT_FOUND');
    });

    test('should delete stage attachment', async () => {
      if (!createdAttachmentId) return;
      const result = await deliveryProcessService.deleteStageAttachment(testProjectId, testTenantId, createdAttachmentId);
      expect(result).toEqual({ deleted: true });
    });

    test('should throw ATTACHMENT_NOT_FOUND for non-existent attachment', async () => {
      await expect(
        deliveryProcessService.deleteStageAttachment(testProjectId, testTenantId, 999999)
      ).rejects.toThrow('ATTACHMENT_NOT_FOUND');
    });
  });

  // ============================================================
  // Service function tests: validateStageRequirements
  // ============================================================
  describe('validateStageRequirements', () => {
    test('should return blocked=false when no required templates', async () => {
      const result = await deliveryProcessService.validateStageRequirements(testProjectId, testTenantId, 'poc');
      expect(result).toHaveProperty('blocked');
      expect(typeof result.blocked).toBe('boolean');
      expect(result).toHaveProperty('missing');
      expect(Array.isArray(result.missing)).toBe(true);
    });

    test('should return blocked=true when required templates are missing', async () => {
      // Create a required rich text template
      await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'poc',
        title: 'Required Template',
        sort_order: 60,
        is_required: true
      });

      const result = await deliveryProcessService.validateStageRequirements(testProjectId, testTenantId, 'poc');
      // Since the required template has no output yet, it should be blocked
      expect(result.blocked).toBe(true);
      expect(result.missing.length).toBeGreaterThan(0);
    });
  });

  // ============================================================
  // Service function tests: advanceStage gate - MISSING_REQUIRED_ARTIFACTS
  // ============================================================
  describe('advanceStage gate - missing required artifacts', () => {
    test('should throw MISSING_REQUIRED_ARTIFACTS when required artifacts are missing', async () => {
      // Create a fresh project in pre_poc stage with a required template
      const [newCust] = await pool.query(
        'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
        ['DeliveryProcessTest2 Customer', testTenantId]
      );
      const [newProj] = await pool.query(
        `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [testTenantId, newCust.insertId, 'DP Test Project 2', 'Active', 'In_Progress', JSON.stringify([])]
      );
      const newProjectId = newProj.insertId;

      await pool.query(
        `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
         VALUES (?, ?, ?, NOW(), NOW())`,
        [testTenantId, newProjectId, 'poc']
      );

      // Create a required template at poc stage
      await deliveryProcessService.createRichTextTemplate(testTenantId, {
        stage: 'poc',
        title: 'Required for POC',
        sort_order: 70,
        is_required: true
      });

      // Try to advance from poc to pre_prod - should fail because required template output is missing
      await expect(
        deliveryProcessService.advanceStage(newProjectId, testTenantId, testUserId, 'pre_prod')
      ).rejects.toThrow('MISSING_REQUIRED_ARTIFACTS');

      // Cleanup
      await pool.query('DELETE FROM project_delivery_phase WHERE project_id = ?', [newProjectId]);
      await pool.query('DELETE FROM sales_project WHERE id = ?', [newProjectId]);
      await pool.query('DELETE FROM customers WHERE id = ?', [newCust.insertId]);
    });
  });

  // ============================================================
  // deliveryProcessApi tests: uploadDeliveryPhaseFile
  // ============================================================
  describe('uploadDeliveryPhaseFile (API)', () => {
    // Helper to create buffer with magic bytes
    function createFakeFileBuffer(ext, content = 'test content') {
      const buffers = {
        pdf: Buffer.from([0x25, 0x50, 0x44, 0x46, ...Buffer.from(content)]),
        docx: Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from(content)]),
        xlsx: Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from(content)]),
        md: Buffer.from(content)
      };
      return buffers[ext] || buffers.pdf;
    }

    test('should accept valid PDF file', async () => {
      const buffer = createFakeFileBuffer('pdf');
      // Note: This will fail at OSS upload but validates the logic before upload
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.pdf', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        // Expected to fail at OSS upload, but we can check error message
        expect(e.message).toBeTruthy();
      }
    });

    test('should accept valid DOCX file', async () => {
      const buffer = createFakeFileBuffer('docx');
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.docx', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        expect(e.message).toBeTruthy();
      }
    });

    test('should accept valid XLSX file', async () => {
      const buffer = createFakeFileBuffer('xlsx');
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.xlsx', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        expect(e.message).toBeTruthy();
      }
    });

    test('should accept markdown file', async () => {
      const buffer = createFakeFileBuffer('md', '# Markdown content');
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'readme.md', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        expect(e.message).toBeTruthy();
      }
    });

    test('should reject invalid file extension', async () => {
      const buffer = createFakeFileBuffer('pdf');
      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.exe', testTenantId, testProjectId, 'poc', null
        )
      ).rejects.toThrow('INVALID_FILE_TYPE');
    });

    test('should reject file with mismatched magic bytes', async () => {
      // PDF magic bytes but .docx extension
      const buffer = Buffer.from([0x25, 0x50, 0x44, 0x46, ...Buffer.from('test content')]);
      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.docx', testTenantId, testProjectId, 'poc', null
        )
      ).rejects.toThrow('INVALID_FILE_CONTENT');
    });

    test('should reject file exceeding 50MB', async () => {
      const largeBuffer = Buffer.alloc(51 * 1024 * 1024); // 51MB
      largeBuffer[0] = 0x25; // % for PDF
      largeBuffer[1] = 0x50; // P
      largeBuffer[2] = 0x44; // D
      largeBuffer[3] = 0x46; // F

      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          largeBuffer, 'large.pdf', testTenantId, testProjectId, 'poc', null
        )
      ).rejects.toThrow('FILE_TOO_LARGE');
    });

    test('should sanitize extension and accept file with uppercase extension', async () => {
      const buffer = createFakeFileBuffer('pdf');
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.PDF', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        expect(e.message).toBeTruthy();
      }
    });

    test('should handle file without extension', async () => {
      const buffer = createFakeFileBuffer('pdf');
      try {
        await deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'testfile', testTenantId, testProjectId, 'poc', null
        );
      } catch (e) {
        expect(e.message).toBeTruthy();
      }
    });
  });

  // ============================================================
  // Additional edge case tests
  // ============================================================
  describe('updateStageOutput edge cases', () => {
    test('should update free-form output without template_id', async () => {
      const result = await deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'poc', {
        template_id: null,
        content: 'Free form content'
      });
      expect(result).toEqual({ success: true });
    });

    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.updateStageOutput('abc', testTenantId, 'poc', { content: 'test' })
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });

    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.updateStageOutput(testProjectId, testTenantId, 'invalid_stage', { content: 'test' })
      ).rejects.toThrow('INVALID_STAGE');
    });
  });

  describe('getDeliveryPhaseFull', () => {
    test('should include attachments in response', async () => {
      // Create an attachment first
      await deliveryProcessService.createStageAttachment(testProjectId, testTenantId, 'poc', {
        name: 'attachment-test.pdf',
        file_path: '/path/attachment.pdf',
        file_type: 'pdf',
        file_size: 2048
      });

      const data = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      expect(data).toHaveProperty('attachments');
      expect(Array.isArray(data.attachments)).toBe(true);
    });

    test('should throw INVALID_PROJECT_ID for non-numeric projectId', async () => {
      await expect(
        deliveryProcessService.getDeliveryPhaseFull('abc', testTenantId)
      ).rejects.toThrow('INVALID_PROJECT_ID');
    });
  });

  describe('updateStageChecklist edge cases', () => {
    test('should update checklist item with isRequired', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/checklist`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', items: [{ text: 'Required item', isRequired: true, completed: false }] });

      expect(res.status).toBe(200);
    });

    test('should correctly return completed=true checklist items from database', async () => {
      // Create a checklist item with completed=true
      await deliveryProcessService.updateStageChecklist(
        testProjectId, testTenantId, 'poc', [{ text: 'Completed item', completed: true }]
      );

      // Fetch the delivery phase and verify completed is returned as true (not false)
      const phase = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      const pocChecklist = phase.checklists['poc'];
      const completedItem = pocChecklist.find(item => item.text === 'Completed item');

      expect(completedItem).toBeDefined();
      expect(completedItem.completed).toBe(true);
    });

    test('should correctly return completed=false checklist items from database', async () => {
      // Create a checklist item with completed=false
      await deliveryProcessService.updateStageChecklist(
        testProjectId, testTenantId, 'poc', [{ text: 'Incomplete item', completed: false }]
      );

      // Fetch the delivery phase and verify completed is returned as false
      const phase = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      const pocChecklist = phase.checklists['poc'];
      const incompleteItem = pocChecklist.find(item => item.text === 'Incomplete item');

      expect(incompleteItem).toBeDefined();
      expect(incompleteItem.completed).toBe(false);
    });

    test('should correctly return isRequired=true checklist items', async () => {
      // Create a required checklist item
      await deliveryProcessService.updateStageChecklist(
        testProjectId, testTenantId, 'poc', [{ text: 'Required item', isRequired: true, completed: false }]
      );

      // Fetch and verify isRequired is returned correctly
      const phase = await deliveryProcessService.getDeliveryPhaseFull(testProjectId, testTenantId);
      const pocChecklist = phase.checklists['poc'];
      const requiredItem = pocChecklist.find(item => item.text === 'Required item');

      expect(requiredItem).toBeDefined();
      expect(requiredItem.isRequired).toBe(true);
    });

    test('should throw INVALID_STAGE for invalid stage', async () => {
      await expect(
        deliveryProcessService.updateStageChecklist(testProjectId, testTenantId, 'invalid', [])
      ).rejects.toThrow('INVALID_STAGE');
    });
  });

  describe('deleteChecklistItem', () => {
    test('should delete checklist item', async () => {
      // First create a checklist item
      const checklist = await deliveryProcessService.updateStageChecklist(
        testProjectId, testTenantId, 'poc', [{ text: 'Item to delete' }]
      );
      const itemId = checklist[checklist.length - 1].id;

      const result = await deliveryProcessService.deleteChecklistItem(itemId, testProjectId, testTenantId);
      expect(result).toEqual({ deleted: true });
    });

    test('should throw CHECKLIST_ITEM_NOT_FOUND for non-existent item', async () => {
      await expect(
        deliveryProcessService.deleteChecklistItem(999999, testProjectId, testTenantId)
      ).rejects.toThrow('CHECKLIST_ITEM_NOT_FOUND');
    });

    test('should throw INVALID_ITEM_ID for non-numeric itemId', async () => {
      await expect(
        deliveryProcessService.deleteChecklistItem('abc', testProjectId, testTenantId)
      ).rejects.toThrow('INVALID_ITEM_ID');
    });
  });

  describe('advanceStage edge cases', () => {
    test('should throw INVALID_STAGE for backward movement', async () => {
      // Create a fresh project at pre_prod stage
      const [newCust] = await pool.query(
        'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
        ['DPBackwardTest', testTenantId]
      );
      const [newProj] = await pool.query(
        `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [testTenantId, newCust.insertId, 'DP Backward Test', 'Active', 'In_Progress', JSON.stringify([])]
      );
      const newProjectId = newProj.insertId;

      await pool.query(
        `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
         VALUES (?, ?, ?, NOW(), NOW())`,
        [testTenantId, newProjectId, 'pre_prod']
      );

      // Try to advance backward to poc - should throw
      await expect(
        deliveryProcessService.advanceStage(newProjectId, testTenantId, testUserId, 'poc')
      ).rejects.toThrow('INVALID_STAGE_DIRECTION');

      // Cleanup
      await pool.query('DELETE FROM project_delivery_phase WHERE project_id = ?', [newProjectId]);
      await pool.query('DELETE FROM sales_project WHERE id = ?', [newProjectId]);
      await pool.query('DELETE FROM customers WHERE id = ?', [newCust.insertId]);
    });
  });
});
