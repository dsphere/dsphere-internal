import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const mockQuery = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
    default: { query: mockQuery, execute: mockQuery },
}));

// The route uses decryptApiKey only in GET '/'. /selectable does not decrypt;
// still stub to satisfy the import.
jest.unstable_mockModule('../../utils/apiKeyEncryption.js', () => ({
    decryptApiKey: jest.fn().mockResolvedValue(''),
    encryptApiKey: jest.fn(),
}));

jest.unstable_mockModule('../../auditService.js', () => ({ logAction: jest.fn() }));
jest.unstable_mockModule('../../utils/reportErrorToSystemLog.js', () => ({
    reportErrorToSystemLog: jest.fn(),
}));
jest.unstable_mockModule('../../modules/dsphere_cli/vibe/dspherecli.vibeCoding.service.js', () => ({
    getVibeCodeAgentByIdForUser: jest.fn(),
    isGlobalVibeRuleActive: jest.fn(),
}));

const { default: router } = await import('../ai_config.js');

const buildApp = () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.auth = { userId: 1, tenantId: 'test-tenant' }; next(); });
    app.use('/api/ai-config', router);
    return app;
};

beforeEach(() => {
    mockQuery.mockReset();
});

test('GET /selectable without agent returns 400', async () => {
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/agent/i);
});

test('GET /selectable with unknown agent returns 400', async () => {
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=copilot');
    expect(res.status).toBe(400);
});

test('GET /selectable?agent=claude_code marks anthropic-endpoint rows compatible', async () => {
    mockQuery.mockResolvedValueOnce([[
        {
            id: 'row-1',
            provider: 'minimax',
            model_name: 'MiniMax-M2.7-highspeed',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        },
        {
            id: 'row-2',
            provider: 'openai',
            model_name: 'gpt-4o',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'openai', base_url: 'https://x/openai', is_default: true },
            ]),
        },
    ]]);
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=claude_code');
    expect(res.status).toBe(200);
    expect(res.body.agent).toBe('claude_code');
    expect(res.body.required_dialect).toBe('anthropic');
    expect(res.body.items).toHaveLength(2);
    const byId = Object.fromEntries(res.body.items.map((i) => [i.id, i]));
    expect(byId['row-1'].compatible).toBe(true);
    expect(byId['row-1'].incompatible_reason).toBeNull();
    expect(byId['row-1'].endpoints).toHaveLength(1);
    expect(byId['row-2'].compatible).toBe(false);
    expect(byId['row-2'].incompatible_reason).toMatch(/No anthropic endpoint/i);
});

test('GET /selectable inactive row reports inactive reason', async () => {
    mockQuery.mockResolvedValueOnce([[
        {
            id: 'row-3',
            provider: 'minimax',
            model_name: 'old',
            is_active: 0,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        },
    ]]);
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=claude_code');
    expect(res.status).toBe(200);
    expect(res.body.items[0].compatible).toBe(false);
    expect(res.body.items[0].incompatible_reason).toMatch(/inactive/i);
});

test('GET /selectable?agent=cursor uses openai dialect', async () => {
    mockQuery.mockResolvedValueOnce([[
        {
            id: 'row-1',
            provider: 'openai',
            model_name: 'gpt-4o',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'openai', base_url: 'https://x/openai', is_default: true },
            ]),
        },
        {
            id: 'row-2',
            provider: 'minimax',
            model_name: 'm',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        },
    ]]);
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=cursor');
    expect(res.status).toBe(200);
    expect(res.body.required_dialect).toBe('openai');
    const byId = Object.fromEntries(res.body.items.map((i) => [i.id, i]));
    expect(byId['row-1'].compatible).toBe(true);
    expect(byId['row-2'].compatible).toBe(false);
    expect(byId['row-2'].incompatible_reason).toMatch(/No openai endpoint/i);
});

test('GET /selectable returns items including endpoints array', async () => {
    mockQuery.mockResolvedValueOnce([[
        {
            id: 'row-1',
            provider: 'minimax',
            model_name: 'm',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        },
    ]]);
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=claude_code');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items[0].endpoints)).toBe(true);
    expect(res.body.items[0].endpoints[0].dialect).toBe('anthropic');
});

test('GET /selectable coerces integer row id to string (NewTaskDialog <option value> round-trip)', async () => {
    mockQuery.mockResolvedValueOnce([[
        {
            id: 7,  // integer, as returned by MySQL for ai_model_configs.id
            provider: 'minimax',
            model_name: 'm',
            is_active: 1,
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://x/anthropic', is_default: true },
            ]),
        },
    ]]);
    const app = buildApp();
    const res = await request(app).get('/api/ai-config/selectable?agent=claude_code');
    expect(res.status).toBe(200);
    // Guards the bug where form.modelId (string from <option value>) would
    // never match item.id (number) — strict-equality check in NewTaskDialog.
    expect(typeof res.body.items[0].id).toBe('string');
    expect(res.body.items[0].id).toBe('7');
});
