import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockEncrypt = jest.fn();
const mockDecrypt = jest.fn();
const mockResolveTenant = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({ default: { query: mockQuery } }));
jest.unstable_mockModule('../../utils/apiKeyEncryption.js', () => ({
    encryptApiKey: mockEncrypt,
    decryptApiKey: mockDecrypt,
}));
jest.unstable_mockModule('../../auditService.js', () => ({ logAction: jest.fn() }));
jest.unstable_mockModule('../../utils/reportErrorToSystemLog.js', () => ({
    reportErrorToSystemLog: jest.fn(),
}));
jest.unstable_mockModule('../../modules/dsphere_cli/vibe/dspherecli.vibeCoding.service.js', () => ({
    getVibeCodeAgentByIdForUser: jest.fn(),
    isGlobalVibeRuleActive: jest.fn(),
}));

const express = (await import('express')).default;
const { default: router } = await import('../ai_config.js');

function buildApp() {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.auth = { userId: 1, tenantId: 'test-tenant' }; next(); });
    app.use('/api/ai-config', router);
    return app;
}

const request = async (app, method, path, body) => {
    const http = await import('node:http');
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, r));
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    await new Promise((r) => server.close(r));
    return { status: res.status, body: text ? JSON.parse(text) : null };
};

beforeEach(() => {
    mockQuery.mockReset();
    mockEncrypt.mockReset();
    mockEncrypt.mockResolvedValue('encrypted-blob');
    mockResolveTenant.mockResolvedValue(null);
});

test('POST with valid endpoints array — stored + base_url mirrored from default', async () => {
    mockQuery.mockResolvedValueOnce([[]]);       // existing lookup: empty
    mockQuery.mockResolvedValueOnce([{ insertId: 42 }]); // insert
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'MiniMax-M2.7-highspeed',
        apiKey: 'sk-raw',
        baseUrl: 'https://api.minimaxi.com/v1',
        endpoints: [
            { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
            { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: false },
        ],
    });
    expect(res.status).toBe(200);
    const insertCall = mockQuery.mock.calls.find((c) => String(c[0]).startsWith('INSERT'));
    expect(insertCall).toBeDefined();
    expect(insertCall[0]).toMatch(/endpoints/);
    const insertParams = insertCall[1];
    expect(insertParams).toContain('https://api.minimaxi.com/v1'); // mirrored base_url
    const endpointsParam = insertParams.find(
        (p) => typeof p === 'string' && p.includes('"dialect":"anthropic"')
    );
    expect(endpointsParam).toContain('"dialect":"openai"');
    expect(endpointsParam).toContain('"dialect":"anthropic"');
});

test('POST without endpoints field — synthesizes from baseUrl', async () => {
    mockQuery.mockResolvedValueOnce([[]]);
    mockQuery.mockResolvedValueOnce([{ insertId: 1 }]);
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'alibaba',
        modelName: 'qwen3-plus',
        apiKey: 'sk-r',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });
    expect(res.status).toBe(200);
    const insertCall = mockQuery.mock.calls.find((c) => String(c[0]).startsWith('INSERT'));
    const endpointsParam = insertCall[1].find(
        (p) => typeof p === 'string' && p.startsWith('[{"dialect":"openai"')
    );
    expect(endpointsParam).toContain('"is_default":true');
    expect(endpointsParam).toContain('dashscope.aliyuncs.com');
});

test('POST with duplicate dialect — 400', async () => {
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
        baseUrl: 'https://x',
        endpoints: [
            { dialect: 'openai', base_url: 'https://a', is_default: true },
            { dialect: 'openai', base_url: 'https://b', is_default: false },
        ],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/duplicate dialect/i);
});

test('POST with unknown dialect — 400', async () => {
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
        baseUrl: 'https://x',
        endpoints: [
            { dialect: 'gemini', base_url: 'https://a', is_default: true },
        ],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/unknown dialect/i);
});

test('POST with zero is_default — normalizer sets first to default', async () => {
    mockQuery.mockResolvedValueOnce([[]]);
    mockQuery.mockResolvedValueOnce([{ insertId: 1 }]);
    const app = buildApp();
    await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
        baseUrl: 'https://x',
        endpoints: [
            { dialect: 'openai', base_url: 'https://a', is_default: false },
            { dialect: 'anthropic', base_url: 'https://b', is_default: false },
        ],
    });
    const insertCall = mockQuery.mock.calls.find((c) => String(c[0]).startsWith('INSERT'));
    const endpointsParam = insertCall[1].find((p) => typeof p === 'string' && p.startsWith('['));
    const parsed = JSON.parse(endpointsParam);
    expect(parsed[0].is_default).toBe(true);
    expect(parsed[1].is_default).toBe(false);
});

test('POST with two is_default — only first stays true', async () => {
    mockQuery.mockResolvedValueOnce([[]]);
    mockQuery.mockResolvedValueOnce([{ insertId: 1 }]);
    const app = buildApp();
    await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
        baseUrl: 'https://x',
        endpoints: [
            { dialect: 'openai', base_url: 'https://a', is_default: true },
            { dialect: 'anthropic', base_url: 'https://b', is_default: true },
        ],
    });
    const insertCall = mockQuery.mock.calls.find((c) => String(c[0]).startsWith('INSERT'));
    const endpointsParam = insertCall[1].find((p) => typeof p === 'string' && p.startsWith('['));
    const parsed = JSON.parse(endpointsParam);
    expect(parsed.filter((e) => e.is_default)).toHaveLength(1);
    expect(parsed[0].is_default).toBe(true);
});

test('POST endpoint with empty base_url — 400', async () => {
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
        baseUrl: 'https://x',
        endpoints: [{ dialect: 'openai', base_url: '   ', is_default: true }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/base_url/i);
});

test('POST with no endpoints AND no baseUrl — 400', async () => {
    const app = buildApp();
    const res = await request(app, 'POST', '/api/ai-config/', {
        provider: 'minimax',
        modelName: 'x',
        apiKey: 'sk-r',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/base[_ ]?url/i);
});
