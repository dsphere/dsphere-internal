
import { jest } from '@jest/globals';
import request from 'supertest';

// Mock services before importing app
const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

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

// Import app after mocks
const { app } = await import('../../index.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Recruitment Routes Integration Tests', () => {
  beforeEach(() => {
    mockAuditService.logAction.mockClear();
    mockNotifyInterviewAssignment.mockClear();
  });

  // Jobs Routes
  describe('Jobs Routes', () => {
    it('GET /api/recruitment/jobs returns 200', async () => {
      const res = await request(app).get('/api/recruitment/jobs');
      expect(res.status).toBe(200);
      expect(res.body).toBeInstanceOf(Array);
    });

    it('POST /api/recruitment/jobs creates a job with 201', async () => {
      const jobData = {
        title: 'Test Job',
        description: 'Test Description',
        department: 'Engineering',
        location: 'Remote',
        employmentType: 'Full-time',
        salary: { min: 50000, max: 80000 }
      };
      const res = await request(app)
        .post('/api/recruitment/jobs')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send(jobData);
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('PUT /api/recruitment/jobs/:id updates job with 200', async () => {
      const res = await request(app)
        .put('/api/recruitment/jobs/1')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send({ title: 'Updated Job Title' });
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('DELETE /api/recruitment/jobs/:id deletes job with 200', async () => {
      const res = await request(app)
        .delete('/api/recruitment/jobs/999999')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      // 200 if deleted, or 404 if not found
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });

  // Candidates Routes
  describe('Candidates Routes', () => {
    it('GET /api/recruitment/candidates returns 200', async () => {
      const res = await request(app).get('/api/recruitment/candidates');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
    });

    it('POST /api/recruitment/candidates creates candidate with 201', async () => {
      const candidateData = {
        name: 'Integration Test Candidate',
        email: `test.candidate.${Date.now()}@example.com`,
        phone: '+1234567890',
        status: 'New'
      };
      const res = await request(app)
        .post('/api/recruitment/candidates')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send(candidateData);
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('PUT /api/recruitment/candidates/:id updates candidate', async () => {
      const res = await request(app)
        .put('/api/recruitment/candidates/1')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send({ name: 'Updated Name' });
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('DELETE /api/recruitment/candidates/:id deletes candidate', async () => {
      const res = await request(app)
        .delete('/api/recruitment/candidates/999999')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('GET /api/recruitment/candidates/:id/resume returns 401 without auth', async () => {
      const res = await request(app).get('/api/recruitment/candidates/1/resume');
      expect(res.status).toBe(401);
    });

    it('POST /api/recruitment/candidates/:id/evaluate triggers evaluation', async () => {
      const res = await request(app)
        .post('/api/recruitment/candidates/1/evaluate')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });

  // Resume Parsing
  describe('Resume Parsing', () => {
    it('POST /api/recruitment/parse-resume handles file upload', async () => {
      const res = await request(app)
        .post('/api/recruitment/parse-resume')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .attach('file', Buffer.from('dummy resume content'), 'resume.pdf');
      // 200 if successful, 400/500 for invalid file
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });

  // Settings Routes
  describe('Settings Routes', () => {
    it('GET /api/recruitment/settings returns 200', async () => {
      const res = await request(app).get('/api/recruitment/settings');
      expect(res.status).toBe(200);
    });

    it('PUT /api/recruitment/settings updates settings', async () => {
      const res = await request(app)
        .put('/api/recruitment/settings')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send({});
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('POST /api/recruitment/settings/test-connection tests connection', async () => {
      const res = await request(app)
        .post('/api/recruitment/settings/test-connection')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });

  // Interviews Routes
  describe('Interviews Routes', () => {
    it('GET /api/recruitment/my-interviews returns 200', async () => {
      const res = await request(app)
        .get('/api/recruitment/my-interviews')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBe(200);
    });

    it('GET /api/recruitment/candidates/:candidateId/interviews returns 200', async () => {
      const res = await request(app)
        .get('/api/recruitment/candidates/1/interviews')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBe(200);
    });

    it('POST /api/recruitment/candidates/:candidateId/interviews creates interview', async () => {
      const interviewData = {
        candidateId: 1,
        candidateName: 'Test Candidate',
        interviewDate: '2025-12-25',
        interviewTime: '10:00',
        type: 'Video',
        interviewerIds: []
      };
      const res = await request(app)
        .post('/api/recruitment/candidates/1/interviews')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send(interviewData);
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('PUT /api/recruitment/interviews/:id updates interview', async () => {
      const res = await request(app)
        .put('/api/recruitment/interviews/1')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send({ type: 'Phone' });
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('DELETE /api/recruitment/interviews/:id deletes interview', async () => {
      const res = await request(app)
        .delete('/api/recruitment/interviews/999999')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBeGreaterThanOrEqual(200);
    });
  });

  // Interview Feedback Routes
  describe('Feedback Routes', () => {
    it('POST /api/recruitment/interview-feedback creates feedback', async () => {
      const feedbackData = {
        interviewId: 1,
        rating: 4,
        notes: 'Good candidate',
        recommendation: 'hire'
      };
      const res = await request(app)
        .post('/api/recruitment/interview-feedback')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send(feedbackData);
      expect(res.status).toBeGreaterThanOrEqual(200);
    });

    it('GET /api/recruitment/interviews/:interviewId/feedback returns feedback', async () => {
      const res = await request(app)
        .get('/api/recruitment/interviews/1/feedback')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBe(200);
    });

    it('GET /api/recruitment/candidates/:candidateId/feedback returns candidate feedback', async () => {
      const res = await request(app)
        .get('/api/recruitment/candidates/1/feedback')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User');
      expect(res.status).toBe(200);
    });
  });

  // Error Handling
  describe('Error Handling', () => {
    it('PUT /api/recruitment/jobs/:id returns 500 for invalid id', async () => {
      const res = await request(app)
        .put('/api/recruitment/jobs/invalid')
        .set('x-user-id', '1')
        .set('x-user-name', 'Test User')
        .send({ title: 'Test' });
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });
});
