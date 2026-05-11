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

describeIfDb('QA Runner Local Projects Integration Tests', () => {
  let testUserId;
  let testRunnerAgentId;

  beforeAll(async () => {
    await pool.query('DELETE FROM local_source_projects WHERE project_name = ?', ['Integration QA Runner Project']);
    testRunnerAgentId = `it-runner-${Date.now()}`;
    await pool.query(
      'INSERT INTO dsphere_cli_runtime (id, machine_name, status, capabilities) VALUES (?, ?, ?, ?)',
      [testRunnerAgentId, 'integration-devbox', 'online', JSON.stringify({ hostname: 'integration-devbox' })]
    );
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.runner.local.project@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['QA Runner Local Project User', 'qa.runner.local.project@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM local_source_projects WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    if (testRunnerAgentId) {
      await pool.query('DELETE FROM dsphere_cli_runtime WHERE id = ?', [testRunnerAgentId]);
    }
    await pool.end();
  });

  test('should persist and return cursorCliPath for local project', async () => {
    const payload = {
      productLine: 'Integration Product Line',
      projectName: 'Integration QA Runner Project',
      projectPath: 'C:\\workspace\\integration-project',
      cursorCliPath: 'C:\\Users\\integration\\AppData\\Local\\cursor-agent\\cursor-agent.cmd',
      runnerAgentId: testRunnerAgentId,
      gitRepo: 'git@github.com:acme/integration-project.git',
      systemType: 'windows',
      userName: 'QA Runner Local Project User'
    };

    const upsertRes = await request(app)
      .post('/api/dspherecli/local-projects')
      .set('x-user-id', String(testUserId))
      .send(payload)
      .expect(200);

    expect(upsertRes.body.projectName).toBe(payload.projectName);
    expect(upsertRes.body.cursorCliPath).toBe(payload.cursorCliPath);
    expect(upsertRes.body.runnerAgentId).toBe(payload.runnerAgentId);
    expect(upsertRes.body.gitRepo).toBe(payload.gitRepo);

    const listRes = await request(app)
      .get('/api/dspherecli/local-projects')
      .set('x-user-id', String(testUserId))
      .expect(200);

    const target = Array.isArray(listRes.body)
      ? listRes.body.find((item) => item.projectName === payload.projectName)
      : null;
    expect(target).toBeTruthy();
    expect(target.cursorCliPath).toBe(payload.cursorCliPath);
    expect(target.runnerAgentId).toBe(payload.runnerAgentId);
    expect(target.gitRepo).toBe(payload.gitRepo);
  });
});
