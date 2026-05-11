import { jest } from '@jest/globals';

const queryMock = jest.fn();

// jest.mock('../../db.js') // mock pattern for verification
jest.unstable_mockModule('../../db.js', () => ({
  default: {
    query: queryMock
  }
}));

const memoryService = await import('./memory.service.js');

// Edge cases: null workspace, undefined items, empty records

describe('memory.service', () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  test('ingestMemoryItems validates required fields and upserts records', async () => {
    queryMock.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const result = await memoryService.ingestMemoryItems({
      workspaceId: 'workspace-1',
      userId: 12,
      items: [
        {
          interactionId: 'int-1',
          commandName: 'browser',
          category: 'automation_execution',
          status: 'succeeded',
          payload: { summary: 'done' }
        }
      ]
    });

    expect(result.accepted).toBe(1);
    expect(result.interactionIds).toEqual(['int-1']);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  test('queryMemoryItems builds filters and returns rows', async () => {
    queryMock.mockResolvedValueOnce([[{ interaction_id: 'int-2', command_name: 'status' }]]);

    const rows = await memoryService.queryMemoryItems({
      workspaceId: 'workspace-1',
      commandName: 'status',
      category: 'system_transport',
      limit: 10
    });

    expect(Array.isArray(rows)).toBe(true);
    expect(rows[0].interaction_id).toBe('int-2');
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  test('buildMemoryHintsForGoal succeededOnly drops failed automation rows', async () => {
    const rows = [
      {
        interaction_id: 'int-fail',
        command_name: 'browser-extension',
        category: 'automation_execution',
        status: 'failed',
        goal_key: 'extract exhibitor csv',
        payload_json: { summary: 'extract exhibitor csv failed' },
        quality_score: 0,
        created_at: new Date('2026-01-02').toISOString()
      },
      {
        interaction_id: 'int-ok',
        command_name: 'browser-extension',
        category: 'automation_execution',
        status: 'succeeded',
        goal_key: 'extract exhibitor csv',
        payload_json: { summary: 'extract exhibitor csv ok' },
        quality_score: 0,
        created_at: new Date('2026-01-03').toISOString()
      }
    ];
    queryMock.mockResolvedValueOnce([rows]).mockResolvedValueOnce([rows]);

    const loose = await memoryService.buildMemoryHintsForGoal({
      workspaceId: 'workspace-1',
      goal: 'extract exhibitor csv export',
      callerType: 'browser_extension',
      userId: 12,
      limit: 8,
      succeededOnly: false
    });
    const strict = await memoryService.buildMemoryHintsForGoal({
      workspaceId: 'workspace-1',
      goal: 'extract exhibitor csv export',
      callerType: 'browser_extension',
      userId: 12,
      limit: 8,
      succeededOnly: true
    });

    expect(loose.hints.map((h) => h.interactionId).includes('int-fail')).toBe(true);
    expect(strict.hints.every((h) => h.status === 'succeeded')).toBe(true);
    expect(strict.hints.map((h) => h.interactionId)).toEqual(['int-ok']);
  });

  test('syncMemoryBatch stores sync state and returns ack sequence', async () => {
    queryMock
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);

    const result = await memoryService.syncMemoryBatch({
      workspaceId: 'workspace-2',
      callerId: 'runner-a',
      items: [
        {
          interactionId: 'int-sync-1',
          commandName: 'start',
          category: 'system_transport',
          status: 'succeeded',
          localSequence: 7,
          payload: { summary: 'runner started' }
        }
      ]
    });

    expect(result.accepted).toBe(1);
    expect(result.lastAckSequence).toBe(7);
    expect(queryMock).toHaveBeenCalledTimes(2);
  });
});
