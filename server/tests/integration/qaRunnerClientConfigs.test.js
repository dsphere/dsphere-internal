import { jest } from '@jest/globals';
import request from 'supertest';

const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
  notifyNewMember: mockNotifyNewMember
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
  notifyOrderChange: mockNotifyOrderChange,
  notifyExpiration: mockNotifyExpiration
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
  notifyInterviewAssignment: mockNotifyInterviewAssignment
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: mockNotifyTaskAssignment,
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: mockNotifyTicketAssignment
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('QA Runner Client Configs Integration Tests', () => {
  let testUserId;

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.runner.client.config@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['QA Runner Client Config User', 'qa.runner.client.config@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
    await pool.query('DELETE FROM dsphere_cli_client_configs WHERE user_id = ?', [testUserId]);
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM dsphere_cli_client_configs WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('should persist and list runner client config', async () => {
    const payload = {
      systemType: 'WINDOWS_INTEL_X64',
      runnerFileName: 'runner-win-intel-x64.zip',
      runnerFilePath: 'qa-runner/runner-win-intel-x64.zip',
      runnerFileUrl: 'https://example.com/runner-win-intel-x64.zip',
      fileSizeBytes: 7340032
    };

    const upsertRes = await request(app)
      .post('/api/dspherecli/client-configs')
      .set('x-user-id', String(testUserId))
      .send(payload)
      .expect(200);

    expect(upsertRes.body.systemType).toBe(payload.systemType);
    expect(upsertRes.body.runnerFilePath).toBe(payload.runnerFilePath);
    expect(Number(upsertRes.body.fileSizeBytes)).toBe(payload.fileSizeBytes);

    const listRes = await request(app)
      .get('/api/dspherecli/client-configs')
      .set('x-user-id', String(testUserId))
      .expect(200);

    const target = Array.isArray(listRes.body)
      ? listRes.body.find((item) => item.runnerFilePath === payload.runnerFilePath)
      : null;
    expect(target).toBeTruthy();
    expect(target.runnerFileName).toBe(payload.runnerFileName);
    expect(target.systemType).toBe(payload.systemType);
  });
});
