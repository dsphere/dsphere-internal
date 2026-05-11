import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'technical_center_runner_api',
  namePrefix: 'technical_center_runner.',
});

export function getTechnicalCenterRunnerMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getTechnicalCenterRunnerMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getTechnicalCenterRunnerMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetTechnicalCenterRunnerApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
