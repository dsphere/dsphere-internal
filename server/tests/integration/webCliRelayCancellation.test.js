import { jest } from '@jest/globals';
import request from 'supertest';
import * as webCliRelayService from '../../modules/dsphere_cli/webcli/webCliRelay.service.js';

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
  notifyBatchTaskAssignment: jest.fn().mockResolvedValue(true),
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true),
  notifyTaskDeadlineRisks: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: jest.fn().mockResolvedValue(true),
  notifyTicketWatchers: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Web CLI Relay Cancellation API', () => {
  let testUserId;
  const testEmail = 'qa.web.relay.cancel@example.com';

  beforeAll(async () => {
    await pool.query('DELETE FROM runner_web_cli_relay_jobs WHERE user_id IN (SELECT id FROM users WHERE email = ?)', [testEmail]);
    await pool.query('DELETE FROM users WHERE email = ?', [testEmail]);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Web Relay Cancel User', testEmail, 'hash', '[]']
    );
    testUserId = insertResult.insertId;
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM runner_web_cli_relay_jobs WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('cancels a queued relay job via API', async () => {
    const clientRequestId = `relay-cancel-queued-${Date.now()}`;
    await request(app)
      .post('/api/dspherecli/web-cli-relay/enqueue')
      .set('x-user-id', String(testUserId))
      .send({
        message: 'queued cancel test',
        clientRequestId
      })
      .expect(200);

    const cancelRes = await request(app)
      .post('/api/dspherecli/web-cli-relay/cancel')
      .set('x-user-id', String(testUserId))
      .send({
        clientRequestId,
        reason: 'Test cancelled queued relay'
      })
      .expect(200);

    expect(cancelRes.body?.ok).toBe(true);
    expect(cancelRes.body?.job?.status).toBe('cancelled');
    expect(String(cancelRes.body?.job?.errorMessage || '')).toContain('Test cancelled queued relay');

    const statusRes = await request(app)
      .get('/api/dspherecli/web-cli-relay/status')
      .set('x-user-id', String(testUserId))
      .query({ clientRequestId })
      .expect(200);

    expect(statusRes.body?.job?.status).toBe('cancelled');
    expect(String(statusRes.body?.job?.errorMessage || '')).toContain('Test cancelled queued relay');
  });

  test('cancels a running relay job via API', async () => {
    const clientRequestId = `relay-cancel-running-${Date.now()}`;
    const enqueueRes = await request(app)
      .post('/api/dspherecli/web-cli-relay/enqueue')
      .set('x-user-id', String(testUserId))
      .send({
        message: 'running cancel test',
        clientRequestId
      })
      .expect(200);

    const enqueuedJobId = String(enqueueRes.body?.job?.id || '').trim();
    expect(enqueuedJobId).toBeTruthy();

    const leased = await webCliRelayService.leaseNextRunnerWebCliRelayJob({
      userId: String(testUserId),
      runnerAgentId: `it-relay-runner-${Date.now()}`
    });
    expect(leased).toBeTruthy();
    expect(leased?.id).toBe(enqueuedJobId);
    expect(leased?.status).toBe('running');

    const cancelRes = await request(app)
      .post('/api/dspherecli/web-cli-relay/cancel')
      .set('x-user-id', String(testUserId))
      .send({
        clientRequestId,
        reason: 'Test cancelled running relay'
      })
      .expect(200);

    expect(cancelRes.body?.ok).toBe(true);
    expect(cancelRes.body?.job?.status).toBe('cancelled');
    expect(String(cancelRes.body?.job?.errorMessage || '')).toContain('Test cancelled running relay');

    const statusRes = await request(app)
      .get('/api/dspherecli/web-cli-relay/status')
      .set('x-user-id', String(testUserId))
      .query({ clientRequestId })
      .expect(200);

    expect(statusRes.body?.job?.status).toBe('cancelled');
    expect(String(statusRes.body?.job?.errorMessage || '')).toContain('Test cancelled running relay');
  });

  test('preserves running log on completion and exposes synced status payload', async () => {
    const clientRequestId = `relay-log-complete-${Date.now()}`;
    const enqueueRes = await request(app)
      .post('/api/dspherecli/web-cli-relay/enqueue')
      .set('x-user-id', String(testUserId))
      .send({
        message: 'relay log complete test',
        clientRequestId
      })
      .expect(200);

    const enqueuedJobId = String(enqueueRes.body?.job?.id || '').trim();
    expect(enqueuedJobId).toBeTruthy();

    const leased = await webCliRelayService.leaseNextRunnerWebCliRelayJob({
      userId: String(testUserId),
      runnerAgentId: `it-relay-log-runner-${Date.now()}`
    });
    expect(leased?.id).toBe(enqueuedJobId);
    expect(leased?.status).toBe('running');

    await webCliRelayService.appendRunnerWebCliRelayLog({
      userId: String(testUserId),
      jobId: enqueuedJobId,
      chunk: '[progress] step-1\n'
    });
    await webCliRelayService.appendRunnerWebCliRelayLog({
      userId: String(testUserId),
      jobId: enqueuedJobId,
      chunk: '[progress] step-2\n'
    });

    await webCliRelayService.completeRunnerWebCliRelayJob({
      userId: String(testUserId),
      jobId: enqueuedJobId,
      exitCode: 0,
      stdout: '[done] stdout line',
      stderr: '[warn] stderr line'
    });

    const statusRes = await request(app)
      .get('/api/dspherecli/web-cli-relay/status')
      .set('x-user-id', String(testUserId))
      .query({ clientRequestId })
      .expect(200);

    expect(statusRes.body?.job?.status).toBe('completed');
    const runningLog = String(statusRes.body?.job?.runningLog || '');
    expect(runningLog).toContain('[progress] step-1');
    expect(runningLog).toContain('[progress] step-2');
    expect(runningLog).toContain('[done] stdout line');
    expect(runningLog).toContain('[warn] stderr line');
    expect(String(statusRes.body?.job?.resultStdout || '')).toContain('[done] stdout line');
    expect(String(statusRes.body?.job?.resultStderr || '')).toContain('[warn] stderr line');
  });

  test('retains running log after failure and keeps status payload queryable', async () => {
    const clientRequestId = `relay-log-fail-${Date.now()}`;
    const enqueueRes = await request(app)
      .post('/api/dspherecli/web-cli-relay/enqueue')
      .set('x-user-id', String(testUserId))
      .send({
        message: 'relay log fail test',
        clientRequestId
      })
      .expect(200);

    const enqueuedJobId = String(enqueueRes.body?.job?.id || '').trim();
    expect(enqueuedJobId).toBeTruthy();

    const leased = await webCliRelayService.leaseNextRunnerWebCliRelayJob({
      userId: String(testUserId),
      runnerAgentId: `it-relay-log-runner-${Date.now()}`
    });
    expect(leased?.id).toBe(enqueuedJobId);
    expect(leased?.status).toBe('running');

    await webCliRelayService.appendRunnerWebCliRelayLog({
      userId: String(testUserId),
      jobId: enqueuedJobId,
      chunk: '[progress] before-failure\n'
    });

    await webCliRelayService.failRunnerWebCliRelayJob({
      userId: String(testUserId),
      jobId: enqueuedJobId,
      message: 'integration forced failure'
    });

    const statusRes = await request(app)
      .get('/api/dspherecli/web-cli-relay/status')
      .set('x-user-id', String(testUserId))
      .query({ clientRequestId })
      .expect(200);

    expect(statusRes.body?.job?.status).toBe('failed');
    expect(String(statusRes.body?.job?.errorMessage || '')).toContain('integration forced failure');
    const runningLog = String(statusRes.body?.job?.runningLog || '');
    expect(runningLog).toContain('[progress] before-failure');
  });
});
