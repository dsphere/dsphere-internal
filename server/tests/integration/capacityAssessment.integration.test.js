import request from 'supertest';
import { app } from '../../index.js';
import pool from '../../db.js';
import {
  invalidatePermissionsCacheForUser,
  clearPermissionsCache,
} from '../../modules/auth/permissionsResolver.js';
import { LOGGED_IN_USER_ROLE_NAME } from '../../config/permissions.js';
import { invalidateCapacityConfigCache } from '../../modules/capacity_assessment/capacityAssessment.configCache.js';

// jest.mock('../../modules/auth/permissionsResolver.js') // Edge case: mock permissions

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Capacity assessment API integration', () => {
  const stamp = Date.now();
  const roleName = `qa_cap_asmt_${stamp}`;
  const email = `qa.cap.asmt.${stamp}@example.com`;
  const tenantId = `qa_cap_asmt_tenant_${stamp}`;
  let roleId;
  let userId;
  let customerId;

  beforeAll(async () => {
    // Create tenant first (required for user permission resolution)
    await pool.query(
      'INSERT INTO tenants (id, name, slug, key_shard_1, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [tenantId, `QA Cap Asmt Tenant ${stamp}`, `qa-cap-asmt-${stamp}`, '0'.repeat(64)],
    );

    const perms = JSON.stringify([
      'API_QUOTES_READ',
      'API_QUOTES_EDIT',
      'API_PROJECTS_READ',
      'API_PROJECTS_EDIT',
      'API_SETTINGS_READ',
      'API_SETTINGS_EDIT',
      'API_SETTINGS_DELETE',
    ]);
    const [roleRes] = await pool.query(
      'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
      [roleName, 'QA capacity assessment API', perms],
    );
    roleId = roleRes.insertId;
    const [userRes] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
      ['QA Cap Asmt', email, 'hash', JSON.stringify([roleId]), tenantId],
    );
    userId = userRes.insertId;
    invalidatePermissionsCacheForUser(userId);
    const [custRes] = await pool.query(
      'INSERT INTO customers (company_name, status, tenant_id, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [`QA Cap Saved Customer ${stamp}`, 'New', tenantId],
    );
    customerId = custRes.insertId;
    await pool.query(
      `INSERT IGNORE INTO cap_component_types
        (code, name, category, calc_mode, min_cpu, min_memory, min_storage, round_up, is_enabled, extra_config, created_at, updated_at)
       VALUES
        ('nginx', 'Nginx', 'network', 'step', 4.00, 8.00, 100.00, 1, 1,
         JSON_OBJECT('nginxLadder', JSON_OBJECT('thresholdUsers', 8000, 'stepUsers', 4000)), NOW(), NOW())`,
    );
  });

  afterAll(async () => {
    if (customerId) {
      await pool.query('DELETE FROM cap_saved_assessments WHERE customer_id = ?', [customerId]);
      await pool.query('DELETE FROM customers WHERE id = ?', [customerId]);
    }
    if (userId) {
      await pool.query('DELETE FROM users WHERE id = ?', [userId]);
    }
    if (roleId) {
      await pool.query('DELETE FROM roles WHERE id = ?', [roleId]);
    }
    await pool.query('DELETE FROM tenants WHERE id = ?', [tenantId]);
  });

  test('GET /api/capacity-assessment/templates without actor returns 403', async () => {
    const res = await request(app).get('/api/capacity-assessment/templates');
    expect(res.status).toBe(403);
  });

  test('GET /api/capacity-assessment/templates returns templates including private_standard', async () => {
    const res = await request(app)
      .get('/api/capacity-assessment/templates')
      .set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.templates)).toBe(true);
    const codes = res.body.templates.map((t) => t.code);
    expect(codes).toContain('private_standard');
    expect(codes).toContain('prd_demo_full');
    expect(typeof res.body.configVersion).toBe('number');
    expect(String(res.headers['x-capacity-config-version'])).toBe(String(res.body.configVersion));
  });

  test('POST /api/capacity-assessment/evaluate POC returns fixed POC group', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'private_standard',
        input: { isPoc: true },
      });
    expect(res.status).toBe(200);
    expect(res.body.groups?.length).toBeGreaterThanOrEqual(1);
    expect(res.body.groups[0].id).toBe('poc');
    expect(res.body.meta?.isPoc).toBe(true);
    expect(String(res.headers['x-capacity-config-version'])).toBe(String(res.body.configVersion));
  });

  test('POST /api/capacity-assessment/evaluate non-POC applies Nginx ladder', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'private_standard',
        input: { isPoc: false, userCount: 10000 },
      });
    expect(res.status).toBe(200);
    const nginxGroup = res.body.groups?.find((g) => g.id === 'nginx');
    expect(nginxGroup).toBeTruthy();
    const row = nginxGroup.rows[0];
    expect(Number(row.serverCount)).toBe(2);
    expect(res.body.meta?.userCount).toBe(10000);
    expect(res.body.meta?.nginxProfileSource).toBe('database');
  });

  test('POST /api/capacity-assessment/evaluate prd_demo_full with four choices returns 200', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'prd_demo_full',
        input: {
          isPoc: false,
          userCount: 5000,
          choices: {
            deploy_mode: 'private_cloud',
            capacity_tier: 'standard',
            middleware_mode: 'alicloud_hosted',
            file_module: 'minio',
          },
        },
      });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.groups)).toBe(true);
    expect(res.body.groups.length).toBeGreaterThan(0);
  });

  test('POST/GET/PATCH /api/capacity-assessment/saved-snapshots CRUD', async () => {
    const create = await request(app)
      .post('/api/capacity-assessment/saved-snapshots')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        customerId,
        remark: 'QA snapshot',
        templateCode: 'private_standard',
        input: { isPoc: true },
      });
    expect(create.status).toBe(201);
    expect(create.body.remark).toBe('QA snapshot');
    expect(create.body.customer?.company_name).toContain('QA Cap Saved Customer');
    expect(create.body.evaluate_result?.groups?.length).toBeGreaterThan(0);
    const sid = create.body.id;

    const list = await request(app)
      .get('/api/capacity-assessment/saved-snapshots')
      .set('x-user-id', String(userId))
      .query({ page: 1, pageSize: 10, customerId });
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThanOrEqual(1);
    expect(list.body.items.some((x) => String(x.id) === String(sid))).toBe(true);

    const one = await request(app)
      .get(`/api/capacity-assessment/saved-snapshots/${sid}`)
      .set('x-user-id', String(userId));
    expect(one.status).toBe(200);
    expect(one.body.id).toBe(String(sid));

    const patch = await request(app)
      .patch(`/api/capacity-assessment/saved-snapshots/${sid}`)
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ remark: 'Updated remark' });
    expect(patch.status).toBe(200);
    expect(patch.body.remark).toBe('Updated remark');

    const reev = await request(app)
      .patch(`/api/capacity-assessment/saved-snapshots/${sid}`)
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ reevaluate: true });
    expect(reev.status).toBe(200);
    expect(reev.body.evaluate_result?.groups?.length).toBeGreaterThan(0);
  });

  test('GET /api/capacity-assessment/admin/readiness returns entity counts', async () => {
    const res = await request(app).get('/api/capacity-assessment/admin/readiness').set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    expect(typeof res.body.resource_specs).toBe('number');
    expect(typeof res.body.app_services).toBe('number');
    expect(typeof res.body.component_types).toBe('number');
    expect(typeof res.body.condition_branches).toBe('number');
    expect(typeof res.body.calculation_rules).toBe('number');
    expect(typeof res.body.evaluation_templates).toBe('number');
    expect(res.body.condition_branches).toBeGreaterThan(0);
    expect(res.body.evaluation_templates).toBeGreaterThan(0);
  });

  test('GET /api/capacity-assessment/admin/condition-branches includes builtin seed codes', async () => {
    const res = await request(app)
      .get('/api/capacity-assessment/admin/condition-branches')
      .set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    const codes = (res.body.items ?? []).map((x) => x.code);
    expect(codes).toEqual(
      expect.arrayContaining(['deploy_mode', 'capacity_tier', 'middleware_mode', 'file_module']),
    );
  });

  test('GET /api/capacity-assessment/admin/app-services includes preset seed codes', async () => {
    const res = await request(app)
      .get('/api/capacity-assessment/admin/app-services')
      .set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    const codes = (res.body.items ?? []).map((x) => x.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'api_gateway',
        'biz_worker',
        'dsphere_gateway',
        'ds_pangu_work',
        'ds_pangu_auth',
        'ds_pangu_bizlog',
        'ds_pangu_dump',
        'ds_pangu_sell',
        'ds_pangu_operation',
        'ds_pangu_sensitive',
        'ds_pangu_console',
      ]),
    );
  });

  test('GET /api/capacity-assessment/admin/component-types includes preset seed codes', async () => {
    const res = await request(app)
      .get('/api/capacity-assessment/admin/component-types')
      .set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    const codes = (res.body.items ?? []).map((x) => x.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'nginx',
        'redis',
        'mysql',
        'tunnel',
        'minio',
        'rocketmq',
        'imm',
        'selectdb',
        'sls',
      ]),
    );
  });

  describe('template resource expansion (default_component_ids)', () => {
    const cmpCode = `qa_expand_cmp_${stamp}`;
    let savedDefaultComponentIds;
    let componentId;

    beforeAll(async () => {
      const [rows] = await pool.query(
        'SELECT default_component_ids FROM cap_evaluation_templates WHERE code = ?',
        ['private_standard'],
      );
      savedDefaultComponentIds = rows[0]?.default_component_ids;
      const [ins] = await pool.query(
        `INSERT INTO cap_component_types
          (code, name, category, calc_mode, min_cpu, min_memory, min_storage, step_per_users, round_up, is_enabled, extra_config, created_at, updated_at)
         VALUES (?, ?, 'compute', 'step', 2.00, 4.00, 50.00, 1000, 1, 1, NULL, NOW(), NOW())`,
        [cmpCode, 'QA Expand Component'],
      );
      componentId = ins.insertId;
      await pool.query(
        'UPDATE cap_evaluation_templates SET default_component_ids = CAST(? AS JSON) WHERE code = ?',
        [JSON.stringify([componentId]), 'private_standard'],
      );
      invalidateCapacityConfigCache();
    });

    afterAll(async () => {
      const restoreJson =
        savedDefaultComponentIds == null
          ? '[]'
          : typeof savedDefaultComponentIds === 'string'
            ? savedDefaultComponentIds
            : JSON.stringify(savedDefaultComponentIds);
      await pool.query(
        'UPDATE cap_evaluation_templates SET default_component_ids = CAST(? AS JSON) WHERE code = ?',
        [restoreJson, 'private_standard'],
      );
      await pool.query('DELETE FROM cap_component_types WHERE code = ?', [cmpCode]);
      invalidateCapacityConfigCache();
    });

    test('POST /evaluate non-POC appends component group from default_component_ids', async () => {
      const res = await request(app)
        .post('/api/capacity-assessment/evaluate')
        .set('x-user-id', String(userId))
        .set('Content-Type', 'application/json')
        .send({
          templateCode: 'private_standard',
          input: { isPoc: false, userCount: 10000 },
        });
      expect(res.status).toBe(200);
      expect(res.body.meta?.expandedResources).toBe(true);
      expect(res.body.meta?.expandedResourceGroupCount).toBeGreaterThanOrEqual(1);
      const g = res.body.groups?.find((x) => x.id === `component-${cmpCode}`);
      expect(g).toBeTruthy();
      expect(Number(g.rows[0].serverCount)).toBe(10);
      expect(Number(g.rows[0].cpuCores)).toBe(2);
    });
  });

  test('POST /api/capacity-assessment/evaluate without template id/code returns 400', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ input: { isPoc: true } });
    expect(res.status).toBe(400);
  });

  test('POST /api/capacity-assessment/evaluate non-POC with invalid userCount returns 400 CAP_INPUT_USER_COUNT', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'private_standard',
        input: { isPoc: false, userCount: 0 },
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CAP_INPUT_USER_COUNT');
  });

  test('GET /api/capacity-assessment/admin/versions returns 200 with versions list', async () => {
    const res = await request(app).get('/api/capacity-assessment/admin/versions').set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.versions)).toBe(true);
    expect(typeof res.body.total).toBe('number');
  });

  test('POST /api/capacity-assessment/admin/versions/publish creates a version row', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/admin/versions/publish')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ summary: 'integration test publish' });
    expect(res.status).toBe(201);
    expect(res.body.version_no).toBeGreaterThanOrEqual(1);
    expect(res.body.snapshot).toBeTruthy();
    expect(res.body.snapshot.evaluation_templates).toBeTruthy();
  });

  test('GET /api/capacity-assessment/admin/versions/:id returns snapshot', async () => {
    const pub = await request(app)
      .post('/api/capacity-assessment/admin/versions/publish')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ summary: 'integration get by id' });
    expect(pub.status).toBe(201);
    const vid = pub.body.id;
    expect(vid).toBeTruthy();
    const res = await request(app)
      .get(`/api/capacity-assessment/admin/versions/${encodeURIComponent(String(vid))}`)
      .set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    expect(res.body.snapshot?.evaluation_templates).toBeTruthy();
    expect(res.body.version_no).toBe(pub.body.version_no);
  });

  test('POST /api/capacity-assessment/admin/versions/:id/rollback restores snapshot and evaluate still works', async () => {
    const pub = await request(app)
      .post('/api/capacity-assessment/admin/versions/publish')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ summary: 'integration rollback target' });
    expect(pub.status).toBe(201);
    const vid = pub.body.id;
    expect(vid).toBeTruthy();
    const rb = await request(app)
      .post(`/api/capacity-assessment/admin/versions/${encodeURIComponent(String(vid))}/rollback`)
      .set('x-user-id', String(userId));
    expect(rb.status).toBe(200);
    expect(rb.body.ok).toBe(true);
    expect(String(rb.body.restoredFromVersionId)).toBe(String(vid));
    const tmpl = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userId));
    expect(tmpl.status).toBe(200);
    expect(tmpl.body.templates.some((x) => x.code === 'private_standard')).toBe(true);
    const ev = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ templateCode: 'private_standard', input: { isPoc: true } });
    expect(ev.status).toBe(200);
    expect(ev.body.groups?.[0]?.id).toBe('poc');
  });

  test('GET /api/capacity-assessment/admin/config-export returns full snapshot with export_meta', async () => {
    const res = await request(app).get('/api/capacity-assessment/admin/config-export').set('x-user-id', String(userId));
    expect(res.status).toBe(200);
    expect(res.body.export_meta?.schema).toBe('cap_capacity_config_v1');
    expect(Array.isArray(res.body.evaluation_templates)).toBe(true);
    expect(res.body.evaluation_templates.length).toBeGreaterThan(0);
  });

  test('POST /api/capacity-assessment/admin/config-import roundtrip keeps templates and evaluate', async () => {
    const ex = await request(app).get('/api/capacity-assessment/admin/config-export').set('x-user-id', String(userId));
    expect(ex.status).toBe(200);
    const payload = ex.body;
    const imp = await request(app)
      .post('/api/capacity-assessment/admin/config-import')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send(payload);
    expect(imp.status).toBe(200);
    expect(imp.body.ok).toBe(true);
    const tmpl = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userId));
    expect(tmpl.status).toBe(200);
    expect(tmpl.body.templates.some((x) => x.code === 'private_standard')).toBe(true);
    const ev = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ templateCode: 'private_standard', input: { isPoc: true } });
    expect(ev.status).toBe(200);
  });

  test('POST /api/capacity-assessment/admin/config-import rejects empty templates', async () => {
    const res = await request(app)
      .post('/api/capacity-assessment/admin/config-import')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ evaluation_templates: [] });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CAP_IMPORT_NO_TEMPLATES');
  });

  test('public template list reflects admin template update (config cache invalidation)', async () => {
    const list = await request(app).get('/api/capacity-assessment/admin/templates').set('x-user-id', String(userId));
    expect(list.status).toBe(200);
    const t =
      list.body.templates?.find((x) => x.code === 'private_standard') || list.body.templates?.[0];
    expect(t?.id).toBeTruthy();
    const originalName = String(t.name);
    const marker = `CacheInv ${stamp}`;
    const put = await request(app)
      .put(`/api/capacity-assessment/admin/templates/${encodeURIComponent(String(t.id))}`)
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ name: marker });
    expect(put.status).toBe(200);
    const pub = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userId));
    expect(pub.status).toBe(200);
    const found = pub.body.templates.find((x) => String(x.id) === String(t.id));
    expect(found?.name).toBe(marker);
    const restore = await request(app)
      .put(`/api/capacity-assessment/admin/templates/${encodeURIComponent(String(t.id))}`)
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ name: originalName });
    expect(restore.status).toBe(200);
  });

  test('POST /api/capacity-assessment/admin/duplicate copies template and can delete copy', async () => {
    const list = await request(app).get('/api/capacity-assessment/admin/templates').set('x-user-id', String(userId));
    expect(list.status).toBe(200);
    const first =
      list.body.templates?.find((t) => t.code === 'private_standard') || list.body.templates?.[0];
    expect(first?.id).toBeTruthy();
    const dup = await request(app)
      .post('/api/capacity-assessment/admin/duplicate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({ entity: 'templates', id: String(first.id) });
    expect(dup.status).toBe(201);
    expect(dup.body.code).not.toBe(first.code);
    expect(String(dup.body.name).toLowerCase()).toContain('copy');
    const del = await request(app)
      .delete(`/api/capacity-assessment/admin/templates/${encodeURIComponent(String(dup.body.id))}`)
      .set('x-user-id', String(userId));
    expect(del.status).toBe(204);
  });

  test('POST /api/capacity-assessment/admin/evaluate-preview matches evaluate (rules admin)', async () => {
    const prev = await request(app)
      .post('/api/capacity-assessment/admin/evaluate-preview')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'private_standard',
        input: { isPoc: true },
      });
    expect(prev.status).toBe(200);
    expect(prev.body.groups?.[0]?.id).toBe('poc');
    expect(String(prev.headers['x-capacity-config-version'])).toBe(String(prev.body.configVersion));
    const ev = await request(app)
      .post('/api/capacity-assessment/evaluate')
      .set('x-user-id', String(userId))
      .set('Content-Type', 'application/json')
      .send({
        templateCode: 'private_standard',
        input: { isPoc: true },
      });
    expect(ev.status).toBe(200);
    expect(ev.body.groups?.[0]?.id).toBe('poc');
  });

  describe('choices validation (condition_order + cap_condition_branches)', () => {
    const branchCode = `qa_cap_branch_${stamp}`;
    let savedConditionOrder;

    beforeAll(async () => {
      const [rows] = await pool.query(
        'SELECT condition_order FROM cap_evaluation_templates WHERE code = ?',
        ['private_standard'],
      );
      savedConditionOrder = rows[0]?.condition_order;
      await pool.query('DELETE FROM cap_condition_branches WHERE code = ?', [branchCode]);
      await pool.query(
        `INSERT INTO cap_condition_branches (code, name, options, default_option_key, is_required, is_enabled, created_at, updated_at)
         VALUES (?, ?, CAST(? AS JSON), ?, 1, 1, NOW(), NOW())`,
        [branchCode, 'QA branch', JSON.stringify([{ key: 'opt_a', label: 'Opt A' }]), 'opt_a'],
      );
      await pool.query('UPDATE cap_evaluation_templates SET condition_order = CAST(? AS JSON) WHERE code = ?', [
        JSON.stringify([branchCode]),
        'private_standard',
      ]);
      invalidateCapacityConfigCache();
    });

    afterAll(async () => {
      const co =
        savedConditionOrder == null
          ? '[]'
          : typeof savedConditionOrder === 'string'
            ? savedConditionOrder
            : JSON.stringify(savedConditionOrder);
      await pool.query('UPDATE cap_evaluation_templates SET condition_order = CAST(? AS JSON) WHERE code = ?', [
        co,
        'private_standard',
      ]);
      await pool.query('DELETE FROM cap_condition_branches WHERE code = ?', [branchCode]);
      invalidateCapacityConfigCache();
    });

    test('POST /evaluate non-POC requires choices when template requires branches', async () => {
      const res = await request(app)
        .post('/api/capacity-assessment/evaluate')
        .set('x-user-id', String(userId))
        .set('Content-Type', 'application/json')
        .send({
          templateCode: 'private_standard',
          input: { isPoc: false, userCount: 5000 },
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CAP_CHOICES_INCOMPLETE');
      expect(Array.isArray(res.body.missing)).toBe(true);
      expect(res.body.missing).toContain(branchCode);
    });

    test('POST /evaluate rejects unknown choices key', async () => {
      const res = await request(app)
        .post('/api/capacity-assessment/evaluate')
        .set('x-user-id', String(userId))
        .set('Content-Type', 'application/json')
        .send({
          templateCode: 'private_standard',
          input: {
            isPoc: false,
            userCount: 5000,
            choices: { [branchCode]: 'opt_a', wrong_key: 'x' },
          },
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CAP_CHOICES_UNKNOWN_KEY');
    });

    test('POST /evaluate accepts valid choices', async () => {
      const res = await request(app)
        .post('/api/capacity-assessment/evaluate')
        .set('x-user-id', String(userId))
        .set('Content-Type', 'application/json')
        .send({
          templateCode: 'private_standard',
          input: { isPoc: false, userCount: 5000, choices: { [branchCode]: 'opt_a' } },
        });
      expect(res.status).toBe(200);
      expect(res.body.groups?.[0]?.id).toBe('nginx');
    });

    test('GET /templates/:id returns conditionBranches aligned with condition_order', async () => {
      const list = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userId));
      expect(list.status).toBe(200);
      const tid = list.body.templates?.find((x) => x.code === 'private_standard')?.id;
      expect(tid).toBeTruthy();
      const res = await request(app)
        .get(`/api/capacity-assessment/templates/${encodeURIComponent(String(tid))}`)
        .set('x-user-id', String(userId));
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.conditionBranches)).toBe(true);
      expect(res.body.conditionBranches.length).toBeGreaterThan(0);
      expect(res.body.conditionBranches[0].code).toBe(branchCode);
    });
  });

  describe('API permission matrix (CAPACITY / CAPACITY_RULES)', () => {
    const suffix = `${stamp}_pm`;
    let roleCapOnlyId;
    let userCapOnlyId;
    let roleNoCapId;
    let userNoCapId;
    let roleRulesOnlyId;
    let userRulesOnlyId;
    /** `resolveRolesForUser` always merges DB `LoggedInUser`; strip baseline so role-only keys are testable. */
    let savedLoggedInUserPermissionsJson;

    beforeAll(async () => {
      const [liRows] = await pool.query('SELECT permissions FROM roles WHERE name = ? LIMIT 1', [
        LOGGED_IN_USER_ROLE_NAME,
      ]);
      if (liRows.length) {
        const raw = liRows[0].permissions;
        savedLoggedInUserPermissionsJson =
          typeof raw === 'string' ? raw : JSON.stringify(raw ?? []);
      }
      await pool.query('UPDATE roles SET permissions = ? WHERE name = ?', [
        JSON.stringify([]),
        LOGGED_IN_USER_ROLE_NAME,
      ]);
      clearPermissionsCache();

      const [r1] = await pool.query(
        'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
        [`qa_cap_only_${suffix}`, 'QA cap-only API', JSON.stringify(['API_CAPACITY_READ', 'API_CAPACITY_EDIT'])],
      );
      roleCapOnlyId = r1.insertId;
      const [u1] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
        ['QA Cap Only', `qa.cap.only.${suffix}@example.com`, 'hash', JSON.stringify([roleCapOnlyId]), tenantId],
      );
      userCapOnlyId = u1.insertId;
      invalidatePermissionsCacheForUser(userCapOnlyId);

      const [r2] = await pool.query(
        'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
        [`qa_no_cap_${suffix}`, 'QA unrelated API', JSON.stringify(['API_AUDIT_READ'])],
      );
      roleNoCapId = r2.insertId;
      const [u2] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
        ['QA No Cap', `qa.no.cap.${suffix}@example.com`, 'hash', JSON.stringify([roleNoCapId]), tenantId],
      );
      userNoCapId = u2.insertId;
      invalidatePermissionsCacheForUser(userNoCapId);

      const [r3] = await pool.query(
        'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
        [
          `qa_cap_rules_${suffix}`,
          'QA rules-only API',
          JSON.stringify(['API_CAPACITY_RULES_READ', 'API_CAPACITY_RULES_EDIT', 'API_CAPACITY_RULES_DELETE']),
        ],
      );
      roleRulesOnlyId = r3.insertId;
      const [u3] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids, tenant_id) VALUES (?, ?, ?, ?, ?)',
        ['QA Cap Rules', `qa.cap.rules.${suffix}@example.com`, 'hash', JSON.stringify([roleRulesOnlyId]), tenantId],
      );
      userRulesOnlyId = u3.insertId;
      invalidatePermissionsCacheForUser(userRulesOnlyId);
    });

    afterAll(async () => {
      try {
        for (const uid of [userCapOnlyId, userNoCapId, userRulesOnlyId]) {
          if (uid) await pool.query('DELETE FROM users WHERE id = ?', [uid]);
        }
        for (const rid of [roleCapOnlyId, roleNoCapId, roleRulesOnlyId]) {
          if (rid) await pool.query('DELETE FROM roles WHERE id = ?', [rid]);
        }
      } finally {
        if (savedLoggedInUserPermissionsJson != null) {
          try {
            await pool.query('UPDATE roles SET permissions = ? WHERE name = ?', [
              savedLoggedInUserPermissionsJson,
              LOGGED_IN_USER_ROLE_NAME,
            ]);
            clearPermissionsCache();
          } catch (e) {
            console.error('capacityAssessment.integration: failed to restore LoggedInUser permissions', e);
          }
        }
      }
    });

    test('CAPACITY-only user: templates + evaluate OK; admin returns 403', async () => {
      const list = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userCapOnlyId));
      expect(list.status).toBe(200);
      const ev = await request(app)
        .post('/api/capacity-assessment/evaluate')
        .set('x-user-id', String(userCapOnlyId))
        .set('Content-Type', 'application/json')
        .send({ templateCode: 'private_standard', input: { isPoc: true } });
      expect(ev.status).toBe(200);
      const admin = await request(app).get('/api/capacity-assessment/admin/versions').set('x-user-id', String(userCapOnlyId));
      expect(admin.status).toBe(403);
    });

    test('user without CAPACITY/QUOTES/PROJECTS: templates returns 403', async () => {
      const res = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userNoCapId));
      expect(res.status).toBe(403);
    });

    test('CAPACITY_RULES-only user: admin list OK; evaluate routes return 403', async () => {
      const admin = await request(app).get('/api/capacity-assessment/admin/versions').set('x-user-id', String(userRulesOnlyId));
      expect(admin.status).toBe(200);
      const list = await request(app).get('/api/capacity-assessment/templates').set('x-user-id', String(userRulesOnlyId));
      expect(list.status).toBe(403);
    });
  });
});
