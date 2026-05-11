import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockDecrypt = jest.fn();
const mockGetModuleAssignment = jest.fn();
let warnSpy;

jest.unstable_mockModule('../../../db.js', () => ({
    default: { query: mockQuery },
}));
jest.unstable_mockModule('../../../utils/apiKeyEncryption.js', () => ({
    decryptApiKey: mockDecrypt,
}));
// Re-implementation of pickEndpoint (kept in sync with server/utils/aiModelHelper.js).
// We can't `requireActual` or `await import` the real helper inside the
// unstable_mockModule factory — that would recurse into this very mock and
// ESM doesn't expose the CommonJS requireActual escape hatch. Inlining this
// pure function lets every credential-service test run the real dialect
// matching / legacy-fallback logic (integration-level coverage), while only
// getModuleAssignment is replaced with a DB stub.
let pickEndpointLegacyWarnEmitted = false;
const pickEndpointImpl = (row, dialect) => {
    if (!row || typeof row !== 'object') return null;
    let endpoints = row.endpoints;
    if (typeof endpoints === 'string') {
        try { endpoints = JSON.parse(endpoints); } catch { endpoints = null; }
    }
    if (Array.isArray(endpoints) && endpoints.length > 0) {
        const match = endpoints.find((e) => e && e.dialect === dialect);
        return match && typeof match.base_url === 'string' ? match.base_url : null;
    }
    const legacy = typeof row.base_url === 'string' ? row.base_url : '';
    if (!legacy) return null;
    if (!pickEndpointLegacyWarnEmitted) {
        pickEndpointLegacyWarnEmitted = true;
        console.warn(
            `[ai-model] row has no endpoints; falling back to legacy base_url (id=${row.id ?? '?'})`
        );
    }
    return legacy;
};
jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
    getModuleAssignment: mockGetModuleAssignment,
    pickEndpoint: pickEndpointImpl,
}));

const { selectClaudeRunnerCredential } = await import(
    '../runner/dspherecli.runner.credential.service.js'
);

beforeEach(() => {
    mockQuery.mockReset();
    mockDecrypt.mockReset();
    mockGetModuleAssignment.mockReset();
    // Reset the pickEndpoint legacy-fallback warn latch so each test starts
    // fresh (latch fires at most once per process but tests need clean state).
    pickEndpointLegacyWarnEmitted = false;
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    warnSpy.mockRestore();
});

test('returns null when no module assignment exists', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce(null);

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockDecrypt).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
});

test('returns {apiKey, baseUrl, model} when assignment resolves to an active, keyed row', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 42,
        api_key: 'v1:deadbeef:abc',
        base_url: 'https://api.minimaxi.com/anthropic',
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 1,
        endpoints: [
            { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: true },
        ],
    }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plaintext-value');
    const result = await selectClaudeRunnerCredential();

    expect(result).toEqual({
        apiKey: 'sk-plaintext-value',
        baseUrl: 'https://api.minimaxi.com/anthropic',
        model: 'MiniMax-M2.7-highspeed',
    });
    expect(mockGetModuleAssignment).toHaveBeenCalledWith('dsphere_cli_runner_credential', null);
    expect(mockQuery.mock.calls[0][1]).toEqual(['minimax', 'MiniMax-M2.7-highspeed']);
    expect(mockDecrypt).toHaveBeenCalledWith('v1:deadbeef:abc', null);
    expect(warnSpy).not.toHaveBeenCalled();
});

test('returns null + warns when the assigned model row is missing', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'gone',
        modelName: 'vanished',
    });
    mockQuery.mockResolvedValueOnce([[]]);

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(mockDecrypt).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/assigned model not found/i);
    expect(warnSpy.mock.calls[0][0]).toMatch(/gone::vanished/);
});

test('returns null + warns when the assigned model row is inactive', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 9,
        api_key: 'v1:some:ciphertext',
        base_url: 'https://x',
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 0,
    }]]);

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(mockDecrypt).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/assigned model inactive.*id=9/i);
});

test('returns null + warns when decryptApiKey returns empty', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'm',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 11,
        api_key: 'v1:bad:ciphertext',
        base_url: 'https://x',
        model_name: 'm',
        is_active: 1,
    }]]);
    mockDecrypt.mockResolvedValueOnce(null);

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/decrypt.*id=11/i);
});

test('does not throw when getModuleAssignment rejects; returns null + warns', async () => {
    mockGetModuleAssignment.mockRejectedValueOnce(new Error('settings table gone'));

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/module-assignment lookup failed/i);
});

test('does not throw when ai_model_configs query rejects; returns null + warns', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'm',
    });
    mockQuery.mockRejectedValueOnce(new Error('connection lost'));

    const result = await selectClaudeRunnerCredential();

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/ai_model_configs lookup failed/i);
});

test('issues the expected SQL shape for ai_model_configs lookup', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'm',
    });
    mockQuery.mockResolvedValueOnce([[]]);

    await selectClaudeRunnerCredential();

    const sql = mockQuery.mock.calls[0][0];
    expect(sql).toMatch(/from\s+ai_model_configs/i);
    expect(sql).toMatch(/lower\(provider\)\s*=\s*\?/i);
    expect(sql).toMatch(/model_name\s*=\s*\?/i);
    expect(sql).toMatch(/limit\s+1/i);
});

test('returns anthropic baseUrl when row.endpoints has one', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 7,
        api_key: 'v0:legacy',
        base_url: 'https://api.minimaxi.com/v1', // legacy mirror (scalar column)
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 1,
        endpoints: [
            { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
            { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: false },
        ],
    }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');
    const result = await selectClaudeRunnerCredential();

    expect(result).toEqual({
        apiKey: 'sk-plain',
        baseUrl: 'https://api.minimaxi.com/anthropic', // anthropic endpoint wins over scalar base_url
        model: 'MiniMax-M2.7-highspeed',
    });
});

test('returns null + warns when no anthropic endpoint on the row', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 7,
        api_key: 'v0:legacy',
        base_url: 'https://api.minimaxi.com/v1',
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 1,
        endpoints: [
            { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
        ],
    }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');
    const result = await selectClaudeRunnerCredential();
    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
        expect.stringMatching(/no 'anthropic' endpoint/i)
    );
});

test('legacy row without endpoints — falls back via pickEndpoint legacy branch', async () => {
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 7,
        api_key: 'v0:legacy',
        base_url: 'https://api.minimaxi.com/anthropic',
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 1,
        // endpoints: undefined — legacy pre-migration shape
    }]]);
    mockDecrypt.mockResolvedValueOnce('sk-plain');
    const result = await selectClaudeRunnerCredential();
    expect(result?.baseUrl).toBe('https://api.minimaxi.com/anthropic');
});

test('passes tenantId through to getModuleAssignment and decryptApiKey', async () => {
    const TENANT = 'tenant-abc-123';
    mockGetModuleAssignment.mockResolvedValueOnce({
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
    });
    mockQuery.mockResolvedValueOnce([[{
        id: 77,
        api_key: 'v1:aabbcc:ddeeff',
        base_url: 'https://api.minimaxi.com/anthropic',
        model_name: 'MiniMax-M2.7-highspeed',
        is_active: 1,
        endpoints: [
            { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: true },
        ],
    }]]);
    mockDecrypt.mockResolvedValueOnce('sk-tenant-decrypted');
    const result = await selectClaudeRunnerCredential(TENANT);

    expect(result).toEqual({
        apiKey: 'sk-tenant-decrypted',
        baseUrl: 'https://api.minimaxi.com/anthropic',
        model: 'MiniMax-M2.7-highspeed',
    });
    // tenantId must be forwarded to getModuleAssignment for tenant-scoped system_settings lookup
    expect(mockGetModuleAssignment).toHaveBeenCalledWith('dsphere_cli_runner_credential', TENANT);
    // tenantId must be forwarded to decryptApiKey so v1 ciphertext is decrypted with the correct key
    expect(mockDecrypt).toHaveBeenCalledWith('v1:aabbcc:ddeeff', TENANT);
    expect(warnSpy).not.toHaveBeenCalled();
});
