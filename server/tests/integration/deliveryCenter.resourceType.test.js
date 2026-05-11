/**
 * Integration tests for Delivery Center ResourceType API
 * Tests: /delivery-center/resource-types/*
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npx jest server/tests/integration/deliveryCenter.resourceType.test.js --coverage
 */

import request from 'supertest';
import { jest } from '@jest/globals';

jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Delivery Center ResourceType API Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let otherTenantId;
  let otherUserId;
  let testResourceTypeId;
  let testSystemResourceTypeId;

  beforeAll(async () => {
    // Create test tenant
    testTenantId = 'test-rt-tenant-' + Date.now();
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [testTenantId, 'RT Test Tenant', testTenantId, '0'.repeat(64)]
    );

    // Create test user
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['RT Test User', 'rt_test@example.com', 'hash', '[]', testTenantId]
    );
    testUserId = userResult.insertId;

    // Create other tenant for isolation tests
    otherTenantId = 'test-rt-other-tenant-' + Date.now();
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [otherTenantId, 'RT Other Tenant', otherTenantId, '0'.repeat(64)]
    );

    // Create user for other tenant
    const [otherUserResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['RT Other User', 'rt_other_test@example.com', 'hash', '[]', otherTenantId]
    );
    otherUserId = otherUserResult.insertId;

    // Create a system resource type for delete protection tests
    const [sysResult] = await pool.query(
      `INSERT INTO resource_types (id, name, description, fields, is_system, tenant_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      ['sys-rt-' + Date.now(), 'SystemResourceType', 'System type', '[]', true, testTenantId]
    );
    testSystemResourceTypeId = sysResult.insertId;
  });

  afterAll(async () => {
    // Clean up resource types
    if (testResourceTypeId) {
      await pool.query('DELETE FROM resource_types WHERE id = ?', [testResourceTypeId]);
    }
    if (testSystemResourceTypeId) {
      await pool.query('DELETE FROM resource_types WHERE id = ?', [testSystemResourceTypeId]);
    }
    await pool.query('DELETE FROM resource_types WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM resource_types WHERE tenant_id = ?', [otherTenantId]);
    await pool.query('DELETE FROM users WHERE id IN (?, ?)', [testUserId, otherUserId]);
    await pool.query('DELETE FROM tenants WHERE id IN (?, ?)', [testTenantId, otherTenantId]);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // createResourceType Tests
  // ============================================================
  describe('createResourceType', () => {
    test('should create a resource type with all fields', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          name: 'TestResourceType',
          description: 'Test description',
          fields: [
            { name: 'field1', type: 'text', required: true },
            { name: 'field2', type: 'enum', enumValues: ['A', 'B'], required: false },
          ]
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('name', 'TestResourceType');
      expect(res.body.data).toHaveProperty('description', 'Test description');
      expect(res.body.data).toHaveProperty('tenant_id', testTenantId);
      expect(res.body.data).toHaveProperty('is_system', false);
      expect(Array.isArray(res.body.data.fields)).toBe(true);
      expect(res.body.data.fields).toHaveLength(2);
      testResourceTypeId = res.body.data.id;
    });

    test('should create a resource type with minimal fields', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'MinimalResourceType' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', 'MinimalResourceType');
      expect(res.body.data.description).toBeNull();
      expect(res.body.data.fields).toEqual([]);
    });

    test('should reject create without name', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ description: 'No name' });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('code', 400);
      expect(res.body.message).toContain('name');
    });

    test('should handle missing tenant - BUG: currently accepts without error', async () => {
      // BUG: The API does not validate tenant presence and creates with null tenant_id
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .send({ name: 'NoTenantType' });

      // Current behavior: returns 200 (BUG - should return 400)
      expect(res.status).toBe(200);
      // Note: This creates a record with tenant_id = null, which may cause issues
    });

    test('should allow duplicate names across different tenants', async () => {
      // Create in tenant 1
      const res1 = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'CrossTenantName' });

      expect(res1.status).toBe(200);

      // Create same name in tenant 2 - should succeed (no unique constraint on name alone)
      const res2 = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId)
        .send({ name: 'CrossTenantName' });

      expect(res2.status).toBe(200);
      expect(res2.body.data).toHaveProperty('name', 'CrossTenantName');
      expect(res2.body.data.tenant_id).toBe(otherTenantId);
    });

    test('should handle database errors gracefully on create', async () => {
      // Test with invalid data that might cause DB error
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: '' }); // Empty name might cause issues

      // Either 400 or 500 depending on DB constraint
      expect([400, 500]).toContain(res.status);
    });
  });

  // ============================================================
  // listResourceTypes Tests
  // ============================================================
  describe('listResourceTypes', () => {
    test('should list all resource types for tenant', async () => {
      const res = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should only return resources for the authenticated tenant', async () => {
      // Create a resource type in tenant 1
      await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'Tenant1Type' });

      // Create a resource type in tenant 2
      await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId)
        .send({ name: 'Tenant2Type' });

      // List tenant 1's types
      const res1 = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res1.status).toBe(200);
      const tenant1Types = res1.body.data;
      for (const rt of tenant1Types) {
        expect(rt.tenant_id).toBe(testTenantId);
      }

      // List tenant 2's types
      const res2 = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId);

      expect(res2.status).toBe(200);
      const tenant2Types = res2.body.data;
      for (const rt of tenant2Types) {
        expect(rt.tenant_id).toBe(otherTenantId);
      }
    });

    test('should handle list with no resource types', async () => {
      // Use a fresh tenant with no resource types
      const emptyTenantId = 'test-rt-empty-' + Date.now();
      await pool.query(
        'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
        [emptyTenantId, 'Empty Tenant', emptyTenantId, '0'.repeat(64)]
      );
      const [emptyUserResult] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
        ['Empty User', 'empty_' + Date.now() + '@example.com', 'hash', '[]', emptyTenantId]
      );
      const emptyUserId = emptyUserResult.insertId;

      const res = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(emptyUserId))
        .set('x-tenant-id', emptyTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data).toHaveLength(0);

      // Cleanup
      await pool.query('DELETE FROM users WHERE id = ?', [emptyUserId]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [emptyTenantId]);
    });

    test('should return sorted by created_at ascending', async () => {
      const res = await request(app)
        .get('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      const types = res.body.data;
      if (types.length > 1) {
        for (let i = 1; i < types.length; i++) {
          const prev = new Date(types[i - 1].created_at);
          const curr = new Date(types[i].created_at);
          expect(curr.getTime()).toBeGreaterThanOrEqual(prev.getTime());
        }
      }
    });
  });

  // ============================================================
  // getOne Tests
  // ============================================================
  describe('getOne', () => {
    test('should get a single resource type by id', async () => {
      // First create one
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'GetOneTestType', fields: [] });

      const id = createRes.body.data.id;

      const res = await request(app)
        .get(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('id', id);
      expect(res.body.data).toHaveProperty('name', 'GetOneTestType');
    });

    test('should return 404 for non-existent id', async () => {
      const res = await request(app)
        .get('/api/delivery-center/resource-types/non-existent-id-12345')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('code', 404);
    });

    test('should still return resource even if tenant does not match', async () => {
      // Note: The service.findOne does NOT check tenant_id (bug: tenantId param is ignored)
      // This test documents the current behavior
      if (!testResourceTypeId) return;

      const res = await request(app)
        .get(`/api/delivery-center/resource-types/${testResourceTypeId}`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId);

      // Current behavior: returns the resource even with wrong tenant
      // This is a finding - tenant isolation is not enforced in findOne
      expect(res.status).toBe(200);
    });
  });

  // ============================================================
  // updateResourceType Tests
  // ============================================================
  describe('updateResourceType', () => {
    test('should update name', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'UpdateNameTest', fields: [] });
      const id = createRes.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'UpdatedName' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', 'UpdatedName');

      // Cleanup
      await pool.query('DELETE FROM resource_types WHERE id = ?', [id]);
    });

    test('should update description', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'UpdateDescTest', description: 'Old desc', fields: [] });
      const id = createRes.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ description: 'New description' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('description', 'New description');

      // Cleanup
      await pool.query('DELETE FROM resource_types WHERE id = ?', [id]);
    });

    test('should update fields', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'UpdateFieldsTest', fields: [{ name: 'old', type: 'text' }] });
      const id = createRes.body.data.id;

      const newFields = [
        { name: 'newField1', type: 'text', required: true },
        { name: 'newField2', type: 'number', required: false },
      ];

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ fields: newFields });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data.fields).toEqual(newFields);

      // Cleanup
      await pool.query('DELETE FROM resource_types WHERE id = ?', [id]);
    });

    test('should update multiple fields at once', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'UpdateMultiTest', fields: [] });
      const id = createRes.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          name: 'MultiUpdated',
          description: 'Multi update desc',
          fields: [{ name: 'only', type: 'text' }]
        });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('name', 'MultiUpdated');
      expect(res.body.data).toHaveProperty('description', 'Multi update desc');
      expect(res.body.data.fields).toHaveLength(1);

      // Cleanup
      await pool.query('DELETE FROM resource_types WHERE id = ?', [id]);
    });

    test('should not update id', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'NoUpdateIdTest', fields: [] });
      const id = createRes.body.data.id;

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ id: ' tampered-id' });

      // id should not be updated (API ignores it in body)
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('id', id);

      // Cleanup
      await pool.query('DELETE FROM resource_types WHERE id = ?', [id]);
    });

    test('should return 500 for non-existent id', async () => {
      const res = await request(app)
        .put('/api/delivery-center/resource-types/non-existent-id-12345')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'NewName' });

      expect(res.status).toBe(500);
    });

    test('should not enforce tenant isolation on update', async () => {
      // Note: tenantId is passed but ignored in service.update (bug)
      // This test documents current behavior
      if (!testResourceTypeId) return;

      const res = await request(app)
        .put(`/api/delivery-center/resource-types/${testResourceTypeId}`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId)
        .send({ name: 'CrossTenantUpdate' });

      // Current behavior: allows update from any tenant
      expect([200, 500]).toContain(res.status);
    });
  });

  // ============================================================
  // deleteResourceType Tests
  // ============================================================
  describe('deleteResourceType', () => {
    test('should delete a resource type', async () => {
      // Create a resource type to delete
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'ToBeDeleted', fields: [] });
      const id = createRes.body.data.id;

      const deleteRes = await request(app)
        .delete(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body).toHaveProperty('code', 0);
      expect(deleteRes.body.data).toHaveProperty('deleted', true);

      // Verify it's actually deleted
      const getRes = await request(app)
        .get(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(getRes.status).toBe(404);
    });

    test('should return 404 for non-existent id', async () => {
      const res = await request(app)
        .delete('/api/delivery-center/resource-types/non-existent-id-12345')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('code', 404);
      expect(res.body.message).toContain('not found');
    });

    test('should return 403 when deleting system resource type', async () => {
      if (!testSystemResourceTypeId) {
        // System type might not have been created, skip
        return;
      }

      const res = await request(app)
        .delete(`/api/delivery-center/resource-types/${testSystemResourceTypeId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(403);
      expect(res.body).toHaveProperty('code', 403);
      expect(res.body.message).toContain('Cannot delete system');
    });

    test('should handle cross-tenant deletion - CRITICAL BUG: allows deletion', async () => {
      // Create a resource type in tenant 1
      const createRes = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'CrossTenantDelete', fields: [] });
      const id = createRes.body.data.id;

      // Try to delete from tenant 2
      const deleteRes = await request(app)
        .delete(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(otherUserId))
        .set('x-tenant-id', otherTenantId);

      // CRITICAL SECURITY BUG: Cross-tenant deletion succeeds with 200!
      // The service.delete does NOT check tenant_id - any tenant can delete any resource by ID
      // Expected: 403 Forbidden or 404 Not Found
      // Actual: 200 OK with {deleted: true}
      expect(deleteRes.status).toBe(200); // This passes - confirming the bug

      // Verify the resource was actually deleted from tenant 1
      const getRes = await request(app)
        .get(`/api/delivery-center/resource-types/${id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);
      expect(getRes.status).toBe(404); // Confirms deletion actually happened

      // NOTE: No cleanup needed - resource was deleted
    });

    test('should return 500 for database errors on delete', async () => {
      // Try to delete with malformed ID that causes DB error
      const res = await request(app)
        .delete('/api/delivery-center/resource-types/invalid-id-chars')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      // Either 404 or 500 depending on DB behavior
      expect([404, 500]).toContain(res.status);
    });
  });

  // ============================================================
  // Error Handling Tests
  // ============================================================
  describe('Error Handling', () => {
    test('should handle malformed JSON', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .set('Content-Type', 'application/json')
        .send('{ invalid json }');

      expect(res.status).toBe(400);
    });

    test('should handle missing required middleware', async () => {
      // This tests that the app handles cases where expected middleware is missing
      const res = await request(app)
        .get('/api/delivery-center/resource-types');

      // Without tenant header, should return error
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });

  // ============================================================
  // Edge Cases
  // ============================================================
  describe('Edge Cases', () => {
    test('should handle very long name', async () => {
      const longName = 'A'.repeat(256);
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: longName });

      // Either succeeds with truncation or fails with validation error
      expect([200, 400, 500]).toContain(res.status);
    });

    test('should handle unicode in name and description', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({
          name: '测试资源类型名',
          description: '这是一个测试描述 with emoji 🎉'
        });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('name');
    });

    test('should handle empty fields array', async () => {
      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'EmptyFieldsTest', fields: [] });

      expect(res.status).toBe(200);
      expect(res.body.data.fields).toEqual([]);
    });

    test('should handle complex fields structure', async () => {
      const complexFields = [
        { name: 'textField', type: 'text', required: true },
        { name: 'numberField', type: 'number', required: false },
        { name: 'enumField', type: 'enum', enumValues: ['opt1', 'opt2', 'opt3'], required: true },
        { name: 'boolField', type: 'boolean', required: false },
        { name: 'nested', type: 'object', required: false }
      ];

      const res = await request(app)
        .post('/api/delivery-center/resource-types')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'ComplexFieldsTest', fields: complexFields });

      expect(res.status).toBe(200);
      expect(res.body.data.fields).toEqual(complexFields);
    });
  });
});
