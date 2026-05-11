import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'counterparties_api',
  namePrefix: 'counterparties.',
});

export function getCounterpartiesMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getCounterpartiesMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getCounterpartiesMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetCounterpartiesMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
