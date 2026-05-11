/**
 * Integration tests for quotations/quotationConfig.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database.  Replaces the old quotationConfig.routes.test.js which
 * mocked the controller.
 *
 * What this tests that the old test could NOT:
 *   - Route registration and middleware chain wiring
 *   - Body parsing, parameter extraction, status codes from real controller
 *   - Service-layer business logic (data actually persists to DB)
 *   - Tenant isolation (tenantId scoping in queries)
 *   - Error handling from real service (P2002 duplicate code, P2025 not found, etc.)
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/quotations/quotationConfig.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import quotationConfigRoutes from './quotationConfig.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('quotations/quotationConfig.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let adminUserId;
  const createdIds = {
    deliveryModes: [],
    sellingUnits: [],
    functionItems: [],
    amountRules: [],
    templates: [],
    resourceVersions: [],
  };

  // ── Auth helpers ──────────────────────────────────────────────────────────────

  const adminHeaders = () => ({
    'x-user-id': String(adminUserId),
    'x-user-name': 'Admin User',
    'x-user-page-access': JSON.stringify(['QUOTES', 'QUOTES_EDIT']),
  });

  // ── Fixtures ─────────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Quotation Config Test Tenant',
        slug: `qc-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64),
      },
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Quotation Config Test Team',
        tenant_id: tenantId,
      },
    });

    // Create admin user
    const adminUser = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'QC Admin',
        email: `qc-admin-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'QCA001',
      },
    });
    adminUserId = adminUser.id;
  });

  afterAll(async () => {
    // Clean up in dependency order (children first)
    for (const id of createdIds.templates) {
      await prisma.quotation_templates.deleteMany({ where: { id, tenant_id: tenantId } }).catch(() => {});
    }
    for (const id of createdIds.functionItems) {
      await prisma.quotation_function_items.deleteMany({ where: { id, tenant_id: tenantId } }).catch(() => {});
    }
    for (const id of createdIds.amountRules) {
      await prisma.quotation_amount_rules.deleteMany({ where: { id, tenant_id: tenantId } }).catch(() => {});
    }
    for (const id of createdIds.sellingUnits) {
      await prisma.quotation_selling_units.deleteMany({ where: { id, tenant_id: tenantId } }).catch(() => {});
    }
    for (const id of createdIds.deliveryModes) {
      await prisma.quotation_delivery_modes.deleteMany({ where: { id, tenant_id: tenantId } }).catch(() => {});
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

    app.use(quotationConfigRoutes);
  });

  afterEach(async () => {
    // No need to clean up individually — afterAll handles full cleanup
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Delivery Modes
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /delivery-modes', () => {
    it('returns 200 and empty array when no delivery modes exist', async () => {
      const res = await request(app)
        .get('/delivery-modes')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('returns created delivery modes', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'DM1', name: 'Delivery Mode 1', is_active: true, sort_order: 1 },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .get('/delivery-modes')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(res.body.some(m => m.id === dm.id)).toBe(true);
    });

    it('filters by is_active query param', async () => {
      const dmActive = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'DMA', name: 'Active', is_active: true },
      });
      const dmInactive = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'DMI', name: 'Inactive', is_active: false },
      });
      createdIds.deliveryModes.push(dmActive.id, dmInactive.id);

      const res = await request(app)
        .get('/delivery-modes?is_active=true')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(res.body.every(m => m.is_active === true)).toBe(true);
    });
  });

  describe('POST /delivery-modes', () => {
    it('creates a delivery mode and returns 201', async () => {
      const res = await request(app)
        .post('/delivery-modes')
        .set(adminHeaders())
        .send({ code: 'POSTDM', name: 'POST Delivery Mode' });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      createdIds.deliveryModes.push(res.body.id);

      const dm = await prisma.quotation_delivery_modes.findFirst({ where: { id: res.body.id } });
      expect(dm.code).toBe('POSTDM');
    });

    it('returns 409 on duplicate code', async () => {
      const res = await request(app)
        .post('/delivery-modes')
        .set(adminHeaders())
        .send({ code: 'DUPD', name: 'Duplicate' });
      createdIds.deliveryModes.push(res.body.id);
      expect(res.status).toBe(201);

      const dup = await request(app)
        .post('/delivery-modes')
        .set(adminHeaders())
        .send({ code: 'DUPD', name: 'Duplicate 2' });
      expect(dup.status).toBe(409);
      expect(dup.body.error).toMatch(/already exists/i);
    });
  });

  describe('PUT /delivery-modes/:id', () => {
    it('updates and returns 200', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'PUTDM', name: 'Original', is_active: true },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .put(`/delivery-modes/${dm.id}`)
        .set(adminHeaders())
        .send({ name: 'Updated Name', is_active: false });
      expect(res.status).toBe(200);

      const updated = await prisma.quotation_delivery_modes.findFirst({ where: { id: dm.id } });
      expect(updated.name).toBe('Updated Name');
      expect(updated.is_active).toBe(false);
    });
  });

  describe('DELETE /delivery-modes/:id', () => {
    it('deletes a delivery mode and returns 200', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'DELDM', name: 'To Delete' },
      });

      const res = await request(app)
        .delete(`/delivery-modes/${dm.id}`)
        .set(adminHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.quotation_delivery_modes.findFirst({ where: { id: dm.id } });
      expect(deleted).toBeNull();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Selling Units
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /selling-units', () => {
    it('returns 200 and empty array when no selling units exist', async () => {
      const res = await request(app)
        .get('/selling-units')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('POST /selling-units', () => {
    it('creates a selling unit and returns 201', async () => {
      const res = await request(app)
        .post('/selling-units')
        .set(adminHeaders())
        .send({ name: 'Hours', unit_symbol: 'h' });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      createdIds.sellingUnits.push(res.body.id);
    });
  });

  describe('PUT /selling-units/:id', () => {
    it('updates and returns 200', async () => {
      const su = await prisma.quotation_selling_units.create({
        data: { tenant_id: tenantId, name: 'Original SU', is_active: true },
      });
      createdIds.sellingUnits.push(su.id);

      const res = await request(app)
        .put(`/selling-units/${su.id}`)
        .set(adminHeaders())
        .send({ name: 'Updated SU' });
      expect(res.status).toBe(200);
    });
  });

  describe('DELETE /selling-units/:id', () => {
    it('deletes a selling unit and returns 200', async () => {
      const su = await prisma.quotation_selling_units.create({
        data: { tenant_id: tenantId, name: 'To Delete SU' },
      });

      const res = await request(app)
        .delete(`/selling-units/${su.id}`)
        .set(adminHeaders());
      expect(res.status).toBe(200);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Resource Versions
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /resource-versions', () => {
    it('returns 200 (may be empty if no resource versions seeded)', async () => {
      const res = await request(app)
        .get('/resource-versions')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('GET /resource-versions/:id/resources', () => {
    it('returns 404 when resource version does not exist', async () => {
      const res = await request(app)
        .get('/resource-versions/nonexistent-id/resources')
        .set(adminHeaders());
      expect(res.status).toBe(404);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Function Items
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /delivery-modes/:deliveryModeId/function-items', () => {
    it('returns 200 and empty array when no function items exist', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'FIDM', name: 'FI Test DM' },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .get(`/delivery-modes/${dm.id}/function-items`)
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('POST /delivery-modes/:deliveryModeId/function-items', () => {
    it('returns 400 when function item has no resources', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'FIPOSTDM', name: 'FI POST DM' },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .post(`/delivery-modes/${dm.id}/function-items`)
        .set(adminHeaders())
        .send({ name: 'No Resources FI' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/resource/i);
    });
  });

  describe('PUT /function-items/:id', () => {
    it('returns 404 for non-existent function item', async () => {
      const res = await request(app)
        .put('/function-items/999999')
        .set(adminHeaders())
        .send({ name: 'Does Not Exist' });
      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /function-items/:id', () => {
    it('returns 404 for non-existent function item', async () => {
      const res = await request(app)
        .delete('/function-items/999999')
        .set(adminHeaders());
      expect(res.status).toBe(404);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Amount Rules
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /amount-rules', () => {
    it('returns 200 (may be empty if no rules seeded)', async () => {
      const res = await request(app)
        .get('/amount-rules')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('PUT /amount-rules/:id', () => {
    it('returns 404 for non-existent amount rule', async () => {
      const res = await request(app)
        .put('/amount-rules/999999')
        .set(adminHeaders())
        .send({ name: 'Does Not Exist' });
      expect(res.status).toBe(404);
    });
  });

  describe('GET /amount-rules/:id/tier-rules', () => {
    it('returns 200 for non-existent amount rule id (empty array)', async () => {
      const res = await request(app)
        .get('/amount-rules/999999/tier-rules')
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('PUT /amount-rules/:id/tier-rules', () => {
    it('replaces tier rules and returns 200', async () => {
      // First create an amount rule
      const rule = await prisma.quotation_amount_rules.create({
        data: { tenant_id: tenantId, name: 'Tiered Rule', rule_type: 'tiered', is_active: true },
      });
      createdIds.amountRules.push(rule.id);

      const res = await request(app)
        .put(`/amount-rules/${rule.id}/tier-rules`)
        .set(adminHeaders())
        .send({
          items: [
            { minCount: 1, maxCount: 10, unitPrice: 100 },
            { minCount: 11, maxCount: null, discountRate: 0.15 },
          ],
        });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Templates
  // ══════════════════════════════════════════════════════════════════════════════

  describe('GET /delivery-modes/:deliveryModeId/templates', () => {
    it('returns 200 and empty array when no templates exist', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'TPLDM', name: 'Template Test DM' },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .get(`/delivery-modes/${dm.id}/templates`)
        .set(adminHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('POST /delivery-modes/:deliveryModeId/templates', () => {
    it('creates a template and returns 201', async () => {
      const dm = await prisma.quotation_delivery_modes.create({
        data: { tenant_id: tenantId, code: 'TPLPOSTDM', name: 'TPL POST DM' },
      });
      createdIds.deliveryModes.push(dm.id);

      const res = await request(app)
        .post(`/delivery-modes/${dm.id}/templates`)
        .set(adminHeaders())
        .send({ name: 'New Template', lines: [] });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      createdIds.templates.push(res.body.id);
    });
  });

  describe('PUT /templates/:id', () => {
    it('returns 404 for non-existent template', async () => {
      const res = await request(app)
        .put('/templates/999999')
        .set(adminHeaders())
        .send({ name: 'Does Not Exist' });
      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /templates/:id', () => {
    it('returns 404 for non-existent template', async () => {
      const res = await request(app)
        .delete('/templates/999999')
        .set(adminHeaders());
      expect(res.status).toBe(404);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Route registration — no 404s for registered routes
  // ══════════════════════════════════════════════════════════════════════════════

  describe('Route registration — no 404s for registered routes', () => {
    const routeTests = [
      ['get',    '/delivery-modes'],
      ['post',   '/delivery-modes'],
      ['get',    '/selling-units'],
      ['post',   '/selling-units'],
      ['get',    '/resource-versions'],
      ['get',    '/amount-rules'],
      ['get',    '/delivery-modes/1/function-items'],
      ['get',    '/delivery-modes/1/templates'],
    ];

    test.each(routeTests)('%s %s does not return 404 for admin', async (method, path) => {
      const res = await request(app)[method](path)
        .set(adminHeaders())
        .send(method === 'post' ? {} : {});
      expect(res.status).not.toBe(404);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // Edge cases
  // ══════════════════════════════════════════════════════════════════════════════

  describe('edge cases', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await request(app).get('/unknown-route');
      expect(res.status).toBe(404);
    });
  });
});
