/**
 * Integration tests for metadata.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database.  Replaces the old metadata.routes.test.js which
 * mocked the controller and only verified "not 404".
 *
 * What this tests that the old test could NOT:
 *   - Route registration and middleware chain wiring
 *   - requireTenantContext / requireApiPermission('CUSTOMERS') enforcement
 *   - Status codes and response body from real controller
 *   - Service-layer business logic (e.g. getIndustries fetches real data)
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/metadata/metadata.routes.integration.test.js
 *   (or simply: npm test -- modules/metadata/metadata.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import metadataRoutes from './metadata.routes.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('metadata.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  const createdChannelIds = [];

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
      [tenantId, 'Metadata Routes Test Tenant', `mr-test-${Date.now()}`, '0'.repeat(64)]
    );

    // Create team
    const [teamResult] = await pool.query(
      `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
      ['Metadata Test Team', tenantId]
    );
    const teamId = teamResult.insertId;

    // Create user
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no) VALUES (?, ?, ?, ?, ?)`,
      [tenantId, 'Metadata User', `metadata-user-${Date.now()}@test.com`, teamId, 'MU001']
    );
    userId = Number(userResult.insertId);
  });

  afterAll(async () => {
    // Clean up channels created during tests
    for (const id of createdChannelIds) {
      await pool.query(`DELETE FROM communication_channels WHERE id = ?`, [id]).catch(() => {});
    }
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ── App builder ─────────────────────────────────────────────────────────────
  // Builds a minimal Express app with the metadata routes.  Does NOT mount the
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
      const tenantIdHeader = req.headers['x-tenant-id'];
      let pageAccess = [];
      if (pageAccessHeader) {
        try { pageAccess = JSON.parse(pageAccessHeader); } catch {}
      }
      if (userId) {
        req.auth = {
          userId: Number(userId),
          tenantId: tenantIdHeader || tenantId,
          pageAccess,
        };
      }
      req.user = userId ? { id: Number(userId) } : undefined;
      next();
    });

    app.use(metadataRoutes);
  });

  afterEach(() => {
    createdChannelIds.length = 0;
  });

  // ── Helper to make authenticated requests with page-access header ────────────

  const userHeaders = (overrides = {}) => ({
    'x-user-id': String(userId),
    'x-tenant-id': tenantId,
    'x-user-page-access': JSON.stringify(['CUSTOMERS']),
    ...overrides,
  });

  const noPermissionHeaders = () => ({
    'x-user-id': String(userId),
    'x-tenant-id': tenantId,
    'x-user-page-access': JSON.stringify([]),
  });

  // ── GET /industries ──────────────────────────────────────────────────────────

  describe('GET /industries', () => {
    it('returns 200 and an array of industries', async () => {
      const res = await request(app)
        .get('/industries')
        .set(userHeaders());

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('returns 401 without auth', async () => {
      const res = await request(app).get('/industries');
      expect(res.status).toBe(401);
    });

    it('returns 403 without CUSTOMERS permission', async () => {
      const res = await request(app)
        .get('/industries')
        .set(noPermissionHeaders());
      expect(res.status).toBe(403);
    });
  });

  // ── GET /channels ────────────────────────────────────────────────────────────

  describe('GET /channels', () => {
    it('returns 200 and an array of channels', async () => {
      const res = await request(app)
        .get('/channels')
        .set(userHeaders());

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('returns 401 without auth', async () => {
      const res = await request(app).get('/channels');
      expect(res.status).toBe(401);
    });

    it('returns 403 without CUSTOMERS permission', async () => {
      const res = await request(app)
        .get('/channels')
        .set(noPermissionHeaders());
      expect(res.status).toBe(403);
    });
  });

  // ── Route registration completeness ─────────────────────────────────────────

  describe('Route registration — no 404s for known routes', () => {
    const routeTests = [
      ['get', '/industries'],
      ['get', '/channels'],
    ];

    test.each(routeTests)('%s %s does not return 404 for authorized user', async (method, path) => {
      const res = await request(app)[method](path)
        .set(userHeaders());
      expect(res.status).not.toBe(404);
    });

    it('GET /unknown returns 404', async () => {
      const res = await request(app)
        .get('/unknown')
        .set(userHeaders());
      expect(res.status).toBe(404);
    });
  });
});
