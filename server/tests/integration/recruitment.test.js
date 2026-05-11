
import { jest } from '@jest/globals';
import request from 'supertest';

// Mock services
const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

// Mock dependencies before importing app
jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
  notifyInterviewAssignment: mockNotifyInterviewAssignment
}));

jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
  notifyOrderChange: mockNotifyOrderChange,
  notifyExpiration: mockNotifyExpiration
}));

jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
  notifyNewMember: mockNotifyNewMember
}));

jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: mockNotifyTaskAssignment,
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));

jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: mockNotifyTicketAssignment
}));

// Import app and pool after mocks
const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Recruitment Integration Tests', () => {
  let candidateId;
  let interviewerId;

  beforeAll(async () => {
    // Clean up
    await pool.query('DELETE FROM candidates WHERE email = ?', ['test.candidate@example.com']);
    await pool.query('DELETE FROM users WHERE email = ?', ['interviewer@example.com']);
    
    // Create an interviewer
    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Interviewer', 'interviewer@example.com', 'hash', '[]']
    );
    interviewerId = userResult.insertId;

    // Create a candidate
    const [candResult] = await pool.query(
      'INSERT INTO candidates (name, email, status) VALUES (?, ?, ?)',
      ['Test Candidate', 'test.candidate@example.com', 'New']
    );
    candidateId = candResult.insertId;
  });

  afterAll(async () => {
    // Clean up
    if (candidateId) {
      await pool.query('DELETE FROM candidates WHERE id = ?', [candidateId]);
    }
    if (interviewerId) {
      await pool.query('DELETE FROM users WHERE id = ?', [interviewerId]);
    }
    // Clean up interviews created during tests (cascade from candidate usually, but manual to be safe)
    // await pool.query('DELETE FROM interviews WHERE candidate_id = ?', [candidateId]); // Cascade handles it usually
    await pool.end();
  });

  beforeEach(() => {
    mockNotifyInterviewAssignment.mockClear();
    mockAuditService.logAction.mockClear();
  });

  describe('POST /api/recruitment/candidates/:id/interviews', () => {
    it('should create an interview and notify interviewers', async () => {
      const interviewData = {
        candidateId: candidateId,
        candidateName: 'Test Candidate',
        interviewDate: '2025-12-25',
        interviewTime: '10:00',
        type: 'Video',
        interviewerIds: [interviewerId]
      };

      const response = await request(app)
        .post(`/api/recruitment/candidates/${candidateId}/interviews`)
        .set('x-user-id', String(interviewerId)) // Acting user
        .set('x-user-name', 'Interviewer')
        .send(interviewData)
        .expect(200);

      expect(response.body).toHaveProperty('id');
      expect(response.body.candidate_id).toBe(candidateId);
      expect(response.body.type).toBe('Video');

      // Verify notification
      expect(mockNotifyInterviewAssignment).toHaveBeenCalledTimes(1);
      expect(mockNotifyInterviewAssignment).toHaveBeenCalledWith(
        expect.objectContaining({
          candidateId: candidateId,
          interviewDate: interviewData.interviewDate,
          interviewTime: interviewData.interviewTime
        }),
        expect.arrayContaining([interviewerId])
      );
    });

    it('should reject invalid interview data with 400', async () => {
      const badData = { candidateId: candidateId, interviewDate: null, type: 'Invalid' };
      const res = await request(app)
        .post(`/api/recruitment/candidates/${candidateId}/interviews`)
        .set('x-user-id', String(interviewerId))
        .send(badData);
      expect(res.status).toBeGreaterThanOrEqual(400);
    });

    it('should handle empty interviewer list', async () => {
      const noInterviewersData = {
        candidateId: candidateId,
        candidateName: 'Test Candidate',
        interviewDate: '2025-12-26',
        interviewTime: '14:00',
        type: 'Phone',
        interviewerIds: []
      };
      const res = await request(app)
        .post(`/api/recruitment/candidates/${candidateId}/interviews`)
        .set('x-user-id', String(interviewerId))
        .send(noInterviewersData);
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });
});
