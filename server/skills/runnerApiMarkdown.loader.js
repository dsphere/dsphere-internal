import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'runner_api', namePrefix: 'runner.' });

export function getRunnerMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getRunnerMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getRunnerMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetRunnerApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
