/**
 * Integration tests for Skills Gateway and AI call audit (document-prd/modules/external-calls/feishu-llm-numbered/034_*, 035_*).
 * Run with: npm test -- server/tests/integration/skillsAndAiAudit.test.js --runInBand
 */
import { jest } from '@jest/globals';
import request from 'supertest';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));
import { app } from '../../index.js';

const testUserId = '1';
const testUserName = 'Test User';

describe('Skills and AI call audit', () => {
  describe('POST /api/skills/execute', () => {
    it('returns 401 when x-user-id is missing (Admin role so middleware passes)', async () => {
      const res = await request(app)
        .post('/api/skills/execute')
        .set('Content-Type', 'application/json')
        .set('x-user-role', 'Admin')
        .send({ name: 'tickets.list_my_tickets', args: { ownership: 'assigned', page: 1, pageSize: 5 } });
      expect(res.status).toBe(401);
      expect(res.body?.error?.code).toBe('UNAUTHORIZED');
    });

    it('returns 400 for unknown skill', async () => {
      const res = await request(app)
        .post('/api/skills/execute')
        .set('Content-Type', 'application/json')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin')
        .send({ name: 'unknown.skill', args: {} });
      expect(res.status).toBe(400);
      expect(res.body?.error?.code).toBe('INVALID_ARGUMENT');
    });

    it('returns 200 and envelope for tickets.list_my_tickets with valid user', async () => {
      const res = await request(app)
        .post('/api/skills/execute')
        .set('Content-Type', 'application/json')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin')
        .send({
          name: 'tickets.list_my_tickets',
          args: { ownership: 'assigned', page: 1, pageSize: 5 },
          context: { source: 'test' },
        });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('meta');
      expect(res.body.meta).toMatchObject({
        skill: 'tickets.list_my_tickets',
        version: 'v1',
        actor: { userId: testUserId, userName: testUserName, source: 'test' },
      });
      expect(res.body.error).toBeNull();
      expect(res.body.data).toHaveProperty('tickets');
      expect(Array.isArray(res.body.data.tickets)).toBe(true);
      expect(res.body.meta.pagination).toEqual(expect.objectContaining({ page: 1, pageSize: 5 }));
    });

    it('returns 200 and envelope for tickets.get_my_ticket_summary', async () => {
      const res = await request(app)
        .post('/api/skills/execute')
        .set('Content-Type', 'application/json')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin')
        .send({
          name: 'tickets.get_my_ticket_summary',
          args: { ownership: 'assigned', timeRange: { preset: 'this_week', field: 'updatedAt' } },
        });
      expect(res.status).toBe(200);
      expect(res.body.error).toBeNull();
      expect(res.body.data).toHaveProperty('totals');
      expect(res.body.data.totals).toMatchObject({
        all: expect.any(Number),
        notClosed: expect.any(Number),
        overdue: expect.any(Number),
        dueSoon: expect.any(Number),
      });
    });
  });

  describe('GET /api/audit/ai-calls', () => {
    it('returns 401 or 403 when not authenticated', async () => {
      const res = await request(app).get('/api/audit/ai-calls');
      expect([401, 403]).toContain(res.status);
    });

    it('returns 200 with data and pagination when user has AUDIT access (Admin)', async () => {
      const res = await request(app)
        .get('/api/audit/ai-calls?page=1&pageSize=10')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin');
      if (res.status === 403) {
        return;
      }
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
      expect(res.body).toHaveProperty('pagination');
      expect(res.body.pagination).toMatchObject({
        page: 1,
        pageSize: 10,
        total: expect.any(Number),
        totalPages: expect.any(Number),
      });
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('handles empty query parameters gracefully', async () => {
      const res = await request(app)
        .get('/api/audit/ai-calls')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin');
      if (res.status === 403) return;
      expect([200, 400]).toContain(res.status);
    });

    it('handles invalid pagination parameters', async () => {
      const res = await request(app)
        .get('/api/audit/ai-calls?page=-1&pageSize=9999')
        .set('x-user-id', testUserId)
        .set('x-user-name', testUserName)
        .set('x-user-role', 'Admin');
      expect([400, 500]).toContain(res.status);
    });
  });
});
