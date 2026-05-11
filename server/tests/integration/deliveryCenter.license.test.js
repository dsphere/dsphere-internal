/**
 * License Management Integration Tests - User Perspective
 *
 * Tests the full user workflows for License Management in Delivery Center.
 * Covers: Certificates CRUD, Resources import, Presets CRUD, TXT import/export
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npm test -- --testPathPatterns="deliveryCenter.license"
 */

import { jest } from '@jest/globals';

// Mock external services that shouldn't affect core logic
jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;
const request = (await import('supertest')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('License Management - User Workflows', () => {
  let testUserId;
  let testTenantId;
  let testProjectId;
  let testCustomerId;
  let testProductLineId;
  let testLicenseId;
  let testResourceVersionId;

  // Test data - use fixed strings for IDs
  const TEST_CUSTOMER = 'LicenseTest Customer';
  const TEST_CUSTOMER_2 = 'LicenseTest Customer 2';
  const TEST_PRESET_NAME = 'Test Preset';
  const TEST_VERSION = 'v2.1.0';
  const TEST_TIMESTAMP = Date.now();
  const TEST_TENANT_ID = 'test-license-tenant-' + TEST_TIMESTAMP;
  const TEST_PL_ID = 'license-test-pl-' + TEST_TIMESTAMP;

  beforeAll(async () => {
    // Clean up any leftover test data first (from previous failed runs)
    // First, find and delete license_records that reference our test resource versions
    const [orphanRecords] = await pool.query(
      'SELECT id FROM license_records WHERE resource_version_id IN (SELECT id FROM license_resource_versions WHERE id LIKE ?)',
      ['lr-test-%']
    );
    if (orphanRecords.length > 0) {
      await pool.query('DELETE FROM license_records WHERE id IN (?)', [orphanRecords.map(r => r.id)]);
    }
    // Now safe to delete resource versions (including test versions like v3.0.0)
    await pool.query('DELETE FROM license_resource_versions WHERE id LIKE ? OR version = ?', ['lr-test-%', 'v3.0.0']);
    // Clean up rest of data
    await pool.query('DELETE FROM license_records WHERE id LIKE ? OR id LIKE ?', ['lic-test-%', 'lic-other-%']);
    await pool.query('DELETE FROM license_presets WHERE tenant_id LIKE ?', ['test-license-%']);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id LIKE ?', ['test-license-%']);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id LIKE ?', ['test-license-%']);
    await pool.query('DELETE FROM sales_project WHERE tenant_id LIKE ?', ['test-license-%']);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['LicenseTest%']);
    await pool.query('DELETE FROM product_lines WHERE id LIKE ?', ['license-test-%']);
    await pool.query('DELETE FROM tenants WHERE id LIKE ?', ['test-license-%']);
    await pool.query('DELETE FROM users WHERE email = ?', ['license_test@example.com']);

    // Create test tenant first (before user, since user needs tenant_id)
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [TEST_TENANT_ID, 'License Test Tenant', 'license-test-' + TEST_TIMESTAMP, '0'.repeat(64)]
    );
    testTenantId = TEST_TENANT_ID;

    // Create test user WITH tenant_id (required for tenant resolution)
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['LicenseTest User', 'license_test@example.com', 'hash', '[]', testTenantId]
    );
    testUserId = userResult.insertId;

    // Create test product line with explicit ID and tenant_id
    await pool.query(
      'INSERT INTO product_lines (id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [TEST_PL_ID, TEST_TENANT_ID, 'LicenseTestPL']
    );
    testProductLineId = TEST_PL_ID;

    // Create test customer
    const [custResult] = await pool.query(
      'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      [TEST_CUSTOMER, testTenantId]
    );
    testCustomerId = custResult.insertId;

    // Create test project - use valid enum values (status uses "In Progress" not "In_Progress")
    const [projResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [testTenantId, testCustomerId, 'License Test Project', 'In Progress', 'Delivering', JSON.stringify([testProductLineId])]
    );
    testProjectId = projResult.insertId;

    // Create test license resource version (with tenant_id for proper isolation)
    const TEST_RESOURCE_VERSION_ID = 'lr-test-' + TEST_TIMESTAMP;
    await pool.query(
      `INSERT INTO license_resource_versions (id, tenant_id, product_line_id, version, description, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [TEST_RESOURCE_VERSION_ID, testTenantId, testProductLineId, TEST_VERSION, 'Test resource version']
    );
    testResourceVersionId = TEST_RESOURCE_VERSION_ID;

    // Create a test license for later operations
    const TEST_LICENSE_ID = 'lic-test-' + TEST_TIMESTAMP;
    await pool.query(
      `INSERT INTO license_records
       (id, tenant_id, customer_name, status, valid_from, valid_until, type, max_users, max_orgs, license_key, resource_version, resource_version_id, created_at)
       VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'Production', 100, 10, 'TEST-KEY-001', ?, ?, NOW())`,
      [TEST_LICENSE_ID, testTenantId, TEST_CUSTOMER, 'Active', TEST_VERSION, testResourceVersionId]
    );
    testLicenseId = TEST_LICENSE_ID;
  });

  afterAll(async () => {
    // Clean up in reverse order of creation (respect FK constraints)
    // First delete any orphan license_records that reference our test resource versions
    const [orphanRecords] = await pool.query(
      'SELECT id FROM license_records WHERE resource_version_id IN (SELECT id FROM license_resource_versions WHERE id LIKE ?)',
      ['lr-test-%']
    );
    if (orphanRecords.length > 0) {
      await pool.query('DELETE FROM license_records WHERE id IN (?)', [orphanRecords.map(r => r.id)]);
    }
    // Now safe to delete in order
    await pool.query('DELETE FROM license_records WHERE id LIKE ? OR id LIKE ?', ['lic-test-%', 'lic-other-%']);
    await pool.query('DELETE FROM license_presets WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM license_resource_versions WHERE id LIKE ?', ['lr-test-%']);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['LicenseTest%']);
    await pool.query('DELETE FROM product_lines WHERE id = ?', [testProductLineId]);
    await pool.query('DELETE FROM tenants WHERE id = ?', [testTenantId]);
    await pool.query('DELETE FROM users WHERE email = ?', ['license_test@example.com']);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================
  // Workflow 1: List Licenses (Read)
  // ============================================================
  describe('【证书列表】List Certificates', () => {
    test('C1-01: 用户应该能看到所有许可证', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    test('C1-02: 用户应该能按产品线筛选许可证', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('C1-03: 用户应该能按项目筛选许可证', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses?project_id=${testProjectId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      // 验证筛选结果只包含本项目的许可证
      // （由于测试数据创建方式，预期至少包含与该客户/项目相关的 license）
      for (const license of res.body.data) {
        expect(license).toHaveProperty('customerName');
      }
    });

    test('C1-04: 未登录用户不能查看许可证', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses');

      expect(res.status).toBe(403);
    });
  });

  // ============================================================
  // Workflow 2: View License Details
  // ============================================================
  describe('【证书详情】View License Details', () => {
    test('C2-01: 用户应该能查看单个许可证详情', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses/${testLicenseId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('customerName', TEST_CUSTOMER);
      expect(res.body.data).toHaveProperty('status', 'Active');
      // 验证字段类型和完整性
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('type');  // Production/Trial/Development
      expect(res.body.data).toHaveProperty('validFrom');
      expect(res.body.data).toHaveProperty('validUntil');
      expect(res.body.data).toHaveProperty('maxUsers');
      expect(res.body.data).toHaveProperty('maxOrgs');
      expect(typeof res.body.data.maxUsers).toBe('number');
      expect(typeof res.body.data.maxOrgs).toBe('number');
      // 验证日期格式（YYYY-MM-DD 或 ISO 8601）
      expect(res.body.data.validFrom).toMatch(/^\d{4}-\d{2}-\d{2}/);
      expect(res.body.data.validUntil).toMatch(/^\d{4}-\d{2}-\d{2}/);
    });

    test('C2-02: 查看不存在的许可证应返回404', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses/99999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Workflow 3: Create License
  // ============================================================
  describe('【创建证书】Create License', () => {
    test('C3-01: 用户应该能创建新许可证', async () => {
      const newLicense = {
        customerName: TEST_CUSTOMER_2,
        version: TEST_VERSION,
        contractNumber: 'CN-2026-001',
        type: 'Production',
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
        maxUsers: 200,
        maxOrgs: 20,
        licenseKey: 'NEW-KEY-002',
        status: 'Active'
      };

      const res = await request(app)
        .post('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(newLicense);

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('customerName', TEST_CUSTOMER_2);
      expect(res.body.data).toHaveProperty('maxUsers', 200);
    });

    test('C3-02: 用户应该能创建试用版许可证', async () => {
      const trialLicense = {
        customerName: 'Trial Customer',
        version: TEST_VERSION,
        type: 'Trial',
        validFrom: '2026-01-01',
        validUntil: '2026-06-30',
        maxUsers: 10,
        maxOrgs: 5,
        status: 'Active'
      };

      const res = await request(app)
        .post('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(trialLicense);

      expect(res.status).toBe(201);
      expect(res.body.data).toHaveProperty('type', 'Trial');
    });

    test('C3-03: validUntil 早于 validFrom 应返回 400', async () => {
      const invalidLicense = {
        customerName: 'Invalid Date Customer',
        version: TEST_VERSION,
        type: 'Production',
        validFrom: '2026-12-31',
        validUntil: '2026-01-01',  // 早于 validFrom
        maxUsers: 100,
        maxOrgs: 10,
      };

      const res = await request(app)
        .post('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(invalidLicense);

      expect(res.status).toBe(400);
    });

    test('C3-04: 缺少必填字段 customerName 应返回 400', async () => {
      const invalidLicense = {
        version: TEST_VERSION,
        type: 'Production',
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
      };

      const res = await request(app)
        .post('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(invalidLicense);

      expect(res.status).toBe(400);
    });
  });

  // ============================================================
  // Workflow 4: Update License
  // ============================================================
  describe('【更新证书】Update License', () => {
    let updateTargetId;

    beforeAll(async () => {
      // Create a license to update
      updateTargetId = 'lic-update-' + TEST_TIMESTAMP;
      await pool.query(
        `INSERT INTO license_records
         (id, tenant_id, customer_name, status, valid_from, valid_until, type, max_users, max_orgs, license_key, resource_version, resource_version_id, created_at)
         VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'Production', 50, 5, 'UPDATE-TEST-KEY', ?, ?, NOW())`,
        [updateTargetId, testTenantId, 'Update Test Customer', 'Active', TEST_VERSION, testResourceVersionId]
      );
    });

    test('C4-01: 用户应该能更新许可证', async () => {
      const updateData = {
        maxUsers: 500,
        maxOrgs: 50,
        status: 'Active'
      };

      const res = await request(app)
        .put(`/api/delivery-center/licenses/${updateTargetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(updateData);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('maxUsers', 500);
      expect(res.body.data).toHaveProperty('maxOrgs', 50);
    });

    test('C4-02: 更新不存在的许可证应返回404', async () => {
      const res = await request(app)
        .put('/api/delivery-center/licenses/99999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ maxUsers: 100 });

      expect(res.status).toBe(404);
    });

    test('C4-03: 用户应该能更新许可证状态', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/licenses/${updateTargetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ status: 'Expired' });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('status', 'Expired');
    });

    test('C4-04: maxUsers 为负数应返回 400', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/licenses/${updateTargetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ maxUsers: -10 });

      expect(res.status).toBe(400);
    });

    test('C4-05: maxOrgs 为负数应返回 400', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/licenses/${updateTargetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ maxOrgs: -5 });

      expect(res.status).toBe(400);
    });
  });

  // ============================================================
  // Workflow 5: Delete License
  // ============================================================
  describe('【删除证书】Delete License', () => {
    let deleteTargetId;

    beforeAll(async () => {
      // Create a license to delete
      deleteTargetId = 'lic-delete-' + TEST_TIMESTAMP;
      await pool.query(
        `INSERT INTO license_records
         (id, tenant_id, customer_name, status, valid_from, valid_until, type, max_users, max_orgs, license_key, resource_version, resource_version_id, created_at)
         VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'Production', 30, 3, 'DELETE-TEST-KEY', ?, ?, NOW())`,
        [deleteTargetId, testTenantId, 'Delete Test Customer', 'Active', TEST_VERSION, testResourceVersionId]
      );
    });

    test('C5-01: 用户应该能删除许可证', async () => {
      const res = await request(app)
        .delete(`/api/delivery-center/licenses/${deleteTargetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });

    test('C5-02: 删除不存在的许可证应返回404', async () => {
      const res = await request(app)
        .delete('/api/delivery-center/licenses/99999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Workflow 6: Extend License
  // ============================================================
  describe('【展期证书】Extend License', () => {
    let extendTargetId;

    beforeAll(async () => {
      // Create a license to extend
      extendTargetId = 'lic-extend-' + TEST_TIMESTAMP;
      await pool.query(
        `INSERT INTO license_records
         (id, tenant_id, customer_name, status, valid_from, valid_until, type, max_users, max_orgs, license_key, resource_version, resource_version_id, created_at)
         VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 7 DAY), 'Production', 100, 10, 'EXTEND-TEST-KEY', ?, ?, NOW())`,
        [extendTargetId, testTenantId, 'Extend Test Customer', 'Active', TEST_VERSION, testResourceVersionId]
      );
    });

    test('C6-01: 用户应该能展期许可证', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/licenses/${extendTargetId}/extend`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ newValidUntil: '2027-12-31' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('validUntil');
    });

    test('C6-02: 展期不存在的许可证应返回404', async () => {
      const res = await request(app)
        .post('/api/delivery-center/licenses/99999/extend')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ newValidUntil: '2027-12-31' });

      expect(res.status).toBe(404);
    });

    test('C6-03: 无效的日期格式应返回400', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/licenses/${extendTargetId}/extend`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ newValidUntil: 'invalid-date' });

      expect(res.status).toBe(400);
    });

    test('C6-04: 展期日期早于当前日期应返回400', async () => {
      const pastDate = '2020-01-01';
      const res = await request(app)
        .post(`/api/delivery-center/licenses/${extendTargetId}/extend`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ newValidUntil: pastDate });

      expect(res.status).toBe(400);
    });

    test('C6-05: 缺少 newValidUntil 参数应返回400', async () => {
      const res = await request(app)
        .post(`/api/delivery-center/licenses/${extendTargetId}/extend`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({});

      expect(res.status).toBe(400);
    });
  });

  // ============================================================
  // Workflow 7: Download License
  // ============================================================
  describe('【下载证书】Download License', () => {
    test('C7-01: 用户应该能下载许可证文件', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses/${testLicenseId}/download`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.text).toContain('营业执照编码:');
      expect(res.text).toContain('证书内容:');
    });

    test('C7-02: 下载不存在的许可证应返回404', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses/99999/download')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Workflow 8: Import License from TXT
  // ============================================================
  describe('【导入证书】Import License from TXT', () => {
    test('C8-01: 用户应该能通过TXT导入许可证', async () => {
      const txtContent = `customer=Import Test Customer
contract=CN-2026-002
type=Production
version=${TEST_VERSION}
valid_from=20260101
valid_until=20261231
max_users=300
max_orgs=30
license_key=IMPORT-TEST-KEY
status=Active`;

      const res = await request(app)
        .post('/api/delivery-center/licenses/import-txt')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ txtContent });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('customerName', 'Import Test Customer');
    });

    test('C8-02: 无效的TXT内容应返回400', async () => {
      const res = await request(app)
        .post('/api/delivery-center/licenses/import-txt')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ txtContent: 'invalid content without required fields' });

      expect(res.status).toBe(400);
    });

    test('C8-03: 缺少version的TXT应返回400', async () => {
      const txtContent = `customer=Test Customer
type=Production
valid_from=20260101
valid_until=20261231`;

      const res = await request(app)
        .post('/api/delivery-center/licenses/import-txt')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ txtContent });

      expect(res.status).toBe(400);
    });
  });

  // ============================================================
  // Workflow 9: Manage Resources
  // ============================================================
  describe('【资源管理】Manage Resources', () => {
    test('C9-01: 用户应该能查看资源版本列表', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses/resources?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      // 验证列表返回的字段结构
      if (res.body.data.length > 0) {
        expect(res.body.data[0]).toHaveProperty('id');
        expect(res.body.data[0]).toHaveProperty('version');
        expect(res.body.data[0]).toHaveProperty('description');
        // 列表不应包含完整的 JSON 配置字段（避免数据量过大）
        expect(res.body.data[0]).not.toHaveProperty('menu_json');
        expect(res.body.data[0]).not.toHaveProperty('strategy_json');
      }
    });

    test('C9-02: 用户应该能获取资源版本详情（含完整配置）', async () => {
      // 先导入一个带完整配置的测试资源（使用唯一版本号避免冲突）
      const testMenuJson = { "menu": "test", "items": ["a", "b"] };
      const testStrategyJson = { "strategy": "test" };
      const uniqueVersion = 'v9.9.9-detail-' + TEST_TIMESTAMP;
      const newResource = {
        version: uniqueVersion,
        description: 'Resource with full config for detail test',
        menu_json: JSON.stringify(testMenuJson),
        strategy_json: JSON.stringify(testStrategyJson),
        feature_json: '{"feature": "test"}',
        all_feature_json: '{"all": "test"}',
        feature_group_json: '{"group": "test"}'
      };

      const createRes = await request(app)
        .post(`/api/delivery-center/licenses/resources?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(newResource);

      expect(createRes.status).toBe(201);
      const resourceId = createRes.body.data.id;

      // 获取资源详情（这是模块授权功能的核心 API）
      const detailRes = await request(app)
        .get(`/api/delivery-center/licenses/resources/${resourceId}?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body).toHaveProperty('code', 0);
      expect(detailRes.body.data).toHaveProperty('id', resourceId);
      expect(detailRes.body.data).toHaveProperty('version', uniqueVersion);
      // 验证完整的 JSON 配置字段是否返回（这是模块授权能显示的前提）
      expect(detailRes.body.data).toHaveProperty('menu_json');
      expect(detailRes.body.data).toHaveProperty('strategy_json');
      expect(detailRes.body.data).toHaveProperty('all_feature_json');
      // 验证 JSON 内容正确解析
      const returnedMenu = typeof detailRes.body.data.menu_json === 'string'
        ? JSON.parse(detailRes.body.data.menu_json)
        : detailRes.body.data.menu_json;
      expect(returnedMenu).toMatchObject(testMenuJson);
    });

    test('C9-03: 用户应该能导入新资源版本', async () => {
      const newResource = {
        version: 'v3.0.0',
        description: 'New test resource',
        menu_json: '{"menu": "test"}',
        strategy_json: '{"strategy": "test"}',
        feature_json: '{"feature": "test"}',
        all_feature_json: '{"all": "test"}',
        feature_group_json: '{"group": "test"}'
      };

      const res = await request(app)
        .post(`/api/delivery-center/licenses/resources?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(newResource);

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('version', 'v3.0.0');
      // 验证返回的数据包含基本字段
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('description', 'New test resource');
    });

    test('C9-04: 导入重复版本应返回409', async () => {
      const duplicateResource = {
        version: TEST_VERSION, // Already exists from beforeAll
        description: 'Duplicate version',
      };

      const res = await request(app)
        .post(`/api/delivery-center/licenses/resources?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(duplicateResource);

      expect(res.status).toBe(409);
    });

    test('C9-05: 获取不存在的资源版本应返回404', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/licenses/resources/nonexistent-id?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });

    test('C9-06: 获取资源详情时需要提供 product_line_id', async () => {
      // 创建一个资源版本
      const resourceRes = await request(app)
        .get(`/api/delivery-center/licenses/resources?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(resourceRes.status).toBe(200);
      expect(Array.isArray(resourceRes.body.data)).toBe(true);

      if (resourceRes.body.data.length > 0) {
        const resourceId = resourceRes.body.data[0].id;

        // 不提供 product_line_id 应该返回 400 或适当错误
        const resWithoutPl = await request(app)
          .get(`/api/delivery-center/licenses/resources/${resourceId}`)
          .set('x-user-id', String(testUserId))
          .set('x-tenant-id', testTenantId);

        // 应该返回 400 或 404（product_line_id 是必需的过滤条件）
        expect([400, 404]).toContain(resWithoutPl.status);
      }
    });
  });

  // ============================================================
  // Workflow 10: Manage Presets
  // ============================================================
  describe('【预设模板】Manage Presets', () => {
    let _testPresetId;

    test('C10-01: 用户应该能创建预设模板', async () => {
      const presetData = {
        name: TEST_PRESET_NAME,
        version: TEST_VERSION,
        configJson: '{"maxUsers": 100, "maxOrgs": 10}'
      };

      const res = await request(app)
        .post('/api/delivery-center/licenses/presets')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send(presetData);

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', TEST_PRESET_NAME);
      testPresetId = res.body.data.id;
    });

    test('C10-02: 用户应该能查看预设模板列表', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses/presets')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('C10-03: 用户应该能更新预设模板', async () => {
      // Create a preset to update (schema: id, tenant_id, name, resource_version_id, resource_version, config_json, created_by, created_at)
      const presetId = 'preset-update-' + TEST_TIMESTAMP;
      await pool.query(
        `INSERT INTO license_presets (id, tenant_id, name, resource_version_id, resource_version, config_json, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
        [presetId, testTenantId, 'Update Preset', testResourceVersionId, TEST_VERSION, '{"maxUsers": 50}', String(testUserId)]
      );

      const res = await request(app)
        .put(`/api/delivery-center/licenses/presets/${presetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'Updated Preset Name', configJson: '{"maxUsers": 200}' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });

    test('C10-04: 用户应该能删除预设模板', async () => {
      // Create a preset to delete (schema: id, tenant_id, name, resource_version_id, resource_version, config_json, created_by, created_at)
      const deletePresetId = 'preset-delete-' + TEST_TIMESTAMP;
      await pool.query(
        `INSERT INTO license_presets (id, tenant_id, name, resource_version_id, resource_version, config_json, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
        [deletePresetId, testTenantId, 'Delete Preset', testResourceVersionId, TEST_VERSION, '{}', String(testUserId)]
      );

      const res = await request(app)
        .delete(`/api/delivery-center/licenses/presets/${deletePresetId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });

    test('C10-05: 更新不存在的预设应返回404', async () => {
      const res = await request(app)
        .put('/api/delivery-center/licenses/presets/99999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId)
        .send({ name: 'Test' });

      expect(res.status).toBe(404);
    });

    test('C10-06: 删除不存在的预设应返回404', async () => {
      const res = await request(app)
        .delete('/api/delivery-center/licenses/presets/99999')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Workflow 11: Multi-tenant Isolation
  // ============================================================
  describe('【多租户隔离】Multi-tenant Isolation', () => {
    let otherTenantId;

    beforeAll(async () => {
      // Create another tenant
      const otherTs = Date.now();
      await pool.query(
        'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
        ['other-tenant-' + otherTs, 'Other Tenant', 'other-tenant-' + otherTs, '0'.repeat(64)]
      );
      otherTenantId = 'other-tenant-' + otherTs;

      // Create license for other tenant
      await pool.query(
        `INSERT INTO license_records
         (id, tenant_id, customer_name, status, valid_from, valid_until, type, max_users, max_orgs, license_key, resource_version, resource_version_id, created_at)
         VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'Production', 100, 10, 'OTHER-TENANT-KEY', ?, ?, NOW())`,
        ['lic-other-' + otherTs, otherTenantId, 'Other Tenant Customer', 'Active', TEST_VERSION, testResourceVersionId]
      );
    });

    afterAll(async () => {
      await pool.query('DELETE FROM license_records WHERE tenant_id = ?', [otherTenantId]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [otherTenantId]);
    });

    test('C11-01: 用户不能看到其他租户的许可证', async () => {
      const res = await request(app)
        .get('/api/delivery-center/licenses')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      // Should only see testTenantId's licenses, not otherTenantId's
      const licenseCustomers = res.body.data.map(l => l.customerName);
      expect(licenseCustomers).not.toContain('Other Tenant Customer');
    });

    test('C11-02: 用户不能访问其他租户的许可证详情', async () => {
      const [otherLicense] = await pool.query(
        'SELECT id FROM license_records WHERE tenant_id = ? LIMIT 1',
        [otherTenantId]
      );

      const res = await request(app)
        .get(`/api/delivery-center/licenses/${otherLicense[0].id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(404);
    });

    test('C11-03: 用户不能删除其他租户的许可证', async () => {
      const [otherLicense] = await pool.query(
        'SELECT id FROM license_records WHERE tenant_id = ? LIMIT 1',
        [otherTenantId]
      );

      const res = await request(app)
        .delete(`/api/delivery-center/licenses/${otherLicense[0].id}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });

  // ============================================================
  // Workflow 12: Pending Items Dashboard
  // ============================================================
  describe('【待办事项】Pending Items', () => {
    test('C12-01: 用户应该能看到待办事项', async () => {
      const res = await request(app)
        .get('/api/delivery-center/pending-items')
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('pendingChecklists');
      expect(res.body.data).toHaveProperty('expiringLicenses');
    });

    test('C12-02: 用户应该能按产品线筛选待办事项', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/pending-items?product_line_id=${testProductLineId}`)
        .set('x-user-id', String(testUserId))
        .set('x-tenant-id', testTenantId);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });
});
