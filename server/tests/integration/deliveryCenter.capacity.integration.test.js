/**
 * Integration tests for Delivery Center Capacity Evaluation API
 * Tests: /delivery-center/capacity/templates + /delivery-center/capacity/evaluate
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npx jest server/tests/integration/deliveryCenter.capacity.integration.test.js
 */

import request from 'supertest';
import { jest } from '@jest/globals';

jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Center Capacity Evaluation API Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let testTemplateCode;

  beforeAll(async () => {
    // Create test tenant first
    const tenantSlug = 'test-dc-cap-tenant-' + Date.now();
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [tenantSlug, 'DC Capacity Test Tenant', tenantSlug, 'key_shard_1_placeholder']
    );
    testTenantId = tenantSlug;

    // Query an existing template for evaluate tests
    const [templateRows] = await pool.query(
      'SELECT code FROM cap_evaluation_templates WHERE is_enabled = 1 LIMIT 1'
    );
    testTemplateCode = templateRows[0]?.code || null;

    // Create test user WITH tenant_id to satisfy requireTenantContext
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['DC Capacity Test User', 'dc_cap_test@example.com', 'hash', '[]', tenantSlug]
    );
    testUserId = userResult.insertId;
  });

  afterAll(async () => {
    if (testTenantId) {
      await pool.query('DELETE FROM resource_types WHERE tenant_id = ?', [testTenantId]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [testTenantId]);
    }
    if (testUserId) {
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
  });

  // ============================================================
  // GET /api/delivery-center/capacity/templates
  // ============================================================
  describe('GET /api/delivery-center/capacity/templates', () => {
    test('should return 403 without user header', async () => {
      const res = await request(app)
        .get('/api/delivery-center/capacity/templates');
      expect(res.status).toBe(403);
    });

    test('should return capacity templates', async () => {
      const res = await request(app)
        .get('/api/delivery-center/capacity/templates')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body).toHaveProperty('data');
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  // ============================================================
  // POST /api/delivery-center/capacity/evaluate
  // ============================================================
  describe('POST /api/delivery-center/capacity/evaluate', () => {
    test('should return 403 without user header', async () => {
      const res = await request(app)
        .post('/api/delivery-center/capacity/evaluate')
        .send({});
      expect(res.status).toBe(403);
    });

    test('should evaluate POC input', async () => {
      if (!testTemplateCode) return;
      const res = await request(app)
        .post('/api/delivery-center/capacity/evaluate')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          templateCode: testTemplateCode,
          input: { isPoc: true }
        });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('groups');
      expect(res.body.data).toHaveProperty('meta');
      // POC should return POC standard config
      const pocGroup = res.body.data.groups.find((g) => g.id === 'poc');
      expect(pocGroup).toBeDefined();
    });

    test('should evaluate with userCount', async () => {
      if (!testTemplateCode) return;
      const res = await request(app)
        .post('/api/delivery-center/capacity/evaluate')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          templateCode: testTemplateCode,
          input: {
            isPoc: false,
            userCount: 1000,
            choices: {
              deploy_mode: 'aliyun_hosted',
              capacity_tier: 'multi_instances',
              middleware_mode: 'alicloud_hosted',
              storage_module: 'aliyun_oss',
              online_document: 'aliyun_imm',
              security_gateway: 'none',
              record_type: 'none'
            }
          }
        });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('groups');
      expect(res.body.data.meta).toHaveProperty('isPoc', false);
    });
  });
});
