/**
 * Integration tests for Delivery Center API
 * Tests the full API -> Controller -> Database chain
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true node --test tests/integration/deliveryCenterApi.test.js
 */

import { jest } from '@jest/globals';
import request from 'supertest';

// Mock external services that shouldn't affect core logic
jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Center API Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let testProjectId;
  let testCustomerId;
  let testProductLineId;

  beforeAll(async () => {
    // Clean up test data
    await pool.query('DELETE FROM license_records WHERE customer_name LIKE ?', ['%DeliveryCenterTest%']);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['%DeliveryCenterTest%']);
    await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%DCTestPL%']);
    await pool.query('DELETE FROM users WHERE email = ?', ['dc_test@example.com']);

    // Create test tenant FIRST
    const tenantSlug = 'test-dc-tenant-' + Date.now();
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [tenantSlug, 'DC Test Tenant', tenantSlug, 'key_shard_1_placeholder']
    );
    testTenantId = tenantSlug;

    // Create test user WITH tenant_id
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['DC Test User', 'dc_test@example.com', 'hash', '[]', tenantSlug]
    );
    testUserId = userResult.insertId;

    // Create test product line
    const productLineId = 'dc-test-pl-' + Date.now();
    await pool.query(
      'INSERT INTO product_lines (id, name, tenant_id, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [productLineId, 'DCTestPL ProductLine', tenantSlug]
    );
    testProductLineId = productLineId;

    // Create test customer
    const [custResult] = await pool.query(
      'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      ['DeliveryCenterTest Customer', testTenantId]
    );
    testCustomerId = custResult.insertId;

    // Create test project (sales_project table)
    const [projResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [testTenantId, testCustomerId, 'DC Test Project', 'In Progress', 'Delivering', JSON.stringify([testProductLineId])]
    );
    testProjectId = projResult.insertId;

    // Create project delivery phase
    await pool.query(
      `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [testTenantId, testProjectId, 'poc']
    );

    // Create test license - first create resource version, then license record
    const resourceVersionId = 'test-rv-' + Date.now();
    await pool.query(
      `INSERT INTO license_resource_versions (id, tenant_id, version, is_active, created_at)
       VALUES (?, ?, ?, 1, NOW())`,
      [resourceVersionId, testTenantId, '1.0.0']
    );
    const licenseId = 'test-license-' + Date.now();
    await pool.query(
      `INSERT INTO license_records (id, tenant_id, customer_name, status, valid_until, resource_version_id, created_at)
       VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY), ?, NOW())`,
      [licenseId, testTenantId, 'DeliveryCenterTest Customer', 'Expiring', resourceVersionId]
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM license_records WHERE customer_name LIKE ?', ['%DeliveryCenterTest%']);
    await pool.query('DELETE FROM license_resource_versions WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['%DeliveryCenterTest%']);
    await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%DCTestPL%']);
    await pool.query('DELETE FROM users WHERE email = ?', ['dc_test@example.com']);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // GET /api/delivery-center/dashboard
  // ============================================================
  describe('GET /api/delivery-center/dashboard', () => {
    test('should return dashboard stats', async () => {
      const res = await request(app)
        .get('/api/delivery-center/dashboard')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      // Note: data may be null for fresh tenants with no cached stats
      if (res.body.data) {
        expect(res.body.data).toMatchObject({
          poc_in_progress: expect.any(Number),
          delivering: expect.any(Number),
          completed: expect.any(Number)
        });
      }
    });

    test('should return 403 without user header', async () => {
      const res = await request(app)
        .get('/api/delivery-center/dashboard');

      expect(res.status).toBe(403);
    });

    test('should filter by product_line_id', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/dashboard?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // GET /api/delivery-center/pending-items
  // ============================================================
  describe('GET /api/delivery-center/pending-items', () => {
    test('should return pending items', async () => {
      const res = await request(app)
        .get('/api/delivery-center/pending-items')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('pendingChecklists');
      expect(res.body.data).toHaveProperty('expiringLicenses');
    });

    test('should filter by product_line_id', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/pending-items?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // GET /api/delivery-center/licenses
  // ============================================================
  describe('GET /api/delivery-center/licenses', () => {
    test('should return licenses', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should filter by product_line_id', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });

    test('should filter by project_id', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses?project_id=${testProjectId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // GET /api/delivery-center/deployment-templates
  // ============================================================
  describe('GET /api/delivery-center/deployment-templates', () => {
    test('should return deployment templates', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should filter by environment', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates?environment=PRE')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // PUT /api/delivery-center/projects/:projectId/stage
  // ============================================================
  describe('PUT /api/delivery-center/projects/:projectId/stage', () => {
    test('should update delivery stage', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'prod' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);

      // Verify in database
      const [rows] = await pool.query(
        'SELECT current_stage FROM project_delivery_phase WHERE project_id = ?',
        [testProjectId]
      );
      expect(rows[0].current_stage).toBe('prod');
    });

    test('should reject invalid stage', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'invalid_stage' });

      expect(res.status).toBe(400);
    });

    test('should return 404 for non-existent project', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/99999/stage?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'prod' });

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // POST /api/delivery-center/dashboard/sync
  // ============================================================
  describe('POST /api/delivery-center/dashboard/sync', () => {
    test('should sync stats', async () => {
      const res = await request(app)
        .post('/api/delivery-center/dashboard/sync')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('poc_in_progress');
    });
  });

  // ============================================================
  // POST /api/delivery-center/acceptance-records
  // ============================================================
  describe('POST /api/delivery-center/acceptance-records', () => {
    test('should create acceptance record', async () => {
      const recordData = {
        project_id: testProjectId,
        acceptance_type: 'poc_final',
        title: 'Test Acceptance',
        content: 'Test content',
        product_line_id: testProductLineId
      };

      const res = await request(app)
        .post('/api/delivery-center/acceptance-records')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(recordData);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id');
    });

    test('should return 404 for non-existent project', async () => {
      const res = await request(app)
        .post('/api/delivery-center/acceptance-records')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          project_id: 99999,
          acceptance_type: 'poc_final',
          title: 'Test',
          product_line_id: testProductLineId
        });

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // GET /api/delivery-center/projects/:projectId/acceptance-records
  // ============================================================
  describe('GET /api/delivery-center/projects/:projectId/acceptance-records', () => {
    test('should return acceptance records', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/acceptance-records?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should return 404 for non-existent project', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/99999/acceptance-records?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // POST /api/delivery-center/capacity/apply-to-deployment
  // ============================================================
  describe('POST /api/delivery-center/capacity/apply-to-deployment', () => {
    test('should return 404 for non-existent snapshot', async () => {
      const res = await request(app)
        .post('/api/delivery-center/capacity/apply-to-deployment')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          snapshot_id: 99999,
          target_project_id: testProjectId,
          product_line_id: testProductLineId
        });

      // Snapshot doesn't exist, should return 404
      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // GET /api/delivery-center/projects/:projectId/delivery-phase
  // ============================================================
  describe('GET /api/delivery-center/projects/:projectId/delivery-phase', () => {
    beforeEach(async () => {
      // Reset stage to 'poc' before each test since other tests may have modified it
      await pool.query(
        'UPDATE project_delivery_phase SET current_stage = ? WHERE project_id = ?',
        ['poc', testProjectId]
      );
    });

    test('should return delivery phase data', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/delivery-phase`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('currentStage');
      expect(res.body.data).toHaveProperty('stages');
      expect(res.body.data).toHaveProperty('outputs');
      expect(res.body.data).toHaveProperty('checklists');
      expect(res.body.data).toHaveProperty('transitions');
    });

    test('should return 404 for non-existent project', async () => {
      const res = await request(app)
        .get('/api/delivery-center/projects/99999/delivery-phase')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // PUT /api/delivery-center/projects/:projectId/delivery-phase/output
  // ============================================================
  describe('PUT /api/delivery-center/projects/:projectId/delivery-phase/output', () => {
    test('should update stage output', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', content: '# Test Output\n\nTest content' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('success', true);
    });

    test('should return 400 for missing stage or content', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc' }); // missing content

      expect(res.status).toBe(400);
    });

    test('should return 500 for invalid stage', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'invalid_stage', content: 'test' });

      expect(res.status).toBe(500);
    });

    test('should return 500 for non-existent project', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/99999/delivery-phase/output`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', content: 'test' });

      expect(res.status).toBe(500);
    });
  });

  // ============================================================
  // PUT /api/delivery-center/projects/:projectId/delivery-phase/checklist
  // ============================================================
  describe('PUT /api/delivery-center/projects/:projectId/delivery-phase/checklist', () => {
    test('should update stage checklist', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/checklist`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc', items: [{ text: 'New checklist item', completed: false, isRequired: true }] });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('success', true);
    });

    test('should return 400 for missing stage or items', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/delivery-phase/checklist`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ stage: 'poc' }); // missing items

      expect(res.status).toBe(400);
    });
  });

  // ============================================================
  // POST /api/delivery-center/projects/:projectId/delivery-phase/advance
  // ============================================================
  describe('POST /api/delivery-center/projects/:projectId/delivery-phase/advance', () => {
    test('should advance to next stage', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'pre_prod' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('currentStage', 'pre_prod');
    });

    test('should return 400 for missing toStage', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({});

      expect(res.status).toBe(400);
    });

    test('should return 400 for invalid stage direction', async () => {
      // Current stage is pre_prod, trying to go back to poc should fail
      const res = await request(app)
        .post(`/api/delivery-center/projects/${testProjectId}/delivery-phase/advance`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ toStage: 'poc' });

      expect(res.status).toBe(400);
    });
  });
});
