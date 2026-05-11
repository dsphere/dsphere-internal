import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'expenses_api',
  namePrefix: 'expenses.',
});

export function getExpensesMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getExpensesMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getExpensesMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetExpensesMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
