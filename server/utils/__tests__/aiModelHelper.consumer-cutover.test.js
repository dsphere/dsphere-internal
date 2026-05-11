import { jest } from '@jest/globals';

const mockDb = { query: jest.fn() };
const mockDecrypt = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
    default: mockDb,
}));

jest.unstable_mockModule('../apiKeyEncryption.js', () => ({
    encryptApiKey: jest.fn(),
    decryptApiKey: mockDecrypt,
}));

jest.unstable_mockModule('../ai.logger.js', () => ({
    createAiLogger: () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));

const { getActiveAiModel } = await import('../aiModelHelper.js');

beforeEach(() => {
    mockDb.query.mockReset();
    mockDecrypt.mockReset();
});

test('getActiveAiModel uses openai endpoint when endpoints present', async () => {
    mockDb.query.mockResolvedValue([[{
        id: 7,
        provider: 'minimax',
        api_key: 'v0:cipher',
        model_name: 'MiniMax',
        base_url: 'https://legacy.example.com', // mirror
        updated_at: null,
        endpoints: [
            { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
            { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: false },
        ],
    }]]);
    mockDecrypt.mockResolvedValue('sk-plain');

    const model = await getActiveAiModel('test', 'test-tenant');
    expect(model.baseURL).toBe('https://api.minimaxi.com/v1');
});

test('getActiveAiModel falls back to legacy base_url when no endpoints', async () => {
    mockDb.query.mockResolvedValue([[{
        id: 7,
        provider: 'minimax',
        api_key: 'v0:cipher',
        model_name: 'MiniMax',
        base_url: 'https://legacy.example.com',
        updated_at: null,
        endpoints: null,
    }]]);
    mockDecrypt.mockResolvedValue('sk-plain');

    const model = await getActiveAiModel('test', 'test-tenant');
    expect(model.baseURL).toBe('https://legacy.example.com');
});
