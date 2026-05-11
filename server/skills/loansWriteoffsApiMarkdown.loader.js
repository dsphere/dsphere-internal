import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'loans_writeoffs_api',
  namePrefix: 'loans_writeoffs.',
});

export function getLoansWriteoffsMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getLoansWriteoffsMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getLoansWriteoffsMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetLoansWriteoffsMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
