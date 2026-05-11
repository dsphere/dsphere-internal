/**
 * Real stack: automation router + allowAutomationSecretOrApiPermission + mocked Prisma.
 * Verifies POST /api/automation/v1/rd-tasks/:id/branch is not blocked by MISSING_PAGE_ACCESS
 * when x-automation-secret / Bearer matches server/constants/automationApiSecret.js.
 */
import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const SECRET = 'dsphere-automation-secret';

jest.unstable_mockModule('../../utils/reportErrorToSystemLog.js', () => ({
  reportErrorToSystemLog: jest.fn(),
}));

const mockRdTasksUpdate = jest.fn().mockResolvedValue({
  id: '5b4f4dbb-5408-4950-88f4-3ad810be92c5',
  cursor_branch: 'feat/from-test',
});

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    rd_tasks: {
      update: mockRdTasksUpdate,
    },
    product_requirements: { update: jest.fn() },
    rd_task_design_docs: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const { default: automationRoutes } = await import('../../routes/automation.js');
const { allowAutomationSecretOrApiPermission } = await import('../../middleware/pageAccess.js');

function buildApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/automation', allowAutomationSecretOrApiPermission, automationRoutes);
  return app;
}

describe('POST /api/automation/v1/rd-tasks/:id/branch (integration)', () => {
  beforeEach(() => {
    mockRdTasksUpdate.mockClear();
    mockRdTasksUpdate.mockResolvedValue({
      id: '5b4f4dbb-5408-4950-88f4-3ad810be92c5',
      cursor_branch: 'feat/from-test',
    });
  });

  test('403 MISSING_PAGE_ACCESS when automation secret header is wrong', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/automation/v1/rd-tasks/5b4f4dbb-5408-4950-88f4-3ad810be92c5/branch')
      .set('x-automation-secret', 'wrong-secret')
      .send({ branch: 'feat/x' });

    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe('MISSING_PAGE_ACCESS');
    expect(mockRdTasksUpdate).not.toHaveBeenCalled();
  });

  test('200 when x-automation-secret matches built-in secret (same as Apifox)', async () => {
    const app = buildApp();
    const taskId = '5b4f4dbb-5408-4950-88f4-3ad810be92c5';
    const res = await request(app)
      .post(`/api/automation/v1/rd-tasks/${taskId}/branch`)
      .set('Content-Type', 'application/json')
      .set('x-automation-secret', SECRET)
      .send({ branch: 'feat/from-test' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, branch: 'feat/from-test' });
    expect(mockRdTasksUpdate).toHaveBeenCalledTimes(1);
    expect(mockRdTasksUpdate).toHaveBeenCalledWith({
      where: { id: taskId },
      data: { cursor_branch: 'feat/from-test' },
    });
  });

  test('200 when Authorization Bearer matches built-in secret', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/automation/v1/rd-tasks/task-2/branch')
      .set('Authorization', `Bearer ${SECRET}`)
      .send({ branch: 'b1' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('400 when branch missing', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/automation/v1/rd-tasks/task-3/branch')
      .set('x-automation-secret', SECRET)
      .send({});

    expect(res.status).toBe(400);
    expect(mockRdTasksUpdate).not.toHaveBeenCalled();
  });
});
