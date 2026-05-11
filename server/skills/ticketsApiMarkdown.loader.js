import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'tickets_api', namePrefix: 'tickets.' });

export function getTicketsMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getTicketsMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getTicketsMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetTicketsApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
