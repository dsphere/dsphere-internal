/**
 * Integration tests for qa.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/qa/qa.routes.integration.test.js
 *   (or simply: npm test -- modules/qa/qa.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import qaRoutes from './qa.routes.js';
import qaModuleRoutes from './qaModule.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('qa.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let _teamId;

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'QA Routes Test Tenant',
        slug: `qa-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'QA Test Team',
        tenant_id: tenantId
      }
    });
    teamId = team.id;

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'QA Test User',
        email: `qa-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'QU001'
      }
    });
    userId = user.id;
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.qa_test_cases.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.qa_test_case_archives.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.qa_environments.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.qa_environment_accounts.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.qa_inventories.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── Setup ───────────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Simulate auth middleware: inject tenantId via resolvedTenant
    app.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      next();
    });
    app.use('/api/qa', qaRoutes);
    // Mount module routes separately (they have their own middleware)
    const moduleApp = express();
    moduleApp.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      next();
    });
    moduleApp.use('/', qaModuleRoutes);
    app.use('/api/qa/modules', moduleApp);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = (uid) => ({
    'x-user-id': String(uid ?? userId),
    'Content-Type': 'application/json'
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TENANT GUARD — middleware that resolves tenant from user or rejects with 403
  // ═══════════════════════════════════════════════════════════════════════════

  it('returns 403 when tenant context is missing and x-user-id is not provided', async () => {
    const appNoTenant = express();
    appNoTenant.use(express.json());
    appNoTenant.use('/api/qa', qaRoutes);

    const res = await request(appNoTenant)
      .get('/api/qa/test-cases')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Tenant context is required' });
  });

  it('returns 403 when tenant cannot be resolved from x-user-id', async () => {
    const appNoTenant = express();
    appNoTenant.use(express.json());
    appNoTenant.use('/api/qa', qaRoutes);

    const res = await request(appNoTenant)
      .get('/api/qa/test-cases')
      .set('x-user-id', '999999')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Tenant context is required' });
  });

  it('uses existing tenant context without user lookup when resolvedTenant is present', async () => {
    const res = await request(app)
      .get('/api/qa/test-cases')
      .set(authHeaders());

    // Should not throw 403 — tenant is resolved via middleware
    expect(res.status).not.toBe(403);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/test-cases
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/test-cases returns empty array when no test cases exist', async () => {
    const res = await request(app)
      .get('/api/qa/test-cases')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(0);
  });

  it('GET /api/qa/test-cases returns created test cases', async () => {
    // Create test case directly in DB
    const testCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        title: 'Test Case for Integration',
        priority: 'Level 1',
        status: 'active'
      }
    });

    const res = await request(app)
      .get('/api/qa/test-cases')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].title).toBe('Test Case for Integration');

    await prisma.qa_test_cases.delete({ where: { id: testCase.id } });
  });

  it('GET /api/qa/test-cases does not return test cases from other tenants', async () => {
    // Create another tenant with its own test case
    const otherTenantId = randomUUID();
    await prisma.tenants.create({
      data: {
        id: otherTenantId,
        name: 'Other QA Tenant',
        slug: `other-qa-${Date.now()}`,
        key_shard_1: '1'.repeat(64)
      }
    });

    const otherTestCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: otherTenantId,
        id: randomUUID(),
        title: 'Other Tenant Test Case',
        priority: 'Level 2',
        status: 'active'
      }
    });

    const res = await request(app)
      .get('/api/qa/test-cases')
      .set(authHeaders());

    expect(res.status).toBe(200);
    const titles = res.body.data.map(tc => tc.title);
    expect(titles).not.toContain('Other Tenant Test Case');

    // Cleanup
    await prisma.qa_test_cases.delete({ where: { id: otherTestCase.id } });
    await prisma.tenants.delete({ where: { id: otherTenantId } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // POST /api/qa/test-cases
  // ═══════════════════════════════════════════════════════════════════════════

  it('POST /api/qa/test-cases creates a new test case', async () => {
    const payload = {
      title: 'New Integration Test Case',
      priority: 'Level 2',
      status: 'active',
      expections: 'Should pass integration test'
    };

    const res = await request(app)
      .post('/api/qa/test-cases')
      .set(authHeaders())
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('New Integration Test Case');
    expect(res.body.tenant_id).toBe(tenantId);

    // Verify in DB
    const created = await prisma.qa_test_cases.findFirst({
      where: { title: 'New Integration Test Case', tenant_id: tenantId }
    });
    expect(created).not.toBeNull();
    expect(created.priority).toBe('Level 2');

    await prisma.qa_test_cases.delete({ where: { id: created.id } });
  });

  it('POST /api/qa/test-cases returns 400 when title is missing', async () => {
    const res = await request(app)
      .post('/api/qa/test-cases')
      .set(authHeaders())
      .send({ priority: 'Level 1' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/test-cases/:id
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/test-cases/:id returns a test case by id', async () => {
    const testCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        title: 'Find Me By ID',
        priority: 'Level 3',
        status: 'active'
      }
    });

    const res = await request(app)
      .get(`/api/qa/test-cases/${testCase.id}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Find Me By ID');
    expect(res.body.id).toBe(testCase.id);

    await prisma.qa_test_cases.delete({ where: { id: testCase.id } });
  });

  it('GET /api/qa/test-cases/:id returns 404 for unknown id', async () => {
    const res = await request(app)
      .get(`/api/qa/test-cases/${randomUUID()}`)
      .set(authHeaders());

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Test case not found');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // PUT /api/qa/test-cases/:id
  // ═══════════════════════════════════════════════════════════════════════════

  it('PUT /api/qa/test-cases/:id updates a test case', async () => {
    const testCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        title: 'Original Title',
        priority: 'Level 2',
        status: 'active'
      }
    });

    const res = await request(app)
      .put(`/api/qa/test-cases/${testCase.id}`)
      .set(authHeaders())
      .send({ title: 'Updated Title', priority: 'Level 1' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated Title');
    expect(res.body.priority).toBe('Level 1');

    // Verify in DB
    const updated = await prisma.qa_test_cases.findUnique({ where: { id: testCase.id } });
    expect(updated.title).toBe('Updated Title');

    await prisma.qa_test_cases.delete({ where: { id: testCase.id } });
  });

  it('PUT /api/qa/test-cases/:id returns 404 for unknown id', async () => {
    const res = await request(app)
      .put(`/api/qa/test-cases/${randomUUID()}`)
      .set(authHeaders())
      .send({ title: 'Updated' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Test case not found');
  });

  it('PUT /api/qa/test-cases/:id returns 400 when title is empty', async () => {
    const testCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        title: 'Title to Empty',
        priority: 'Level 2',
        status: 'active'
      }
    });

    const res = await request(app)
      .put(`/api/qa/test-cases/${testCase.id}`)
      .set(authHeaders())
      .send({ title: '' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');

    await prisma.qa_test_cases.delete({ where: { id: testCase.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // DELETE /api/qa/test-cases/:id
  // ═══════════════════════════════════════════════════════════════════════════

  it('DELETE /api/qa/test-cases/:id deletes a test case', async () => {
    const testCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        title: 'To Be Deleted',
        priority: 'Level 3',
        status: 'active'
      }
    });

    const res = await request(app)
      .delete(`/api/qa/test-cases/${testCase.id}`)
      .set(authHeaders());

    expect(res.status).toBe(204);

    // Verify deleted from DB
    const deleted = await prisma.qa_test_cases.findUnique({ where: { id: testCase.id } });
    expect(deleted).toBeNull();
  });

  it('DELETE /api/qa/test-cases/:id returns 404 for unknown id', async () => {
    const res = await request(app)
      .delete(`/api/qa/test-cases/${randomUUID()}`)
      .set(authHeaders());

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Test case not found');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/inventories
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/inventories returns inventories for tenant', async () => {
    // Create inventory
    const inventory = await prisma.qa_inventories.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        name: 'QA Inventory 1',
        description: 'Test inventory for integration'
      }
    });

    const res = await request(app)
      .get('/api/qa/inventories')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);

    await prisma.qa_inventories.delete({ where: { id: inventory.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // POST /api/qa/inventories
  // ═══════════════════════════════════════════════════════════════════════════

  it('POST /api/qa/inventories creates a new inventory', async () => {
    const payload = {
      name: 'New Integration Inventory',
      description: 'Created via integration test'
    };

    const res = await request(app)
      .post('/api/qa/inventories')
      .set(authHeaders())
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('New Integration Inventory');
    expect(res.body.tenant_id).toBe(tenantId);

    await prisma.qa_inventories.delete({ where: { id: res.body.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/environments
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/environments returns environments for tenant', async () => {
    // Create environment
    const env = await prisma.qa_environments.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        name: 'QA Env Integration',
        type: 'staging'
      }
    });

    const res = await request(app)
      .get('/api/qa/environments')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    await prisma.qa_environments.delete({ where: { id: env.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // POST /api/qa/environments
  // ═══════════════════════════════════════════════════════════════════════════

  it('POST /api/qa/environments creates a new environment', async () => {
    const payload = {
      name: 'New Integration Env',
      type: 'development',
      description: 'Test environment'
    };

    const res = await request(app)
      .post('/api/qa/environments')
      .set(authHeaders())
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('New Integration Env');

    await prisma.qa_environments.delete({ where: { id: res.body.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/environment-accounts
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/environment-accounts returns accounts for tenant', async () => {
    // Create environment first, then account
    const env = await prisma.qa_environments.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        name: 'Env for Accounts',
        type: 'staging'
      }
    });

    const account = await prisma.qa_environment_accounts.create({
      data: {
        tenant_id: tenantId,
        id: randomUUID(),
        environment_id: env.id,
        username: 'testuser',
        password: 'encrypted_password'
      }
    });

    const res = await request(app)
      .get('/api/qa/environment-accounts')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    await prisma.qa_environment_accounts.delete({ where: { id: account.id } });
    await prisma.qa_environments.delete({ where: { id: env.id } });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/dashboard
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/dashboard returns dashboard data', async () => {
    const res = await request(app)
      .get('/api/qa/dashboard')
      .set(authHeaders());

    expect(res.status).toBe(200);
    // Dashboard should return some stats/data structure
    expect(res.body).toHaveProperty('total') || expect(typeof res.body).toBe('object');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GET /api/qa/test-case-archives
  // ═══════════════════════════════════════════════════════════════════════════

  it('GET /api/qa/test-case-archives returns archives for tenant', async () => {
    const res = await request(app)
      .get('/api/qa/test-case-archives')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Edge cases
  // ═══════════════════════════════════════════════════════════════════════════

  it('returns 404 for unknown routes under /api/qa', async () => {
    const res = await request(app)
      .get('/api/qa/unknown-route')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });

  it('POST /api/qa/test-cases returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/qa/test-cases')
      .set(authHeaders())
      .set('Content-Type', 'application/json')
      .send('not valid json');

    expect(res.status).toBe(400);
  });

  it('cross-tenant isolation: test cases are isolated by tenant', async () => {
    // Create another tenant with a user
    const otherTenantId = randomUUID();
    await prisma.tenants.create({
      data: {
        id: otherTenantId,
        name: 'Other QA Tenant Isolation',
        slug: `other-qa-iso-${Date.now()}`,
        key_shard_1: '2'.repeat(64)
      }
    });

    const otherTeam = await prisma.teams.create({
      data: {
        name: 'Other QA Team Isolation',
        tenant_id: otherTenantId
      }
    });

    const otherUser = await prisma.users.create({
      data: {
        tenant_id: otherTenantId,
        name: 'Other QA User',
        email: `other-qa-iso-${Date.now()}@test.com`,
        team_id: otherTeam.id,
        employee_no: 'OQ001'
      }
    });

    // Create test case in other tenant
    const otherTestCase = await prisma.qa_test_cases.create({
      data: {
        tenant_id: otherTenantId,
        id: randomUUID(),
        title: 'Other Tenant Exclusive Case',
        priority: 'Level 1',
        status: 'active'
      }
    });

    // Query from our tenant — should not see other's test case
    const res = await request(app)
      .get('/api/qa/test-cases')
      .set(authHeaders());

    expect(res.status).toBe(200);
    const titles = res.body.data.map(tc => tc.title);
    expect(titles).not.toContain('Other Tenant Exclusive Case');

    // Cleanup
    await prisma.qa_test_cases.delete({ where: { id: otherTestCase.id } });
    await prisma.users.delete({ where: { id: otherUser.id } });
    await prisma.teams.delete({ where: { id: otherTeam.id } });
    await prisma.tenants.delete({ where: { id: otherTenantId } });
  });
});
