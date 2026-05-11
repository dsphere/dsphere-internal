/**
 * Integration tests for Delivery Process Artifact Templates
 * Tests: template CRUD, stage advance with template requirements,
 *        attachment upload/delete, output locking
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true node --experimental-vm-modules node_modules/.bin/jest tests/integration/deliveryProcessArtifactTemplates.test.js --runInBand --forceExit
 */

import { jest } from '@jest/globals';
import request from 'supertest';

jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Process Artifact Templates Integration Tests', () => {
  const TS = Date.now();
  const testTenantId = `test-artifact-tenant-${TS}`;
  const testEmail = `artifact_test_${TS}@example.com`;

  let testUserId;
  let testProjectId;
  let testCustomerId;
  let testProductLineId;

  // Template IDs for tracking
  let _richTextTemplateId;
  let _docTemplateId;

  beforeAll(async () => {
    // Cleanup
    await pool.query('DELETE FROM project_delivery_phase_attachments WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_outputs WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_transitions WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_rich_text_templates WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_document_templates WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM users WHERE email = ?', [testEmail]);

    // Create test tenant first (before user, since attachActorAuth looks up tenant from user)
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [testTenantId, `Artifact Test Tenant ${TS}`, `artifact-test-tenant-${TS}`, 'placeholder_key_shard_1_for_test']
    );

    // Create test user with tenant_id (so attachActorAuth can find the tenant)
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      [`Artifact Test User ${TS}`, testEmail, 'hash', '[]', testTenantId]
    );
    testUserId = userResult.insertId;

    // Create test product line
    const [plResult] = await pool.query(
      'INSERT INTO product_lines (id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [`artifact-test-pl-${TS}`, testTenantId, 'ArtifactTestPL']
    );
    testProductLineId = plResult.insertId;

    // Create test customer
    const [custResult] = await pool.query(
      'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      [`Artifact Test Customer ${TS}`, testTenantId]
    );
    testCustomerId = custResult.insertId;

    // Create test project (status="In Progress" per @map, delivery_status="Not Started" per @map)
    const [projResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [testTenantId, testCustomerId, `Artifact Test Project ${TS}`, 'In Progress', 'Not Started', JSON.stringify([testProductLineId])]
    );
    testProjectId = projResult.insertId;

    // Create project delivery phase at pre_poc
    await pool.query(
      `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [testTenantId, testProjectId, 'pre_poc']
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM project_delivery_phase_attachments WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_outputs WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_transitions WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_rich_text_templates WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_document_templates WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM users WHERE email = ?', [testEmail]);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // Rich Text Template CRUD
  // ============================================================
  describe('POST /api/delivery-center/delivery-phase/templates/rich-text', () => {
    test('should create a rich text template', async () => {
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          stage: 'pre_poc',
          title: 'POC 阶段总结',
          sort_order: 1,
          is_required: true,
          placeholder: '请输入 POC 阶段总结...'
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('title', 'POC 阶段总结');
      expect(res.body.data).toHaveProperty('stage', 'pre_poc');
      expect(res.body.data).toHaveProperty('is_required', true);
      expect(res.body.data).toHaveProperty('placeholder', '请输入 POC 阶段总结...');
      _richTextTemplateId = res.body.data.id;
    });

    test('should return 400 when title is missing', async () => {
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', sort_order: 2 });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('STAGE_AND_TITLE_REQUIRED');
    });

    test('should return 400 for invalid stage', async () => {
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'invalid_stage', title: 'Test', sort_order: 1 });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('INVALID_STAGE');
    });

    test('should return 409 on duplicate sort_order within same stage+tenant', async () => {
      // Create first template
      await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'POC First', sort_order: 10, is_required: false });

      // Try duplicate sort_order
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'POC Second', sort_order: 10, is_required: false });

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('DUPLICATE_SORT_ORDER');
    });
  });

  describe('PUT /api/delivery-center/delivery-phase/templates/rich-text/:id', () => {
    test('should update rich text template', async () => {
      // First create one
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'Update Me', sort_order: 20, is_required: false, placeholder: 'old' });

      const templateId = create.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/delivery-phase/templates/rich-text/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ title: 'Updated Title', is_required: true, placeholder: 'new placeholder' });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('title', 'Updated Title');
      expect(res.body.data).toHaveProperty('is_required', true);
      expect(res.body.data).toHaveProperty('placeholder', 'new placeholder');
    });

    test('should return 404 for non-existent template', async () => {
      const res = await request(app)
        .put('/api/delivery-center/delivery-phase/templates/rich-text/999999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ title: 'Updated' });

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('TEMPLATE_NOT_FOUND');
    });
  });

  describe('GET /api/delivery-center/delivery-phase-templates', () => {
    test('should return all templates for tenant', async () => {
      const res = await request(app)
        .get('/api/delivery-center/delivery-phase-templates')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('richTexts');
      expect(res.body.data).toHaveProperty('documents');
      expect(Array.isArray(res.body.data.richTexts)).toBe(true);
      expect(Array.isArray(res.body.data.documents)).toBe(true);
    });

    test('should filter templates by stage', async () => {
      const res = await request(app)
        .get('/api/delivery-center/delivery-phase-templates?stage=pre_poc')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      for (const t of res.body.data.richTexts) {
        expect(t.stage).toBe('pre_poc');
      }
      for (const t of res.body.data.documents) {
        expect(t.stage).toBe('pre_poc');
      }
    });
  });

  describe('DELETE /api/delivery-center/delivery-phase/templates/rich-text/:id', () => {
    test('should delete unused rich text template', async () => {
      // Create one to delete
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'maintenance', title: 'Delete Me', sort_order: 99, is_required: false });

      const templateId = create.body.data.id;

      const res = await request(app)
        .delete(`/api/delivery-center/delivery-phase/templates/rich-text/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('deleted', true);
    });

    test('should return 409 when template is in use', async () => {
      // Create template
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'In Use Template', sort_order: 88, is_required: true });

      const templateId = create.body.data.id;

      // Use it (create output with template_id)
      await pool.query(
        `INSERT INTO project_delivery_phase_outputs (tenant_id, project_id, stage, output_key, content_text, template_id, is_from_template, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [testTenantId, testProjectId, 'pre_poc', `rich_text_${templateId}`, 'content', templateId, true]
      );

      // Try to delete
      const res = await request(app)
        .delete(`/api/delivery-center/delivery-phase/templates/rich-text/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('TEMPLATE_IN_USE');

      // Cleanup
      await pool.query('DELETE FROM project_delivery_phase_outputs WHERE template_id = ?', [templateId]);
    });
  });

  // ============================================================
  // Document Template CRUD
  // ============================================================
  describe('POST /api/delivery-center/delivery-phase/templates/document', () => {
    test('should create a document template', async () => {
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          stage: 'poc',
          title: 'POC 技术方案',
          sort_order: 5,
          is_required: true,
          allowed_extensions: 'pdf,docx',
          max_file_count: 5
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('title', 'POC 技术方案');
      expect(res.body.data).toHaveProperty('allowed_extensions', 'pdf,docx');
      expect(res.body.data).toHaveProperty('max_file_count', 5);
      _docTemplateId = res.body.data.id;
    });

    test('should return 400 for invalid extension', async () => {
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          stage: 'poc',
          title: 'Bad Extension Doc',
          sort_order: 6,
          allowed_extensions: 'exe,bat'
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('INVALID_EXTENSION');
    });
  });

  describe('PUT /api/delivery-center/delivery-phase/templates/document/:id', () => {
    test('should update document template', async () => {
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'Doc To Update', sort_order: 30, is_required: false, allowed_extensions: 'pdf', max_file_count: 3 });

      const templateId = create.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/delivery-phase/templates/document/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ title: 'Updated Doc Title', max_file_count: 8 });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('title', 'Updated Doc Title');
      expect(res.body.data).toHaveProperty('max_file_count', 8);
    });
  });

  describe('DELETE /api/delivery-center/delivery-phase/templates/document/:id', () => {
    test('should delete unused document template', async () => {
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_prod', title: 'Doc To Delete', sort_order: 77, is_required: false });

      const templateId = create.body.data.id;

      const res = await request(app)
        .delete(`/api/delivery-center/delivery-phase/templates/document/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('deleted', true);
    });
  });

  // ============================================================
  // Stage Output with template_id
  // ============================================================
  describe('PUT /api/delivery-center/delivery-process/:projectId/output (with template_id)', () => {
    test('should update output with template_id', async () => {
      // First create a rich text template
      const tpl = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Output Test Template', sort_order: 50, is_required: false });

      const tplId = tpl.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', template_id: tplId, content: '# POC Summary\n\nTest content' });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('success', true);
    });

    test('should return ARTIFACT_LOCKED when updating locked stage output', async () => {
      // First create output with template_id at current stage
      const tpl = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Locked Output Test', sort_order: 51, is_required: false });

      const tplId = tpl.body.data.id;

      // Create the output
      await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', template_id: tplId, content: 'First content' });

      // Advance stage (from pre_poc to poc)
      await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      // Try to update the pre_poc output again (now locked)
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', template_id: tplId, content: 'New content' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('ARTIFACT_LOCKED');
    });
  });

  // ============================================================
  // Attachment Upload (no actual file, just controller validation)
  // ============================================================
  describe('POST /api/delivery-center/delivery-process/:projectId/attachments', () => {
    test('should return 400 when no file is provided', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .field('stage', 'poc')
        .field('template_id', String(_docTemplateId));

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('FILE_REQUIRED');
    });

    test('should return 400 for invalid stage', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', Buffer.from('%PDF-1.4 fake pdf'), 'test.pdf')
        .field('stage', 'invalid_stage');

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('INVALID_STAGE');
    });
  });

  // ============================================================
  // Stage Advance with Required Template Gate
  // ============================================================
  describe('POST /api/delivery-center/projects/:id/delivery-phase/advance (template gate)', () => {
    // Reset delivery phase state before each advance test to avoid test pollution
    beforeEach(async () => {
      // Clean up outputs, transitions
      await pool.query(
        'DELETE FROM project_delivery_phase_outputs WHERE project_id = ? AND tenant_id = ?',
        [testProjectId, testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_transitions WHERE project_id = ? AND tenant_id = ?',
        [testProjectId, testTenantId]
      );
      // Reset stage to pre_poc
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ?, pre_poc_entered_at = NOW(), poc_entered_at = NULL, pre_prod_entered_at = NULL, prod_entered_at = NULL WHERE project_id = ? AND tenant_id = ?',
        ['pre_poc', testProjectId, testTenantId]
      );
      // Clean up all templates for this tenant (advance tests create their own)
      await pool.query(
        'DELETE FROM project_delivery_phase_rich_text_templates WHERE tenant_id = ?',
        [testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_document_templates WHERE tenant_id = ?',
        [testTenantId]
      );
    });

    test('should return MISSING_REQUIRED_ARTIFACTS when required template has no output', async () => {
      // Create a required rich text template at pre_poc with no output

      // Create a required rich text template at pre_poc with no output
      const _tplResp = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Required POC Summary', sort_order: 60, is_required: true });

      // Try to advance from pre_poc -> poc without completing the required template
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('MISSING_REQUIRED_ARTIFACTS');
      expect(res.body).toHaveProperty('missing');
      expect(res.body.missing.length).toBeGreaterThan(0);
      expect(res.body.missing[0]).toHaveProperty('type', 'rich_text');
      expect(res.body.missing[0]).toHaveProperty('title', 'Required POC Summary');
    });

    test('should advance when all required templates are satisfied', async () => {
      // Reset to pre_poc
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ? WHERE project_id = ? AND tenant_id = ?',
        ['pre_poc', testProjectId, testTenantId]
      );

      // Create the required template output
      const tpl = await pool.query(
        'SELECT id FROM project_delivery_phase_rich_text_templates WHERE tenant_id = ? AND stage = ? AND title = ? LIMIT 1',
        [testTenantId, 'pre_poc', 'Required POC Summary']
      );
      const tplId = tpl[0][0]?.id;
      if (tplId) {
        await request(app)
          .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
          .set('x-user-id', String(testUserId))
          .set('x-tenant-id', testTenantId)
          .send({ stage: 'pre_poc', template_id: tplId, content: '# POC Summary\n\nCompleted!' });
      }

      // Now advance should succeed
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });

    test('should return INVALID_STAGE_DIRECTION when trying to go backwards', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'pre_poc' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('INVALID_STAGE_DIRECTION');
    });
  });

  // ============================================================
  // Delivery Phase Full Response
  // ============================================================
  describe('GET /api/delivery-center/projects/:id/delivery-phase', () => {
    test('should return full delivery phase with attachments', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('currentStage');
      expect(res.body.data.currentStage).toBe('pre_poc'); // Initial stage from setup
      expect(res.body.data).toHaveProperty('stages');
      expect(res.body.data).toHaveProperty('outputs');
      expect(res.body.data).toHaveProperty('checklists');
      expect(res.body.data).toHaveProperty('transitions');
    });

    test('should export delivery phase as markdown', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase/export?format=markdown`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/markdown/);
      expect(res.text).toContain('# Delivery Phase Export');
      expect(res.text).toContain('Stage Summary');
    });

    test('should return 400 for unsupported format', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase/export?format=pdf`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('UNSUPPORTED_FORMAT');
    });
  });

  // ============================================================
  // Delete Attachment
  // ============================================================
  describe('DELETE /api/delivery-center/delivery-process/:projectId/attachments/:attachmentId', () => {
    test('should return 404 for non-existent attachment', async () => {
      const res = await request(app)
        .delete(`/api/delivery-center/delivery-process/${testProjectId}/attachments/999999`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('ATTACHMENT_NOT_FOUND');
    });
  });

  // ============================================================
  // Document Template Update with Invalid Extension
  // ============================================================
  describe('PUT /api/delivery-center/delivery-phase/templates/document/:id (extension validation)', () => {
    test('should return 400 when updating allowed_extensions to invalid value', async () => {
      const create = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'Ext Test Doc', sort_order: 40, is_required: false, allowed_extensions: 'pdf' });

      const templateId = create.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/delivery-phase/templates/document/${templateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ allowed_extensions: 'exe,bat,shell' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('INVALID_EXTENSION');
    });
  });

  // ============================================================
  // File Upload Security Tests
  // ============================================================
  describe('POST /api/delivery-center/delivery-process/:projectId/attachments (file validation)', () => {
    test('should return 400 when file exceeds 50MB size limit', async () => {
      // Create a buffer larger than 50MB
      const largeBuffer = Buffer.alloc(51 * 1024 * 1024); // 51MB

      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', largeBuffer, 'large.pdf')
        .field('stage', 'poc');

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('FILE_TOO_LARGE: maximum 50MB');
    });

    test('should return 400 when file magic bytes do not match extension', async () => {
      // Create a text file but name it as .pdf
      const textContent = Buffer.from('This is just plain text, not a PDF');
      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', textContent, 'fake.pdf')
        .field('stage', 'poc');

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('INVALID_FILE_CONTENT: file content does not match extension');
    });

    test('should successfully upload a valid PDF file', async () => {
      // Create a valid PDF header (%PDF-1.4)
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF');

      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', validPdf, 'valid.pdf')
        .field('stage', 'poc');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('name');
    });

    test('should successfully upload a markdown file', async () => {
      const mdContent = Buffer.from('# Markdown Content\n\nThis is a test markdown file.');

      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', mdContent, 'readme.md')
        .field('stage', 'poc');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('name');
    });
  });

  // ============================================================
  // Cross-Tenant Isolation Tests
  // ============================================================
  describe('Cross-tenant isolation', () => {
    let otherTenantId;
    let otherUserId;
    let otherProjectId;

    beforeAll(async () => {
      // Create another tenant and user for cross-tenant testing
      otherTenantId = `test-other-tenant-${TS}`;

      await pool.query('DELETE FROM tenants WHERE id = ?', [otherTenantId]);

      await pool.query(
        'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
        [otherTenantId, `Other Tenant ${TS}`, `other-tenant-${TS}`, 'placeholder_key_shard_1']
      );

      const [userResult] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
        [`Other User ${TS}`, `other_${testEmail}`, 'hash', '[]', otherTenantId]
      );
      otherUserId = userResult.insertId;

      const [custResult] = await pool.query(
        'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
        [`Other Customer ${TS}`, otherTenantId]
      );

      const [projResult] = await pool.query(
        `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [otherTenantId, custResult.insertId, `Other Project ${TS}`, 'In Progress', 'Not Started', JSON.stringify([])]
      );
      otherProjectId = projResult.insertId;

      await pool.query(
        `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
         VALUES (?, ?, ?, NOW(), NOW())`,
        [otherTenantId, otherProjectId, 'pre_poc']
      );
    });

    afterAll(async () => {
      await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [otherTenantId]);
      await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [otherTenantId]);
      await pool.query('DELETE FROM customers WHERE tenant_id = ?', [otherTenantId]);
      await pool.query('DELETE FROM users WHERE email = ?', [`other_${testEmail}`]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [otherTenantId]);
    });

    test('tenant A cannot access tenant B templates', async () => {
      // Create template in tenant A
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Tenant A Template', sort_order: 100, is_required: false });

      expect(res.status).toBe(200);
      const templateId = res.body.data.id;

      // Try to update the template using tenant B's credentials
      const updateRes = await request(app)
        .put(`/api/delivery-center/delivery-phase/templates/rich-text/${templateId}`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId)
        .send({ title: 'Hijacked Title' });

      // Should not find the template (returns 404 because template belongs to different tenant)
      expect(updateRes.status).toBe(404);
    });

    test('tenant B cannot delete tenant A templates', async () => {
      // Create template in tenant A
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/rich-text')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Tenant A Template To Delete', sort_order: 101, is_required: false });

      expect(res.status).toBe(200);
      const templateId = res.body.data.id;

      // Try to delete the template using tenant B's credentials
      const deleteRes = await request(app)
        .delete(`/api/delivery-center/delivery-phase/templates/rich-text/${templateId}`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId);

      // Should not find the template (returns 404)
      expect(deleteRes.status).toBe(404);
    });

    test('cannot use template_id from another tenant for attachment', async () => {
      // Create template in tenant A
      const res = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'Tenant A Doc Template', sort_order: 102, is_required: false });

      expect(res.status).toBe(200);
      const templateId = res.body.data.id;

      // Create a valid PDF
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

      // Try to upload attachment to tenant B's project using tenant A's template_id
      const uploadRes = await request(app)
        .post(`/api/delivery-center/delivery-process/${otherProjectId}/attachments`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId)
        .attach('file', validPdf, 'test.pdf')
        .field('stage', 'poc')
        .field('template_id', String(templateId)); // Template from different tenant

      // Should fail because template_id belongs to different tenant
      expect(uploadRes.status).toBe(400);
      expect(uploadRes.body.message).toBe('TEMPLATE_NOT_FOUND');
    });

    test('tenant A cannot access tenant B delivery phase', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${otherProjectId}/delivery-phase`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      // Should not find or forbidden
      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Required Document Template Blocking Advance
  // ============================================================
  describe('POST /api/delivery-center/projects/:id/delivery-phase/advance (document template requirement)', () => {
    beforeEach(async () => {
      // Reset to pre_poc
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ? WHERE project_id = ? AND tenant_id = ?',
        ['pre_poc', testProjectId, testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_outputs WHERE project_id = ? AND tenant_id = ?',
        [testProjectId, testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_attachments WHERE project_id = ? AND tenant_id = ?',
        [testProjectId, testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_transitions WHERE project_id = ? AND tenant_id = ?',
        [testProjectId, testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_rich_text_templates WHERE tenant_id = ?',
        [testTenantId]
      );
      await pool.query(
        'DELETE FROM project_delivery_phase_document_templates WHERE tenant_id = ?',
        [testTenantId]
      );
    });

    test('should block advance when required document template has no attachment', async () => {
      // Create a required document template at pre_poc
      const createRes = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Required Tech Spec', sort_order: 70, is_required: true });

      expect(createRes.status).toBe(200);

      // Try to advance without uploading any document
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('MISSING_REQUIRED_ARTIFACTS');
      expect(res.body.missing).toContainEqual(
        expect.objectContaining({ type: 'document', title: 'Required Tech Spec' })
      );
    });

    test('should advance when required document template has attachment', async () => {
      // Create a required document template
      const createRes = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Required Tech Spec To Upload', sort_order: 71, is_required: true });

      const templateId = createRes.body.data.id;

      // Upload a valid PDF attachment
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
      await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', validPdf, 'tech_spec.pdf')
        .field('stage', 'pre_poc')
        .field('template_id', String(templateId));

      // Now advance should succeed
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      expect(res.status).toBe(200);
    });

    test('should return INVALID_STAGE when advancing to non-existent stage', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'nonexistent_stage' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('INVALID_STAGE');
    });
  });

  // ============================================================
  // Markdown Export with Stage Filter
  // ============================================================
  describe('GET /api/delivery-center/projects/:id/delivery-phase/export (stage filter)', () => {
    test('should export only specific stage when stage filter is provided', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase/export?format=markdown&stage=pre_poc`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/markdown/);
      expect(res.text).toContain('# Delivery Phase Export');
      expect(res.text).toContain('Pre-POC');
    });

    test('should return 404 when project does not exist', async () => {
      const res = await request(app)
        .get('/api/delivery-center/projects/999999/delivery-phase/export?format=markdown')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Attachment Lock Protection
  // ============================================================
  describe('POST /api/delivery-center/delivery-process/:projectId/attachments (lock protection)', () => {
    test('should return ARTIFACT_LOCKED when uploading to a locked stage', async () => {
      // First advance to poc stage
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ? WHERE project_id = ? AND tenant_id = ?',
        ['poc', testProjectId, testTenantId]
      );

      // Create document template at pre_poc (now locked)
      const createRes = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'pre_poc', title: 'Pre-POC Locked Doc', sort_order: 80, is_required: false });

      const templateId = createRes.body.data.id;

      // Try to upload to pre_poc (locked)
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\nendobj\n%%EOF');
      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', validPdf, 'locked.pdf')
        .field('stage', 'pre_poc')
        .field('template_id', String(templateId));

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('ARTIFACT_LOCKED');
    });

    test('should return ATTACHMENT_NOT_FOUND when deleting non-existent attachment', async () => {
      const res = await request(app)
        .delete(`/api/delivery-center/delivery-process/${testProjectId}/attachments/888888`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('ATTACHMENT_NOT_FOUND');
    });
  });

  // ============================================================
  // Max File Count Limit
  // ============================================================
  describe('POST /api/delivery-center/delivery-process/:projectId/attachments (max file count)', () => {
    beforeEach(async () => {
      // Reset stage to poc
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ? WHERE project_id = ? AND tenant_id = ?',
        ['poc', testProjectId, testTenantId]
      );
    });

    test('should return MAX_FILE_COUNT_EXCEEDED when uploading more than max_file_count', async () => {
      // Create a document template with max_file_count = 1
      const createRes = await request(app)
        .post('/api/delivery-center/delivery-phase/templates/document')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', title: 'Single File Template', sort_order: 90, is_required: false, max_file_count: 1 });

      const templateId = createRes.body.data.id;

      // Upload first file
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\nendobj\n%%EOF');
      await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', validPdf, 'first.pdf')
        .field('stage', 'poc')
        .field('template_id', String(templateId));

      // Try to upload second file
      const res = await request(app)
        .post(`/api/delivery-center/delivery-process/${testProjectId}/attachments`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .attach('file', validPdf, 'second.pdf')
        .field('stage', 'poc')
        .field('template_id', String(templateId));

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('MAX_FILE_COUNT_EXCEEDED');
    });
  });
});
