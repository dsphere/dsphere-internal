/**
 * Integration tests for ticketComment.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/tickets/ticketComment.routes.integration.test.js
 *   (or simply: npm test -- modules/tickets/ticketComment.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import ticketCommentRoutes from './ticketComment.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ticketComment.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let ticketId;

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Ticket Comment Routes Test Tenant',
        slug: `ticket-comment-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Ticket Comment Test Team',
        tenant_id: tenantId
      }
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Ticket Comment Test User',
        email: `ticket-comment-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'TCU001'
      }
    });
    userId = user.id;

    // Create a ticket to comment on
    const customer = await prisma.customers.create({
      data: {
        name: 'Ticket Comment Test Customer',
        tenant_id: tenantId,
        slug: `tc-customer-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customer.id,
        title: 'Ticket for Comment Tests',
        description: 'This ticket is used for testing comment routes',
        status: 'open',
        priority: 'medium'
      }
    });
    ticketId = ticket.id;
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.ticket_comments.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tickets.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.customers.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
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
    app.use('/api/ticket-comments', ticketCommentRoutes);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = (uid) => ({
    'x-user-id': String(uid ?? userId),
    'Content-Type': 'application/json'
  });

  // ── GET /api/ticket-comments/ticket/:ticketId ─────────────────────────────────

  it('GET /api/ticket-comments/ticket/:ticketId returns empty array when no comments exist', async () => {
    const res = await request(app)
      .get(`/api/ticket-comments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(0);
  });

  it('GET /api/ticket-comments/ticket/:ticketId returns created comments', async () => {
    // Create two comments directly in DB
    await prisma.ticket_comments.createMany({
      data: [
        {
          tenant_id: tenantId,
          ticket_id: ticketId,
          user_id: userId,
          content: 'This is test comment 1'
        },
        {
          tenant_id: tenantId,
          ticket_id: ticketId,
          user_id: userId,
          content: 'This is test comment 2'
        }
      ]
    });

    const res = await request(app)
      .get(`/api/ticket-comments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(2);

    // All comments should belong to the ticket
    res.body.forEach(c => {
      expect(c.ticket_id).toBe(ticketId);
    });
  });

  it('GET /api/ticket-comments/ticket/:ticketId returns only comments for specified ticket', async () => {
    // Create another ticket with a comment
    const customer = await prisma.customers.create({
      data: {
        name: 'Other Customer for Comment Test',
        tenant_id: tenantId,
        slug: `other-customer-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    const otherTicket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customer.id,
        title: 'Other Ticket',
        description: 'Another ticket for testing',
        status: 'open',
        priority: 'low'
      }
    });

    await prisma.ticket_comments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: otherTicket.id,
        user_id: userId,
        content: 'Comment on other ticket'
      }
    });

    const res = await request(app)
      .get(`/api/ticket-comments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    // Should not include the comment from the other ticket
    res.body.forEach(c => {
      expect(c.ticket_id).toBe(ticketId);
    });

    await prisma.tickets.delete({ where: { id: otherTicket.id } }).catch(() => {});
    await prisma.customers.delete({ where: { id: customer.id } }).catch(() => {});
  });

  // ── POST /api/ticket-comments ─────────────────────────────────────────────────

  it('POST /api/ticket-comments creates a new comment', async () => {
    const res = await request(app)
      .post('/api/ticket-comments')
      .set(authHeaders())
      .send({
        ticketId,
        userId,
        content: 'This is a new integration test comment'
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.content).toBe('This is a new integration test comment');
    expect(res.body.ticket_id).toBe(ticketId);
    expect(res.body.user_id).toBe(userId);
  });

  it('POST /api/ticket-comments returns 400 when ticketId is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-comments')
      .set(authHeaders())
      .send({
        userId,
        content: 'Comment without ticketId'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ticketId, userId, and content are required');
  });

  it('POST /api/ticket-comments returns 400 when userId is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-comments')
      .set(authHeaders())
      .send({
        ticketId,
        content: 'Comment without userId'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ticketId, userId, and content are required');
  });

  it('POST /api/ticket-comments returns 400 when content is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-comments')
      .set(authHeaders())
      .send({
        ticketId,
        userId
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ticketId, userId, and content are required');
  });

  // ── PUT /api/ticket-comments/:id ──────────────────────────────────────────────

  it('PUT /api/ticket-comments/:id updates a comment', async () => {
    // Create a comment to update
    const comment = await prisma.ticket_comments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: ticketId,
        user_id: userId,
        content: 'Original content'
      }
    });

    const res = await request(app)
      .put(`/api/ticket-comments/${comment.id}`)
      .set(authHeaders())
      .send({
        content: 'Updated content'
      });

    expect(res.status).toBe(200);
    expect(res.body.content).toBe('Updated content');

    // Verify in DB
    const updated = await prisma.ticket_comments.findUnique({ where: { id: comment.id } });
    expect(updated.content).toBe('Updated content');
  });

  it('PUT /api/ticket-comments/:id returns 400 when content is missing', async () => {
    const comment = await prisma.ticket_comments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: ticketId,
        user_id: userId,
        content: 'Comment for update test'
      }
    });

    const res = await request(app)
      .put(`/api/ticket-comments/${comment.id}`)
      .set(authHeaders())
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('content is required');
  });

  // ── DELETE /api/ticket-comments/:id ──────────────────────────────────────────

  it('DELETE /api/ticket-comments/:id deletes a comment', async () => {
    // Create a comment to delete
    const comment = await prisma.ticket_comments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: ticketId,
        user_id: userId,
        content: 'Comment to be deleted'
      }
    });

    const res = await request(app)
      .delete(`/api/ticket-comments/${comment.id}`)
      .set(authHeaders());

    expect(res.status).toBe(204);

    // Verify deleted
    const deleted = await prisma.ticket_comments.findUnique({ where: { id: comment.id } });
    expect(deleted).toBeNull();
  });

  // ── Edge cases ─────────────────────────────────────────────────────────────

  it('returns 404 for unknown routes', async () => {
    const res = await request(app)
      .get('/api/ticket-comments/unknown')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });
});
