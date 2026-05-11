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

describeIfDb('DSphere Browser Extension Configs Integration Tests', () => {
  let testUserId;

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email = ?', ['qa.browser.extension.config@example.com']);
    const [insertResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['QA Browser Extension Config User', 'qa.browser.extension.config@example.com', 'hash', '[]']
    );
    testUserId = insertResult.insertId;
    await pool.query('DELETE FROM dsphere_browser_extension_configs WHERE user_id = ?', [testUserId]);
  });

  afterAll(async () => {
    if (testUserId) {
      await pool.query('DELETE FROM dsphere_browser_extension_configs WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    }
    await pool.end();
  });

  test('should persist and list browser extension config', async () => {
    const payload = {
      browser: 'chrome',
      version: '1.2.3',
      fileName: 'dsphere-browser-extension-1.2.3.zip',
      filePath: 'technical/browser-extension/dsphere-browser-extension-1.2.3.zip',
      fileUrl: 'https://example.com/dsphere-browser-extension-1.2.3.zip',
      fileSizeBytes: 3145728
    };

    const upsertRes = await request(app)
      .post('/api/dspherecli/browser-extension-configs')
      .set('x-user-id', String(testUserId))
      .send(payload)
      .expect(200);

    expect(upsertRes.body.browser).toBe(payload.browser);
    expect(upsertRes.body.version).toBe(payload.version);
    expect(upsertRes.body.filePath).toBe(payload.filePath);
    expect(Number(upsertRes.body.fileSizeBytes)).toBe(payload.fileSizeBytes);

    const listRes = await request(app)
      .get('/api/dspherecli/browser-extension-configs')
      .set('x-user-id', String(testUserId))
      .expect(200);

    const target = Array.isArray(listRes.body)
      ? listRes.body.find((item) => item.filePath === payload.filePath)
      : null;

    expect(target).toBeTruthy();
    expect(target.browser).toBe(payload.browser);
    expect(target.version).toBe(payload.version);
    expect(target.fileName).toBe(payload.fileName);
    expect(target.updatedByName).toBe('QA Browser Extension Config User');
  });
});
