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

describeIfDb('CLI Automation Runs API', () => {
  let testUserId;
  const workspaceId = 'test-workspace-automation-runs';
  const sessionId = `auto-run-${Date.now()}`;

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.cli.automation.runs@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['CLI Automation Runs User', 'qa.cli.automation.runs@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM cli_memory_items WHERE workspace_id = ? OR user_id = ?', [
        workspaceId,
        testUserId
      ]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('lists grouped runs and returns detail with steps; excludes browser_workflow_record', async () => {
    await pool.query('DELETE FROM cli_memory_items WHERE session_id = ?', [sessionId]);
    await pool.query('DELETE FROM cli_memory_items WHERE session_id = ?', ['ext-recording-session']);

    const baseItem = (interactionSuffix, payloadExtra = {}) => ({
      interactionId: `auto-${sessionId}-${interactionSuffix}`,
      commandName: 'browser',
      category: 'automation_execution',
      callerType: 'human_cli',
      sourceChannel: 'terminal',
      status: 'running',
      sessionId,
      goalKey: 'goal:test-automation',
      capability: null,
      payload: {
        summary: `step ${interactionSuffix}`,
        event: {
          type: 'ai_interaction',
          step: 1,
          provider: 'openai',
          model: 'gpt-4o',
          screenshotPath: '/tmp/x.png',
          screenshotFilePath: 'private/cli/x.png',
          ...payloadExtra
        }
      }
    });

    const ingestRes = await request(app)
      .post('/api/dspherecli/memory/ingest')
      .set('x-user-id', String(testUserId))
      .send({
        workspaceId,
        items: [baseItem('a'), baseItem('b', { step: 2 })]
      })
      .expect(201);
    expect(Number(ingestRes.body.accepted || 0)).toBe(2);

    const listRes = await request(app)
      .get('/api/dspherecli/automation-runs')
      .set('x-user-id', String(testUserId))
      .query({ limit: 50 })
      .expect(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    const found = listRes.body.find((r) => String(r.sessionId) === sessionId);
    expect(found).toBeTruthy();
    expect(found.commandName).toBe('browser');
    expect(Number(found.eventCount)).toBeGreaterThanOrEqual(2);

    const detailRes = await request(app)
      .get(`/api/dspherecli/automation-runs/${encodeURIComponent(sessionId)}`)
      .set('x-user-id', String(testUserId))
      .expect(200);
    expect(detailRes.body.sessionId).toBe(sessionId);
    expect(Array.isArray(detailRes.body.steps)).toBe(true);
    expect(detailRes.body.steps.length).toBeGreaterThanOrEqual(2);
    const aiSteps = detailRes.body.steps.filter((s) => s.eventType === 'ai_interaction');
    expect(aiSteps.length).toBeGreaterThanOrEqual(2);
    expect(aiSteps[0].modelLabel).toMatch(/openai/i);

    await request(app)
      .post('/api/dspherecli/memory/ingest')
      .set('x-user-id', String(testUserId))
      .send({
        workspaceId,
        items: [
          {
            interactionId: `ext-rec-${Date.now()}`,
            commandName: 'browser.workflow.click',
            category: 'automation_execution',
            callerType: 'browser_extension',
            sourceChannel: 'browser_extension',
            status: 'succeeded',
            sessionId: 'ext-recording-session',
            goalKey: 'browser_workflow:abc',
            capability: 'browser_workflow_record',
            payload: { summary: 'recorded click' }
          }
        ]
      })
      .expect(201);

    const listAfter = await request(app)
      .get('/api/dspherecli/automation-runs')
      .set('x-user-id', String(testUserId))
      .query({ limit: 100 })
      .expect(200);
    const extFound = listAfter.body.find((r) => String(r.sessionId) === 'ext-recording-session');
    expect(extFound).toBeFalsy();

    await request(app)
      .get(`/api/dspherecli/automation-runs/${encodeURIComponent('ext-recording-session')}`)
      .set('x-user-id', String(testUserId))
      .expect(404);
  });

  test('lists automation runs ingested with callerType browser_extension when not workflow record', async () => {
    const extBridgeSession = `ext-bridge-auto-${Date.now()}`;
    await pool.query('DELETE FROM cli_memory_items WHERE session_id = ?', [extBridgeSession]);

    await request(app)
      .post('/api/dspherecli/memory/ingest')
      .set('x-user-id', String(testUserId))
      .send({
        workspaceId,
        items: [
          {
            interactionId: `ext-bridge-${Date.now()}`,
            commandName: 'browser-extension',
            category: 'automation_execution',
            callerType: 'browser_extension',
            sourceChannel: 'browser_extension',
            status: 'succeeded',
            sessionId: extBridgeSession,
            goalKey: 'bridge:automation',
            capability: null,
            payload: { summary: 'Extension bridge automation finished' }
          }
        ]
      })
      .expect(201);

    const listRes = await request(app)
      .get('/api/dspherecli/automation-runs')
      .set('x-user-id', String(testUserId))
      .query({ limit: 100 })
      .expect(200);
    const found = listRes.body.find((r) => String(r.sessionId) === extBridgeSession);
    expect(found).toBeTruthy();
    expect(found.commandName).toBe('browser-extension');

    await pool.query('DELETE FROM cli_memory_items WHERE session_id = ?', [extBridgeSession]);
  });
});
