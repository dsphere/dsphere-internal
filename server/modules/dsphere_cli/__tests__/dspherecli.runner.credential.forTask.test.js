import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockDecrypt = jest.fn();

jest.unstable_mockModule('../../../db.js', () => ({
    default: { query: mockQuery },
}));
jest.unstable_mockModule('../../../utils/apiKeyEncryption.js', () => ({
    decryptApiKey: mockDecrypt,
}));

// Re-implementation of pickEndpoint (same inline-copy pattern as
// dspherecli.runner.credential.service.test.js). Kept small — only the
// dialect-match branch is exercised here; legacy fallback is out of scope
// for the task-level path (task-level only reads modern `endpoints`).
jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
    pickEndpoint: (row, dialect) => {
        let endpoints = row?.endpoints;
        if (typeof endpoints === 'string') {
            try { endpoints = JSON.parse(endpoints); } catch { endpoints = null; }
        }
        if (Array.isArray(endpoints)) {
            const m = endpoints.find((e) => e && e.dialect === dialect);
            return m && typeof m.base_url === 'string' ? m.base_url : null;
        }
        return null;
    },
    // Also stub the module-binding helper so the file's existing imports
    // don't fail when the service module pulls it in.
    getModuleAssignment: jest.fn(),
}));

let warnSpy;
const { selectClaudeRunnerCredentialForTask } = await import(
    '../runner/dspherecli.runner.credential.service.js'
);

beforeEach(() => {
    mockQuery.mockReset();
    mockDecrypt.mockReset();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { warnSpy.mockRestore(); });

test('returns {apiKey, baseUrl, model} for active task with valid model_id', async () => {
    mockQuery
        // task SELECT
        .mockResolvedValueOnce([[{ spec_json: JSON.stringify({ model_id: 'abc-123' }) }]])
        // model SELECT
        .mockResolvedValueOnce([[{
            id: 'abc-123',
            api_key: 'v1:iv:cipher',
            model_name: 'MiniMax-M2.7-highspeed',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');

    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toEqual({
        apiKey: 'sk-plain',
        baseUrl: 'https://x/anthropic',
        model: 'MiniMax-M2.7-highspeed',
    });
    expect(warnSpy).not.toHaveBeenCalled();
});

test('returns null + warn when tenantId missing', async () => {
    const r = await selectClaudeRunnerCredentialForTask(null, 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when task not found', async () => {
    mockQuery.mockResolvedValueOnce([[]]);
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-missing');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when spec_json.model_id missing', async () => {
    mockQuery.mockResolvedValueOnce([[{ spec_json: JSON.stringify({ goal: 'x' }) }]]);
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when model row not found', async () => {
    mockQuery
        .mockResolvedValueOnce([[{ spec_json: JSON.stringify({ model_id: 'gone' }) }]])
        .mockResolvedValueOnce([[]]);
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when model inactive', async () => {
    mockQuery
        .mockResolvedValueOnce([[{ spec_json: JSON.stringify({ model_id: 'x' }) }]])
        .mockResolvedValueOnce([[{
            id: 'x', api_key: 'v1:iv:cipher', model_name: 'm', is_active: 0,
            endpoints: JSON.stringify([{ dialect: 'anthropic', base_url: 'https://y', is_default: true }]),
        }]]);
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when decrypt fails', async () => {
    mockQuery
        .mockResolvedValueOnce([[{ spec_json: JSON.stringify({ model_id: 'x' }) }]])
        .mockResolvedValueOnce([[{
            id: 'x', api_key: 'v1:iv:cipher', model_name: 'm', is_active: 1,
            endpoints: JSON.stringify([{ dialect: 'anthropic', base_url: 'https://y', is_default: true }]),
        }]]);
    mockDecrypt.mockResolvedValueOnce('');
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('returns null + warn when no anthropic endpoint', async () => {
    mockQuery
        .mockResolvedValueOnce([[{ spec_json: JSON.stringify({ model_id: 'x' }) }]])
        .mockResolvedValueOnce([[{
            id: 'x', api_key: 'v1:iv:cipher', model_name: 'm', is_active: 1,
            endpoints: JSON.stringify([{ dialect: 'openai', base_url: 'https://y', is_default: true }]),
        }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
});

test('parses spec_json when returned as a plain object (not string)', async () => {
    // MySQL JSON columns come back as already-parsed objects on some drivers.
    mockQuery
        .mockResolvedValueOnce([[{ spec_json: { model_id: 'abc' } }]])
        .mockResolvedValueOnce([[{
            id: 'abc', api_key: 'v1:iv:cipher', model_name: 'm', is_active: 1,
            endpoints: [{ dialect: 'anthropic', base_url: 'https://y', is_default: true }],
        }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');
    const r = await selectClaudeRunnerCredentialForTask('tenant-1', 'task-1');
    expect(r).toEqual({ apiKey: 'sk-plain', baseUrl: 'https://y', model: 'm' });
});
