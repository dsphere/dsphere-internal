import { jest } from '@jest/globals';

const mockConn = {
    beginTransaction: jest.fn(),
    execute: jest.fn(),
    commit: jest.fn(),
    rollback: jest.fn(),
    release: jest.fn(),
};
const mockGetConnection = jest.fn().mockResolvedValue(mockConn);
const mockQuery = jest.fn();
const mockExecute = jest.fn();
const mockSelectForTask = jest.fn();

jest.unstable_mockModule('../../../db.js', () => ({
    default: {
        getConnection: mockGetConnection,
        execute: mockExecute,
        query: mockQuery,
    },
}));
jest.unstable_mockModule('../runner/dspherecli.runner.credential.service.js', () => ({
    selectClaudeRunnerCredential: jest.fn(),
    selectClaudeRunnerCredentialForTask: mockSelectForTask,
}));
jest.unstable_mockModule('../orchestrator/dspherecli.orchestrator.ws.js', () => ({
    wsHub: { broadcastStatusChange: jest.fn() },
}));

const { leaseNextOrchestratorJob } = await import('../orchestrator/dspherecli.orchestrator.service.js');

const resetConn = () => {
    mockConn.execute.mockReset();
    mockConn.commit.mockReset();
    mockConn.rollback.mockReset();
    mockConn.release.mockReset();
    mockConn.beginTransaction.mockReset();
};

beforeEach(() => {
    resetConn();
    mockQuery.mockReset();
    mockSelectForTask.mockReset();
    mockExecute.mockReset();
});

const stubLeaseFlow = (task) => {
    mockConn.execute
        // SELECT ... FOR UPDATE
        .mockResolvedValueOnce([[task]])
        // INSERT ao_runs
        .mockResolvedValueOnce([{ insertId: 1 }])
        // UPDATE ao_tasks
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        // SELECT latest user message (followUp)
        .mockResolvedValueOnce([[]])
        // SELECT prior session_id
        .mockResolvedValueOnce([[]]);
    // listKnowledgeSourcesForTenant uses pool.execute at module-scope — stub empty
    mockExecute.mockResolvedValueOnce([[]]);
};

test('lease response includes runnerCredential when selectForTask resolves', async () => {
    stubLeaseFlow({
        id: 't1', task_type: 'prd.refine', title: 'x',
        spec_json: JSON.stringify({ model_id: 'm1' }),
        interaction_mode: 'web', tenant_id: 'lease-cred-tenant',
        agent_type: 'claude_code', current_run_id: null,
    });
    mockSelectForTask.mockResolvedValueOnce({
        apiKey: 'sk-1', baseUrl: 'https://api', model: 'mx',
    });
    const r = await leaseNextOrchestratorJob({
        daemonId: 'd1', agentId: 'a1', tenantId: 'lease-cred-tenant',
    });
    expect(r.runnerCredential).toEqual({ apiKey: 'sk-1', baseUrl: 'https://api', model: 'mx' });
    expect(mockSelectForTask).toHaveBeenCalledWith('lease-cred-tenant', 't1');
});

test('lease response has runnerCredential=null when selectForTask returns null', async () => {
    stubLeaseFlow({
        id: 't1', task_type: 'prd.refine', title: 'x',
        spec_json: JSON.stringify({}),
        interaction_mode: 'web', tenant_id: 'lease-cred-tenant',
        agent_type: 'claude_code', current_run_id: null,
    });
    mockSelectForTask.mockResolvedValueOnce(null);
    const r = await leaseNextOrchestratorJob({
        daemonId: 'd1', agentId: 'a1', tenantId: 'lease-cred-tenant',
    });
    expect(r.runnerCredential).toBeNull();
});

test('lease skips credential resolution for cursor agent (not claude_code)', async () => {
    stubLeaseFlow({
        id: 't1', task_type: 'prd.refine', title: 'x',
        spec_json: JSON.stringify({ model_id: 'm1' }),
        interaction_mode: 'web', tenant_id: 'lease-cred-tenant',
        agent_type: 'cursor', current_run_id: null,
    });
    const r = await leaseNextOrchestratorJob({
        daemonId: 'd1', agentId: 'a1', tenantId: 'lease-cred-tenant',
    });
    expect(r.runnerCredential).toBeNull();
    expect(mockSelectForTask).not.toHaveBeenCalled();
});

test('credential-resolution throw does not roll back the lease', async () => {
    stubLeaseFlow({
        id: 't1', task_type: 'prd.refine', title: 'x',
        spec_json: JSON.stringify({ model_id: 'm1' }),
        interaction_mode: 'web', tenant_id: 'lease-cred-tenant',
        agent_type: 'claude_code', current_run_id: null,
    });
    mockSelectForTask.mockRejectedValueOnce(new Error('unexpected'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await leaseNextOrchestratorJob({
        daemonId: 'd1', agentId: 'a1', tenantId: 'lease-cred-tenant',
    });
    expect(mockConn.commit).toHaveBeenCalled();
    expect(mockConn.rollback).not.toHaveBeenCalled();
    expect(r.runnerCredential).toBeNull();
    warnSpy.mockRestore();
});
