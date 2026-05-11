import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'llm_gateway_api', namePrefix: 'llm_gateway.' });

export function getLlmGatewayMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getLlmGatewayMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getLlmGatewayMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetLlmGatewayMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
