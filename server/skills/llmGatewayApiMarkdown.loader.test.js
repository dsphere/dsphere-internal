import {
  getLlmGatewayMarkdownSkillSchemas,
  getLlmGatewayMarkdownPlanningGuidance,
  getLlmGatewayMarkdownToolUsageHints,
  resetLlmGatewayMarkdownLoaderCacheForTests,
} from './llmGatewayApiMarkdown.loader.js';

describe('llmGatewayApiMarkdown.loader', () => {
  beforeEach(() => {
    resetLlmGatewayMarkdownLoaderCacheForTests();
  });

  test('loads enabled non-delete llm_gateway skill schemas', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    expect(schemas['llm_gateway.get_config']).toBeTruthy();
    expect(schemas['llm_gateway.update_config']).toBeTruthy();
    expect(schemas['llm_gateway.list_dlp_policies']).toBeTruthy();
    expect(schemas['llm_gateway.get_dlp_policy']).toBeTruthy();
    expect(schemas['llm_gateway.create_dlp_policy']).toBeTruthy();
    expect(schemas['llm_gateway.update_dlp_policy']).toBeTruthy();
    expect(schemas['llm_gateway.toggle_dlp_policy']).toBeTruthy();
    expect(schemas['llm_gateway.list_dlp_logs']).toBeTruthy();
    expect(schemas['llm_gateway.get_security_dashboard']).toBeTruthy();
    expect(schemas['llm_gateway.list_security_events']).toBeTruthy();
    expect(schemas['llm_gateway.get_security_event']).toBeTruthy();
    expect(schemas['llm_gateway.get_security_status']).toBeTruthy();
    expect(schemas['llm_gateway.get_compliance_standards']).toBeTruthy();
    expect(schemas['llm_gateway.generate_compliance_report']).toBeTruthy();
  });

  test('schemas have correct structure', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    const configSchema = schemas['llm_gateway.get_config'];
    expect(configSchema).toBeDefined();
    expect(configSchema.description).toBeTruthy();
    expect(configSchema.parameters).toBeDefined();
    expect(configSchema.parameters.type).toBe('object');
  });

  test('update_config has proper parameters', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    const schema = schemas['llm_gateway.update_config'];
    expect(schema).toBeDefined();
    expect(schema.parameters.properties).toBeDefined();
    expect(schema.parameters.properties.enabled).toBeDefined();
    expect(schema.parameters.properties.dlpEnabled).toBeDefined();
    expect(schema.parameters.properties.security).toBeDefined();
  });

  test('create_dlp_policy has required name and type', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    const schema = schemas['llm_gateway.create_dlp_policy'];
    expect(schema).toBeDefined();
    expect(schema.parameters.required).toContain('name');
    expect(schema.parameters.required).toContain('type');
  });

  test('does not expose delete operations as tool schemas', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    expect(schemas['llm_gateway.delete_dlp_policy']).toBeUndefined();
  });

  test('loads planning guidance from index', () => {
    const guidance = getLlmGatewayMarkdownPlanningGuidance();
    expect(guidance).toBeTruthy();
    expect(guidance).toContain('get_config');
    expect(guidance).toContain('Do not call any delete route');
  });

  test('loads tool usage hints from per-tool markdown', () => {
    const hints = getLlmGatewayMarkdownToolUsageHints();
    expect(hints['llm_gateway.get_config']).toBeTruthy();
    expect(hints['llm_gateway.get_config']).toContain('first');
  });

  test('returns undefined for non-existent schema', () => {
    const schemas = getLlmGatewayMarkdownSkillSchemas();
    expect(schemas['llm_gateway.fake_endpoint']).toBeUndefined();
  });

  test('returns undefined for non-existent hints', () => {
    const hints = getLlmGatewayMarkdownToolUsageHints();
    expect(hints['llm_gateway.non_existent']).toBeUndefined();
  });
});
