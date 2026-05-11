/**
 * Integration tests for Delivery Center Deployment Template + ResourceType API
 * Tests: /delivery-center/resource-types/* + /delivery-center/deployment-templates/*
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npx jest server/tests/integration/deliveryCenter.deploymentTemplate.integration.test.js
 */

import request from 'supertest';
import { jest } from '@jest/globals';

jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Center Deployment Template API Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let createdResourceTypeId;
  let createdTemplateId;

  beforeAll(async () => {
    // Create test tenant first
    const tenantSlug = 'test-dc-tmpl-tenant-' + Date.now();
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [tenantSlug, 'DC Template Test Tenant', tenantSlug, 'key_shard_1_placeholder']
    );
    testTenantId = tenantSlug;

    // Create test user WITH tenant_id to satisfy requireTenantContext
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['DC Template Test User', 'dc_tmpl_test@example.com', 'hash', '[]', tenantSlug]
    );
    testUserId = userResult.insertId;
  });

  afterAll(async () => {
    if (createdTemplateId) {
      await pool.query('DELETE FROM deployment_checklist_templates WHERE id = ?', [createdTemplateId]);
    }
    if (createdResourceTypeId) {
      await pool.query('DELETE FROM resource_types WHERE id = ?', [createdResourceTypeId]);
    }
    if (testTenantId) {
      await pool.query('DELETE FROM tenants WHERE id = ?', [testTenantId]);
      await pool.query('DELETE FROM resource_types WHERE tenant_id = ?', [testTenantId]);
    }
    if (testUserId) {
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
  });

  // ============================================================
  // ResourceType CRUD
  // ============================================================
  describe('ResourceType CRUD', () => {
    test('POST /api/delivery-center/resource-types should create a resource type', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          name: '测试资源类型',
          description: '测试描述',
          fields: [
            { name: '名称', type: 'text', required: true },
            { name: '规格', type: 'enum', enumValues: ['A', 'B'], required: true },
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id');
      createdResourceTypeId = res.body.data.id;
    });

    test('GET /api/delivery-center/resource-types should list resource types', async () => {
      const res = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('GET /api/delivery-center/resource-types/:id should return single resource type', async () => {
      if (!createdResourceTypeId) return;
      const res = await request(app)
        .get(`/api/delivery-center/resource-types/${createdResourceTypeId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id', createdResourceTypeId);
    });

    test('PUT /api/delivery-center/resource-types/:id should update resource type', async () => {
      if (!createdResourceTypeId) return;
      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${createdResourceTypeId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: '更新后的名称' });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', '更新后的名称');
    });

    test('DELETE /api/delivery-center/resource-types/:id should delete resource type', async () => {
      // Create a resource type first
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: '待删除类型', fields: [] });
      const idToDelete = createRes.body.data.id;

      const res = await request(app)
        .delete(`/api/delivery-center/resource-types/${idToDelete}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  // ============================================================
  // DeploymentTemplate CRUD
  // ============================================================
  describe('DeploymentTemplate CRUD', () => {
    test('POST /api/delivery-center/deployment-templates should create a template', async () => {
      const res = await request(app)
        .post('/api/delivery-center/deployment-templates')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          name: '测试模板',
          environment: 'PRE',
          user_range: '≤100',
          middleware: 'MySQL',
          modules: [
            {
              moduleKey: 'service-topology',
              resourceItems: [],
              description: '服务拓扑说明'
            },
            {
              moduleKey: 'server-resources',
              resourceItems: [],
              description: ''
            }
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('modules');
      createdTemplateId = res.body.data.id;
    });

    test('GET /api/delivery-center/deployment-templates should list templates', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('GET /api/delivery-center/deployment-templates should filter by environment', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates?environment=PRE')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('PUT /api/delivery-center/deployment-templates/:id should update template', async () => {
      if (!createdTemplateId) return;
      const res = await request(app)
        .put(`/api/delivery-center/deployment-templates/${createdTemplateId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: '更新后的模板名称' });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', '更新后的模板名称');
    });

    test('POST /api/delivery-center/deployment-templates/:id/duplicate should duplicate template', async () => {
      if (!createdTemplateId) return;
      const res = await request(app)
        .post(`/api/delivery-center/deployment-templates/${createdTemplateId}/duplicate`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name');
      expect(res.body.data.name).toContain('Copy');
      // Clean up duplicated template
      const dupId = res.body.data.id;
      if (dupId) await pool.query('DELETE FROM deployment_checklist_templates WHERE id = ?', [dupId]);
    });
  });
});
