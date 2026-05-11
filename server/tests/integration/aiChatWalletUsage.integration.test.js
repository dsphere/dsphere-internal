import { jest } from '@jest/globals';
import crypto from 'crypto';
import request from 'supertest';

const mockOpenAiCreate = jest.fn();

jest.unstable_mockModule('openai', () => ({
  default: class MockOpenAI {
    constructor() {
      this.chat = {
        completions: {
          create: mockOpenAiCreate,
        },
      };
    }
  },
}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;
const { encryptApiKey } = await import('../../utils/apiKeyEncryption.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('AI chat -> wallet ai-usage regression', () => {
  let dbAvailable = false;
  let tenantId = '';
  let tenantSlug = '';
  let userId = 0;
  let modelName = '';

  beforeAll(async () => {
    try {
      await pool.query('SELECT 1');
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }

    if (!dbAvailable) return;

    tenantId = crypto.randomUUID();
    tenantSlug = `ai-usage-reg-${tenantId.slice(0, 8)}`;
    modelName = `gpt-regression-${Date.now()}`;

    await pool.query(
      `INSERT INTO tenants (id, name, slug, status, key_shard_1, key_rotation_version)
       VALUES (?, ?, ?, 'active', ?, 0)`,
      [tenantId, `AI Usage Tenant ${Date.now()}`, tenantSlug, 'a'.repeat(64)]
    );

    const [userInsert] = await pool.query(
      `INSERT INTO users (tenant_id, name, email)
       VALUES (?, ?, ?)`,
      [tenantId, 'AI Usage Test User', `ai-usage-${tenantId.slice(0, 8)}@example.test`]
    );
    userId = Number(userInsert?.insertId || 0);

    const encryptedApiKey = await encryptApiKey('test-api-key');
    await pool.query(
      `INSERT INTO ai_model_configs
       (tenant_id, source, provider, api_key, base_url, model_name, model_alias, is_active, created_at, updated_at)
       VALUES (?, 'custom', 'openai', ?, 'https://api.openai.test/v1', ?, ?, 1, NOW(), NOW())`,
      [tenantId, encryptedApiKey, modelName, `alias-${modelName}`]
    );
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    try {
      if (userId > 0) {
        await pool.query('DELETE FROM users WHERE id = ?', [userId]);
      }
      if (tenantId) {
        // Cascades wallet/chat rows and ai_model_configs via tenant FK.
        await pool.query('DELETE FROM tenants WHERE id = ?', [tenantId]);
      }
    } catch {
      // Ignore cleanup errors in teardown.
    }
  });

  beforeEach(() => {
    mockOpenAiCreate.mockReset();
  });

  test('records token usage and shows it in /api/wallet/ai-usage after /api/ai/chat', async () => {
    if (!dbAvailable) {
      console.warn('[aiChatWalletUsage.integration] DB unavailable, skipping test');
      return;
    }

    const testUsage = { input_tokens: 11, output_tokens: 7, total_tokens: 18 };
    mockOpenAiCreate.mockResolvedValue({
      choices: [{ finish_reason: 'stop', message: { content: 'mock ai reply' } }],
      usage: testUsage,
    });

    const startedAt = Date.now();
    const chatRes = await request(app)
      .post('/api/ai/chat')
      .set('x-user-id', String(userId))
      .set('x-user-name', encodeURIComponent('AI Usage Test User'))
      .set('x-tenant-slug', tenantSlug)
      .send({
        provider: 'openai',
        modelName,
        messages: [{ role: 'user', content: 'please answer shortly' }],
      });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body?.role).toBe('assistant');
    expect(chatRes.body?.content).toBeTruthy();

    const walletRes = await request(app)
      .get('/api/wallet/ai-usage?limit=20')
      .set('x-tenant-slug', tenantSlug)
      .set('x-user-page-access', encodeURIComponent(JSON.stringify(['API_SETTINGS_READ'])));

    expect(walletRes.status).toBe(200);
    expect(Array.isArray(walletRes.body?.rows)).toBe(true);

    const rows = Array.isArray(walletRes.body?.rows) ? walletRes.body.rows : [];
    const matched = rows.find((row) => {
      const createdAtMs = row?.created_at ? new Date(row.created_at).getTime() : 0;
      return (
        row?.operation === 'web_chat' &&
        row?.model_name === modelName &&
        Number(row?.total_tokens) === 18 &&
        Number(row?.prompt_tokens) === 11 &&
        Number(row?.completion_tokens) === 7 &&
        createdAtMs >= startedAt - 1000
      );
    });

    expect(matched).toBeTruthy();
  });
});

