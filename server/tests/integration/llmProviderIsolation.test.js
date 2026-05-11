/**
 * LLM Provider Isolation Integration Tests
 *
 * Tests that provider-specific logic is properly encapsulated and does not
 * scatter across business logic files.
 *
 * Run with: npm test -- --runInBand --testPathPattern=llmProviderIsolation
 */

import {
  PROVIDER_CAPABILITIES,
  getProviderCapabilities,
  supportsTemperatureZero,
  requiresMaxTokens,
  supportsMultipleSystemMessages,
  normalizeModelName,
  getMaxContextTurns,
} from '../../modules/llm_gateway/providerCapabilities.js';

import { MinimaxAdapter } from '../../modules/llm_gateway/adapters/minimaxAdapter.js';
import { TongyiAdapter } from '../../modules/llm_gateway/adapters/tongyiAdapter.js';

describe('LLM Provider Capabilities Registry', () => {
  describe('PROVIDER_CAPABILITIES', () => {
    test('should have capabilities for all supported providers', () => {
      expect(PROVIDER_CAPABILITIES).toHaveProperty('minimax');
      expect(PROVIDER_CAPABILITIES).toHaveProperty('deepseek');
      expect(PROVIDER_CAPABILITIES).toHaveProperty('doubao');
      expect(PROVIDER_CAPABILITIES).toHaveProperty('tongyi');
      expect(PROVIDER_CAPABILITIES).toHaveProperty('openai');
      expect(PROVIDER_CAPABILITIES).toHaveProperty('anthropic');
    });

    test('MiniMax should have correct constraints', () => {
      const caps = PROVIDER_CAPABILITIES.minimax;
      expect(caps.maxContextTurns).toBe(6);
      expect(caps.supportsTemperatureZero).toBe(false);
      expect(caps.requiresMaxTokens).toBe(true);
      expect(caps.supportsMultipleSystemMessages).toBe(false);
    });

    test('DeepSeek should have correct constraints', () => {
      const caps = PROVIDER_CAPABILITIES.deepseek;
      expect(caps.maxContextTurns).toBe(12);
      expect(caps.supportsTemperatureZero).toBe(true);
      expect(caps.requiresMaxTokens).toBe(false);
      expect(caps.supportsMultipleSystemMessages).toBe(true);
      expect(caps.modelNameNormalization).toBe('lowercase');
    });

    test('Doubao should have correct constraints', () => {
      const caps = PROVIDER_CAPABILITIES.doubao;
      expect(caps.maxContextTurns).toBe(100);
      expect(caps.supportsTemperatureZero).toBe(true);
      expect(caps.requiresMaxTokens).toBe(false);
    });

    test('Tongyi should indicate tools support status', () => {
      const caps = PROVIDER_CAPABILITIES.tongyi;
      expect(caps.supportsTools).toBe('partial');
      expect(caps.requiresToolsFallback).toBe(false); // NO fallback!
    });
  });

  describe('getProviderCapabilities', () => {
    test('should return capabilities for valid provider', () => {
      const caps = getProviderCapabilities('minimax');
      expect(caps.name).toBe('MiniMax');
    });

    test('should be case-insensitive', () => {
      const caps1 = getProviderCapabilities('MINIMAX');
      const caps2 = getProviderCapabilities('Minimax');
      const caps3 = getProviderCapabilities('minimax');
      expect(caps1).toEqual(caps2);
      expect(caps2).toEqual(caps3);
    });

    test('should fallback to openai for unknown provider', () => {
      const caps = getProviderCapabilities('unknown-provider');
      expect(caps).toEqual(PROVIDER_CAPABILITIES.openai);
    });
  });

  describe('getMaxContextTurns', () => {
    test('should return correct max turns for each provider (modelName=null)', () => {
      expect(getMaxContextTurns(null, 'minimax')).toBe(6);
      expect(getMaxContextTurns(null, 'deepseek')).toBe(12);
      expect(getMaxContextTurns(null, 'doubao')).toBe(100);
      expect(getMaxContextTurns(null, 'tongyi')).toBe(10);
      expect(getMaxContextTurns(null, 'openai')).toBe(20);
    });

    test('should return model-specific max turns when model is known', () => {
      expect(getMaxContextTurns('doubao-seed-2-0-pro-260215', 'doubao')).toBe(100);
      expect(getMaxContextTurns('doubao-seed-1-8-250115', 'doubao')).toBe(80);
    });
  });

  describe('supportsTemperatureZero', () => {
    test('MiniMax should NOT support temperature=0', () => {
      expect(supportsTemperatureZero('minimax')).toBe(false);
    });

    test('DeepSeek SHOULD support temperature=0', () => {
      expect(supportsTemperatureZero('deepseek')).toBe(true);
    });

    test('Doubao SHOULD support temperature=0', () => {
      expect(supportsTemperatureZero('doubao')).toBe(true);
    });
  });

  describe('requiresMaxTokens', () => {
    test('MiniMax should require max_tokens', () => {
      expect(requiresMaxTokens('minimax')).toBe(true);
    });

    test('DeepSeek should NOT require max_tokens', () => {
      expect(requiresMaxTokens('deepseek')).toBe(false);
    });
  });

  describe('supportsMultipleSystemMessages', () => {
    test('MiniMax should NOT support multiple system messages', () => {
      expect(supportsMultipleSystemMessages('minimax')).toBe(false);
    });

    test('DeepSeek SHOULD support multiple system messages', () => {
      expect(supportsMultipleSystemMessages('deepseek')).toBe(true);
    });
  });

  describe('normalizeModelName', () => {
    test('DeepSeek should normalize model name to lowercase', () => {
      expect(normalizeModelName('deepseek', 'DeepSeek-Chat')).toBe('deepseek-chat');
    });

    test('MiniMax should NOT normalize model name', () => {
      expect(normalizeModelName('minimax', 'ABAB6.5S-Chat')).toBe('ABAB6.5S-Chat');
    });
  });
});

describe('MinimaxAdapter', () => {
  let adapter;

  beforeEach(() => {
    adapter = new MinimaxAdapter({});
  });

  describe('supports', () => {
    test('should support minimax models', () => {
      expect(adapter.supports('minimax-chat')).toBe(true);
      expect(adapter.supports('abab6.5s-chat')).toBe(true);
      expect(adapter.supports('MiniMax-Chat')).toBe(true);
    });

    test('should not support other models', () => {
      expect(adapter.supports('gpt-4')).toBe(false);
      expect(adapter.supports('claude-3')).toBe(false);
    });
  });

  describe('preprocess', () => {
    test('should deduplicate system messages', () => {
      const messages = [
        { role: 'system', content: 'System 1' },
        { role: 'system', content: 'System 2' },
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
      ];

      const result = adapter.preprocess(messages, {});
      expect(result.messages.filter(m => m.role === 'system').length).toBe(1);
      expect(result.messages[0].content).toContain('System 1');
      expect(result.messages[0].content).toContain('System 2');
    });

    test('should truncate context window to max turns', () => {
      const messages = [
        { role: 'system', content: 'System' },
        { role: 'user', content: 'Message 1' },
        { role: 'assistant', content: 'Response 1' },
        { role: 'user', content: 'Message 2' },
        { role: 'assistant', content: 'Response 2' },
        { role: 'user', content: 'Message 3' },
        { role: 'assistant', content: 'Response 3' },
        { role: 'user', content: 'Message 4' },
        { role: 'assistant', content: 'Response 4' },
        { role: 'user', content: 'Message 5' },
        { role: 'assistant', content: 'Response 5' },
        { role: 'user', content: 'Message 6' },
        { role: 'assistant', content: 'Response 6' },
        { role: 'user', content: 'Message 7' },
        { role: 'assistant', content: 'Response 7' },
      ];

      const result = adapter.preprocess(messages, {});
      // Should keep system + last 6 non-system messages = 7 total
      expect(result.messages.length).toBeLessThanOrEqual(7);
    });

    test('should remove temperature=0', () => {
      const result = adapter.preprocess([], { temperature: 0 });
      expect(result.options.temperature).toBeUndefined();
    });

    test('should set max_tokens if not provided', () => {
      const result = adapter.preprocess([], {});
      expect(result.options.max_tokens).toBe(4096);
    });

    test('should keep temperature if non-zero', () => {
      const result = adapter.preprocess([], { temperature: 0.7 });
      expect(result.options.temperature).toBe(0.7);
    });
  });
});

describe('TongyiAdapter', () => {
  let adapter;

  beforeEach(() => {
    adapter = new TongyiAdapter({});
  });

  describe('supports', () => {
    test('should support qwen models', () => {
      expect(adapter.supports('qwen-turbo')).toBe(true);
      expect(adapter.supports('qwen-plus')).toBe(true);
      expect(adapter.supports('Qwen-Turbo')).toBe(true);
    });

    test('should support tongyi models', () => {
      expect(adapter.supports('tongyi-plus')).toBe(true);
    });

    test('should not support other models', () => {
      expect(adapter.supports('gpt-4')).toBe(false);
      expect(adapter.supports('claude-3')).toBe(false);
    });
  });

  describe('error handling', () => {
    test('should throw detailed error for MultiModalParameters error', () => {
      const error = {
        message: 'Invalid parameter: the model does not support MultiModalParameters',
        status: 400,
      };
      const request = {
        model: 'qwen-turbo',
        tools: [{ function: { name: 'test_tool' } }],
        metadata: { requestId: 'test-123', tenantId: 'tenant-1' },
      };

      const result = adapter.handleProviderError(error, request);

      expect(result.code).toBe('TOOLS_NOT_SUPPORTED');
      expect(result.provider).toBe('tongyi');
      expect(result.message).toContain('Tools parameter not supported');
      expect(result.message).toContain('qwen-turbo');
      expect(result.message).toContain('test-123');
    });

    test('should NOT fallback silently for tools error', () => {
      const error = {
        message: 'Invalid parameter: the model does not support MultiModalParameters',
        status: 400,
      };
      const request = {
        model: 'qwen-turbo',
        tools: [{ function: { name: 'test_tool' } }],
        metadata: { requestId: 'test-123' },
      };

      const result = adapter.handleProviderError(error, request);

      // Should throw error, not return a fallback result
      expect(result.code).toBe('TOOLS_NOT_SUPPORTED');
      expect(result.message).not.toContain('fallback');
    });
  });
});

describe('Integration: No Silent Fallback', () => {
  test('TongyiAdapter should never silently fallback to no-tools mode', () => {
    const tongyiAdapter = new TongyiAdapter({});

    const multiModalError = {
      message: 'Invalid parameter: MultiModalParameters not supported',
      status: 400,
    };

    const request = {
      model: 'qwen-turbo',
      tools: [{ function: { name: 'some_tool' } }],
      metadata: { requestId: 'req-123', tenantId: 'tenant-1' },
    };

    const result = tongyiAdapter.handleProviderError(multiModalError, request);

    // Verify detailed error is thrown
    expect(result.code).toBe('TOOLS_NOT_SUPPORTED');
    expect(result.provider).toBe('tongyi');
    expect(result.message).toContain('qwen-turbo');
    expect(result.message).toContain('some_tool');
    expect(result.message).toContain('req-123');
    expect(result.details.tools).toContain('some_tool');
  });

  test('MinimaxAdapter should not silently fallback on errors', () => {
    const minimaxAdapter = new MinimaxAdapter({});

    // Simulate a 2013 error
    const error2013 = {
      message: 'invalid chat setting: duplicate system message (2013)',
      status: 400,
    };

    const request = {
      model: 'abab6.5s-chat',
      temperature: 0,
      metadata: { requestId: 'req-456' },
    };

    const result = minimaxAdapter.handleProviderError(error2013, request);

    // Should NOT return a fallback response, should throw detailed error
    expect(result.code).toBe('MINIMAX_PROVIDER_ERROR');
    expect(result.provider).toBe('minimax');
    expect(result.message).toContain('2013');
  });
});
