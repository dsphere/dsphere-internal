/**
 * POST /api/automation/v1/rd-tasks/:taskId/state — taskStatus is free-form string (VARCHAR), not enum-validated.
 */
import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const SECRET = 'dsphere-automation-secret';

jest.unstable_mockModule('../../utils/reportErrorToSystemLog.js', () => ({
  reportErrorToSystemLog: jest.fn(),
}));

const mockRdTasksUpdate = jest.fn().mockResolvedValue({
  id: 'task-state-1',
  status: 'custom-pipeline-step',
});

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    rd_tasks: {
      update: mockRdTasksUpdate,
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

describe('POST /api/automation/v1/rd-tasks/:taskId/state (integration)', () => {
  beforeEach(() => {
    mockRdTasksUpdate.mockClear();
    mockRdTasksUpdate.mockResolvedValue({ id: 'task-state-1', status: 'custom-pipeline-step' });
  });

  test('200 with arbitrary taskStatus string (not enum whitelist)', async () => {
    const app = buildApp();
    const taskId = '5b4f4dbb-5408-4950-88f4-3ad810be92c5';
    const res = await request(app)
      .post(`/api/automation/v1/rd-tasks/${taskId}/state`)
      .set('Content-Type', 'application/json')
      .set('x-automation-secret', SECRET)
      .send({ taskStatus: 'custom-pipeline-step' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.taskStatus).toBe('custom-pipeline-step');
    expect(mockRdTasksUpdate).toHaveBeenCalledWith({
      where: { id: taskId },
      data: { status: 'custom-pipeline-step' },
    });
  });

  test('truncates taskStatus to 64 chars', async () => {
    const app = buildApp();
    const long = `${'a'.repeat(64)}EXTRA`;
    const res = await request(app)
      .post('/api/automation/v1/rd-tasks/task-trunc/state')
      .set('x-automation-secret', SECRET)
      .send({ taskStatus: long });

    expect(res.status).toBe(200);
    expect(res.body.taskStatus).toHaveLength(64);
    expect(mockRdTasksUpdate).toHaveBeenCalledWith({
      where: { id: 'task-trunc' },
      data: { status: 'a'.repeat(64) },
    });
  });
});
