import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'knowledge_api',
  namePrefix: 'knowledge.',
});

export function getKnowledgeMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getKnowledgeMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getKnowledgeMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetKnowledgeApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
