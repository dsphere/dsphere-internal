/**
 * Integration tests for price_rules/priceRule.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database.  Replaces the old priceRule.routes.test.js which
 * mocked the controller.
 *
 * What this tests that the old test could NOT:
 *   - Route registration and middleware chain wiring
 *   - Body parsing, parameter extraction, status codes from real controller
 *   - Service-layer business logic (price rules actually persist to DB)
 *   - ACL checks (403 responses from real hasApiPermissionFromReq)
 *   - Permission error handling (TENANT_REQUIRED, etc.)
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/price_rules/priceRule.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import priceRuleRoutes from './priceRule.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('price_rules/priceRule.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let adminUserId;
  const createdRuleIds = [];

  // ── Auth helpers ──────────────────────────────────────────────────────────────

  const adminHeaders = () => ({
    'x-user-id': String(adminUserId),
    'x-user-name': 'Admin User',
    'x-user-page-access': JSON.stringify(['API_SETTINGS_READ', 'API_SETTINGS_EDIT']),
  });

  const noPermsHeaders = () => ({
    'x-user-id': String(adminUserId),
    'x-user-name': 'No Perms User',
    'x-user-page-access': JSON.stringify([]),
  });

  // ── Fixtures ─────────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Price Rules Test Tenant',
        slug: `pr-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64),
      },
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Price Rules Test Team',
        tenant_id: tenantId,
      },
    });

    // Create admin user
    const adminUser = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Price Admin',
        email: `price-admin-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'PRA001',
      },
    });
    adminUserId = adminUser.id;
  });

  afterAll(async () => {
    // Clean up price rules first (no foreign key issues)
    if (tenantId) {
      await prisma.price_rules.deleteMany({ where: { tenant_id: tenantId } });
    }
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── App builder ───────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());

    // Shim: set req.auth from headers (mimics real auth layer for route isolation)
    app.use((req, _res, next) => {
      const userId = req.headers['x-user-id'];
      const pageAccessHeader = req.headers['x-user-page-access'];
      const userName = req.headers['x-user-name'];
      let pageAccess = [];
      if (pageAccessHeader) {
        try { pageAccess = JSON.parse(pageAccessHeader); } catch {}
      }
      if (userId) {
        req.auth = { userId: Number(userId), tenantId, pageAccess };
      }
      req.user = userId ? { id: Number(userId) } : undefined;
      req.headers['x-user-name'] = userName;
      next();
    });

    app.use(priceRuleRoutes);
  });

  afterEach(async () => {
    // Clean up created rules after each test
    for (const id of createdRuleIds) {
      await prisma.price_rules.delete({ where: { id } }).catch(() => {});
    }
    createdRuleIds.length = 0;
  });

  // ── GET / ────────────────────────────────────────────────────────────────────

  describe('GET /', () => {
    it('returns 200 and price rules object for admin', async () => {
      // Create some test rules first
      await prisma.price_rules.createMany({
        data: [
          {
            tenant_id: tenantId,
            rule_type: 'Agent',
            level_name: 'Manager',
            discount: 10.00,
          },
          {
            tenant_id: tenantId,
            rule_type: 'Tiered',
            min_qty: 1,
            max_qty: 5,
            discount: 5.00,
          },
        ],
      });

      const res = await request(app)
        .get('/')
        .set(adminHeaders());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('agentRules');
      expect(res.body).toHaveProperty('tieredRules');
      expect(res.body).toHaveProperty('oneTimeRules');
      expect(res.body.agentRules.Manager).toBe(10);
    });

    it('returns 403 when user lacks SETTINGS permission', async () => {
      const res = await request(app)
        .get('/')
        .set(noPermsHeaders());

      expect(res.status).toBe(403);
      expect(res.body).toHaveProperty('error');
    });

    it('returns 401 without auth', async () => {
      const res = await request(app).get('/');
      expect(res.status).toBe(401);
    });

    it('returns empty rules when none exist', async () => {
      const res = await request(app)
        .get('/')
        .set(adminHeaders());

      expect(res.status).toBe(200);
      expect(res.body.agentRules).toEqual({});
      expect(res.body.tieredRules).toEqual([]);
    });
  });

  // ── POST / ───────────────────────────────────────────────────────────────────

  describe('POST /', () => {
    it('saves price rules and returns 200 for admin', async () => {
      const payload = {
        agentRules: {
          Manager: 15.00,
          Senior: 12.50,
        },
        tieredRules: [
          { min: 1, max: 10, discount: 5.00 },
          { min: 11, max: 50, discount: 8.00 },
        ],
        oneTimeRules: {
          firstYearMultiplier: 1.00,
          secondYearMaintenance: 0.15,
        },
      };

      const res = await request(app)
        .post('/')
        .set(adminHeaders())
        .send(payload);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('message', 'Price rules saved successfully');

      // Verify data persisted to DB
      const rows = await prisma.price_rules.findMany({ where: { tenant_id: tenantId } });
      expect(rows.length).toBe(5); // 2 agent + 2 tiered + 1 oneTime (first year only sent)

      const agentManager = rows.find(r => r.rule_type === 'Agent' && r.level_name === 'Manager');
      expect(Number(agentManager.discount)).toBe(15.00);
    });

    it('saves oneTime rules correctly', async () => {
      const payload = {
        agentRules: {},
        tieredRules: [],
        oneTimeRules: {
          firstYearMultiplier: 0.95,
          secondYearMaintenance: 0.20,
        },
      };

      const res = await request(app)
        .post('/')
        .set(adminHeaders())
        .send(payload);

      expect(res.status).toBe(200);

      const rows = await prisma.price_rules.findMany({ where: { tenant_id: tenantId } });
      const firstYear = rows.find(r => r.level_name === 'FirstYearMultiplier');
      const secondYear = rows.find(r => r.level_name === 'SecondYearMaintenance');
      expect(Number(firstYear.discount)).toBe(0.95);
      expect(Number(secondYear.discount)).toBe(0.20);
    });

    it('replaces existing rules on save', async () => {
      // First save
      const firstPayload = {
        agentRules: { Junior: 5.00 },
        tieredRules: [],
        oneTimeRules: {},
      };

      await request(app)
        .post('/')
        .set(adminHeaders())
        .send(firstPayload);

      // Second save with different data
      const secondPayload = {
        agentRules: { Junior: 8.00, Lead: 12.00 },
        tieredRules: [{ min: 1, max: 20, discount: 3.00 }],
        oneTimeRules: { firstYearMultiplier: 0.90 },
      };

      const res = await request(app)
        .post('/')
        .set(adminHeaders())
        .send(secondPayload);

      expect(res.status).toBe(200);

      const rows = await prisma.price_rules.findMany({ where: { tenant_id: tenantId } });
      // Should have 4 rules: 2 agent + 1 tiered + 1 oneTime (previous 1 agent rule was replaced)
      expect(rows.length).toBe(4);

      const juniorRule = rows.find(r => r.level_name === 'Junior');
      expect(Number(juniorRule.discount)).toBe(8.00);
    });

    it('returns 403 when user lacks SETTINGS permission', async () => {
      const res = await request(app)
        .post('/')
        .set(noPermsHeaders())
        .send({ agentRules: {}, tieredRules: [], oneTimeRules: {} });

      expect(res.status).toBe(403);
    });

    it('returns 401 without auth', async () => {
      const res = await request(app)
        .post('/')
        .send({ agentRules: {}, tieredRules: [], oneTimeRules: {} });

      expect(res.status).toBe(401);
    });
  });

  // ── Route registration — no 404s ─────────────────────────────────────────────

  describe('Route registration — no 404s for registered routes', () => {
    const routeTests = [
      ['get',    '/'],
      ['post',   '/'],
    ];

    test.each(routeTests)('%s %s does not return 404 for admin', async (method, path) => {
      const res = await request(app)[method](path)
        .set(adminHeaders())
        .send(method === 'post' ? { agentRules: {}, tieredRules: [], oneTimeRules: {} } : {});
      expect(res.status).not.toBe(404);
    });
  });

  // ── Edge case: unknown route ─────────────────────────────────────────────────

  describe('edge cases', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await request(app).get('/unknown-route');
      expect(res.status).toBe(404);
    });
  });
});
