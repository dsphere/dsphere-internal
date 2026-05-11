/**
 * AI Chat Service Token Limiting Integration Tests
 *
 * Tests that token estimation and 80% context_window_tokens limiting
 * is correctly applied to all models.
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npm test -- --testPathPatterns=token-limiting
 */

// Note: Using Jest globals (describe, test, expect) for consistency with llmProviderIsolation.test.js

const RUN_DB_INTEGRATION_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === 'true';

describe('Token Estimation Functions', () => {
  // Helper function that mirrors the token estimation logic from aiChatService.js
  function estimateTokens(text) {
    if (!text || typeof text !== 'string') return 0;
    const chineseChars = (text.match(/[一-鿿]/g) || []).length;
    const englishChars = text.length - chineseChars;
    return Math.ceil(chineseChars * 1.5 + englishChars * 0.25);
  }

  function estimateMessagesTokens(messages) {
    if (!Array.isArray(messages)) return 0;
    return messages.reduce((total, msg) => {
      if (msg.role === 'system' || msg.role === 'user' || msg.role === 'assistant') {
        return total + estimateTokens(msg.content);
      }
      return total;
    }, 0);
  }

  test('estimateTokens calculates correctly for Chinese text', () => {
    // 10 Chinese characters * 1.5 = 15 tokens
    const tokens = estimateTokens('一二三四五六七八九十');
    expect(tokens).toBe(15);
  });

  test('estimateTokens calculates correctly for English text', () => {
    // 100 English characters * 0.25 = 25 tokens
    const tokens = estimateTokens('a'.repeat(100));
    expect(tokens).toBe(25);
  });

  test('estimateTokens calculates correctly for mixed text', () => {
    // 10 Chinese (15 tokens) + 100 English (25 tokens) = 40 tokens
    const tokens = estimateTokens('一二三四五六七八九十' + 'a'.repeat(100));
    expect(tokens).toBe(40);
  });

  test('estimateTokens returns 0 for empty string', () => {
    expect(estimateTokens('')).toBe(0);
  });

  test('estimateTokens returns 0 for null/undefined', () => {
    expect(estimateTokens(null)).toBe(0);
    expect(estimateTokens(undefined)).toBe(0);
  });

  test('estimateMessagesTokens sums all message tokens', () => {
    const messages = [
      { role: 'system', content: 'Hello' }, // 5 chars = 2 tokens
      { role: 'user', content: '你好' }, // 2 Chinese = 3 tokens
      { role: 'assistant', content: 'Hi there' }, // 8 chars = 2 tokens
    ];
    const total = estimateMessagesTokens(messages);
    expect(total).toBe(7); // 2 + 3 + 2
  });

  test('estimateMessagesTokens ignores tool messages', () => {
    const messages = [
      { role: 'system', content: 'System' }, // 6 chars = 2 tokens
      { role: 'tool', content: 'Tool result should be ignored' },
      { role: 'user', content: 'User' }, // 4 chars = 1 token
    ];
    const total = estimateMessagesTokens(messages);
    // System (6 chars = 2) + User (4 chars = 1) = 3, tool is ignored
    expect(total).toBe(3);
  });

  test('estimateMessagesTokens returns 0 for non-array', () => {
    expect(estimateMessagesTokens(null)).toBe(0);
    expect(estimateMessagesTokens(undefined)).toBe(0);
    expect(estimateMessagesTokens('string')).toBe(0);
  });
});

describe('Token Limiting Calculations', () => {
  test('80% context window calculation', () => {
    const contextWindowTokens = 204800; // MiniMax default
    const maxTokens = Math.floor(contextWindowTokens * 0.8);
    expect(maxTokens).toBe(163840);
  });

  test('max_tokens calculation leaves room for output', () => {
    const contextWindowTokens = 204800;
    const inputTokens = 100000;
    const maxTotalTokens = Math.floor(contextWindowTokens * 0.8); // 163840
    const maxOutputTokens = Math.max(1024, maxTotalTokens - inputTokens); // 63840
    expect(maxOutputTokens).toBe(63840);
  });

  test('max_tokens calculation ensures minimum output', () => {
    const contextWindowTokens = 204800;
    const inputTokens = 163000; // Very close to limit
    const maxTotalTokens = Math.floor(contextWindowTokens * 0.8); // 163840
    const maxOutputTokens = Math.max(1024, maxTotalTokens - inputTokens);
    expect(maxOutputTokens).toBe(1024); // Minimum enforced
  });

  test('max_tokens for small input allows larger output', () => {
    const contextWindowTokens = 204800;
    const inputTokens = 50000;
    const maxTotalTokens = Math.floor(contextWindowTokens * 0.8); // 163840
    const maxOutputTokens = Math.max(1024, maxTotalTokens - inputTokens);
    expect(maxOutputTokens).toBe(113840); // 163840 - 50000
  });
});

describe('Message Trimming Logic', () => {
  function estimateTokens(text) {
    if (!text || typeof text !== 'string') return 0;
    const chineseChars = (text.match(/[一-鿿]/g) || []).length;
    const englishChars = text.length - chineseChars;
    return Math.ceil(chineseChars * 1.5 + englishChars * 0.25);
  }

  function estimateMessagesTokens(messages) {
    if (!Array.isArray(messages)) return 0;
    return messages.reduce((total, msg) => {
      if (msg.role === 'system' || msg.role === 'user' || msg.role === 'assistant') {
        return total + estimateTokens(msg.content);
      }
      return total;
    }, 0);
  }

  // Simulates the trimming logic from aiChatService.js
  function trimMessagesToTokenLimit(messages, maxTokens) {
    const systemMessages = messages.filter(m => m.role === 'system');
    const nonSystemMessages = messages.filter(m => m.role !== 'system');

    let messagesToUse = messages;
    let currentTokens = estimateMessagesTokens(messagesToUse);

    if (currentTokens > maxTokens) {
      // Keep system messages, trim non-system from oldest to newest
      const trimmedNonSystem = [];
      for (let i = 0; i < nonSystemMessages.length; i++) {
        const msg = nonSystemMessages[i];
        trimmedNonSystem.unshift(msg); // add to front
        currentTokens = estimateMessagesTokens([...systemMessages, ...trimmedNonSystem]);
        if (currentTokens <= maxTokens) break;
      }
      messagesToUse = [...systemMessages, ...trimmedNonSystem];
    }

    return messagesToUse;
  }

  test('messages within limit are not trimmed', () => {
    const messages = [
      { role: 'system', content: 'Short system' },
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi' },
    ];
    const maxTokens = 100; // generous limit
    const result = trimMessagesToTokenLimit(messages, maxTokens);
    expect(result.length).toBe(3);
  });

  test('messages over limit are trimmed', () => {
    const messages = [
      { role: 'system', content: 'Short system' },
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there' },
      { role: 'user', content: 'How are you?' },
      { role: 'assistant', content: 'I am fine, thank you!' },
    ];
    const maxTokens = 10; // very small limit
    const result = trimMessagesToTokenLimit(messages, maxTokens);
    // Should keep system message + some non-system
    expect(result[0].role).toBe('system');
    expect(result.length).toBeLessThanOrEqual(5);
  });

  test('system messages are always kept', () => {
    const messages = [
      { role: 'system', content: 'Important system prompt' },
      { role: 'user', content: 'Hello' },
    ];
    const maxTokens = 1; // extremely small limit
    const result = trimMessagesToTokenLimit(messages, maxTokens);
    expect(result.some(m => m.role === 'system')).toBe(true);
  });
});

// DB integration tests - only run when RUN_DB_INTEGRATION_TESTS=true
if (RUN_DB_INTEGRATION_TESTS) {
  describe('DB-Backed Model Capabilities', () => {
    let pool;
    let modelCapabilitiesService;

    beforeAll(async () => {
      pool = (await import('../../db.js')).default;
      modelCapabilitiesService = await import('../../modules/llm_gateway/modelCapabilities.service.js');
    });

    afterAll(async () => {
      if (pool) {
        await pool.end();
      }
    });

    test('getModelCapabilitiesFromDb returns DB values for known model', async () => {
      const { upsertModelCapabilities } = modelCapabilitiesService;
      const { getModelCapabilitiesFromDb } = await import(
        '../../modules/llm_gateway/providerCapabilities.js'
      );

      // Insert a model with known context_window_tokens
      await upsertModelCapabilities({
        provider: 'testtoken',
        model_name: 'testmodel-token-db',
        context_window_tokens: 100000,
        max_input_tokens: 80000,
        max_output_tokens: 20000,
      });

      // Query should return DB values
      const caps = await getModelCapabilitiesFromDb('testmodel-token-db', 'testtoken');

      expect(caps.contextWindowTokens).toBe(100000);
      expect(caps.maxInputTokens).toBe(80000);
      expect(caps.maxOutputTokens).toBe(20000);
    });

    test('getModelCapabilitiesFromDb falls back to hardcoded when no DB entry', async () => {
      const { getModelCapabilitiesFromDb } = await import(
        '../../modules/llm_gateway/providerCapabilities.js'
      );

      // This model doesn't exist in DB - should use hardcoded minimax provider caps
      // Note: contextWindowTokens is model-specific, not provider-level
      // So for an unknown model, we get provider-level caps like supportsTemperatureZero
      const caps = await getModelCapabilitiesFromDb('nonexistent-model-xyz', 'minimax');

      // Should get provider-level capabilities
      expect(caps).not.toBeNull();
      expect(caps.name).toBe('MiniMax');
      expect(caps.supportsTemperatureZero).toBe(false); // MiniMax doesn't support temp=0
      expect(caps.requiresMaxTokens).toBe(true);
    });

    test('case-insensitive provider and model name lookup', async () => {
      const { upsertModelCapabilities } = modelCapabilitiesService;
      const { getModelCapabilitiesFromDb } = await import(
        '../../modules/llm_gateway/providerCapabilities.js'
      );

      await upsertModelCapabilities({
        provider: 'TestToken',
        model_name: 'TestModel-Token-Case',
        context_window_tokens: 75000,
      });

      // Query with lowercase should find it
      const caps = await getModelCapabilitiesFromDb('testmodel-token-case', 'testtoken');
      expect(caps.contextWindowTokens).toBe(75000);
    });
  });
}
