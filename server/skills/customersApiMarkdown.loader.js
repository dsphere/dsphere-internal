import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'customers_api', namePrefix: 'customers.' });

export function getCustomersMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getCustomersMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getCustomersMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetCustomersMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
