/**
 * Integration tests for rd_projects/rdProject.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/rd_projects/rdProject.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import rdProjectRoutes from './rdProject.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('rd_projects/rdProject.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let userName;
  let customerId;
  let projectId;
  let taskId;
  let iterationId;
  let _followUpId;
  const createdRdProjectIds = [];
  const createdRdTaskIds = [];
  const createdFollowUpIds = [];
  const createdIterationIds = [];
  const createdCustomerIds = [];

  // ── Auth helper ─────────────────────────────────────────────────────────────

  const authHeaders = () => ({
    'x-user-id': String(userId),
    'x-user-name': userName,
    'Content-Type': 'application/json',
  });

  // ── Fixtures ─────────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'RD Project Routes Test Tenant',
        slug: `rd-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64),
      },
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'RD Test Team',
        tenant_id: tenantId,
      },
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'RD Test User',
        email: `rd-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'RD001',
      },
    });
    userId = user.id;
    userName = 'RD Test User';

    // Create customer
    const customer = await prisma.customers.create({
      data: {
        tenant_id: tenantId,
        company_name: 'RD Test Customer',
        short_name: 'RTC',
        industry: 'IT',
        status: 'ACTIVE',
      },
    });
    customerId = customer.id;
    createdCustomerIds.push(customerId);

    // Create R&D project
    const project = await prisma.rd_projects.create({
      data: {
        id: randomUUID(),
        tenant_id: tenantId,
        name: 'RD Test Project',
        description: 'Integration test project',
        status: 'Planning',
        priority: 'High',
        members: [String(userId)],
        customer_ids: [String(customerId)],
      },
    });
    projectId = project.id;
    createdRdProjectIds.push(projectId);

    // Create R&D task
    const task = await prisma.rd_tasks.create({
      data: {
        id: randomUUID(),
        tenant_id: tenantId,
        project_id: projectId,
        title: 'RD Test Task',
        description: 'Integration test task',
        status: 'New',
        priority: 'Medium',
        created_by: userId,
        assigned_to: userId,
        customer_ids: [String(customerId)],
      },
    });
    taskId = task.id;
    createdRdTaskIds.push(taskId);

    // Create product iteration
    const iteration = await prisma.product_iterations.create({
      data: {
        id: randomUUID(),
        tenant_id: tenantId,
        name: 'RD Test Iteration',
        status: 'InProgress',
        member_ids: [String(userId)],
        member_names: [userName],
      },
    });
    iterationId = iteration.id;
    createdIterationIds.push(iterationId);
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.rd_task_followups.deleteMany({ where: { task_id: { in: createdRdTaskIds } } }).catch(() => {});
    await prisma.rd_tasks.deleteMany({ where: { id: { in: createdRdTaskIds } } }).catch(() => {});
    await prisma.product_iterations.deleteMany({ where: { id: { in: createdIterationIds } } }).catch(() => {});
    await prisma.rd_projects.deleteMany({ where: { id: { in: createdRdProjectIds } } }).catch(() => {});
    await prisma.customers.deleteMany({ where: { id: { in: createdCustomerIds } } }).catch(() => {});
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── Setup ─────────────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Inject tenant and user context directly on req
    app.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      req.auth = {
        tenantId,
        pageAccess: ['API_RD_PROJECTS_EDIT'], // bypasses hasUnscopedRdProjectAccess gate
      };
      req.headers['x-user-id'] = String(userId);
      req.headers['x-user-name'] = userName;
      next();
    });
    app.use('/api', rdProjectRoutes);
  });

  // ── Projects ──────────────────────────────────────────────────────────────────

  describe('Projects', () => {
    it('GET /api/rd-projects returns the test project', async () => {
      const res = await request(app).get('/api/rd-projects').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const found = res.body.find((p) => p.id === projectId);
      expect(found).toBeDefined();
      expect(found.name).toBe('RD Test Project');
    });

    it('GET /api/rd-projects/customer/:customerId returns projects for customer', async () => {
      const res = await request(app).get(`/api/rd-projects/customer/${customerId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some((p) => p.id === projectId)).toBe(true);
    });

    it('POST /api/rd-projects creates a new project and returns 201', async () => {
      const res = await request(app)
        .post('/api/rd-projects')
        .set(authHeaders())
        .send({
          name: 'New RD Integration Project',
          description: 'Created by integration test',
          status: 'Planning',
          priority: 'Medium',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      createdRdProjectIds.push(res.body.id);

      const project = await prisma.rd_projects.findUnique({ where: { id: res.body.id } });
      expect(project.name).toBe('New RD Integration Project');
    });

    it('POST /api/rd-projects returns 500 when name is missing (service validates)', async () => {
      const res = await request(app)
        .post('/api/rd-projects')
        .set(authHeaders())
        .send({});
      // Controller passes through to service which throws on missing required fields
      expect(res.status).toBeGreaterThanOrEqual(400);
    });

    it('PUT /api/rd-projects/:id updates project name', async () => {
      const proj = await prisma.rd_projects.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          name: 'Original RD Name',
          status: 'Planning',
          priority: 'Medium',
        },
      });
      createdRdProjectIds.push(proj.id);

      const res = await request(app)
        .put(`/api/rd-projects/${proj.id}`)
        .set(authHeaders())
        .send({ name: 'Updated RD Name' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Updated RD Name');
    });

    it('DELETE /api/rd-projects/:id deletes the project', async () => {
      const proj = await prisma.rd_projects.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          name: 'RD To Be Deleted',
          status: 'Planning',
          priority: 'Low',
        },
      });
      createdRdProjectIds.push(proj.id);

      const res = await request(app).delete(`/api/rd-projects/${proj.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.rd_projects.findUnique({ where: { id: proj.id } });
      expect(deleted).toBeNull();
    });

    it('GET /api/rd-projects/:id/requirements returns requirements', async () => {
      const res = await request(app).get(`/api/rd-projects/${projectId}/requirements`).set(authHeaders());
      expect(res.status).toBe(200);
      // Returns whatever the service returns (array, even if empty)
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  // ── Task Views ────────────────────────────────────────────────────────────────

  describe('Task Views', () => {
    it('GET /api/rd-projects/:projectId/task-views returns views', async () => {
      const res = await request(app).get(`/api/rd-projects/${projectId}/task-views`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('views');
      expect(Array.isArray(res.body.views)).toBe(true);
    });

    it('PUT /api/rd-projects/:projectId/task-views saves views', async () => {
      const res = await request(app)
        .put(`/api/rd-projects/${projectId}/task-views`)
        .set(authHeaders())
        .send({ views: [{ view_id: 'v1', name: 'My View', filters: {} }] });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('views');
    });
  });

  // ── Tasks ────────────────────────────────────────────────────────────────────

  describe('Tasks', () => {
    it('GET /api/rd-tasks returns tasks', async () => {
      const res = await request(app).get('/api/rd-tasks').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /api/rd-tasks/my returns tasks assigned to current user', async () => {
      const res = await request(app).get('/api/rd-tasks/my').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /api/rd-tasks/project/:projectId returns tasks for project', async () => {
      const res = await request(app).get(`/api/rd-tasks/project/${projectId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      if (res.body.length > 0) {
        expect(res.body[0].project_id).toBe(projectId);
      }
    });

    it('GET /api/rd-tasks/:id returns the task', async () => {
      const res = await request(app).get(`/api/rd-tasks/${taskId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(taskId);
      expect(res.body.title).toBe('RD Test Task');
    });

    it('GET /api/rd-tasks/:id/children returns child tasks', async () => {
      const res = await request(app).get(`/api/rd-tasks/${taskId}/children`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/rd-tasks creates a task and returns 201', async () => {
      const res = await request(app)
        .post('/api/rd-tasks')
        .set(authHeaders())
        .send({
          project_id: projectId,
          title: 'New RD Integration Task',
          description: 'Created by integration test',
          status: 'New',
          priority: 'Medium',
          category: 'Product Demand',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      createdRdTaskIds.push(res.body.id);

      const task = await prisma.rd_tasks.findUnique({ where: { id: res.body.id } });
      expect(task.title).toBe('New RD Integration Task');
    });

    it('PUT /api/rd-tasks/:id updates a task', async () => {
      const task = await prisma.rd_tasks.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          project_id: projectId,
          title: 'Task To Update',
          status: 'New',
          priority: 'Low',
          created_by: userId,
        },
      });
      createdRdTaskIds.push(task.id);

      const res = await request(app)
        .put(`/api/rd-tasks/${task.id}`)
        .set(authHeaders())
        .send({ title: 'Updated Task Title', priority: 'High' });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Updated Task Title');
      expect(res.body.priority).toBe('High');
    });

    it('PUT /api/rd-tasks/:id/status updates task status', async () => {
      const task = await prisma.rd_tasks.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          project_id: projectId,
          title: 'Task Status Update',
          status: 'New',
          priority: 'Medium',
          created_by: userId,
        },
      });
      createdRdTaskIds.push(task.id);

      const res = await request(app)
        .put(`/api/rd-tasks/${task.id}/status`)
        .set(authHeaders())
        .send({ status: 'InProgress' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('InProgress');
    });

    it('DELETE /api/rd-tasks/:id deletes a task', async () => {
      const task = await prisma.rd_tasks.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          project_id: projectId,
          title: 'Task To Delete',
          status: 'New',
          priority: 'Low',
          created_by: userId,
        },
      });
      createdRdTaskIds.push(task.id);

      const res = await request(app).delete(`/api/rd-tasks/${task.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.rd_tasks.findUnique({ where: { id: task.id } });
      expect(deleted).toBeNull();
    });

    it('POST /api/rd-tasks/:id/flush-activity-buffer returns ok', async () => {
      const res = await request(app)
        .post(`/api/rd-tasks/${taskId}/flush-activity-buffer`)
        .set(authHeaders());
      // The buffer may not exist, but endpoint should respond 200
      expect(res.status).toBe(200);
      expect(res.body).toBeDefined();
    });
  });

  // ── Follow-ups ───────────────────────────────────────────────────────────────

  describe('Follow-ups', () => {
    it('GET /api/rd-tasks/:taskId/follow-ups returns follow-ups', async () => {
      const res = await request(app).get(`/api/rd-tasks/${taskId}/follow-ups`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/rd-tasks/:taskId/follow-ups creates a follow-up and returns 201', async () => {
      const res = await request(app)
        .post(`/api/rd-tasks/${taskId}/follow-ups`)
        .set(authHeaders())
        .send({ content: 'Integration test follow-up' });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.content).toBe('Integration test follow-up');
      createdFollowUpIds.push(res.body.id);
    });
  });

  // ── Product Iterations ───────────────────────────────────────────────────────

  describe('Product Iterations', () => {
    it('GET /api/product-iterations/directory returns iteration directory', async () => {
      const res = await request(app).get('/api/product-iterations/directory').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /api/product-iterations/directory?productLineId=pl-uuid-1 returns filtered directory', async () => {
      const res = await request(app)
        .get('/api/product-iterations/directory?productLineId=pl-uuid-1')
        .set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /api/product-iterations returns all iterations', async () => {
      const res = await request(app).get('/api/product-iterations').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /api/product-iterations/:id returns the iteration', async () => {
      const res = await request(app).get(`/api/product-iterations/${iterationId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(iterationId);
      expect(res.body.name).toBe('RD Test Iteration');
    });

    it('GET /api/rd-projects/:projectId/iterations returns iterations for project', async () => {
      const res = await request(app).get(`/api/rd-projects/${projectId}/iterations`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/product-iterations creates an iteration and returns 201', async () => {
      const res = await request(app)
        .post('/api/product-iterations')
        .set(authHeaders())
        .send({
          name: 'New RD Integration Iteration',
          status: 'NotStarted',
          priority: 'Medium',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.name).toBe('New RD Integration Iteration');
      createdIterationIds.push(res.body.id);
    });

    it('PUT /api/product-iterations/:id updates iteration name', async () => {
      const iter = await prisma.product_iterations.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          name: 'Original Iteration Name',
          status: 'InProgress',
          priority: 'Low',
        },
      });
      createdIterationIds.push(iter.id);

      const res = await request(app)
        .put(`/api/product-iterations/${iter.id}`)
        .set(authHeaders())
        .send({ name: 'Updated Iteration Name' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Updated Iteration Name');
    });

    it('DELETE /api/product-iterations/:id deletes iteration', async () => {
      const iter = await prisma.product_iterations.create({
        data: {
          id: randomUUID(),
          tenant_id: tenantId,
          name: 'Iteration To Delete',
          status: 'InProgress',
          priority: 'Low',
        },
      });
      createdIterationIds.push(iter.id);

      const res = await request(app).delete(`/api/product-iterations/${iter.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.product_iterations.findUnique({ where: { id: iter.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── Weekly Reports ────────────────────────────────────────────────────────────

  describe('Weekly Reports', () => {
    it('GET /api/rd-projects/:projectId/weekly-reports returns reports', async () => {
      const res = await request(app).get(`/api/rd-projects/${projectId}/weekly-reports`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/rd-projects/:projectId/weekly-reports creates a report and returns 201', async () => {
      const res = await request(app)
        .post(`/api/rd-projects/${projectId}/weekly-reports`)
        .set(authHeaders())
        .send({
          period_start: '2025-01-01',
          period_end: '2025-01-07',
          content: 'Integration test weekly report',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.content).toBe('Integration test weekly report');
    });
  });
});
