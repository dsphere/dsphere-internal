import { jest } from '@jest/globals';

jest.unstable_mockModule('../../modules/delivery_center/deliveryCenter.statsJob.js', () => ({}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;
const request = (await import('supertest')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

const TEST_TIMESTAMP = Date.now();
const TEST_TENANT_ID = 'test-ctrl-tenant-' + TEST_TIMESTAMP;
const TEST_PL_ID = 'ctrl-test-pl-' + TEST_TIMESTAMP;
const TEST_USER_EMAIL = 'ctrl_test@example.com';

describeIfDb('Delivery Center Controller - Extended Integration Tests', () => {
  let testUserId;
  let testTenantId;
  let testProjectId;
  let testCustomerId;
  let testProductLineId;
  let testTemplateId;
  let testAcceptanceId;

  beforeAll(async () => {
    await pool.query('DELETE FROM deployment_checklist_templates WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM project_delivery_phase_outputs WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM sales_project WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM delivery_center_stats WHERE tenant_id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['CtrlTest%']);
    await pool.query('DELETE FROM product_lines WHERE id LIKE ?', ['ctrl-test-%']);
    await pool.query('DELETE FROM tenants WHERE id LIKE ?', ['test-ctrl-%']);
    await pool.query('DELETE FROM users WHERE email = ?', [TEST_USER_EMAIL]);

    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [TEST_TENANT_ID, 'Ctrl Test Tenant', 'ctrl-test-' + TEST_TIMESTAMP, '0'.repeat(64)]
    );
    testTenantId = TEST_TENANT_ID;

    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['Ctrl Test User', TEST_USER_EMAIL, 'hash', '[]', testTenantId]
    );
    testUserId = userResult.insertId;

    await pool.query(
      'INSERT INTO product_lines (id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [TEST_PL_ID, TEST_TENANT_ID, 'CtrlTestPL']
    );
    testProductLineId = TEST_PL_ID;

    const [custResult] = await pool.query(
      'INSERT INTO customers (company_name, tenant_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
      ['CtrlTest Customer', testTenantId]
    );
    testCustomerId = custResult.insertId;

    const [projResult] = await pool.query(
      `INSERT INTO sales_project (tenant_id, customer_id, name, status, delivery_status, product_line_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [testTenantId, testCustomerId, 'Ctrl Test Project', 'In Progress', 'Delivering', JSON.stringify([testProductLineId])]
    );
    testProjectId = projResult.insertId;

    await pool.query(
      `INSERT INTO project_delivery_phase (tenant_id, project_id, current_stage, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [testTenantId, testProjectId, 'poc']
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM deployment_checklist_templates WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM acceptance_records WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_outputs WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase_checklist WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM project_delivery_phase WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM sales_project WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM delivery_center_stats WHERE tenant_id = ?', [testTenantId]);
    await pool.query('DELETE FROM customers WHERE company_name LIKE ?', ['CtrlTest%']);
    await pool.query('DELETE FROM product_lines WHERE id = ?', [testProductLineId]);
    await pool.query('DELETE FROM tenants WHERE id = ?', [testTenantId]);
    await pool.query('DELETE FROM users WHERE email = ?', [TEST_USER_EMAIL]);
    await pool.end();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const authHeaders = () => ({
    'x-user-id': String(testUserId),
    'x-tenant-id': testTenantId,
  });

  describe('Deployment Templates CRUD', () => {
    test('should create a deployment template', async () => {
      const res = await request(app)
        .post('/api/delivery-center/deployment-templates')
        .set(authHeaders())
        .send({
          name: 'Test Template',
          environment: 'PRE',
          user_range: '≤100',
          middleware: 'MySQL',
          description: 'Test description',
          content: 'yaml: test'
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', 'Test Template');
      expect(res.body.data).toHaveProperty('environment', 'PRE');
      expect(res.body.data).toHaveProperty('tenant_id', testTenantId);
      testTemplateId = res.body.data.id;
    });

    test('should reject template creation without name', async () => {
      const res = await request(app)
        .post('/api/delivery-center/deployment-templates')
        .set(authHeaders())
        .send({ environment: 'PRE' });

      expect(res.status).toBe(400);
    });

    test('should list deployment templates', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates')
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });

    test('should filter templates by environment', async () => {
      const res = await request(app)
        .get('/api/delivery-center/deployment-templates?environment=PRE')
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      for (const t of res.body.data) {
        expect(t.environment).toBe('PRE');
      }
    });

    test('should update a deployment template', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/deployment-templates/${testTemplateId}`)
        .set(authHeaders())
        .send({ name: 'Updated Template', environment: 'PROD' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('name', 'Updated Template');
      expect(res.body.data).toHaveProperty('environment', 'PROD');
    });

    test('should return 404 when updating non-existent template', async () => {
      const res = await request(app)
        .put('/api/delivery-center/deployment-templates/99999')
        .set(authHeaders())
        .send({ name: 'Ghost' });

      expect(res.status).toBe(404);
    });

    test('should delete a deployment template', async () => {
      const createRes = await request(app)
        .post('/api/delivery-center/deployment-templates')
        .set(authHeaders())
        .send({ name: 'Delete Me', environment: 'PRE' });

      const deleteId = createRes.body.data.id;

      const res = await request(app)
        .delete(`/api/delivery-center/deployment-templates/${deleteId}`)
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('deleted', true);
    });

    test('should return 404 when deleting non-existent template', async () => {
      const res = await request(app)
        .delete('/api/delivery-center/deployment-templates/99999')
        .set(authHeaders());

      expect(res.status).toBe(404);
    });
  });

  describe('Acceptance Records - Extended', () => {
    test('should create acceptance record with all fields', async () => {
      const res = await request(app)
        .post('/api/delivery-center/acceptance-records')
        .set(authHeaders())
        .send({
          project_id: testProjectId,
          acceptance_type: 'poc_final',
          title: 'Full Acceptance Test',
          content: 'Detailed content here',
          signed_by: 'John Doe',
          signed_at: '2026-05-01',
          product_line_id: testProductLineId
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('acceptance_type', 'poc_final');
      expect(res.body.data).toHaveProperty('signed_by', 'John Doe');
      testAcceptanceId = res.body.data.id;
    });

    test('should list acceptance records for a project', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects/${testProjectId}/acceptance-records?product_line_id=${testProductLineId}`)
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });

    test('should delete an acceptance record', async () => {
      const res = await request(app)
        .delete(`/api/delivery-center/acceptance-records/${testAcceptanceId}`)
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(res.body.data).toHaveProperty('deleted', true);
    });

    test('should return 404 when deleting non-existent acceptance record', async () => {
      const res = await request(app)
        .delete('/api/delivery-center/acceptance-records/99999')
        .set(authHeaders());

      expect(res.status).toBe(404);
    });

    test('should return 404 for acceptance records of non-existent project', async () => {
      const res = await request(app)
        .get('/api/delivery-center/projects/99999/acceptance-records?product_line_id=' + testProductLineId)
        .set(authHeaders());

      expect(res.status).toBe(404);
    });
  });

  describe('Capacity Apply to Deployment', () => {
    test('should return 404 for non-existent snapshot', async () => {
      const res = await request(app)
        .post('/api/delivery-center/capacity/apply-to-deployment')
        .set(authHeaders())
        .send({
          snapshot_id: 99999,
          target_project_id: testProjectId,
          product_line_id: testProductLineId
        });

      expect(res.status).toBe(404);
    });

    test('should return 404 for non-existent target project', async () => {
      const [snapshotResult] = await pool.query(
        `INSERT INTO cap_saved_assessments (tenant_id, evaluate_result, created_at, updated_at)
         VALUES (?, ?, NOW(), NOW())`,
        [testTenantId, JSON.stringify({ cpu: 4, memory: '8GB' })]
      );
      const snapshotId = snapshotResult.insertId;

      const res = await request(app)
        .post('/api/delivery-center/capacity/apply-to-deployment')
        .set(authHeaders())
        .send({
          snapshot_id: snapshotId,
          target_project_id: 99999,
          product_line_id: testProductLineId
        });

      expect(res.status).toBe(404);

      await pool.query('DELETE FROM cap_saved_assessments WHERE id = ?', [snapshotId]);
    });
  });

  describe('Project List', () => {
    test('should return project list with delivery info', async () => {
      const res = await request(app)
        .get('/api/delivery-center/projects')
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should filter projects by product line', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/projects?product_line_id=${testProductLineId}`)
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  describe('Stats Sync and Cache', () => {
    test('should sync stats and return cached result', async () => {
      const syncRes = await request(app)
        .post('/api/delivery-center/dashboard/sync')
        .set(authHeaders());

      expect(syncRes.status).toBe(200);
      expect(syncRes.body).toHaveProperty('code', 0);
      expect(syncRes.body.data).toHaveProperty('poc_in_progress');
      expect(syncRes.body.data).toHaveProperty('delivering');
      expect(syncRes.body.data).toHaveProperty('completed');
      expect(syncRes.body.data).toHaveProperty('maintenance');
      expect(syncRes.body.data).toHaveProperty('license_expiring');

      const dashRes = await request(app)
        .get('/api/delivery-center/dashboard')
        .set(authHeaders());

      expect(dashRes.status).toBe(200);
      expect(dashRes.body).toHaveProperty('code', 0);
      expect(dashRes.body.data).toHaveProperty('poc_in_progress');
    });

    test('should return stats filtered by product line', async () => {
      const res = await request(app)
        .get(`/api/delivery-center/dashboard?product_line_id=${testProductLineId}`)
        .set(authHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);
    });
  });

  describe('Multi-tenant Isolation for Controller APIs', () => {
    let otherTenantId;

    beforeAll(async () => {
      const otherTs = Date.now();
      await pool.query(
        'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
        ['other-ctrl-tenant-' + otherTs, 'Other Ctrl Tenant', 'other-ctrl-' + otherTs, '0'.repeat(64)]
      );
      otherTenantId = 'other-ctrl-tenant-' + otherTs;
    });

    afterAll(async () => {
      await pool.query('DELETE FROM deployment_checklist_templates WHERE tenant_id = ?', [otherTenantId]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [otherTenantId]);
    });

    test('should not see other tenant deployment templates', async () => {
      await pool.query(
        `INSERT INTO deployment_checklist_templates (tenant_id, name, environment, created_at)
         VALUES (?, ?, ?, NOW())`,
        [otherTenantId, 'Other Tenant Template', 'PRE']
      );

      const res = await request(app)
        .get('/api/delivery-center/deployment-templates')
        .set(authHeaders());

      expect(res.status).toBe(200);
      const names = res.body.data.map(t => t.name);
      expect(names).not.toContain('Other Tenant Template');
    });

    test('should not update other tenant template', async () => {
      const [rows] = await pool.query(
        'SELECT id FROM deployment_checklist_templates WHERE tenant_id = ? LIMIT 1',
        [otherTenantId]
      );
      if (rows.length > 0) {
        const otherTemplateId = rows[0].id;
        const res = await request(app)
          .put(`/api/delivery-center/deployment-templates/${otherTemplateId}`)
          .set(authHeaders())
          .send({ name: 'Hacked' });

        expect(res.status).toBe(404);
      }
    });

    test('should not delete other tenant template', async () => {
      const [rows] = await pool.query(
        'SELECT id FROM deployment_checklist_templates WHERE tenant_id = ? LIMIT 1',
        [otherTenantId]
      );
      if (rows.length > 0) {
        const otherTemplateId = rows[0].id;
        const res = await request(app)
          .delete(`/api/delivery-center/deployment-templates/${otherTemplateId}`)
          .set(authHeaders());

        expect(res.status).toBe(404);
      }
    });
  });

  describe('Update Delivery Stage', () => {
    test('should update stage to pre_prod', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set(authHeaders())
        .send({ stage: 'pre_prod' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('code', 0);

      const [rows] = await pool.query(
        'SELECT current_stage FROM project_delivery_phase WHERE project_id = ?',
        [testProjectId]
      );
      expect(rows[0].current_stage).toBe('pre_prod');
    });

    test('should update stage to prod', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set(authHeaders())
        .send({ stage: 'prod' });

      expect(res.status).toBe(200);
    });

    test('should update stage to maintenance', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set(authHeaders())
        .send({ stage: 'maintenance' });

      expect(res.status).toBe(200);
    });

    test('should update stage to pre_poc', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set(authHeaders())
        .send({ stage: 'pre_poc' });

      expect(res.status).toBe(200);
    });

    test('should reject invalid stage value', async () => {
      const res = await request(app)
        .put(`/api/delivery-center/projects/${testProjectId}/stage?product_line_id=${testProductLineId}`)
        .set(authHeaders())
        .send({ stage: 'invalid' });

      expect(res.status).toBe(400);
    });

    test('should return 404 for non-existent project', async () => {
      const res = await request(app)
        .put('/api/delivery-center/projects/99999/stage?product_line_id=' + testProductLineId)
        .set(authHeaders())
        .send({ stage: 'poc' });

      expect(res.status).toBe(404);
    });
  });
});
