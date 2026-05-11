/**
 * Integration tests for notification.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/notifications/notification.routes.integration.test.js
 *   (or simply: npm test -- modules/notifications/notification.routes.integration.test.js
 *    when infra is already up — RUN_DB_INTEGRATION_TESTS=true is now the default)
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import notificationRoutes from './notification.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('notification.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;

  // ── Test fixtures ────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Notification Routes Test Tenant',
        slug: `notif-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64)
      }
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Notification Test Team',
        tenant_id: tenantId
      }
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Notification Test User',
        email: `notif-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'NU001'
      }
    });
    userId = user.id;
  });

  afterAll(async () => {
    // Clean up in reverse-dependency order
    await prisma.notifications.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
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
    app.use('/api/notifications', notificationRoutes);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const authHeaders = (uid) => ({
    'x-user-id': String(uid ?? userId),
    'Content-Type': 'application/json'
  });

  // ── GET /api/notifications ─────────────────────────────────────────────────

  it('GET /api/notifications returns empty array when no notifications exist', async () => {
    const res = await request(app)
      .get('/api/notifications')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(0);
  });

  it('GET /api/notifications returns created notifications', async () => {
    // Create two notifications directly in DB
    await prisma.notifications.createMany({
      data: [
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'info',
          title: 'Test Notification 1',
          message: 'This is test message 1',
          is_read: false
        },
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'success',
          title: 'Test Notification 2',
          message: 'This is test message 2',
          is_read: true
        }
      ]
    });

    const res = await request(app)
      .get('/api/notifications')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(2);

    // Both notifications should belong to the user
    res.body.forEach(n => {
      expect(n.user_id).toBe(userId);
    });
  });

  it('GET /api/notifications?unreadOnly=true returns only unread', async () => {
    const res = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach(n => {
      expect(n.is_read).toBe(false);
    });
  });

  it('GET /api/notifications returns 401 when x-user-id is missing', async () => {
    const res = await request(app)
      .get('/api/notifications')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Unauthorized');
  });

  it('GET /api/notifications returns 403 when tenant context is missing', async () => {
    const appNoTenant = express();
    appNoTenant.use(express.json());
    appNoTenant.use('/api/notifications', notificationRoutes);

    const res = await request(appNoTenant)
      .get('/api/notifications')
      .set(authHeaders());

    expect(res.status).toBe(403);
  });

  // ── GET /api/notifications/unread-count ─────────────────────────────────────

  it('GET /api/notifications/unread-count returns count and latest unread', async () => {
    const res = await request(app)
      .get('/api/notifications/unread-count')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(typeof res.body.count).toBe('number');
    expect(res.body).toHaveProperty('latest_unread');
  });

  it('GET /api/notifications/unread-count returns 401 without user header', async () => {
    const res = await request(app)
      .get('/api/notifications/unread-count')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
  });

  // ── PUT /api/notifications/:id/read ─────────────────────────────────────────

  it('PUT /api/notifications/:id/read marks notification as read', async () => {
    // Create unread notification
    const notification = await prisma.notifications.create({
      data: {
        tenant_id: tenantId,
        user_id: userId,
        type: 'info',
        title: 'Unread Notification',
        message: 'Please read me',
        is_read: false
      }
    });

    const res = await request(app)
      .put(`/api/notifications/${notification.id}/read`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify in DB
    const updated = await prisma.notifications.findUnique({ where: { id: notification.id } });
    expect(updated.is_read).toBe(true);
    expect(updated.read_at).not.toBeNull();
  });

  it('PUT /api/notifications/:id/read returns 400 for invalid id', async () => {
    const res = await request(app)
      .put('/api/notifications/not-a-number/read')
      .set(authHeaders());

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid notification ID');
  });

  it('PUT /api/notifications/:id/read returns 401 without user header', async () => {
    const res = await request(app)
      .put('/api/notifications/1/read')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
  });

  // ── PUT /api/notifications/read-all ────────────────────────────────────────

  it('PUT /api/notifications/read-all marks all user notifications as read', async () => {
    // Create multiple unread notifications
    await prisma.notifications.createMany({
      data: [
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'info',
          title: 'All Read 1',
          message: 'All read test 1',
          is_read: false
        },
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'info',
          title: 'All Read 2',
          message: 'All read test 2',
          is_read: false
        }
      ]
    });

    const res = await request(app)
      .put('/api/notifications/read-all')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify all are read
    const unread = await prisma.notifications.findMany({
      where: { tenant_id: tenantId, user_id: userId, is_read: false }
    });
    expect(unread).toHaveLength(0);
  });

  it('PUT /api/notifications/read-all returns 401 without user header', async () => {
    const res = await request(app)
      .put('/api/notifications/read-all')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
  });

  // ── DELETE /api/notifications/:id ──────────────────────────────────────────

  it('DELETE /api/notifications/:id deletes a notification', async () => {
    const notification = await prisma.notifications.create({
      data: {
        tenant_id: tenantId,
        user_id: userId,
        type: 'info',
        title: 'To Be Deleted',
        message: 'Delete me',
        is_read: false
      }
    });

    const res = await request(app)
      .delete(`/api/notifications/${notification.id}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify deleted
    const deleted = await prisma.notifications.findUnique({ where: { id: notification.id } });
    expect(deleted).toBeNull();
  });

  it('DELETE /api/notifications/:id returns 400 for invalid id', async () => {
    const res = await request(app)
      .delete('/api/notifications/invalid')
      .set(authHeaders());

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid notification ID');
  });

  it('DELETE /api/notifications/:id returns 401 without user header', async () => {
    const res = await request(app)
      .delete('/api/notifications/1')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
  });

  // ── DELETE /api/notifications ──────────────────────────────────────────────

  it('DELETE /api/notifications deletes all notifications for user', async () => {
    // Create a few notifications
    await prisma.notifications.createMany({
      data: [
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'info',
          title: 'Bulk Delete 1',
          message: 'Bulk delete test 1',
          is_read: false
        },
        {
          tenant_id: tenantId,
          user_id: userId,
          type: 'info',
          title: 'Bulk Delete 2',
          message: 'Bulk delete test 2',
          is_read: true
        }
      ]
    });

    const res = await request(app)
      .delete('/api/notifications')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify all deleted for this user
    const remaining = await prisma.notifications.findMany({
      where: { tenant_id: tenantId, user_id: userId }
    });
    expect(remaining).toHaveLength(0);
  });

  it('DELETE /api/notifications returns 401 without user header', async () => {
    const res = await request(app)
      .delete('/api/notifications')
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(401);
  });

  // ── Edge cases ─────────────────────────────────────────────────────────────

  it('returns 404 for unknown routes', async () => {
    const res = await request(app)
      .get('/api/notifications/unknown')
      .set(authHeaders());

    expect(res.status).toBe(404);
  });

  it('does not cross-tenant boundaries — other user notifications not returned', async () => {
    // Create another user in same tenant
    const otherUser = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Other Notification User',
        email: `notif-other-${Date.now()}@test.com`,
        employee_no: 'NO001'
      }
    });

    // Create notification for other user
    await prisma.notifications.create({
      data: {
        tenant_id: tenantId,
        user_id: otherUser.id,
        type: 'info',
        title: 'Other User Notification',
        message: 'This belongs to another user',
        is_read: false
      }
    });

    const res = await request(app)
      .get('/api/notifications')
      .set(authHeaders());

    expect(res.status).toBe(200);
    // The other user's notification should NOT appear
    const otherUserNotifs = res.body.filter(n => n.user_id === otherUser.id);
    expect(otherUserNotifs).toHaveLength(0);

    await prisma.users.delete({ where: { id: otherUser.id } }).catch(() => {});
  });
});
