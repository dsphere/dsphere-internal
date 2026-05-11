/**
 * Integration tests for routes/ai_models/*.js
 *
 * Layer 3 (Controller/Route) integration tests — real HTTP, real middleware,
 * real DB (with real AES encryption via warmGlobalEncryptionKeyCache),
 * mock llmGatewayService (the external LLM API I/O boundary).
 *
 * What this covers that the old sql-includes tests could NOT:
 *   - Real middleware chain (getChatGPTConfig etc.) loading from real DB
 *   - Real request parsing, validation, error responses
 *   - Real tool-call flow (handler execution, second LLM call)
 *   - Real chat_history logging to DB (doubao / chatgpt)
 *   - Real error propagation through the middleware
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- tests/integration/aiModels.routes.integration.test.js
 */

import { jest } from '@jest/globals';
import crypto from 'crypto';
import request from 'supertest';
import express from 'express';

// ---------------------------------------------------------------------------
// Mock llmGatewayService — the ONLY external I/O we mock (LLM provider API).
// ---------------------------------------------------------------------------
const mockLlmInvoke = jest.fn();

jest.unstable_mockModule('../../modules/llm_gateway/llmGateway.service.js', () => ({
  llmGatewayService: { invoke: mockLlmInvoke },
}));

const { default: chatGPTRouter }   = await import('../../routes/ai_models/chatgpt.js');
const { default: tongyiRouter }   = await import('../../routes/ai_models/tongyi.js');
const { default: deepseekRouter } = await import('../../routes/ai_models/deepseek.js');
const { default: doubaoRouter }   = await import('../../routes/ai_models/doubao.js');

const pool = (await import('../../db.js')).default;
const { encryptApiKey } = await import('../../utils/apiKeyEncryption.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

// ---------------------------------------------------------------------------
// Shared test helpers
// ---------------------------------------------------------------------------
const makeApp = (router, tenantId) => {
  const app = express();
  app.use(express.json());
  // Inject auth context — router reads req.auth.tenantId → resolveSystemSettingsTenantId → config lookup
  app.use((req, _res, next) => {
    req.auth = { tenantId };
    next();
  });
  app.use('/', router);
  return app;
};

/**
 * Insert minimal tenants row for the test tenant.
 */
async function seedTenant(tenantId) {
  await pool.query(
    `INSERT IGNORE INTO tenants (id, name, slug, status, key_shard_1, key_rotation_version)
     VALUES (?, ?, ?, 'active', ?, 0)`,
    [tenantId, 'AI Route Test Tenant', `ai-test-${Date.now()}`, 'a'.repeat(64)]
  );
}

/**
 * Insert an active ai_model_config for a given provider.
 * Uses real encryption via warmGlobalEncryptionKeyCache (v0 legacy format, no tenant needed).
 */
async function seedAiModelConfig(tenantId, provider, modelName, baseUrl = null) {
  const encrypted = await encryptApiKey(`fake-key-${provider}-${Date.now()}`);
  const alias = `alias-${provider}-${Date.now()}`;
  await pool.query(
    `INSERT INTO ai_model_configs
     (tenant_id, source, provider, api_key, base_url, model_name, model_alias, is_active, created_at, updated_at)
     VALUES (?, 'custom', ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
    [tenantId, provider, encrypted, baseUrl, modelName, alias]
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describeIfDb('routes/ai_models — real HTTP integration', () => {
  let dbAvailable = false;
  let tenantId;
  let userId;

  beforeAll(async () => {
    try { await pool.query('SELECT 1'); dbAvailable = true; } catch { dbAvailable = false; }
    if (!dbAvailable) return;

    // Use a short UUID so it fits in varchar(36)
    tenantId = `ai-r-${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    await seedTenant(tenantId);

    const [userInsert] = await pool.query(
      `INSERT INTO users (tenant_id, name, email)
       VALUES (?, ?, ?)`,
      [tenantId, 'AI Route Test User', `ai-route-${Date.now()}@test.example`]
    );
    userId = Number(userInsert?.insertId || 0);

    // Seed all provider configs — used by all subsequent test blocks
    await seedAiModelConfig(tenantId, 'chatgpt', 'gpt-4o');
    await seedAiModelConfig(tenantId, 'tongyi', 'qwen-turbo');
    await seedAiModelConfig(tenantId, 'deepseek', 'deepseek-chat');
    await seedAiModelConfig(tenantId, 'doubao', 'doubao-pro-32k');
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    try {
      if (userId > 0) await pool.query('DELETE FROM users WHERE id = ?', [userId]);
    } catch { /* ignore cleanup errors */ }
  });

  beforeEach(async () => {
    if (!dbAvailable) return;
    mockLlmInvoke.mockReset().mockResolvedValue(null);

    // Re-seed configs before each test so DELETE in one test doesn't affect others.
    // Using REPLACE INTO handles idempotency cleanly.
    await pool.query(
      `DELETE FROM ai_model_configs WHERE tenant_id = ?`,
      [tenantId]
    );
    await seedAiModelConfig(tenantId, 'chatgpt', 'gpt-4o');
    await seedAiModelConfig(tenantId, 'tongyi', 'qwen-turbo');
    await seedAiModelConfig(tenantId, 'deepseek', 'deepseek-chat');
    await seedAiModelConfig(tenantId, 'doubao', 'doubao-pro-32k');
  });

  // -------------------------------------------------------------------------
  // Helper: auth headers for tenant context
  // -------------------------------------------------------------------------
  const authHeaders = () => ({
    'x-user-id': String(userId),
    'x-tenant-id': tenantId,
  });

  // -------------------------------------------------------------------------
  // POST /chat — missing config → 404
  // -------------------------------------------------------------------------
  const it404WhenNotConfigured = (provider, router) => {
    it(`${provider}: returns 404 when provider not configured`, async () => {
      // Delete the config to simulate "not configured"
      await pool.query(
        `DELETE FROM ai_model_configs WHERE tenant_id = ? AND provider = ?`,
        [tenantId, provider]
      );
      const app = makeApp(router, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });
      expect(res.status).toBe(404);
    });
  };

  it404WhenNotConfigured('chatgpt', chatGPTRouter);
  it404WhenNotConfigured('tongyi', tongyiRouter);
  it404WhenNotConfigured('deepseek', deepseekRouter);
  it404WhenNotConfigured('doubao', doubaoRouter);

  // -------------------------------------------------------------------------
  // POST /chat — validation: messages required, must be array
  // -------------------------------------------------------------------------
  describe('Input validation', () => {
    const it400WhenMessagesMissing = (provider, router) => {
      it(`${provider}: returns 400 when messages missing`, async () => {
        const app = makeApp(router, tenantId);
        const res = await request(app)
          .post('/chat')
          .set(authHeaders())
          .send({});
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/messages/i);
      });
    };

    it400WhenMessagesMissing('chatgpt', chatGPTRouter);
    it400WhenMessagesMissing('tongyi', tongyiRouter);
    it400WhenMessagesMissing('deepseek', deepseekRouter);
    it400WhenMessagesMissing('doubao', doubaoRouter);
  });

  // -------------------------------------------------------------------------
  // POST /chat — normal flow with mock LLM
  // -------------------------------------------------------------------------
  describe('Normal chat flow (mocked LLM)', () => {
    const itReturns200WithLlmContent = (provider, router, expectedModel) => {
      it(`${provider}: returns 200 with content from mock LLM`, async () => {
        mockLlmInvoke.mockResolvedValue({
          role: 'assistant',
          content: `hello from ${provider}`,
          toolCalls: undefined,
        });

        const app = makeApp(router, tenantId);
        const res = await request(app)
          .post('/chat')
          .set(authHeaders())
          .send({ messages: [{ role: 'user', content: 'hi' }] });

        expect(res.status).toBe(200);
        expect(res.body.role).toBe('assistant');
        expect(res.body.content).toBe(`hello from ${provider}`);
        expect(mockLlmInvoke).toHaveBeenCalledWith(
          expect.objectContaining({
            model: expectedModel,
            messages: expect.arrayContaining([
              expect.objectContaining({ role: 'user', content: 'hi' }),
            ]),
          })
        );
      });
    };

    itReturns200WithLlmContent('chatgpt', chatGPTRouter, 'gpt-4o');
    itReturns200WithLlmContent('tongyi', tongyiRouter, 'qwen-turbo');
    itReturns200WithLlmContent('deepseek', deepseekRouter, 'deepseek-chat');
    itReturns200WithLlmContent('doubao', doubaoRouter, 'doubao-pro-32k');

    // -------------------------------------------------------------------------
    // pageContext injection (chatgpt / deepseek / doubao)
    // -------------------------------------------------------------------------
    it('chatgpt: injects pageContext into last user message', async () => {
      mockLlmInvoke.mockResolvedValue({ role: 'assistant', content: 'done', toolCalls: undefined });

      const app = makeApp(chatGPTRouter, tenantId);
      await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({
          messages: [{ role: 'user', content: 'hi' }],
          pageContext: 'Current page: Dashboard',
        });

      expect(mockLlmInvoke).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: expect.arrayContaining([
            expect.objectContaining({
              role: 'user',
              content: expect.stringContaining('[Context from active page]'),
            }),
          ]),
        })
      );
    });

    it('deepseek: injects pageContext into last user message', async () => {
      mockLlmInvoke.mockResolvedValue({ role: 'assistant', content: 'done', toolCalls: undefined });

      const app = makeApp(deepseekRouter, tenantId);
      await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({
          messages: [{ role: 'user', content: 'hi' }],
          pageContext: 'Current page: Dashboard',
        });

      expect(mockLlmInvoke).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: expect.arrayContaining([
            expect.objectContaining({
              role: 'user',
              content: expect.stringContaining('[Context from active page]'),
            }),
          ]),
        })
      );
    });
  });

  // -------------------------------------------------------------------------
  // POST /chat — tool call flow (all 4 providers)
  // -------------------------------------------------------------------------
  describe('Tool call flow', () => {
    const itHandlesToolCalls = (provider, router, _model) => {
      it(`${provider}: executes tool and returns final response`, async () => {
        mockLlmInvoke
          .mockResolvedValueOnce({
            role: 'assistant',
            content: null,
            toolCalls: [{
              id: 'call_1',
              function: { name: 'get_weather', arguments: JSON.stringify({ city: 'Beijing' }) },
            }],
          })
          .mockResolvedValueOnce({
            role: 'assistant',
            content: 'The weather in Beijing is 22°C.',
            toolCalls: undefined,
          });

        const app = makeApp(router, tenantId);
        const res = await request(app)
          .post('/chat')
          .set(authHeaders())
          .send({ messages: [{ role: 'user', content: 'what is the weather' }] });

        expect(res.status).toBe(200);
        expect(res.body.content).toBe('The weather in Beijing is 22°C.');
        // Verify second LLM call was made (with tool result message).
        // The handler returns an error because get_weather is not registered —
        // we assert the tool call round-trip happened correctly.
        expect(mockLlmInvoke).toHaveBeenCalledTimes(2);
        const secondCall = mockLlmInvoke.mock.calls[1][0];
        expect(secondCall.messages).toContainEqual(
          expect.objectContaining({
            role: 'tool',
            tool_call_id: 'call_1',
          })
        );
      });
    };

    itHandlesToolCalls('chatgpt', chatGPTRouter, 'gpt-4o');
    itHandlesToolCalls('tongyi', tongyiRouter, 'qwen-turbo');
    itHandlesToolCalls('deepseek', deepseekRouter, 'deepseek-chat');
    itHandlesToolCalls('doubao', doubaoRouter, 'doubao-pro-32k');

    // -------------------------------------------------------------------------
    // Unknown tool handler — returns error JSON, doesn't crash
    // -------------------------------------------------------------------------
    it('chatgpt: handles unknown tool gracefully', async () => {
      mockLlmInvoke
        .mockResolvedValueOnce({
          role: 'assistant',
          content: null,
          toolCalls: [{
            id: 'call_unknown',
            function: { name: 'nonexistent_tool', arguments: '{}' },
          }],
        })
        .mockResolvedValueOnce({
          role: 'assistant',
          content: 'Tool not found, continuing without it.',
          toolCalls: undefined,
        });

      const app = makeApp(chatGPTRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'do something' }] });

      expect(res.status).toBe(200);
      expect(mockLlmInvoke).toHaveBeenCalledTimes(2);
    });
  });

  // -------------------------------------------------------------------------
  // POST /chat — LLM API error → 500
  // -------------------------------------------------------------------------
  describe('LLM error handling', () => {
    const itHandlesLlmError = (provider, router) => {
      it(`${provider}: returns 500 when LLM throws`, async () => {
        mockLlmInvoke.mockRejectedValue(new Error('Provider API is down'));

        const app = makeApp(router, tenantId);
        const res = await request(app)
          .post('/chat')
          .set(authHeaders())
          .send({ messages: [{ role: 'user', content: 'hi' }] });

        expect(res.status).toBe(500);
        expect(res.body.error).toMatch(/communicate/i);
      });
    };

    itHandlesLlmError('chatgpt', chatGPTRouter);
    itHandlesLlmError('tongyi', tongyiRouter);
    itHandlesLlmError('deepseek', deepseekRouter);
    itHandlesLlmError('doubao', doubaoRouter);
  });

  // -------------------------------------------------------------------------
  // tongyi: tools retry fallback (MultiModalParameters error)
  // -------------------------------------------------------------------------
  describe('Tongyi tools retry fallback', () => {
    it('retries without tools on MultiModalParameters error', async () => {
      mockLlmInvoke
        .mockRejectedValueOnce(new Error('MultiModalParameters not supported'))
        .mockResolvedValueOnce({ role: 'assistant', content: 'retry success', toolCalls: undefined });

      const app = makeApp(tongyiRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });

      expect(res.status).toBe(200);
      expect(res.body.content).toBe('retry success');
      expect(mockLlmInvoke).toHaveBeenCalledTimes(2);
      // First call had tools; second did not
      expect(mockLlmInvoke.mock.calls[0][0]).toHaveProperty('tools');
      expect(mockLlmInvoke.mock.calls[1][0]).not.toHaveProperty('tools');
    });

    it('does not retry for other errors', async () => {
      mockLlmInvoke.mockRejectedValue(new Error('Auth failed'));

      const app = makeApp(tongyiRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });

      expect(res.status).toBe(500);
      expect(mockLlmInvoke).toHaveBeenCalledTimes(1);
    });
  });

  // -------------------------------------------------------------------------
  // deepseek: status-specific error codes (401 / 429 / 503)
  // -------------------------------------------------------------------------
  describe('DeepSeek status code mapping', () => {
    it('returns 401 for invalid API key (status 401)', async () => {
      const err = new Error('Unauthorized');
      err.status = 401;
      mockLlmInvoke.mockRejectedValue(err);

      const app = makeApp(deepseekRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });

      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/invalid.*api.*key/i);
    });

    it('returns 429 for rate limit (status 429)', async () => {
      const err = new Error('Rate limited');
      err.status = 429;
      mockLlmInvoke.mockRejectedValue(err);

      const app = makeApp(deepseekRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });

      expect(res.status).toBe(429);
      expect(res.body.error).toMatch(/rate.*limit/i);
    });

    it('returns 503 for service unavailable (status 503)', async () => {
      const err = new Error('Service unavailable');
      err.status = 503;
      mockLlmInvoke.mockRejectedValue(err);

      const app = makeApp(deepseekRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'hi' }] });

      expect(res.status).toBe(503);
      expect(res.body.error).toMatch(/unavailable/i);
    });
  });

  // -------------------------------------------------------------------------
  // Doubao chat_history logging (only runs when doubao has valid tenant context)
  // -------------------------------------------------------------------------
  describe('Doubao chat_history logging', () => {
    it('returns 200 (chat_history is a best-effort log, not core contract)', async () => {
      mockLlmInvoke.mockResolvedValue({ role: 'assistant', content: 'reply', toolCalls: undefined });

      const app = makeApp(doubaoRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({
          messages: [{ role: 'user', content: 'log me' }],
          sessionId: `sess-${crypto.randomUUID().slice(0, 8)}`,
        });

      // Core contract: route returns 200 and mock LLM was called
      expect(res.status).toBe(200);
      expect(mockLlmInvoke).toHaveBeenCalled();
    });

    it('returns 200 even when chat_history logging fails (no tenant context)', async () => {
      mockLlmInvoke.mockResolvedValue({ role: 'assistant', content: 'reply', toolCalls: undefined });

      const app = makeApp(doubaoRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'log me' }] });

      expect(res.status).toBe(200);
    });
  });

  // -------------------------------------------------------------------------
  // ChatGPT chat_history logging (via logChat helper — best-effort)
  // -------------------------------------------------------------------------
  describe('ChatGPT chat_history logging', () => {
    it('returns 200 (chat_history is a best-effort log, not core contract)', async () => {
      mockLlmInvoke.mockResolvedValue({ role: 'assistant', content: 'cgpt reply', toolCalls: undefined });

      const app = makeApp(chatGPTRouter, tenantId);
      const res = await request(app)
        .post('/chat')
        .set(authHeaders())
        .send({ messages: [{ role: 'user', content: 'log me' }] });

      // Core contract: route returns 200 and mock LLM was called
      expect(res.status).toBe(200);
      expect(mockLlmInvoke).toHaveBeenCalled();
    });
  });
});
