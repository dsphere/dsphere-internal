/**
 * Integration tests for approval_center/approvalCenter.routes.js
 *
 * Real HTTP integration tests: actual Express router, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- modules/approval_center/approvalCenter.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import approvalCenterRoutes from './approvalCenter.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('approval_center/approvalCenter.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let teamId;
  let TEST_INSTANCE_ID;
  let TEST_TASK_ID;

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();
    TEST_INSTANCE_ID = `ins_test_${randomUUID().slice(0, 8)}`;
    TEST_TASK_ID = `task_test_${randomUUID().slice(0, 8)}`;

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Approval Center Routes Test Tenant',
        slug: `approval-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Approval Center Test Team',
        tenant_id: tenantId
      }
    });
    teamId = team.id;

    // Create user with permissions
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Approval Test User',
        email: `approval-user-${Date.now()}@test.com`,
        team_id: teamId,
        employee_no: 'AU001'
      }
    });
    userId = user.id;

    // Create approval instance
    await prisma.approval_instances.create({
      data: {
        id: TEST_INSTANCE_ID,
        domain_type: 'test',
        domain_id: 'seed-domain',
        applicant_user_id: userId,
        status: 'RUNNING',
        current_step_no: 1
      }
    });

    // Create approval task
    await prisma.approval_tasks.create({
      data: {
        id: TEST_TASK_ID,
        instance_id: TEST_INSTANCE_ID,
        step_no: 1,
        step_key: 's1',
        assignee_user_id: userId,
        status: 'PENDING'
      }
    });

    // Create approval task action (seed event)
    await prisma.approval_task_actions.create({
      data: {
        id: randomUUID(),
        task_id: TEST_TASK_ID,
        action_key: 'COMMENT',
        actor_user_id: userId,
        comment: 'seed event'
      }
    });
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.approval_task_actions.deleteMany({ where: { task_id: TEST_TASK_ID } }).catch(() => {});
    await prisma.approval_tasks.deleteMany({ where: { id: TEST_TASK_ID } }).catch(() => {});
    await prisma.approval_instances.deleteMany({ where: { id: TEST_INSTANCE_ID } }).catch(() => {});
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── Setup ───────────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Simulate auth middleware: inject tenantId and user headers
    app.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      req.headers['x-user-id'] = String(userId);
      req.headers['x-user-name'] = 'Approval Test User';
      next();
    });
    app.use('/api', approvalCenterRoutes);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = () => ({
    'x-user-id': String(userId),
    'x-user-name': 'Approval Test User',
    'Content-Type': 'application/json'
  });

  // ── GET /api/approval-center/tasks ──────────────────────────────────────────

  it('GET /api/approval-center/tasks returns 200 with tasks list', async () => {
    const res = await request(app)
      .get('/api/approval-center/tasks')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('facets');
  });

  it('GET /api/approval-center/tasks returns 403 without auth header', async () => {
    const res = await request(app).get('/api/approval-center/tasks');
    expect(res.status).toBe(403);
  });

  // ── GET /api/approval-center/flow-modules ───────────────────────────────────

  it('GET /api/approval-center/flow-modules returns module list', async () => {
    const res = await request(app)
      .get('/api/approval-center/flow-modules')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body?.data)).toBe(true);
    if (res.body.data.length > 0) {
      expect(res.body.data[0]).toHaveProperty('moduleKey');
      expect(res.body.data[0]).toHaveProperty('flowKey');
    }
  });

  // ── GET /api/approval-center/tasks/count ─────────────────────────────────────

  it('GET /api/approval-center/tasks/count returns 200 with numeric count', async () => {
    const res = await request(app)
      .get('/api/approval-center/tasks/count')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('count');
    expect(typeof res.body.count).toBe('number');
    expect(res.body.count).toBeGreaterThanOrEqual(0);
  });

  it('GET /api/approval-center/tasks/count returns 403 without auth header', async () => {
    const res = await request(app).get('/api/approval-center/tasks/count');
    expect(res.status).toBe(403);
  });

  // ── GET /api/approval-center/history ────────────────────────────────────────

  it('GET /api/approval-center/history returns 200 with history list', async () => {
    const res = await request(app)
      .get('/api/approval-center/history')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('facets');
  });

  it('GET /api/approval-center/history returns 403 without auth header', async () => {
    const res = await request(app).get('/api/approval-center/history');
    expect(res.status).toBe(403);
  });

  // ── GET /api/approval-center/instances/:instanceId/timeline ─────────────────

  it('GET /api/approval-center/instances/:instanceId/timeline returns 200 with timeline', async () => {
    const res = await request(app)
      .get(`/api/approval-center/instances/${TEST_INSTANCE_ID}/timeline`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('instance');
    expect(res.body.instance).toHaveProperty('instanceId', TEST_INSTANCE_ID);
    expect(res.body).toHaveProperty('events');
    expect(Array.isArray(res.body.events)).toBe(true);
  });

  it('GET /api/approval-center/instances/:instanceId/timeline returns 404 for missing instance', async () => {
    const res = await request(app)
      .get('/api/approval-center/instances/missing_instance_xyz/timeline')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });

  // ── POST /api/approval-center/tasks/:taskId/actions/:actionKey ───────────────

  it('POST /api/approval-center/tasks/:taskId/actions/APPROVE performs approve action', async () => {
    // Create a fresh task for this test
    const freshTaskId = `task_test_${randomUUID().slice(0, 8)}`;
    await prisma.approval_tasks.create({
      data: {
        id: freshTaskId,
        instance_id: TEST_INSTANCE_ID,
        step_no: 1,
        step_key: 's1',
        assignee_user_id: userId,
        status: 'PENDING'
      }
    });

    const res = await request(app)
      .post(`/api/approval-center/tasks/${freshTaskId}/actions/APPROVE`)
      .set(authHeaders())
      .send({ comment: 'ok' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('ok', true);
    expect(res.body.instance).toHaveProperty('status', 'APPROVED');
    expect(res.body.task).toHaveProperty('status', 'APPROVED');

    // Cleanup
    await prisma.approval_task_actions.deleteMany({ where: { task_id: freshTaskId } }).catch(() => {});
    await prisma.approval_tasks.delete({ where: { id: freshTaskId } }).catch(() => {});
  });
});
