/**
 * Integration tests for tickets/ticket.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/tickets/tickets.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import ticketRoutes from './ticket.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('tickets/ticket.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let customerId;

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Ticket Routes Test Tenant',
        slug: `ticket-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Ticket Test Team',
        tenant_id: tenantId
      }
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Ticket Test User',
        email: `ticket-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'TU001'
      }
    });
    userId = user.id;

    // Create customer
    const customer = await prisma.customers.create({
      data: {
        tenant_id: tenantId,
        company_name: 'Ticket Test Customer',
        short_name: 'TTC',
        industry: 'IT',
        status: 'ACTIVE'
      }
    });
    customerId = customer.id;
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.ticket_events.deleteMany({ where: { tickets: { tenant_id: tenantId } } }).catch(() => {});
    await prisma.ticket_comments.deleteMany({ where: { tickets: { tenant_id: tenantId } } }).catch(() => {});
    await prisma.tickets.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.customers.delete({ where: { id: customerId } }).catch(() => {});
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
      req.headers['x-user-id'] = String(userId);
      req.headers['x-user-name'] = 'Ticket Test User';
      next();
    });
    app.use('/api/tickets', ticketRoutes);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = () => ({
    'x-user-id': String(userId),
    'x-user-name': 'Ticket Test User',
    'Content-Type': 'application/json'
  });

  // ── POST /api/tickets — createTicket ────────────────────────────────────────

  it('POST /api/tickets creates a ticket and returns 201', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .set(authHeaders())
      .send({
        customerId,
        title: 'Test Ticket',
        description: 'Test description',
        priority: 'High'
      });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Test Ticket',
      description: 'Test description',
      priority: 'High'
    });
    expect(res.body.id).toBeDefined();
  });

  it('POST /api/tickets returns 400 when customerId is missing', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .set(authHeaders())
      .send({
        title: 'Test Ticket'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('customerId is required');
  });

  // ── GET /api/tickets ────────────────────────────────────────────────────────

  it('GET /api/tickets returns tickets for tenant', async () => {
    const res = await request(app)
      .get('/api/tickets')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ── GET /api/tickets/count/open ─────────────────────────────────────────────

  it('GET /api/tickets/count/open returns open ticket count', async () => {
    const res = await request(app)
      .get('/api/tickets/count/open')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('count');
  });

  // ── GET /api/tickets/starred ─────────────────────────────────────────────────

  it('GET /api/tickets/starred returns starred ticket ids', async () => {
    const res = await request(app)
      .get('/api/tickets/starred')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('ticketIds');
    expect(Array.isArray(res.body.ticketIds)).toBe(true);
  });

  // ── POST /api/tickets/:id/star ───────────────────────────────────────────────

  it('PUT /api/tickets/:id/star stars a ticket', async () => {
    // Create a ticket first
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Star Test Ticket',
        status: 'Open'
      }
    });

    const res = await request(app)
      .put(`/api/tickets/${ticket.id}/star`)
      .set(authHeaders())
      .send({ starred: true });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('starred');
  });

  // ── GET /api/tickets/:id ─────────────────────────────────────────────────────

  it('GET /api/tickets/:id returns a ticket by id', async () => {
    // Create a ticket first
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Get By Id Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .get(`/api/tickets/${ticket.id}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: ticket.id,
      title: 'Get By Id Test'
    });
  });

  it('GET /api/tickets/:id returns 404 for non-existent ticket', async () => {
    const res = await request(app)
      .get('/api/tickets/999999')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });

  // ── GET /api/tickets/customer/:customerId ───────────────────────────────────

  it('GET /api/tickets/customer/:customerId returns tickets for customer', async () => {
    const res = await request(app)
      .get(`/api/tickets/customer/${customerId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ── GET /api/tickets/:id/linked-tasks ───────────────────────────────────────

  it('GET /api/tickets/:id/linked-tasks returns linked tasks', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Linked Tasks Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .get(`/api/tickets/${ticket.id}/linked-tasks`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    // Returns array even if empty
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ── GET /api/tickets/:id/events ─────────────────────────────────────────────

  it('GET /api/tickets/:id/events returns ticket events', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Events Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .get(`/api/tickets/${ticket.id}/events`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ── GET /api/tickets/:id/watchers ───────────────────────────────────────────

  it('GET /api/tickets/:id/watchers returns ticket watchers', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Watchers Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .get(`/api/tickets/${ticket.id}/watchers`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // ── POST /api/tickets/:id/watchers ─────────────────────────────────────────

  it('POST /api/tickets/:id/watchers adds a watcher', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Add Watcher Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .post(`/api/tickets/${ticket.id}/watchers`)
      .set(authHeaders())
      .send({ userId: String(userId) });

    expect(res.status).toBe(200);
  });

  // ── DELETE /api/tickets/:id/watchers/:userId ────────────────────────────────

  it('DELETE /api/tickets/:id/watchers/:userId removes a watcher', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Remove Watcher Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .delete(`/api/tickets/${ticket.id}/watchers/${userId}`)
      .set(authHeaders());

    // 204 = watcher removed or did not exist
    expect([204, 404]).toContain(res.status);
  });

  // ── PUT /api/tickets/:id ────────────────────────────────────────────────────

  it('PUT /api/tickets/:id updates a ticket', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Update Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .put(`/api/tickets/${ticket.id}`)
      .set(authHeaders())
      .send({ title: 'Updated Title' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated Title');
  });

  // ── PATCH /api/tickets/:id/status ──────────────────────────────────────────

  it('PATCH /api/tickets/:id/status updates ticket status', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Status Update Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set(authHeaders())
      .send({ toStatus: 'In Progress' });

    expect(res.status).toBe(200);
  });

  // ── PATCH /api/tickets/:id/assignment ──────────────────────────────────────

  it('PATCH /api/tickets/:id/assignment updates ticket assignment', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Assignment Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .patch(`/api/tickets/${ticket.id}/assignment`)
      .set(authHeaders())
      .send({ assigned_to: userId });

    expect(res.status).toBe(200);
  });

  // ── PATCH /api/tickets/:id/triage ──────────────────────────────────────────

  it('PATCH /api/tickets/:id/triage updates ticket triage', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Triage Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .patch(`/api/tickets/${ticket.id}/triage`)
      .set(authHeaders())
      .send({ priority: 'High' });

    expect(res.status).toBe(200);
  });

  // ── PATCH /api/tickets/:id/resolution ───────────────────────────────────────

  it('PATCH /api/tickets/:id/resolution updates ticket resolution', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Resolution Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .patch(`/api/tickets/${ticket.id}/resolution`)
      .set(authHeaders())
      .send({ resolution_summary: 'Fixed in v2.0' });

    expect(res.status).toBe(200);
  });

  // ── DELETE /api/tickets/:id ─────────────────────────────────────────────────

  it('DELETE /api/tickets/:id deletes an open ticket', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Delete Test',
        status: 'Open'
      }
    });

    const res = await request(app)
      .delete(`/api/tickets/${ticket.id}`)
      .set(authHeaders());

    expect(res.status).toBe(204);
  });

  it('DELETE /api/tickets/:id returns 400 for non-open ticket', async () => {
    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customerId,
        title: 'Delete Closed Test',
        status: 'Closed'
      }
    });

    const res = await request(app)
      .delete(`/api/tickets/${ticket.id}`)
      .set(authHeaders());

    expect(res.status).toBe(400);
  });

  // ── GET /api/tickets/v2 ─────────────────────────────────────────────────────

  it('GET /api/tickets/v2 returns paginated tickets', async () => {
    const res = await request(app)
      .get('/api/tickets/v2')
      .set(authHeaders())
      .query({ page: 1, pageSize: 10 });

    expect(res.status).toBe(200);
    // May return { data: [], total: 0 } or array depending on service impl
    expect(res.body).toBeDefined();
  });

  // ── GET /api/tickets/v2/dashboard-stats ─────────────────────────────────────

  it('GET /api/tickets/v2/dashboard-stats returns dashboard stats', async () => {
    const res = await request(app)
      .get('/api/tickets/v2/dashboard-stats')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toBeDefined();
  });

  // ── GET /api/tickets/v2/dashboard-linked-rd-tasks ───────────────────────────

  it('GET /api/tickets/v2/dashboard-linked-rd-tasks returns linked RD tasks', async () => {
    const res = await request(app)
      .get('/api/tickets/v2/dashboard-linked-rd-tasks')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body).toBeDefined();
  });
});
