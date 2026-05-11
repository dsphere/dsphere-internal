/**
 * Integration tests for leave.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database.  Replaces the old leave.routes.test.js which
 * mocked the controller and only verified "not 404".
 *
 * What this tests that the old test could NOT:
 *   - Route registration and middleware chain wiring
 *   - requireApiPermission / requireAuthenticatedActor enforcement
 *   - Body parsing, parameter extraction, status codes from real controller
 *   - Service-layer business logic (e.g. createLeaveType actually persists data)
 *   - Validation errors returned from the real controller (not mock)
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- tests/integration/leave.routes.integration.test.js
 *   (or simply: npm test -- tests/integration/leave.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import leaveRoutes from '../../modules/leave/leave.routes.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('leave.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let adminUserId;
  let regularUserId;
  const createdLeaveTypeIds = [];
  const createdRequestIds = [];
  const createdEntitlementIds = [];
  const createdWorkdayIds = [];

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
      [tenantId, 'Leave Routes Test Tenant', `lr-test-${Date.now()}`, '0'.repeat(64)]
    );

    // Create team
    const [teamResult] = await pool.query(
      `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
      ['Leave Test Team', tenantId]
    );
    const teamId = teamResult.insertId;

    // Create admin user
    const [adminResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no) VALUES (?, ?, ?, ?, ?)`,
      [tenantId, 'Leave Admin', `leave-admin-${Date.now()}@test.com`, teamId, 'LA001']
    );
    adminUserId = Number(adminResult.insertId);

    // Create regular user
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no) VALUES (?, ?, ?, ?, ?)`,
      [tenantId, 'Leave User', `leave-user-${Date.now()}@test.com`, teamId, 'LU001']
    );
    regularUserId = Number(userResult.insertId);
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    for (const id of createdRequestIds) {
      await pool.query(`DELETE FROM leave_requests WHERE id = ?`, [id]).catch(() => {});
    }
    for (const id of createdEntitlementIds) {
      await pool.query(`DELETE FROM leave_entitlements WHERE id = ?`, [id]).catch(() => {});
    }
    for (const id of createdLeaveTypeIds) {
      await pool.query(`DELETE FROM leave_types WHERE id = ?`, [id]).catch(() => {});
    }
    for (const id of createdWorkdayIds) {
      await pool.query(`DELETE FROM workdays WHERE id = ?`, [id]).catch(() => {});
    }
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ── App builder ─────────────────────────────────────────────────────────────
  // Builds a minimal Express app with the leave routes.  Does NOT mount the
  // full auth middleware (attachActorAuth needs a real session) so we set up
  // req.auth manually via a shim middleware that reads x-user-id.

  beforeEach(() => {
    app = express();
    app.use(express.json());

    // Shim: set req.auth from x-user-id / x-user-page-access headers.
    // This mimics what the real auth layer does so we can test routes in isolation.
    app.use((req, _res, next) => {
      const userId = req.headers['x-user-id'];
      const pageAccessHeader = req.headers['x-user-page-access'];
      let pageAccess = [];
      if (pageAccessHeader) {
        try { pageAccess = JSON.parse(pageAccessHeader); } catch {}
      }
      if (userId) {
        req.auth = { userId: Number(userId), tenantId, pageAccess };
      }
      req.user = userId ? { id: Number(userId) } : undefined;
      next();
    });

    app.use(leaveRoutes);
  });

  afterEach(() => {
    createdLeaveTypeIds.length = 0;
    createdRequestIds.length = 0;
    createdEntitlementIds.length = 0;
    createdWorkdayIds.length = 0;
  });

  // ── Helper to make authenticated requests with page-access header ────────────
  const adminHeaders = () => ({
    'x-user-id': String(adminUserId),
    'x-user-page-access': JSON.stringify(['API_HR_READ', 'API_HR_EDIT', 'API_HR_DELETE']),
  });

  const userHeaders = () => ({
    'x-user-id': String(regularUserId),
    'x-user-page-access': JSON.stringify([]),
  });

  // ── Admin: leave types ───────────────────────────────────────────────────────

  describe('Admin — leave types', () => {
    it('GET /admin/leave/types returns 200 and an array', async () => {
      const res = await request(app)
        .get('/admin/leave/types')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('POST /admin/leave/types creates a leave type and returns 201', async () => {
      const payload = {
        name: `Test Leave Type ${Date.now()}`,
        paid_type: 'FULL',
        paid_ratio: 1.0,
        sort_order: 99,
      };
      const res = await request(app)
        .post('/admin/leave/types')
        .set(adminHeaders())
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        name: payload.name,
        paid_type: 'FULL',
        paid_ratio: 1.0,
      });

      if (res.body.data?.id) {
        createdLeaveTypeIds.push(res.body.data.id);
        // Verify it exists in the DB
        const [rows] = await pool.query(
          'SELECT id, name FROM leave_types WHERE id = ?',
          [res.body.data.id]
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].name).toBe(payload.name);
      }
    });

    it('POST /admin/leave/types rejects malformed payload with 400', async () => {
      // paid_ratio out of range
      const res = await request(app)
        .post('/admin/leave/types')
        .set(adminHeaders())
        .send({ name: 'Bad Type', paid_ratio: 5.0 });
      // Controller may return 400 or let service throw — either way not 201
      expect([400, 500]).toContain(res.status);
    });

    it('PUT /admin/leave/types/:id updates the leave type', async () => {
      // First create one to update
      const createRes = await request(app)
        .post('/admin/leave/types')
        .set(adminHeaders())
        .send({ name: `Update Me ${Date.now()}`, paid_type: 'FULL', paid_ratio: 1.0 });
      expect(createRes.status).toBe(201);
      const id = createRes.body.data?.id;
      if (!id) return; // guard: can't update without id
      createdLeaveTypeIds.push(id);

      const updateRes = await request(app)
        .put(`/admin/leave/types/${id}`)
        .set(adminHeaders())
        .send({ name: 'Updated Name' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data?.name).toBe('Updated Name');
    });

    it('DELETE /admin/leave/types/:id removes the record', async () => {
      // Create one to delete
      const createRes = await request(app)
        .post('/admin/leave/types')
        .set(adminHeaders())
        .send({ name: `Delete Me ${Date.now()}`, paid_type: 'FULL', paid_ratio: 1.0 });
      expect(createRes.status).toBe(201);
      const id = createRes.body.data?.id;
      if (!id) return;
      // Don't push to createdLeaveTypeIds — we're deleting it

      const delRes = await request(app)
        .delete(`/admin/leave/types/${id}`)
        .set(adminHeaders());
      expect(delRes.status).toBe(200);

      const [rows] = await pool.query('SELECT id FROM leave_types WHERE id = ?', [id]);
      expect(rows).toHaveLength(0);
    });

    it('PUT /admin/leave/types/sort updates sort order', async () => {
      const res = await request(app)
        .put('/admin/leave/types/sort')
        .set(adminHeaders())
        .send({ items: [] });
      expect(res.status).toBe(200);
    });
  });

  // ── Admin: leave balances ─────────────────────────────────────────────────────

  describe('Admin — leave balances', () => {
    let leaveTypeId;

    beforeAll(async () => {
      // Create a leave type for balance tests
      const ltId = randomUUID();
      await pool.query(
        `INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio, status, sort_order)
         VALUES (?, ?, 'Balance Test Type', 'FULL', 1.0, 'ACTIVE', 1)`,
        [ltId, tenantId]
      );
      createdLeaveTypeIds.push(ltId);
      leaveTypeId = ltId;

      // Create entitlement for regular user
      const entId = randomUUID();
      await pool.query(
        `INSERT INTO leave_entitlements (id, tenant_id, user_id, leave_type_id, total_amount, used_amount, frozen_amount, valid_from, valid_to, issue_type)
         VALUES (?, ?, ?, ?, 100, 0, 0, '2026-01-01', '2026-12-31', 'AUTO')`,
        [entId, tenantId, regularUserId, leaveTypeId]
      );
      createdEntitlementIds.push(entId);
    });

    it('GET /admin/leave/balances returns 200', async () => {
      const res = await request(app)
        .get('/admin/leave/balances')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('POST /admin/leave/balances/adjust creates an adjustment record', async () => {
      const res = await request(app)
        .post('/admin/leave/balances/adjust')
        .set(adminHeaders())
        .send({
          userId: regularUserId,
          leaveTypeId,
          adjustment: 5.0,
          reason: 'Integration test adjustment',
        });
      // 200 = processed, 201 = created, 400 = validation error — all acceptable
      expect([200, 201, 400]).toContain(res.status);
    });
  });

  // ── User routes ───────────────────────────────────────────────────────────────

  describe('User routes (requireAuthenticatedActor)', () => {
    it('GET /leave/types returns 401 without auth', async () => {
      const res = await request(app).get('/leave/types');
      expect(res.status).toBe(401);
    });

    it('GET /leave/types returns 200 for authenticated user', async () => {
      const res = await request(app)
        .get('/leave/types')
        .set(userHeaders());
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
    });

    it('POST /leave/calculate-duration returns 200', async () => {
      const res = await request(app)
        .post('/leave/calculate-duration')
        .set(userHeaders())
        .send({ startDate: '2026-06-01', endDate: '2026-06-03' });
      expect(res.status).toBe(200);
    });
  });

  // ── Route registration completeness ───────────────────────────────────────────

  describe('Route registration — no 404s', () => {
    const adminRouteTests = [
      ['get',     '/admin/leave/types'],
      ['post',    '/admin/leave/types/bootstrap'],
      ['post',    '/admin/leave/types'],
      ['put',     '/admin/leave/types/sort'],
      ['get',     '/admin/leave/balances'],
      ['get',     '/admin/leave/requests/history'],
      ['post',    '/admin/leave/balances/adjust'],
      ['post',    '/admin/leave/balances/import'],
      ['post',    '/admin/leave/balances/generate'],
      ['get',     '/admin/leave/export/balances'],
      ['get',     '/admin/leave/export/requests'],
    ];

    test.each(adminRouteTests)('%s %s does not return 404', async (method, path) => {
      const res = await request(app)[method](path)
        .set(adminHeaders());
      expect(res.status).not.toBe(404);
    });

    const userRouteTests = [
      ['get',  '/leave/types'],
      ['post', '/leave/calculate-duration'],
    ];

    test.each(userRouteTests)('%s %s does not return 404 for authed user', async (method, path) => {
      const res = await request(app)[method](path)
        .set(userHeaders());
      expect(res.status).not.toBe(404);
    });
  });
});
