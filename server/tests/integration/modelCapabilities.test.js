/**
 * Model Capabilities Integration Tests
 *
 * Tests the database-backed model capability configuration system.
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npm test -- --runInBand --testPathPattern=modelCapabilities
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'node:test';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

let pool;
let modelCapabilitiesService;

describeIfDb('Model Capabilities Service', () => {
  beforeAll(async () => {
    pool = (await import('../../db.js')).default;
    modelCapabilitiesService = await import('../../modules/llm_gateway/modelCapabilities.service.js');
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  beforeEach(async () => {
    // Clean up test data
    await pool.execute(
      "DELETE FROM model_capabilities WHERE provider = 'testprovider' AND model_name LIKE 'testmodel-%'"
    );
  });

  test('should upsert and retrieve model capabilities', async () => {
    const { upsertModelCapabilities, getDbCapabilities } = modelCapabilitiesService;

    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-upsert',
      context_window_tokens: 100000,
      max_input_tokens: 80000,
      max_output_tokens: 20000,
      max_context_turns: 50,
      supports_temperature_zero: true,
      requires_max_tokens: false,
    });

    const caps = await getDbCapabilities('testmodel-upsert', 'testprovider');

    expect(caps).not.toBeNull();
    expect(caps.contextWindowTokens).toBe(100000);
    expect(caps.maxInputTokens).toBe(80000);
    expect(caps.maxOutputTokens).toBe(20000);
    expect(caps.maxContextTurns).toBe(50);
    expect(caps.supportsTemperatureZero).toBe(true);
    expect(caps.requiresMaxTokens).toBe(false);
  });

  test('should update existing capabilities', async () => {
    const { upsertModelCapabilities, getDbCapabilities } = modelCapabilitiesService;

    // First insert
    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-update',
      max_context_turns: 10,
    });

    // Update
    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-update',
      max_context_turns: 20,
      tpm: 5000,
    });

    const caps = await getDbCapabilities('testmodel-update', 'testprovider');

    expect(caps.maxContextTurns).toBe(20);
    expect(caps.tpm).toBe(5000);
  });

  test('should delete model capabilities', async () => {
    const { upsertModelCapabilities, getDbCapabilities, deleteModelCapabilities } = modelCapabilitiesService;

    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-delete',
      max_context_turns: 10,
    });

    let caps = await getDbCapabilities('testmodel-delete', 'testprovider');
    expect(caps).not.toBeNull();

    await deleteModelCapabilities('testprovider', 'testmodel-delete');

    caps = await getDbCapabilities('testmodel-delete', 'testprovider');
    expect(caps).toBeNull();
  });

  test('should list all capabilities', async () => {
    const { upsertModelCapabilities, getAllDbCapabilities } = modelCapabilitiesService;

    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-list-1',
      max_context_turns: 10,
    });
    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-list-2',
      max_context_turns: 20,
    });

    const allCaps = await getAllDbCapabilities();

    expect(Array.isArray(allCaps)).toBe(true);
    const testCaps = allCaps.filter(
      c => c.provider === 'testprovider' && c.model_name.startsWith('testmodel-list')
    );
    expect(testCaps.length).toBe(2);
  });

  test('should get capabilities by provider', async () => {
    const { upsertModelCapabilities, getDbCapabilitiesByProvider } = modelCapabilitiesService;

    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-provider-1',
      max_context_turns: 10,
    });
    await upsertModelCapabilities({
      provider: 'testprovider',
      model_name: 'testmodel-provider-2',
      max_context_turns: 20,
    });

    const providerCaps = await getDbCapabilitiesByProvider('testprovider');

    expect(Array.isArray(providerCaps)).toBe(true);
    expect(providerCaps.length).toBeGreaterThanOrEqual(2);
    expect(providerCaps.every(c => c.provider === 'testprovider')).toBe(true);
  });
});

describe('Model Capabilities with Hardcoded Fallback', () => {
  test('should fallback to hardcoded when no DB entry', async () => {
    const { getModelCapabilitiesWithDbFallback } = await import(
      '../../modules/llm_gateway/modelCapabilities.service.js'
    );

    // This model doesn't exist in DB, should use hardcoded defaults
    const caps = await getModelCapabilitiesWithDbFallback('doubao-seed-2-0-pro-260215', 'doubao');

    expect(caps).not.toBeNull();
    expect(caps.maxContextTurns).toBe(100); // from hardcoded MODEL_CAPABILITIES
    expect(caps.contextWindowTokens).toBe(256000); // from hardcoded MODEL_CAPABILITIES
  });

  test('should use providerCapabilities as base', async () => {
    const { getModelCapabilitiesWithDbFallback } = await import(
      '../../modules/llm_gateway/modelCapabilities.service.js'
    );

    // minimax has specific constraints in PROVIDER_CAPABILITIES
    const caps = await getModelCapabilitiesWithDbFallback('abab6.5s-chat', 'minimax');

    expect(caps.name).toBe('MiniMax');
    expect(caps.supportsTemperatureZero).toBe(false);
    expect(caps.requiresMaxTokens).toBe(true);
    expect(caps.supportsMultipleSystemMessages).toBe(false);
  });
});
