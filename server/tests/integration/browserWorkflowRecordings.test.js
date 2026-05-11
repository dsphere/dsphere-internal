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
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true),
  notifyBatchTaskAssignment: jest.fn().mockResolvedValue(true),
  notifyTaskDeadlineRisks: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: jest.fn().mockResolvedValue(true),
  notifyTicketWatchers: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Browser workflow recordings integration', () => {
  // Edge case: empty steps array, null payload, boundary conditions
  let testUserId;

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.browser.recording@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Browser Recording User', 'qa.browser.recording@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM browser_workflow_recordings WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('POST list GET detail for browser workflow recording', async () => {
    const stepRecordedAtIso = '2020-06-01T08:15:30.123Z';
    const stepRecordedAtMs = Math.floor(new Date(stepRecordedAtIso).getTime() / 1000) * 1000;
    const createRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: 'Integration test workflow',
        workspaceId: 'ext-ws',
        sessionId: 'session-uuid-test',
        steps: [
          {
            pageUrl: 'https://example.com/page',
            stepDescription: 'Navigated to example page',
            recordedAt: stepRecordedAtIso,
            payload: {
              type: 'navigate',
              commandName: 'browser.workflow.navigate',
              title: 'Example Page',
              navigatorReplay: {
                source: 'workflow_recorder',
                routeStep: {
                  action: { type: 'goto', url: 'https://example.com/page' },
                  category: 'raw',
                  expectedOutcome: 'Navigated to example page',
                  resultUrl: 'https://example.com/page',
                  resultTitle: 'Example Page',
                  assertions: [
                    {
                      id: 'url-target',
                      type: 'url',
                      operator: 'includes',
                      expected: '/page',
                      required: true
                    },
                    {
                      id: 'db-check',
                      type: 'database',
                      dbType: 'mysql',
                      databaseLink: 'mysql://db.internal:3306/product_db',
                      dbCredentialRef: 'qa/mysql/product-db',
                      query: 'SELECT COUNT(*) AS count FROM customers',
                      resultMode: 'scalar',
                      resultPath: 'count',
                      operator: 'gte',
                      expected: 1
                    }
                  ]
                }
              }
            }
          },
          {
            pageUrl: 'https://example.com/page',
            stepDescription: 'Clicked submit',
            payload: {
              type: 'click',
              commandName: 'browser.workflow.click',
              selector: '#submit-btn'
            }
          }
        ]
      })
      .expect(201);

    expect(createRes.body?.id).toBeTruthy();
    expect(Array.isArray(createRes.body?.steps)).toBe(true);
    expect(createRes.body.steps.length).toBe(2);

    const listRes = await request(app)
      .get('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .expect(200);

    expect(Array.isArray(listRes.body)).toBe(true);
    const found = listRes.body.find((r) => r.id === createRes.body.id);
    expect(found).toBeTruthy();
    expect(String(found.taskDescription || '')).toContain('Integration test');
    expect(found.websiteUrl).toBe('https://example.com/page');

    const detailRes = await request(app)
      .get(`/api/dspherecli/browser-recordings/${createRes.body.id}`)
      .set('x-user-id', String(testUserId))
      .expect(200);

    expect(detailRes.body?.steps?.length).toBe(2);
    expect(detailRes.body?.createdByName).toBeTruthy();
    expect(String(detailRes.body.steps[0].recordedAt || '')).toMatch(/Z$/);
    expect(new Date(detailRes.body.steps[0].recordedAt).getTime()).toBe(stepRecordedAtMs);

    const ctxRes = await request(app)
      .get('/api/dspherecli/browser-recordings/planner-context')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'ext-ws',
        goal: 'Integration test workflow example',
        pageUrl: 'https://example.com/page'
      })
      .expect(200);

    expect(Array.isArray(ctxRes.body?.memoryHints)).toBe(true);
    expect(ctxRes.body?.referenceRecording?.id).toBe(createRes.body.id);
    expect(Array.isArray(ctxRes.body?.referenceRecording?.steps)).toBe(true);
    expect(ctxRes.body.referenceRecording.steps.length).toBeGreaterThan(0);

    const replayRes = await request(app)
      .get('/api/dspherecli/browser-recordings/replay-candidate')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'ext-ws',
        goal: 'integration test workflow on example page',
        startUrl: 'https://example.com/page'
      })
      .expect(200);

    expect(replayRes.body?.recordingId).toBe(createRes.body.id);
    expect(Array.isArray(replayRes.body?.route)).toBe(true);
    expect(replayRes.body.route.length).toBeGreaterThan(0);
    expect(replayRes.body.route[0]?.action?.type).toBe('goto');
    expect(replayRes.body.route[0]?.resultUrl).toBe('https://example.com/page');
    expect(replayRes.body.route[0]?.assertions?.[0]?.id).toBe('url-target');
    expect(replayRes.body.route[0]?.assertions?.some((rule) => rule?.type === 'database')).toBe(true);

    const legacyRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: 'Legacy payload workflow create customer xixikiki',
        workspaceId: 'legacy-ws',
        sessionId: 'legacy-session-test',
        steps: [
          {
            pageUrl: 'http://localhost:5173/',
            stepDescription: 'Navigate to home',
            payload: {
              type: 'navigate',
              url: 'http://localhost:5173/'
            }
          },
          {
            pageUrl: 'http://localhost:5173/customers/new',
            stepDescription: 'Click create customer',
            payload: {
              type: 'click',
              selector: '#create-customer-btn'
            }
          }
        ]
      })
      .expect(201);

    const fallbackReplayRes = await request(app)
      .get('/api/dspherecli/browser-recordings/replay-candidate')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'different-ws',
        goal: 'create customer xixikiki in localhost',
        startUrl: 'http://localhost:5173/'
      })
      .expect(200);

    expect(fallbackReplayRes.body?.recordingId).toBe(legacyRes.body.id);
    expect(Array.isArray(fallbackReplayRes.body?.route)).toBe(true);
    expect(fallbackReplayRes.body.route.length).toBeGreaterThan(0);
    expect(fallbackReplayRes.body.route[0]?.action?.type).toBe('goto');
  });

  test('replay candidate de-prioritizes icon-path click recordings', async () => {
    const sharedDescription = 'Replay scoring candidate create customer alpha localhost';

    const goodRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: `${sharedDescription} good`,
        workspaceId: 'score-ws',
        sessionId: 'score-good',
        steps: [
          {
            pageUrl: 'http://localhost:5173/',
            stepDescription: 'Navigate to home',
            payload: {
              commandName: 'browser.workflow.navigate',
              type: 'navigate',
              url: 'http://localhost:5173/'
            }
          },
          {
            pageUrl: 'http://localhost:5173/customers',
            stepDescription: 'Open create customer dialog',
            payload: {
              commandName: 'browser.workflow.click',
              type: 'click',
              selector: '#create-customer-btn',
              locator: {
                tag: 'button',
                name: 'Create Customer',
                textSnippet: 'Create Customer',
                selectorHints: ['#create-customer-btn', 'button[data-testid="create-customer"]']
              }
            }
          }
        ]
      })
      .expect(201);

    const iconPathRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: `${sharedDescription} icon`,
        workspaceId: 'score-ws',
        sessionId: 'score-icon',
        steps: [
          {
            pageUrl: 'http://localhost:5173/',
            stepDescription: 'Navigate to home',
            payload: {
              commandName: 'browser.workflow.navigate',
              type: 'navigate',
              url: 'http://localhost:5173/'
            }
          },
          {
            pageUrl: 'http://localhost:5173/customers',
            stepDescription: 'Click icon path',
            payload: {
              commandName: 'browser.workflow.click',
              type: 'click',
              selector: 'div.quick-actions > svg.lucide.lucide-building2 > path:nth-of-type(2)',
              locator: {
                tag: 'path',
                selectorHints: ['path', 'svg.lucide.lucide-building2 > path']
              }
            }
          }
        ]
      })
      .expect(201);

    const replayRes = await request(app)
      .get('/api/dspherecli/browser-recordings/replay-candidate')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'score-ws',
        goal: 'create customer alpha localhost',
        startUrl: 'http://localhost:5173/'
      })
      .expect(200);

    expect(goodRes.body?.id).toBeTruthy();
    expect(iconPathRes.body?.id).toBeTruthy();
    expect(replayRes.body?.recordingId).toBe(goodRes.body.id);
    expect(Array.isArray(replayRes.body?.route)).toBe(true);
    expect(replayRes.body.route.length).toBeGreaterThan(0);
  });

  test('replay candidate preserves and derives filterParams for replay route', async () => {
    const modernGoal = 'filter param modern candidate unique';
    const modernRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: modernGoal,
        workspaceId: 'filter-param-ws',
        sessionId: 'filter-param-modern',
        steps: [
          {
            pageUrl: 'http://localhost:5173/customers?page=1',
            stepDescription: 'Type customer name',
            payload: {
              commandName: 'browser.workflow.input',
              type: 'input',
              selector: '#customer-name',
              value: 'Recorded Customer Name',
              navigatorReplay: {
                source: 'workflow_recorder',
                routeStep: {
                  action: { type: 'type', selector: '#customer-name' },
                  category: 'filter',
                  expectedOutcome: 'Type customer name',
                  resultUrl: 'http://localhost:5173/customers?page=1',
                  filterParams: [
                    {
                      id: 'customer_name',
                      kind: 'text_input',
                      name: 'Customer Name',
                      defaultValue: 'Recorded Customer Name',
                      paramIndex: 0,
                      replaceable: true
                    }
                  ]
                }
              }
            }
          }
        ]
      })
      .expect(201);

    const modernReplayRes = await request(app)
      .get('/api/dspherecli/browser-recordings/replay-candidate')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'filter-param-ws',
        goal: modernGoal,
        startUrl: 'http://localhost:5173/customers?page=1'
      })
      .expect(200);

    expect(modernReplayRes.body?.recordingId).toBe(modernRes.body.id);
    expect(Array.isArray(modernReplayRes.body?.route)).toBe(true);
    expect(modernReplayRes.body.route[0]?.filterParams?.[0]?.id).toBe('customer_name');
    expect(modernReplayRes.body.route[0]?.filterParams?.[0]?.defaultValue).toBe('Recorded Customer Name');

    const legacyGoal = 'legacy input fallback filter param unique';
    const legacyRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: legacyGoal,
        workspaceId: 'filter-param-legacy-ws',
        sessionId: 'filter-param-legacy',
        steps: [
          {
            pageUrl: 'http://localhost:5173/customers/new',
            stepDescription: 'Input customer name',
            payload: {
              commandName: 'browser.workflow.input',
              type: 'input',
              selector: '#customer-name',
              value: 'Legacy Customer Name',
              inputKind: 'text',
              locator: {
                name: 'Customer Name',
                selectorHints: ['#customer-name']
              }
            }
          }
        ]
      })
      .expect(201);

    const legacyReplayRes = await request(app)
      .get('/api/dspherecli/browser-recordings/replay-candidate')
      .set('x-user-id', String(testUserId))
      .query({
        workspaceId: 'filter-param-legacy-ws',
        goal: legacyGoal,
        startUrl: 'http://localhost:5173/customers/new'
      })
      .expect(200);

    expect(legacyReplayRes.body?.recordingId).toBe(legacyRes.body.id);
    expect(Array.isArray(legacyReplayRes.body?.route)).toBe(true);
    expect(legacyReplayRes.body.route[0]?.action?.type).toBe('type');
    expect(legacyReplayRes.body.route[0]?.filterParams?.[0]?.defaultValue).toBe('Legacy Customer Name');
  });

  test('DELETE removes browser workflow recording', async () => {
    const createRes = await request(app)
      .post('/api/dspherecli/browser-recordings')
      .set('x-user-id', String(testUserId))
      .send({
        taskDescription: 'Recording to be deleted',
        workspaceId: 'delete-ws',
        sessionId: 'delete-session',
        steps: [
          {
            pageUrl: 'https://example.com/delete',
            stepDescription: 'Delete me',
            payload: {
              type: 'navigate',
              commandName: 'browser.workflow.navigate',
              url: 'https://example.com/delete'
            }
          }
        ]
      })
      .expect(201);

    const recordingId = String(createRes.body?.id || '');
    expect(recordingId).toBeTruthy();

    const deleteRes = await request(app)
      .delete(`/api/dspherecli/browser-recordings/${encodeURIComponent(recordingId)}`)
      .set('x-user-id', String(testUserId))
      .expect(200);

    expect(deleteRes.body).toMatchObject({ ok: true, deleted: true, id: recordingId });

    await request(app)
      .get(`/api/dspherecli/browser-recordings/${encodeURIComponent(recordingId)}`)
      .set('x-user-id', String(testUserId))
      .expect(404);
  });
});
