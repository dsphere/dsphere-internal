import { jest } from '@jest/globals';
import request from 'supertest';

const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
  notifyNewMember: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
  notifyOrderChange: jest.fn().mockResolvedValue(true),
  notifyExpiration: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
  notifyInterviewAssignment: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: jest.fn().mockResolvedValue(true),
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('CLI Memory Integration Tests', () => {
  // Edge case: handle empty workspace, null payload, boundary conditions
  let testUserId;
  const workspaceId = 'test-workspace-memory';

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.cli.memory@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['CLI Memory User', 'qa.cli.memory@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
    await pool.query('DELETE FROM cli_memory_sync_state WHERE workspace_id = ?', [workspaceId]);
    await pool.query('DELETE FROM cli_memory_items WHERE workspace_id = ?', [workspaceId]);
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM cli_memory_sync_state WHERE workspace_id = ?', [workspaceId]);
      await pool.query('DELETE FROM cli_memory_items WHERE workspace_id = ?', [workspaceId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('should ingest, query, hint, feedback, and sync memory records', async () => {
    const ingestPayload = {
      workspaceId,
      items: [
        {
          interactionId: `cli-memory-${Date.now()}`,
          commandName: 'browser',
          category: 'automation_execution',
          callerType: 'human_cli',
          sourceChannel: 'terminal',
          status: 'succeeded',
          payload: {
            summary: 'Collected top AI account list from search workflow',
            goal: 'find top ai accounts'
          }
        }
      ]
    };

    const ingestRes = await request(app)
      .post('/api/dspherecli/memory/ingest')
      .set('x-user-id', String(testUserId))
      .send(ingestPayload)
      .expect(201);
    expect(Number(ingestRes.body.accepted || 0)).toBe(1);

    const queryRes = await request(app)
      .get('/api/dspherecli/memory/query')
      .set('x-user-id', String(testUserId))
      .query({ workspaceId, commandName: 'browser', limit: 20 })
      .expect(200);
    expect(Array.isArray(queryRes.body)).toBe(true);
    expect(queryRes.body.length).toBeGreaterThan(0);

    const hintsRes = await request(app)
      .get('/api/dspherecli/memory/hints')
      .set('x-user-id', String(testUserId))
      .query({ workspaceId, goal: 'find top ai accounts', commandName: 'browser' })
      .expect(200);
    expect(Array.isArray(hintsRes.body?.hints)).toBe(true);
    expect(hintsRes.body.hints.length).toBeGreaterThan(0);

    const targetInteractionId = queryRes.body[0].interaction_id;
    const feedbackRes = await request(app)
      .post('/api/dspherecli/memory/feedback')
      .set('x-user-id', String(testUserId))
      .send({
        workspaceId,
        targetInteractionId,
        feedbackType: 'helped',
        scoreDelta: 1
      })
      .expect(200);
    expect(String(feedbackRes.body.targetInteractionId || '')).toBe(targetInteractionId);

    const syncRes = await request(app)
      .post('/api/dspherecli/memory/sync-batch')
      .set('x-user-id', String(testUserId))
      .send({
        workspaceId,
        callerId: 'integration-test',
        items: [
          {
            interactionId: `cli-memory-sync-${Date.now()}`,
            commandName: 'status',
            category: 'system_transport',
            callerType: 'runner_job',
            sourceChannel: 'ws',
            status: 'succeeded',
            localSequence: 12,
            payload: {
              summary: 'Runner status heartbeat'
            }
          }
        ]
      })
      .expect(200);
    expect(Number(syncRes.body.lastAckSequence || 0)).toBe(12);
  });
});
