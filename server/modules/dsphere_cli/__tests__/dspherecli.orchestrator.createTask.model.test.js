import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const mockExecute = jest.fn();
const mockQuery = jest.fn();

jest.unstable_mockModule('../../../db.js', () => ({
    default: {
        execute: mockExecute,
        query: mockQuery,
        getConnection: jest.fn(),
    },
}));

jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
    callAiModel: jest.fn(),
    getActiveAiModel: jest.fn(),
    getAllActiveAiModels: jest.fn().mockResolvedValue([]),
    getAiModelForModule: jest.fn().mockImplementation(async (_k, fallback) => {
        if (typeof fallback === 'function') {
            return { model: await fallback(), fromAssignment: false };
        }
        return { model: null, fromAssignment: false };
    }),
    pickEndpoint: (row, dialect) => {
        let eps = row?.endpoints;
        if (typeof eps === 'string') {
            try { eps = JSON.parse(eps); } catch { eps = null; }
        }
        if (Array.isArray(eps)) {
            const m = eps.find((e) => e && e.dialect === dialect);
            return m && typeof m.base_url === 'string' ? m.base_url : null;
        }
        return null;
    },
    AGENT_DIALECT: {
        claude_code: 'anthropic',
        cursor: 'openai',
    },
    getModuleAssignment: jest.fn(),
    resolveAiModelTenantId: jest.fn(),
    getActiveConfigForProviderModel: jest.fn(),
}));

jest.unstable_mockModule('../orchestrator/dspherecli.orchestrator.ws.js', () => ({
    wsHub: { broadcastStatusChange: jest.fn() },
}));

const { createOrchestratorTask } = await import('../orchestrator/dspherecli.orchestrator.service.js');
const { postCreateTask } = await import('../orchestrator/dspherecli.orchestrator.controller.js');

beforeEach(() => {
    mockExecute.mockReset();
    mockQuery.mockReset();
});

const baseInput = {
    userId: 42,
    taskType: 'prd.refine',
    title: 'x',
    interactionMode: 'web',
    tenantId: 'orch-model-test-tenant',
    cliRuntimeId: 'rt-uuid-1',
    vibeCodeAgentId: 'vibe-uuid-1',
};

const mockRuntimeAndVibeClaude = () => {
    mockExecute
        .mockResolvedValueOnce([[{ id: 'rt-uuid-1' }]])
        .mockResolvedValueOnce([[{ id: 'vibe-uuid-1', agent_type: 'claude_code' }]]);
};

const mockRuntimeAndVibeCursor = () => {
    mockExecute
        .mockResolvedValueOnce([[{ id: 'rt-uuid-1' }]])
        .mockResolvedValueOnce([[{ id: 'vibe-uuid-1', agent_type: 'cursor' }]]);
};

test('throws when spec_json.model_id is missing', async () => {
    mockRuntimeAndVibeClaude();
    await expect(createOrchestratorTask({ ...baseInput, specJson: {} }))
        .rejects.toThrow(/model_id is required/i);
});

test('throws when model_id row not found', async () => {
    mockRuntimeAndVibeClaude();
    mockQuery.mockResolvedValueOnce([[]]);
    await expect(createOrchestratorTask({ ...baseInput, specJson: { model_id: 'gone' } }))
        .rejects.toThrow(/model is not available/i);
});

test('throws when model is inactive', async () => {
    mockRuntimeAndVibeClaude();
    mockQuery.mockResolvedValueOnce([[{
        id: 'x', is_active: 0,
        endpoints: JSON.stringify([{ dialect: 'anthropic', base_url: 'https://y' }]),
    }]]);
    await expect(createOrchestratorTask({ ...baseInput, specJson: { model_id: 'x' } }))
        .rejects.toThrow(/model is not available/i);
});

test('inserts row when validation passes', async () => {
    mockRuntimeAndVibeClaude();
    mockQuery.mockResolvedValueOnce([[{
        id: 'x', is_active: 1,
        endpoints: JSON.stringify([{ dialect: 'anthropic', base_url: 'https://y' }]),
    }]]);
    mockExecute.mockResolvedValueOnce([{ insertId: 1 }]);
    const r = await createOrchestratorTask({ ...baseInput, specJson: { model_id: 'x', goal: 'g' } });
    expect(r.status).toBe('pending');
    const lastExecute = mockExecute.mock.calls[mockExecute.mock.calls.length - 1];
    const params = lastExecute[1];
    const insertedSpec = JSON.parse(params[5]);
    expect(insertedSpec.model_id).toBe('x');
    expect(insertedSpec.vibe_code_agent_id).toBe('vibe-uuid-1');
});

test('cursor agent creates successfully without model_id', async () => {
    mockRuntimeAndVibeCursor();
    mockExecute.mockResolvedValueOnce([{ insertId: 1 }]);
    const r = await createOrchestratorTask({
        ...baseInput,
        specJson: { goal: 'g' },
    });
    expect(r.status).toBe('pending');
    expect(mockQuery).not.toHaveBeenCalled();
});

test('cursor agent skips model_id validation even when model_id absent', async () => {
    mockRuntimeAndVibeCursor();
    mockExecute.mockResolvedValueOnce([{ insertId: 1 }]);
    await expect(createOrchestratorTask({
        ...baseInput,
        specJson: {},
    })).resolves.toMatchObject({ status: 'pending' });
});

test('postCreateTask maps MODEL_VALIDATION error to 400', async () => {
    mockExecute
        .mockResolvedValueOnce([[{ id: 'rt-1' }]])
        .mockResolvedValueOnce([[{ id: 'v1', agent_type: 'claude_code' }]]);
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.auth = { tenantId: 'orch-model-test-tenant' };
        next();
    });
    app.post('/t', postCreateTask);
    const res = await request(app).post('/t').send({
        user_id: 1,
        task_type: 'prd.refine',
        title: 't',
        spec_json: {},
        cli_runtime_id: 'rt-1',
        vibe_code_agent_id: 'v1',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/model_id is required/);
});
