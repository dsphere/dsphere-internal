/**
 * Integration tests for projects/project.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/projects/project.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import projectRoutes from './project.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('projects/project.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let userName;
  let customerId;
  let projectId;
  let _projectEventId;
  let pocTrialId;
  let scheduleEventId;
  let businessPlanId;
  const createdProjectIds = [];
  const createdEventIds = [];
  const createdPocTrialIds = [];
  const createdScheduleEventIds = [];
  const createdBusinessPlanIds = [];

  // ── Auth helper ───────────────────────────────────────────────────────────────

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
        name: 'Project Routes Test Tenant',
        slug: `project-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64),
      },
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Project Test Team',
        tenant_id: tenantId,
      },
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Project Test User',
        email: `project-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'PU001',
      },
    });
    userId = user.id;
    userName = 'Project Test User';

    // Create customer
    const customer = await prisma.customers.create({
      data: {
        tenant_id: tenantId,
        company_name: 'Project Test Customer',
        short_name: 'PTC',
        industry: 'IT',
        status: 'ACTIVE',
      },
    });
    customerId = customer.id;

    // Create a project
    const project = await prisma.projects.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        name: 'Test Project',
        status: 'Planning',
        sales_phase: 'Initiating',
        delivery_status: 'Not_Started',
        members: JSON.stringify([String(userId)]),
      },
    });
    projectId = project.id;
    createdProjectIds.push(projectId);
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.project_events.deleteMany({ where: { project_id: { in: createdProjectIds } } }).catch(() => {});
    await prisma.poc_trials.deleteMany({ where: { project_id: { in: createdProjectIds } } }).catch(() => {});
    await prisma.project_schedule_events.deleteMany({ where: { project_id: { in: createdProjectIds } } }).catch(() => {});
    await prisma.business_plan_records.deleteMany({ where: { project_id: { in: createdProjectIds } } }).catch(() => {});
    await prisma.projects.deleteMany({ where: { id: { in: createdProjectIds } } }).catch(() => {});
    await prisma.customers.delete({ where: { id: customerId } }).catch(() => {});
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── Setup ─────────────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      req.headers['x-user-id'] = String(userId);
      req.headers['x-user-name'] = userName;
      next();
    });
    app.use('/api/projects', projectRoutes);
  });

  // ── Projects ──────────────────────────────────────────────────────────────────

  describe('Projects', () => {
    it('GET /api/projects returns the test project', async () => {
      const res = await request(app).get('/api/projects').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const found = res.body.find((p) => p.id === projectId);
      expect(found).toBeDefined();
      expect(found.name).toBe('Test Project');
    });

    it('GET /api/projects/customer/:customerId returns projects for customer', async () => {
      const res = await request(app).get(`/api/projects/customer/${customerId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some((p) => p.id === projectId)).toBe(true);
    });

    it('POST /api/projects creates a new project and returns 201', async () => {
      const res = await request(app)
        .post('/api/projects')
        .set(authHeaders())
        .send({
          customerId,
          name: 'New Integration Project',
          status: 'Planning',
          sales_phase: 'Initiating',
          delivery_status: 'Not_Started',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      createdProjectIds.push(res.body.id);

      const project = await prisma.projects.findUnique({ where: { id: res.body.id } });
      expect(project.name).toBe('New Integration Project');
    });

    it('POST /api/projects returns 400 when name is missing', async () => {
      const res = await request(app)
        .post('/api/projects')
        .set(authHeaders())
        .send({ customerId });
      expect(res.status).toBe(400);
    });

    it('PUT /api/projects/:id updates project name', async () => {
      // Create a project to update
      const proj = await prisma.projects.create({
        data: {
          tenant_id: tenantId,
          customer_id: customerId,
          name: 'Original Name',
          status: 'Planning',
          sales_phase: 'Initiating',
          delivery_status: 'Not_Started',
        },
      });
      createdProjectIds.push(proj.id);

      const res = await request(app)
        .put(`/api/projects/${proj.id}`)
        .set(authHeaders())
        .send({ name: 'Updated Name' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Updated Name');
    });

    it('DELETE /api/projects/:id deletes the project', async () => {
      const proj = await prisma.projects.create({
        data: {
          tenant_id: tenantId,
          customer_id: customerId,
          name: 'To Be Deleted',
          status: 'Planning',
          sales_phase: 'Initiating',
          delivery_status: 'Not_Started',
        },
      });

      const res = await request(app).delete(`/api/projects/${proj.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.projects.findUnique({ where: { id: proj.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── Project Events ─────────────────────────────────────────────────────────────

  describe('Project Events', () => {
    it('GET /api/projects/:id/events returns events for project', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/events`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/projects/:id/events creates a project event and returns 201', async () => {
      const res = await request(app)
        .post(`/api/projects/${projectId}/events`)
        .set(authHeaders())
        .send({
          type: 'Update',
          description: 'Integration test event',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.description).toBe('Integration test event');
      createdEventIds.push(res.body.id);
      projectEventId = res.body.id;
    });

    it('PUT /api/projects/:id/events/:eventId updates event', async () => {
      // Create an event first
      const event = await prisma.project_events.create({
        data: {
          tenant_id: tenantId,
          project_id: projectId,
          type: 'Update',
          description: 'Original description',
          created_by: userName,
        },
      });
      createdEventIds.push(event.id);

      const res = await request(app)
        .put(`/api/projects/${projectId}/events/${event.id}`)
        .set(authHeaders())
        .send({ description: 'Updated description' });

      expect(res.status).toBe(200);
      expect(res.body.description).toBe('Updated description');
    });

    it('DELETE /api/projects/:id/events/:eventId deletes event', async () => {
      const event = await prisma.project_events.create({
        data: {
          tenant_id: tenantId,
          project_id: projectId,
          type: 'Update',
          description: 'To be deleted',
          created_by: userName,
        },
      });

      const res = await request(app)
        .delete(`/api/projects/${projectId}/events/${event.id}`)
        .set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.project_events.findUnique({ where: { id: event.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── POC Trials ─────────────────────────────────────────────────────────────────

  describe('POC Trials', () => {
    it('GET /api/projects/:projectId/poc-trials returns trials', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/poc-trials`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/projects/:projectId/poc-trials creates a POC trial and returns 201', async () => {
      const res = await request(app)
        .post(`/api/projects/${projectId}/poc-trials`)
        .set(authHeaders())
        .send({
          stage: 'Product_Introduction',
          date: new Date().toISOString().split('T')[0],
          comments: 'Integration test POC trial',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.comments).toBe('Integration test POC trial');
      createdPocTrialIds.push(res.body.id);
      pocTrialId = res.body.id;
    });

    it('GET /api/projects/poc-trials/:id returns a POC trial', async () => {
      const res = await request(app).get(`/api/projects/poc-trials/${pocTrialId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(pocTrialId);
    });

    it('PUT /api/projects/poc-trials/:id updates POC trial', async () => {
      const res = await request(app)
        .put(`/api/projects/poc-trials/${pocTrialId}`)
        .set(authHeaders())
        .send({ comments: 'Updated comments' });

      expect(res.status).toBe(200);
      expect(res.body.comments).toBe('Updated comments');
    });

    it('DELETE /api/projects/poc-trials/:id deletes POC trial', async () => {
      // Create a trial to delete
      const trial = await prisma.poc_trials.create({
        data: {
          tenant_id: tenantId,
          project_id: projectId,
          stage: 'Deployment',
        },
      });

      const res = await request(app).delete(`/api/projects/poc-trials/${trial.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.poc_trials.findUnique({ where: { id: trial.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── Schedule Events ────────────────────────────────────────────────────────────

  describe('Schedule Events', () => {
    it('GET /api/projects/:projectId/schedule-events returns schedule events', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/schedule-events`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/projects/:projectId/schedule-events creates a schedule event and returns 201', async () => {
      const today = new Date().toISOString().split('T')[0];
      const res = await request(app)
        .post(`/api/projects/${projectId}/schedule-events`)
        .set(authHeaders())
        .send({
          title: 'Integration Test Schedule',
          type: 'Other',
          start_date: today,
          description: 'Test schedule event',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.title).toBe('Integration Test Schedule');
      createdScheduleEventIds.push(res.body.id);
      scheduleEventId = res.body.id;
    });

    it('GET /api/projects/schedule-events/:id returns a schedule event', async () => {
      const res = await request(app).get(`/api/projects/schedule-events/${scheduleEventId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(scheduleEventId);
    });

    it('PUT /api/projects/schedule-events/:id updates schedule event', async () => {
      const res = await request(app)
        .put(`/api/projects/schedule-events/${scheduleEventId}`)
        .set(authHeaders())
        .send({ title: 'Updated Schedule Title' });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Updated Schedule Title');
    });

    it('DELETE /api/projects/schedule-events/:id deletes schedule event', async () => {
      const event = await prisma.project_schedule_events.create({
        data: {
          tenant_id: tenantId,
          project_id: projectId,
          title: 'To be deleted',
          type: 'Other',
          start_date: new Date(),
        },
      });

      const res = await request(app).delete(`/api/projects/schedule-events/${event.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.project_schedule_events.findUnique({ where: { id: event.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── Business Plan ─────────────────────────────────────────────────────────────

  describe('Business Plan', () => {
    it('GET /api/projects/:projectId/business-plan returns business plan records', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/business-plan`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/projects/:projectId/business-plan creates a business plan record and returns 201', async () => {
      const res = await request(app)
        .post(`/api/projects/${projectId}/business-plan`)
        .set(authHeaders())
        .send({
          stage: 'Planning',
          date: new Date().toISOString().split('T')[0],
          member: 'Test Member',
          comments: 'Integration test business plan',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.comments).toBe('Integration test business plan');
      createdBusinessPlanIds.push(res.body.id);
      businessPlanId = res.body.id;
    });

    it('GET /api/projects/business-plan/:id returns a business plan record', async () => {
      const res = await request(app).get(`/api/projects/business-plan/${businessPlanId}`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(businessPlanId);
    });

    it('PUT /api/projects/business-plan/:id updates business plan record', async () => {
      const res = await request(app)
        .put(`/api/projects/business-plan/${businessPlanId}`)
        .set(authHeaders())
        .send({ comments: 'Updated comments' });

      expect(res.status).toBe(200);
      expect(res.body.comments).toBe('Updated comments');
    });

    it('DELETE /api/projects/business-plan/:id deletes business plan record', async () => {
      const record = await prisma.business_plan_records.create({
        data: {
          tenant_id: tenantId,
          project_id: projectId,
          stage: 'Planning',
          date: new Date(),
        },
      });

      const res = await request(app).delete(`/api/projects/business-plan/${record.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.business_plan_records.findUnique({ where: { id: record.id } });
      expect(deleted).toBeNull();
    });
  });

  // ── Documents ─────────────────────────────────────────────────────────────────

  describe('Project Documents', () => {
    it('GET /api/projects/:projectId/documents returns documents', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/documents`).set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  // ── Event Tags ────────────────────────────────────────────────────────────────

  describe('Event Tags', () => {
    it('GET /api/projects/event-tags returns event tags', async () => {
      const res = await request(app).get('/api/projects/event-tags').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  // ── My Active Count ───────────────────────────────────────────────────────────

  describe('My Active Count', () => {
    it('GET /api/projects/my-active-count returns count', async () => {
      const res = await request(app).get('/api/projects/my-active-count').set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('count');
    });
  });
});
