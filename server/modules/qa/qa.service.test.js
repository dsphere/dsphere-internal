import { jest } from '@jest/globals';

const mockPool = {
  query: jest.fn(),
  getConnection: jest.fn()
};
const mockEncrypt = jest.fn((value) => value);
const mockDecrypt = jest.fn((value) => value);

const mockWebCliRelayService = {
  enqueueRunnerWebCliRelayJob: jest.fn(),
  getRunnerWebCliRelayJobForUser: jest.fn()
};

const mockBrowserWorkflowRecordingService = {
  getBrowserWorkflowRecordingById: jest.fn()
};

jest.unstable_mockModule('../../db.js', () => ({ default: mockPool }));
jest.unstable_mockModule('../../encryption.js', () => ({
  encrypt: mockEncrypt,
  decrypt: mockDecrypt
}));
jest.unstable_mockModule('../../utils/aiModelHelper.js', () => ({
  callAiModel: jest.fn(),
  getActiveAiModel: jest.fn(),
  getAllActiveAiModels: jest.fn(),
  getAiModelForModule: jest.fn()
}));
jest.unstable_mockModule('node-fetch', () => ({ default: jest.fn() }));
jest.unstable_mockModule('../dsphere_cli/webcli/webCliRelay.service.js', () => mockWebCliRelayService);
jest.unstable_mockModule('../dsphere_cli/extension/browserWorkflowRecording.service.js', () => mockBrowserWorkflowRecordingService);

const service = await import('./qa.service.js');

describe('qa.service workflow relay dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('dispatches workflow recording start with structured relay command', async () => {
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-1',
      clientRequestId: 'custom-record-id',
      status: 'queued',
      updatedAt: '2026-04-13T10:00:00.000Z'
    });

    const result = await service.dispatchTestStepWorkflowRecordStart({
      userId: '7',
      operationDescription: 'Open user profile page',
      clientRequestId: 'custom-record-id'
    });

    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: 'dsphere browser-extension record start --goal "Open user profile page" --relay-client-request-id "custom-record-id" --auto-open-sidepanel',
      clientRequestId: 'custom-record-id'
    });
    expect(result.ok).toBe(true);
    expect(result.relayJob.clientRequestId).toBe('custom-record-id');
    expect(result.command).toContain('browser-extension record start');
  });

  it('includes QA step source identity flags when provided', async () => {
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-source',
      clientRequestId: 'source-record-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowRecordStart({
      userId: '7',
      operationDescription: 'Open customer create drawer',
      clientRequestId: 'source-record-id',
      sourceIdentity: 'qa-step:case-123:1'
    });

    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: 'dsphere browser-extension record start --goal "Open customer create drawer" --relay-client-request-id "source-record-id" --auto-open-sidepanel --source-type qa_test_step --source-identity "qa-step:case-123:1"',
      clientRequestId: 'source-record-id'
    });
  });

  it('dispatches agentic record mode as generic navigator task', async () => {
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-agentic',
      clientRequestId: 'agentic-record-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowRecordStart({
      userId: '7',
      operationDescription: 'Create a customer named ACME Auto',
      expectedResult: 'Customer appears in list with success toast',
      recordMode: 'agentic',
      startUrl: 'https://example.test/customers/new',
      clientRequestId: 'agentic-record-id'
    });

    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: 'dsphere navigate "https://example.test/customers/new" --target "Operation: Create a customer named ACME Auto\\nExpected Result: Customer appears in list with success toast"',
      clientRequestId: 'agentic-record-id'
    });
  });

  it('requires expected result in agentic record mode', async () => {
    await expect(service.dispatchTestStepWorkflowRecordStart({
      userId: '7',
      operationDescription: 'Create customer',
      expectedResult: '',
      recordMode: 'agentic',
      startUrl: 'https://example.test/customers/new'
    })).rejects.toThrow('expectedResult is required for agentic mode');
    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).not.toHaveBeenCalled();
  });

  it('dispatches replay using recording detail start url and goal', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-99',
      taskDescription: 'Verify checkout totals',
      steps: [
        { pageUrl: 'https://example.test/checkout', stepDescription: 'Open checkout' }
      ]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-2',
      clientRequestId: 'custom-replay-id',
      status: 'queued',
      updatedAt: '2026-04-13T10:01:00.000Z'
    });

    const result = await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-99',
      clientRequestId: 'custom-replay-id'
    });

    expect(mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById).toHaveBeenCalledWith('7', 'rec-99', null);
    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: 'dsphere navigate "https://example.test/checkout" --target "Verify checkout totals" --replay-recording-id "rec-99"',
      clientRequestId: 'custom-replay-id'
    });
    expect(result.recording.startUrl).toBe('https://example.test/checkout');
  });

  it('dispatches replay with filter param overrides payload', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-101',
      taskDescription: 'Create customer flow',
      steps: [{ pageUrl: 'http://localhost:5173/customers?page=1', stepDescription: 'Open customers' }]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-override',
      clientRequestId: 'custom-replay-override-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-101',
      clientRequestId: 'custom-replay-override-id',
      filterParamOverrides: {
        customer_name: 'ACME New',
        active_only: true
      }
    });

    const encoded = Buffer.from(
      JSON.stringify({ customer_name: 'ACME New', active_only: true }),
      'utf8'
    ).toString('base64');
    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: `dsphere navigate "http://localhost:5173/customers?page=1" --target "Create customer flow" --replay-recording-id "rec-101" --filter-param-overrides-b64 "${encoded}"`,
      clientRequestId: 'custom-replay-override-id'
    });
  });

  it('dispatches replay with base url override payload', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-base-url',
      taskDescription: 'Replay with environment override',
      steps: [{ pageUrl: 'https://example.test/customers?page=1' }]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-base-url',
      clientRequestId: 'custom-replay-base-url-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-base-url',
      clientRequestId: 'custom-replay-base-url-id',
      environmentAddress: 'https://staging.example.test:8443'
    });

    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: 'dsphere navigate "https://example.test/customers?page=1" --target "Replay with environment override" --replay-recording-id "rec-base-url" --base-url-override "https://staging.example.test:8443"',
      clientRequestId: 'custom-replay-base-url-id'
    });
  });

  it('dispatches replay with merged assertion overrides payload', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-assert',
      taskDescription: 'Replay with assertions',
      steps: [
        {
          pageUrl: 'https://example.test/customers',
          payload: {
            navigatorReplay: {
              routeStep: {
                assertions: [
                  { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' }
                ]
              }
            }
          }
        }
      ]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-assert',
      clientRequestId: 'custom-replay-assert-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-assert',
      clientRequestId: 'custom-replay-assert-id',
      assertionOverrides: {
        assertionsVersion: 1,
        assertions: [
          { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers/list' }
        ]
      }
    });

    const encodedAssertions = Buffer.from(
      JSON.stringify({
        assertionsVersion: 1,
        assertions: [
          { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers/list' }
        ]
      }),
      'utf8'
    ).toString('base64');
    expect(mockWebCliRelayService.enqueueRunnerWebCliRelayJob).toHaveBeenCalledWith({
      userId: '7',
      message: `dsphere navigate "https://example.test/customers" --target "Replay with assertions" --replay-recording-id "rec-assert" --assertions-b64 "${encodedAssertions}"`,
      clientRequestId: 'custom-replay-assert-id'
    });
  });

  it('dispatches replay with route step overrides payload', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-route-override',
      taskDescription: 'Replay with route overrides',
      steps: [{ pageUrl: 'https://example.test/customers' }]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-route-override',
      clientRequestId: 'custom-replay-route-override-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-route-override',
      clientRequestId: 'custom-replay-route-override-id',
      replayStepOverrides: [
        { stepOrder: 2, description: 'Type customer name', deleted: false },
        { stepOrder: 4, deleted: true }
      ]
    });

    const relayMessage = mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mock.calls[0][0].message;
    const match = relayMessage.match(/--replay-step-overrides-b64 "([^"]+)"/);
    expect(match?.[1]).toBeTruthy();
    const decoded = JSON.parse(Buffer.from(String(match?.[1] || ''), 'base64').toString('utf8'));
    expect(decoded).toEqual([
      { stepOrder: 2, description: 'Type customer name' },
      { stepOrder: 4, deleted: true }
    ]);
  });

  it('normalizes assertion overrides and drops invalid rules', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-assert-invalid',
      taskDescription: 'Replay with invalid assertions',
      steps: [{ pageUrl: 'https://example.test/customers' }]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-assert-invalid',
      clientRequestId: 'custom-replay-assert-invalid-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-assert-invalid',
      clientRequestId: 'custom-replay-assert-invalid-id',
      assertionOverrides: {
        assertionsVersion: 1,
        assertions: [
          { id: '', type: 'url', operator: 'includes', expected: '/invalid' },
          { id: 'valid-url', type: 'url', operator: 'includes', expected: '/customers' }
        ]
      }
    });

    const relayMessage = mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mock.calls[0][0].message;
    const match = relayMessage.match(/--assertions-b64 "([^"]+)"/);
    expect(match?.[1]).toBeTruthy();
    const decoded = JSON.parse(Buffer.from(String(match?.[1] || ''), 'base64').toString('utf8'));
    expect(decoded.assertions).toHaveLength(1);
    expect(decoded.assertions[0].id).toBe('valid-url');
  });

  it('keeps database assertion fields in replay payload', async () => {
    mockBrowserWorkflowRecordingService.getBrowserWorkflowRecordingById.mockResolvedValue({
      id: 'rec-db-assert',
      taskDescription: 'Replay with db assertion',
      steps: [{ pageUrl: 'https://example.test/customers' }]
    });
    mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mockResolvedValue({
      id: 'job-db-assert',
      clientRequestId: 'custom-replay-db-assert-id',
      status: 'queued'
    });

    await service.dispatchTestStepWorkflowReplay({
      userId: '7',
      recordingId: 'rec-db-assert',
      clientRequestId: 'custom-replay-db-assert-id',
      assertionOverrides: {
        assertionsVersion: 1,
        assertions: [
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
    });

    const relayMessage = mockWebCliRelayService.enqueueRunnerWebCliRelayJob.mock.calls[0][0].message;
    const match = relayMessage.match(/--assertions-b64 "([^"]+)"/);
    expect(match?.[1]).toBeTruthy();
    const decoded = JSON.parse(Buffer.from(String(match?.[1] || ''), 'base64').toString('utf8'));
    expect(decoded.assertions[0]).toMatchObject({
      id: 'db-check',
      type: 'database',
      dbType: 'mysql',
      databaseLink: 'mysql://db.internal:3306/product_db',
      dbCredentialRef: 'qa/mysql/product-db',
      resultMode: 'scalar',
      resultPath: 'count'
    });
  });

  it('returns relay status payload by client request id', async () => {
    mockWebCliRelayService.getRunnerWebCliRelayJobForUser.mockResolvedValue({
      id: 'job-3',
      clientRequestId: 'status-id',
      status: 'running',
      runningLog: 'working...'
    });

    const result = await service.getTestStepWorkflowRelayStatus({
      userId: '7',
      clientRequestId: 'status-id'
    });

    expect(mockWebCliRelayService.getRunnerWebCliRelayJobForUser).toHaveBeenCalledWith({
      userId: '7',
      clientRequestId: 'status-id'
    });
    expect(result.ok).toBe(true);
    expect(result.relayJob?.status).toBe('running');
  });

  it('parses assertion summary from relay logs', async () => {
    const encodedReport = Buffer.from(
      JSON.stringify({
        total: 2,
        passed: 1,
        failed: 1,
        skipped: 0,
        requiredFailures: 1,
        rules: [{ id: 'url-target', status: 'failed', required: true, message: 'URL assertion failed' }]
      }),
      'utf8'
    ).toString('base64');
    mockWebCliRelayService.getRunnerWebCliRelayJobForUser.mockResolvedValue({
      id: 'job-assert-status',
      clientRequestId: 'assert-status-id',
      status: 'completed',
      resultStdout: `done\nDSPHERE_ASSERTION_REPORT_JSON=${encodedReport}\n`
    });

    const result = await service.getTestStepWorkflowRelayStatus({
      userId: '7',
      clientRequestId: 'assert-status-id'
    });

    expect(result.relayJob?.assertionSummary).toEqual({
      total: 2,
      passed: 1,
      failed: 1,
      skipped: 0,
      requiredFailures: 1
    });
    expect(result.relayJob?.assertionReport?.rules?.[0]?.id).toBe('url-target');
  });
});

describe('qa.service environment account encryption', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('awaits async encryption before inserting environment account', async () => {
    mockEncrypt.mockImplementation(async (value) => `enc:${value}`);
    mockPool.query
      .mockResolvedValueOnce([[{ id: 'env-1' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[
        {
          id: 'acc-1',
          environment_id: 'env-1',
          account_name: 'enc:qa-user',
          account_password: 'enc:qa-pass',
          description: 'seed account',
          tenant_id: 'tenant-1',
          created_at: '2026-05-04T00:00:00.000Z',
          updated_at: '2026-05-04T00:00:00.000Z',
          created_by: 9,
          updated_by: 9
        }
      ]]);

    await service.createEnvironmentAccount(
      {
        environmentId: 'env-1',
        accountName: 'qa-user',
        accountPassword: 'qa-pass',
        description: 'seed account'
      },
      '9',
      'tenant-1'
    );

    const insertParams = mockPool.query.mock.calls[1][1];
    expect(insertParams[2]).toBe('enc:qa-user');
    expect(insertParams[3]).toBe('enc:qa-pass');
    expect(insertParams[2]).not.toBeInstanceOf(Promise);
    expect(insertParams[3]).not.toBeInstanceOf(Promise);
  });
});

