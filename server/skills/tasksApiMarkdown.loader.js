import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'tasks_api', namePrefix: 'tasks.' });

export function getTasksMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getTasksMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getTasksMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetTasksApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
