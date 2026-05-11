import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'qa_api', namePrefix: 'qa.' });

export function getQaMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getQaMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getQaMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetQaApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
