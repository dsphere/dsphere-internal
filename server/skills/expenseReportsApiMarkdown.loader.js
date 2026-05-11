import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'expense_reports_api',
  namePrefix: 'expense_reports.',
});

export function getExpenseReportsMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getExpenseReportsMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getExpenseReportsMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetExpenseReportsMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
