/**
 * Integration tests for ticketAttachment.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/tickets/ticketAttachment.routes.integration.test.js
 *   (or simply: npm test -- modules/tickets/ticketAttachment.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import ticketAttachmentRoutes from './ticketAttachment.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ticketAttachment.routes.js — real HTTP integration', () => {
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
        name: 'Ticket Attachment Routes Test Tenant',
        slug: `ticket-attachment-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Ticket Attachment Test Team',
        tenant_id: tenantId
      }
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Ticket Attachment Test User',
        email: `ticket-attachment-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'TAU001'
      }
    });
    userId = user.id;

    // Create a ticket to attach files to
    const customer = await prisma.customers.create({
      data: {
        name: 'Ticket Attachment Test Customer',
        tenant_id: tenantId,
        slug: `ta-customer-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    const ticket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customer.id,
        title: 'Ticket for Attachment Tests',
        description: 'This ticket is used for testing attachment routes',
        status: 'open',
        priority: 'medium'
      }
    });
    ticketId = ticket.id;
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.ticket_attachments.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.ticket_events.deleteMany({ where: { ticket_id: ticketId } }).catch(() => {});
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
    app.use('/api/ticket-attachments', ticketAttachmentRoutes);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = (uid) => ({
    'x-user-id': String(uid ?? userId),
    'Content-Type': 'application/json'
  });

  // ── GET /api/ticket-attachments/ticket/:ticketId ─────────────────────────────

  it('GET /api/ticket-attachments/ticket/:ticketId returns empty array when no attachments exist', async () => {
    const res = await request(app)
      .get(`/api/ticket-attachments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(0);
  });

  it('GET /api/ticket-attachments/ticket/:ticketId returns created attachments', async () => {
    // Create two attachments directly in DB
    await prisma.ticket_attachments.createMany({
      data: [
        {
          tenant_id: tenantId,
          ticket_id: ticketId,
          file_name: 'test-file-1.txt',
          file_path: '/uploads/test-file-1.txt',
          file_size: 1024,
          file_type: 'text/plain',
          uploaded_by: userId
        },
        {
          tenant_id: tenantId,
          ticket_id: ticketId,
          file_name: 'test-file-2.pdf',
          file_path: '/uploads/test-file-2.pdf',
          file_size: 2048,
          file_type: 'application/pdf',
          uploaded_by: userId
        }
      ]
    });

    const res = await request(app)
      .get(`/api/ticket-attachments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(2);

    // All attachments should belong to the ticket
    res.body.forEach(a => {
      expect(a.ticket_id).toBe(ticketId);
    });
  });

  it('GET /api/ticket-attachments/ticket/:ticketId returns only attachments for specified ticket', async () => {
    // Create another ticket with an attachment
    const customer = await prisma.customers.create({
      data: {
        name: 'Other Customer for Attachment Test',
        tenant_id: tenantId,
        slug: `other-attachment-customer-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    const otherTicket = await prisma.tickets.create({
      data: {
        tenant_id: tenantId,
        customer_id: customer.id,
        title: 'Other Ticket for Attachments',
        description: 'Another ticket for testing',
        status: 'open',
        priority: 'low'
      }
    });

    await prisma.ticket_attachments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: otherTicket.id,
        file_name: 'other-ticket-file.txt',
        file_path: '/uploads/other-ticket-file.txt',
        file_size: 512,
        file_type: 'text/plain',
        uploaded_by: userId
      }
    });

    const res = await request(app)
      .get(`/api/ticket-attachments/ticket/${ticketId}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    // Should not include the attachment from the other ticket
    res.body.forEach(a => {
      expect(a.ticket_id).toBe(ticketId);
    });

    await prisma.ticket_attachments.deleteMany({ where: { ticket_id: otherTicket.id } }).catch(() => {});
    await prisma.tickets.delete({ where: { id: otherTicket.id } }).catch(() => {});
    await prisma.customers.delete({ where: { id: customer.id } }).catch(() => {});
  });

  // ── POST /api/ticket-attachments ──────────────────────────────────────────────

  it('POST /api/ticket-attachments creates a new attachment', async () => {
    const res = await request(app)
      .post('/api/ticket-attachments')
      .set(authHeaders())
      .send({
        ticketId,
        fileName: 'integration-test-file.txt',
        filePath: '/uploads/integration-test-file.txt',
        fileSize: 4096,
        fileType: 'text/plain'
      });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id');
    expect(res.body.file_name).toBe('integration-test-file.txt');
    expect(res.body.ticket_id).toBe(ticketId);
  });

  it('POST /api/ticket-attachments returns 400 when ticketId is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-attachments')
      .set(authHeaders())
      .send({
        fileName: 'test.txt',
        filePath: '/uploads/test.txt'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Missing required fields');
  });

  it('POST /api/ticket-attachments returns 400 when fileName is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-attachments')
      .set(authHeaders())
      .send({
        ticketId,
        filePath: '/uploads/test.txt'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Missing required fields');
  });

  it('POST /api/ticket-attachments returns 400 when filePath is missing', async () => {
    const res = await request(app)
      .post('/api/ticket-attachments')
      .set(authHeaders())
      .send({
        ticketId,
        fileName: 'test.txt'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Missing required fields');
  });

  // ── DELETE /api/ticket-attachments/:id ──────────────────────────────────────

  it('DELETE /api/ticket-attachments/:id deletes an attachment', async () => {
    // Create an attachment to delete
    const attachment = await prisma.ticket_attachments.create({
      data: {
        tenant_id: tenantId,
        ticket_id: ticketId,
        file_name: 'to-be-deleted.txt',
        file_path: '/uploads/to-be-deleted.txt',
        file_size: 256,
        file_type: 'text/plain',
        uploaded_by: userId
      }
    });

    const res = await request(app)
      .delete(`/api/ticket-attachments/${attachment.id}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify deleted
    const deleted = await prisma.ticket_attachments.findUnique({ where: { id: attachment.id } });
    expect(deleted).toBeNull();
  });

  // ── Edge cases ─────────────────────────────────────────────────────────────

  it('returns 404 for unknown routes', async () => {
    const res = await request(app)
      .get('/api/ticket-attachments/unknown')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });
});
